// Scene 6 (script 0x1316f6..0x1318ff, frames 1748-1878): a web of grey glow lines on white, seen by a drifting, rolling camera,
// with words ("success", "valhalla", ...) thrown towards the viewer and falling back, lit in blue.
// Two routines, each with a set-up (0x17), a frame (a buffer) and a clean-up (0x48) call:
//   0x12c5c0 (lines): a 9 x 9 grid of random cells (octagons, crosses, diagonals, a centre star) repeated in 11 layers along z, all
//     edges projected by the chase camera (fx/camera.js) and drawn as glow lines (counts) into the back buffer;
//   0x12d038 (words): up to 6 words thrown up and falling back (one parabola each, clock 0x12c2a8), drawn into a buffer that decays
//     into the work screen through two tables (0x11be67).
// The script then lights the counts by the work screen: back = shade[(32 + (work >> 3)) * 256 + back] (0x11c3f4), with rows 32..63
// of the shading table written by the script itself, and flips the back buffer.
import { f32, trunc } from '../core.js';
import { glowLine } from '../fx/glow.js';
import { demoCamera, cameraUpdate } from '../fx/camera.js';
import { buildOutlineFont, setWord, planeGrid, gridAddSaturate } from '../fx/flyingWords.js';

const WORDS = ['success', 'valhalla', 'oasis', 'jello', 'analogue', 'sparc'];   // 0x158060

// ---------------------------------------------------------------- 0x12c5c0: the line web
const CELL_KINDS = [0, 0, 1, 3, 1, 1, 1, 1, 1, 3, 3, 3, 3, 3, 2, 2];   // 0x158078: rand() & 15 -> cell kind (4+ would be empty)
const OCTAGON = [[-6, -2], [-6, 2], [-2, 6], [2, 6], [6, 2], [6, -2], [2, -6], [-2, -6]];
const STAR = [[0, 0], [-2, -2], [-2, 2], [2, 2], [2, -2]];       // kind 3 adds these as vertices 8..12
const EDGES = [
  [[0, 5], [1, 4], [7, 2], [6, 3]],                                              // kind 0: a hash
  [[7, 6], [5, 4], [3, 2], [1, 0], [0, 7], [6, 5], [4, 3], [2, 1]],              // kind 1: the octagon (falls into kind 2's code)
  [[0, 7], [6, 5], [4, 3], [2, 1]],                                              // kind 2: its four corner cuts
  [[0, 9], [9, 7], [6, 12], [12, 5], [1, 10], [2, 10], [3, 11], [4, 11], [9, 11], [12, 10]],   // kind 3: a star
];

export function webSetup(d) {
  const st = { slot: d.allocLow() };                            // [0x246374]: allocated, never used
  // 9 x 9 cells, symmetric in both directions: 5 x 5 rand() calls fill the quarter and its mirrors
  const cell = new Uint8Array(81);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const k = CELL_KINDS[d.rand.next() & 15];
    cell[9 * i + j] = k; cell[72 - 9 * i + j] = k; cell[9 * i + 8 - j] = k; cell[72 - 9 * i + 8 - j] = k;
  }
  // vertices (x, y) and edges, cell by cell (outer loop i, inner j; the cell read is cell[i + 9 j]); 12 units apart
  const vx = [], vy = [], ea = [], eb = [];
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
    const kind = cell[i + 9 * j], v0 = vx.length;
    if (kind >= 4) continue;
    for (const [x, y] of OCTAGON) { vx.push(x + 12 * i - 48); vy.push(y + 12 * j - 48); }
    if (kind === 3) for (const [x, y] of STAR) { vx.push(x + 12 * i - 48); vy.push(y + 12 * j - 48); }
    for (const [a, b] of EDGES[kind]) { ea.push(a + v0); eb.push(b + v0); }
  }
  st.vx = Float32Array.from(vx); st.vy = Float32Array.from(vy); st.ea = ea; st.eb = eb;   // 0x2426b4 (16 bytes each), 0x240854
  st.sx = new Float32Array(vx.length); st.sy = new Float32Array(vx.length);                 // projected, 0x2426bc / 0x2426c0
  // the palette: 0..63 a grey ramp from white down, 64..255 twelve ramps of 16 toward blue
  const pal = d.vga.pal;
  for (let i = 0; i < 64; i++) pal[3 * i] = pal[3 * i + 1] = pal[3 * i + 2] = 63 - i;
  for (let r = 0, p = 192; r < 12; r++) for (let c = 15; c >= 0; c--, p += 3) {
    const rg = Math.max(4 * c - 8 * r, 0), b = Math.max(r > 4 ? 4 * c - (8 * r - 32) : 4 * c, 0);
    pal[p] = pal[p + 1] = rg; pal[p + 2] = b;
  }
  st.cam = demoCamera(d);                                       // the shared camera (fx/camera.js; the 3D block 0x12e8e4 inherits it)
  st.cam.pending = 0; st.cam.matrix.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);   // [0x1c1d64] = 0, 0x114760(0, 0): the identity matrix
  st.dist = 0; st.speed = -4;                                   // [0x248f84], [0x248f88] (float)
  st.lastPos = d.webLastPos ?? -1;                              // [0x157d9c]
  // 0x12c360, every tick: on every 32nd song step, if no fade is running, flash to the negative and fade back; fly forward
  st.tick = () => {
    if (st.lastPos !== d.pos) {
      st.lastPos = d.pos;
      if (!(d.pos & 0x1f) && d.vga.level === d.vga.target) {
        d.vga.speed = 500; d.vga.invert = 1; d.vga.level = 0x8000;
        for (let i = 0; i < 0x300; i++) d.vga.pal[i] ^= 0x3f;
        d.webFlip ^= 1;                                         // [0x249390]
      }
    }
    const v = st.speed;
    st.dist = f32(st.dist + v);
    if (v < 4) st.speed = f32(v + 0.008121499791741371);
    st.cam.pending++;
    d.webClock = (d.webClock + 1) | 0;                          // [0x15805c]
  };
  d.addCallback(st.tick);
  return st;
}

export function webDraw(d, st, buf) {
  const n = d.webClock, cam = st.cam, m = cam.matrix;
  const a = Math.sin(n * 0.006666666666666666 + 100), b = Math.sin(n * 0.013698630136986302 + 12400);   // 0x132b72
  const z = st.dist * 0.01;
  cam.target[0] = 0; cam.target[1] = 0; cam.target[2] = f32(z + 1000);
  cam.roll = 0.005100000184029341;                              // 0x3ba71de7
  cam.eye[2] = f32(z); cam.eye[0] = f32(a * 20); cam.eye[1] = f32(b * 20);
  cameraUpdate(cam, 1);
  if (d.skip) return;
  buf.fill(0, 0, 64000);
  const zc = trunc(f32(z)), ez = cam.eye[2], ex = cam.eye[0], ey = cam.eye[1];
  const V = st.vx.length, E = st.ea.length;
  for (let layer = zc - 1; layer < zc + 10; layer++) {          // one copy of the web per unit of z, from just behind the eye
    const dz = f32(layer - ez);
    if (dz < -2 || dz >= 12) continue;
    const zz = f32(dz * m[8]);
    for (let v = 0; v < V; v++) {
      const xd = st.vx[v] - ex, yd = st.vy[v] - ey, x = f32(xd), y = f32(yd);
      const depthD = xd * m[6] + yd * m[7] + zz;
      if (!(depthD > 0.05)) { st.sx[v] = 8763008; st.sy[v] = 0; continue; }   // behind: marked 0x4b05b680
      const inv = f32(5 / f32(depthD));
      st.sx[v] = f32(((y * m[1] + x * m[0]) + dz * m[2]) * inv + 160);
      st.sy[v] = f32(((y * m[4] + x * m[3]) + dz * m[5]) * inv + 100);
    }
    for (let e = 0; e < E; e++) {
      const p = st.ea[e], q = st.eb[e];
      const x0 = trunc(st.sx[p]), y0 = trunc(st.sy[p]), x1 = trunc(st.sx[q]), y1 = trunc(st.sy[q]);
      if (x0 === 8763008 || x1 === 8763008) continue;
      glowLine(buf, x0, y0, x1, y1);                            // 0x12acf0
    }
  }
}

// ---------------------------------------------------------------- 0x12d038: the words
function wordsSetup(d) {
  const st = { items: [] };
  for (let i = 0; i < 6; i++) {
    const r = d.rand.next() - 0x4000;
    st.items.push({ x: f32(r * 0.025), y: -450 + 150 * i, z: 0, t: -5 * i - 15 });   // 0x248f90.. (16 bytes each)
  }
  st.font = d.outlineFont ??= buildOutlineFont(d.pak);        // 0x129860, built at start-up
  st.tex = d.allocLow();                                        // [0x24637c]: the words' texture
  st.buf = new Uint8Array(64000);                               // [0x246378] (malloc)
  // 0x248b84: two curves, the decay of the old picture and the brightening of the sum
  st.decay = new Uint8Array(256); st.boost = new Uint8Array(256);
  for (let i = 0; i < 256; i++) { st.decay[i] = Math.min(trunc(i * 0.4), 127); st.boost[i] = Math.min(trunc(i * 1.7), 255); }
  // 0x12c2a8, every tick: each word follows z = (45 - t^2) / 4, t += 0.05
  st.tick = () => {
    for (const it of st.items) {
      const t = it.t;
      it.t = f32(t + 0.05000000074505806);
      it.z = f32((-t * t + 45) * 0.25);
    }
  };
  d.addCallback(st.tick);
  return st;
}

function wordsDraw(d, st, lines, dst) {
  const buf = st.buf;
  buf.fill(0);
  for (let i = 0; i < 6; i++) {
    const it = st.items[i];
    if (!(it.z > 0.05 && it.z < 20)) continue;
    setWord(st.font, st.tex, WORDS[i]);                         // 0x1299c0 per letter
    const z2 = f32(it.z * 2), inv = 1 / z2, m = lines.cam.matrix;
    planeGrid(d.grid, f32(it.x * inv), f32(it.y * inv), f32(z2 * m[0]), f32(z2 * m[1]), f32(z2 * m[3]), f32(z2 * m[4]));   // 0x12c428
    gridAddSaturate(d.grid, st.tex, buf);                       // 0x11d256
  }
  // 0x11be67: dst = boost[(decay[dst] + buf) & 255]
  for (let i = 0; i < 64000; i++) dst[i] = st.boost[(st.decay[dst[i]] + buf[i]) & 255];
}

export function* web(d) {
  const { vga, heap } = d;
  vga.speed = 0; vga.level = 0x8000; vga.scale = 1;             // white
  vga.white();
  vga.target = 0x4000;
  d.webClock ??= 2204727; d.webFlip ??= 0;                     // [0x15805c], [0x249390]: program's initial values (only 0x12c360 writes them)
  const lines = webSetup(d);                                    // 0x12c5c0(0x17)
  const words = wordsSetup(d);                                  // 0x12d038(0x17)
  // 0x131761: rows 32..63 of the shading table, columns 0..63 (the counts): row 32 = identity, row 32 + k = a blue ramp
  const shade = heap.slot(0);
  for (let c = 0; c < 64; c++) shade[0x2000 + c] = c;
  for (let k = 1; k < 32; k++) for (let c = 0; c < 64; c++) shade[0x2000 + k * 256 + c] = 0x40 + Math.min(trunc(k / 3), 11) * 16 + (c >> 2);
  vga.speed = 1000;
  const back = d.back, work = d.work;
  do {
    webDraw(d, lines, back);                                    // 0x12c5c0(back)
    if (d.skip) { yield back; continue; }
    wordsDraw(d, words, lines, work);                           // 0x12d038(work)
    for (let i = 0; i < 64000; i++) back[i] = shade[((work[i] >> 3) + 32) * 256 + back[i]];   // 0x11c3f4
    yield back;
  } while (d.pos < 0x740);
  d.removeCallback(words.tick); d.free(words.tex);              // 0x12d038(0x48)
  d.removeCallback(lines.tick); d.free(lines.slot);             // 0x12c5c0(0x48)
}
