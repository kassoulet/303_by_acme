// Scene "heaven" (script 0x1319c0..0x1319ca, one C function 0x12e8e4, frames 2011..3976): about sixteen sub-scenes in one routine,
// each a loop that ends on a song position. Ported here: the set-up and sub-scenes 1-5 (frames 2011..2820, bit-exact); then
// scenes/heaven2.js (2821..3202), scenes/heaven3.js (3203..3547) and scenes/heaven4.js (3548..3976, with the block's clean-up).
//   sub-scene 1 (2011..2047, until song position 0x840): the string-art tunnel of scene 2 (0x12bdb4) drawn as glow counts into the
//   back buffer, lighting a texture (tex3d.raw, 6th picture) warped by three wandering "gravity wells" (0x129ae8) in the work screen.
//   sub-scene 2 (2048..2129, until 0x878): scene 2's zooming line fans (0x12b110) darkening the same warped texture (0x11c503).
//   sub-scene 3 (2130..2293, until [0x19b840] + 0xc0): a rotating chrome mesh (faceo.dat, environment map phong1.raw) whose planar
//   texture is the warped screen split in two 256-wide halves (0x123540, fx/engine3d.js + fx/fillers.js), drawn into the back buffer.
//   sub-scene 4 (2294..2424, until [0x19b840] + 0xc0): a chase camera (0x127444) flies over a plane cast into the grid (0x127014)
//   and drawn with the shaded expander 0x11cddc (texture tex3d #2, or wire.raw in the wire palette), the chrome mesh of sub-scene 3
//   on top (in the wire palette as hidden-line wireframe, 0x123118); once the wire palette is on (past [0x19b840] + 0x60), the frame
//   is bd2.raw's picture lit by the back buffer.
//   sub-scene 5 (2425..2820): up to four metaballs (fx/metaballs.js) over the same plane, the camera circling them; first with the
//   mesh (until [0x19b840] + 0x30), then alone, switching to the wire palette and bd2.raw's third picture (until + 0x140).
// Globals shared with scene 2 (fans clock, tunnel depth, flash callback's last position) live in d.wipeout (wipeoutState).
import { f32, trunc, toInt, idiv } from '../core.js';
import { gridExpand, gridExpandShaded, GRID_W, GRID_H } from '../fx/grid.js';
import { Fans, StringArt, wipeoutState } from './wipeout.js';
import { Mesh, rotation, splitHalves } from '../fx/engine3d.js';
import { phongTriangle } from '../fx/fillers.js';
import { blackTriangle } from '../fx/blackTriangle.js';
import { glowLine } from '../fx/glow.js';
import { Metaballs } from '../fx/metaballs.js';
import { demoCamera, cameraUpdate } from '../fx/camera.js';
import { heaven2 } from './heaven2.js';
import { heaven4 } from './heaven4.js';
import { heaven3 } from './heaven3.js';

export function heavenState(d) {
  return d.heaven ??= {
    scalePos: -1,        // 0x1580a0: last song position seen by the palette-scale callback 0x12e534
    shownPal: 2,         // 0x157d74: which palette/shading pair is installed (0x12e684 installs [0x2499e8] when it changes; 2 = none yet)
    wantPal: 0,          // 0x2499e8: which one the sub-scenes ask for (0 = 3d, else wire)
    toggle: 0,           // 0x2499fc: flipped every 32 song steps by 0x12e534 while below 2
    spin: 200,           // 0x157d78: the 3D engine's clock, +2 per tick (0x123384) and +1 (0x12685c, sub-scene 5); 200 = initial value
    base: new Float32Array([-1000, 0, 60]),   // 0x1c1d34..3c: the point sub-scene 5's camera and blobs move around (0x127670(0x17))
    fizz: { count: 1200, phase: f32(0), step: 0 },   // 0x157d84, 0x23efa0, 0x23ef9c: the clocks of callback 0x1280cc (0x128100)
    balls: null,         // the metaballs (fx/metaballs.js) made by 0x1268bc at the set-up
    turnBack: null,      // callback 0x12e438 (sub-scene 5): eases the camera's turn rate back to savedTurn (live at frame 2820's exit)
    ballTick: null,      // callback 0x12685c (sub-scene 5): spin + 1, the balls' approach
    fizzTick: null, camTick: null,   // callbacks 0x1280cc, 0x12764c (set-up)
    light: new Float32Array([0.1, -0.2, 1]),   // 0x157d68: the 3D engine's light direction (initial values), normalised in place every frame
    cam: demoCamera(d),  // the shared chase camera (fx/camera.js, d.camera: 0x1a0120 matrix, 0x1a018c eye, ..., clock 0x1c1d6c),
                         // left by scene 6; also the mesh engine's camera (see the set-up)
    savedDamping: 0, savedTurn: 0,   // 0x2493e0, 0x2493e4: the camera's damping / turn rate before sub-scene 4 changed them
  };
}

// 0x11c490: dst = shade[(32 + min(2 * (count & 127), 31)) * 256 + dst] (four pixels per dword in the asm; the doubling is a rotate of
// the counts masked with 0x7f7f7f7f, so no bit crosses into the neighbouring byte). Same as scene 2's lightBy (toward white).
// 0x11c503 (darken): the dark half of the table, reversed (row 31 - level).
function lightBy(shade, dst, counts, darken) {
  for (let i = 0; i < 64000; i++) {
    let l = (counts[i] & 127) * 2; if (l > 31) l = 31;
    dst[i] = shade[(darken ? l ^ 31 : l + 32) * 256 + dst[i]];
  }
}

// ---------- 0x129ae8: a texture warped by three wells that wander on sines (grid 0x198648, expanded by 0x11d0dd)
export class Warp {
  constructor(d, tex) {
    this.d = d; this.tex = tex;
    const rand = d.rand, slope = 1.1111111111111112e-06;              // 0x150dc1
    // 0x247334 + 0x20 * n: two phases, their per-tick drifts and the well's strength (float32)
    this.wells = [];
    for (let n = 0; n < 3; n++) {
      const a = f32(rand.next()), b = f32(rand.next());
      const da = f32((rand.next() - 0x4000) * slope), db = f32((rand.next() - 0x4000) * slope);
      this.wells.push({ a, b, da, db, strength: 25600 });
    }
    this.t = 0;                                                        // 0x247394, ticks since the set-up
    this.tick = () => {                                                // 0x129aac
      for (const w of this.wells) { w.a = f32(w.a + w.da); w.b = f32(w.b + w.db); }
      this.t++;
    };
    d.addCallback(this.tick);
  }
  done(d) { d.removeCallback(this.tick); }
  // each grid point (X, Y) is pushed by every well at (160 + 120 sin a, 100 + 80 sin b) by strength * 100 / (distance^2 + 1) along
  // the offset to the well; v (texture column) also scrolls by t, one texel per tick. x87 order: v stays in a register (double)
  // across the three wells, u is stored as a float32 after each one.
  draw(dst) {
    const g = this.d.grid, wells = this.wells, scroll = f32(this.t * 256);
    for (let row = 0, p = 0; row < GRID_H; row++) {
      const Y = row * 8;
      for (let col = 0; col < GRID_W; col++, p++) {
        const X = col * 8;
        let v = scroll, u = f32(0);
        for (const w of wells) {
          const s1 = Math.sin(w.a), s2 = Math.sin(w.b), k = w.strength * f32(100);   // 0x150dd9 (float32 100)
          const dx = s1 * 120 + 160 - X, dy = s2 * 80 + 100 - Y;
          const q = k / (dx * dx + dy * dy + 1);
          v = v + dx * q;
          u = f32(q * dy + u);
        }
        g.v[p] = toInt(trunc(v)); g.u[p] = toInt(trunc(u));
      }
    }
    gridExpand(g, this.tex, dst);                                      // 0x11d0dd
  }
}

// ---------- 0x1278a4(radius): where the camera's spring pulls the eye (0x1c1d4c), three sines of the clock 0x1c1d6c (x87 order).
function cameraHome(cam, clock, radius) {
  const sA = Math.sin(clock * 0.0005000000237487257 + 64);              // 0x150b47, 0x150b4b
  const c4 = clock * 4;                                                 // 0x150b2b
  const B = c4 * 0.0009090909090909091, C = c4 * 0.0014285714285714286 + 34;   // 0x150b2f, 0x150b37, 0x150b3f
  const sB = Math.sin(B), sC = Math.sin(C), cB = Math.cos(B), cC = Math.cos(C);
  const h = sA * (radius * 0.1666666716337204) + radius;                // 0x150b4f
  cam.home[0] = f32(h * 2 * sC * cB);                                   // 0x150b53
  cam.home[1] = f32(sC * h * sB);
  cam.home[2] = f32(cC * h + -700);                                     // 0x150b57
}

// ---------- 0x127804(radius): sub-scene 5's version: the same three sines, around the base point [0x1c1d34..3c] (st.base)
export function cameraHomeAround(cam, clock, radius, base) {
  const sA = Math.sin(clock * 0.0005000000237487257 + 64);              // 0x150b1f, 0x150b23
  const B = clock * 0.0009090909090909091, C = clock * 0.0014285714285714286 + 34;   // 0x150b07, 0x150b0f, 0x150b17
  const sB = Math.sin(B), sC = Math.sin(C), cB = Math.cos(B), cC = Math.cos(C);
  const h = sA * (radius * 0.1666666716337204) + radius;                // 0x150b27
  cam.home[2] = f32(h * cC + base[2]);
  cam.home[0] = f32(cB * (sC * h) + base[0]);
  cam.home[1] = f32(sB * (sC * h) + base[1]);
}

// ---------- 0x127014(depth, height): a floor/ceiling plane seen by the camera, into the grid (u, v, light w). Each grid point is a
// view ray (depth along the forward row, -20.5 columns and -13 rows of the camera's x/y rows, stepped by one row per point),
// cut by the plane y = +height (or y = -height when that one is behind); u, v = 128 * the hit's z and x, w = 307200 / t in
// [0x100, 0x2000]. Float32 where the asm stores (the ray and t), x87 doubles in between.
export function planeGrid(g, m, eye, depth, height) {
  let rx = f32(depth * m[6] - m[0] * 20.5 - m[3] * 13);                 // 0x150a5b (double 20.5), 0x150a63 (13.0)
  let ry = f32(depth * m[7] - m[1] * 20.5 - m[4] * 13);
  let rz = f32(depth * m[8] - m[2] * 20.5 - m[5] * 13);
  for (let row = 0, p = 0; row < GRID_H; row++) {
    for (let col = 0; col < GRID_W; col++, p++) {
      let t = ry === 0 ? f32(1e24) : f32((height - eye[1]) / ry);       // ry = +-0: 0x6753c21c
      if (0 > t) t = f32((-height - eye[1]) / ry);
      const w0 = 307200 / t;                                            // 0x150a6f
      const x = t * rx + eye[0], z = t * rz + eye[2];
      g.u[p] = toInt(trunc(z * 128));                                   // 0x150a6b
      let w = toInt(trunc(w0));
      if (w < 0x100) w = 0x100;
      if (w > 0x2000) w = 0x2000;
      g.v[p] = toInt(trunc(x * 128));
      g.w[p] = w;
      rx = f32(rx + m[0]); ry = f32(ry + m[1]); rz = f32(rz + m[2]);
    }
    rx = f32((m[3] - m[0] * 41) + rx);                                  // 0x150a67: back to the row start, one row down
    ry = f32((m[4] - m[1] * 41) + ry);
    rz = f32((m[5] - m[2] * 41) + rz);
  }
}

export function* heaven(d) {
  const { vga, heap } = d, st = heavenState(d), ws = wipeoutState(d);
  // the script's 0x12e798 (scene 2's flash), added again right before 0x12e8e4
  const flash = () => {
    const pos = d.pos;
    if (ws.flashPos === pos) return;
    ws.flashPos = pos;
    if ((pos & 3) === 0 && (d.rand.next() & 0xf) < 7) vga.scale = f32(1.2);
    if ((pos & 3) === 0 && (d.rand.next() & 0xf) < 2) vga.scale = f32(0.9);
    if ((pos & 0xff) > 0xef) { vga.level = 0x8000; vga.speed = 1000; vga.invert = 1; }
    else vga.invert = 0;
  };
  d.addCallback(flash);

  // ---- 0x12e8e4 set-up
  const wireFad = d.allocLow(), threeDFad = d.allocLow(), wireTex = d.allocLow();   // 0x2499ec, 0x2499f0, 0x2499f4
  vga.scale = 1; vga.speed = 0; vga.level = 0x8000;
  vga.white();
  vga.target = 0x4000;
  const pal3d = new Uint8Array(0x300), palWire = new Uint8Array(0x300);           // 0x2496e8, 0x2493e8
  { const f = d.pak.open('wire.raw'); palWire.set(f.read(0x300)); wireTex.set(f.read(0x10000)); }
  const wirecutFad = d.allocLow();                                                 // 0x2499f8
  const bd2 = new Uint8Array(0x2ee00);                                             // 0x2493b0 (malloc)
  { const f = d.pak.open('bd2.raw'); palWire.set(f.read(0x300)); bd2.set(f.read(0x2ee00)); }
  // 0x12e534: palette scale; while the shown palette is "wire", a random pulse every 4 song steps, easing back to 1
  const scalePulse = () => {
    if (st.shownPal === 0) { vga.scale = 1; return; }
    const pos = d.pos;
    if (st.scalePos !== pos) {
      st.scalePos = pos;
      if ((pos & 3) === 0) vga.scale = f32(d.rand.next() * 0.000125 + 0.5);
      if ((pos & 0x1f) === 0 && st.toggle < 2) st.toggle ^= 1;
    }
    vga.scale = f32((vga.scale + -1) * 0.9575 + 1);
  };
  d.addCallback(scalePulse);
  // 0x1106a8 loads each 16 KB table into slot 0, then the whole 64 KB slot is copied: the copies' upper 48 KB are whatever slot 0
  // held (read by the mesh filler's shading in sub-scene 4's "wire" frames, so it matters)
  heap.slot(0).set(d.pak.open('wirecut.fad').read(0x4000)); wirecutFad.set(heap.slot(0));
  heap.slot(0).set(d.pak.open('wire.fad').read(0x4000)); wireFad.set(heap.slot(0));
  const fans = new Fans(d);                                                        // 0x12b110(0x17)
  const art = new StringArt(d);                                                    // 0x12bdb4(0x17)
  // 0x126f04: tex3d.raw = a palette and six 256 x 256 pictures
  const pics = [];
  for (let i = 0; i < 6; i++) pics.push(d.allocLow());                             // 0x1c1d1c..0x1c1d30
  { const f = d.pak.open('tex3d.raw'); vga.pal.set(f.read(0x300)); for (const p of pics) p.set(f.read(0x10000)); }
  st.balls = new Metaballs(d.rand);                                                 // 0x1268bc (also: [0x1c1d18] = the first picture)
  st.cam.matrix.set([1, 0, 0, 0, 1, 0, 0, 0, 1]); st.cam.eye.set([0, 0, -70]);    //   0x114760(0, 0), eye (0, 0, -70)
  // 0x127670(0x17): sub-scene 4's clock: [0x1c1d64] = 0, callback 0x12764c ([0x1c1d6c] += 4.0, [0x1c1d64]++) from now on
  st.base.set([-1000, 0, 60]);                                                     // [0x1c1d34..3c]
  st.cam.pending = 0;
  d.addCallback(st.camTick = () => { st.cam.clock = f32(st.cam.clock + 4); st.cam.pending++; });   // 0x150a8b
  // 0x128100(0x17): set-up of a later sub-scene: a malloc, one low buffer ([0x23efa8]) and callback 0x1280cc (its clocks); its
  // drawing is NOT PORTED (not used before frame 2821)
  st.fizzBuf = d.allocLow();                                                       // 0x128100's 0x110ab4
  d.addCallback(st.fizzTick = () => {                                              // 0x1280cc
    const z = st.fizz; z.phase = f32(z.phase + 0.23000000417232513); z.step = (z.step + 1) & 0xff; z.count = (z.count + 7) | 0;
  });
  // 0x123540(0x17) = 0x12338c: sub-scene 3's object: two 256 x 200 texture halves, the environment map, the mesh
  const leftHalf = d.allocLow(), rightHalf = d.allocLow(), phong = d.allocLow();  // 0x1a12fc, 0x1a1300, 0x1a1304
  phong.set(d.pak.open('phong1.raw').read(0x10000));
  st.pics = pics; st.wireTex = wireTex; st.pal3d = pal3d; st.palWire = palWire;   // (read by scenes/heaven3.js)
  st.wireFad = wireFad; st.threeDFad = threeDFad; st.meshBuffers = [leftHalf, rightHalf, phong];
  const mesh = new Mesh(d.pak.open('faceo.dat'), leftHalf, rightHalf);
  // the engine's camera (0x1a0120 matrix, 0x1a018c eye) is the same memory sub-scene 4's chase camera (0x127444) moves: share it
  st.cam.matrix.set(mesh.cam); st.cam.eye.set(mesh.camPos);
  mesh.cam = st.cam.matrix; mesh.camPos = st.cam.eye;
  const warp = st.warp = new Warp(d, pics[5]);                                           // 0x129ae8(0x17), texture [0x1c1d30]
  heap.slot(0).set(d.pak.open('3d.fad').read(0x4000));
  heap.slot(1).set(d.pak.open('3d.gst').read(0x10000));                           // 0x110824
  pal3d.set(vga.pal);
  threeDFad.set(heap.slot(0));
  // 0x12e684: installs the palette + shading table the sub-scenes ask for, with a flash from white
  const install = st.install = () => {
    if (st.wantPal === st.shownPal) return;
    st.shownPal = st.wantPal;
    vga.level = 0x8000; vga.target = 0x4000; vga.speed = 1000;
    if (st.wantPal) { vga.pal.set(palWire); heap.slot(0).set(wireFad); }
    else { vga.pal.set(pal3d); heap.slot(0).set(threeDFad); }
  };
  d.addCallback(install);
  vga.speed = 300;
  st.cam.roll = 0;                                                                 // [0x1c1d68] = 0 (0x12eb07)
  d.b840 = (d.pos + 0x20) & ~0x3f;

  // ---- sub-scene 1: string art lighting the warped texture
  let flips = 0;                                                                   // frames shown since the scene start (2011)
  do {
    if (d.skip) { yield d.work; flips++; continue; }
    d.back.fill(0);
    art.draw(d.back);
    warp.draw(d.work);
    lightBy(heap.slot(0), d.work, d.back);
    yield d.work; flips++;
  } while (d.pos < 0x840);
  art.done(d);                                                                     // 0x12bdb4(0x48)

  // ---- sub-scene 2 (0x12ec53): scene 2's zooming line fans darkening the warped texture, the fade flashing from the negative
  vga.scale = 1; vga.speed = 0; vga.level = 0x8000; vga.invert = 1;
  vga.white();
  vga.target = 0x4000; vga.speed = 200;
  d.b840 = (d.pos + 0x20) & ~0x3f;
  do {
    if (d.skip) { yield d.work; flips++; continue; }
    fans.draw(d.back);                                                             // 0x12b110(back)
    warp.draw(d.work);
    lightBy(heap.slot(0), d.work, d.back, true);                                   // 0x11c503
    yield d.work; flips++;
  } while (d.pos < 0x878);
  fans.done(d);                                                                    // 0x12b110(0x48)

  // ---- sub-scene 3 (0x12ee0f, frames 2130..2293, bit-exact): a chrome object textured with the warp (3D engine 0x123540,
  // fx/engine3d.js; filler 0x11e223, fx/fillers.js), drawn over whatever the back buffer holds (it is never cleared here).
  vga.invert = 1; d.b840 = (d.pos + 0x20) & ~0x3f; vga.level = 0x8000; vga.speed = 100;
  // 0x11e223: environment-lit textured triangle (fx/fillers.js); texture = the face's half of the warp, env = phong1.raw, shade = slot 0
  const fill = (tri, dst, tex) => phongTriangle(tri, dst, heap.mem, tex.byteOffset, phong.byteOffset, heap.slot(0));
  // 0x123118, used instead while the "wire" palette is installed ([0x157d74] != 0, tested per triangle in 0x123170): the triangle
  // filled with 0 (0x11f88b, hidden-line removal) and, if it faces the viewer, its three edges as glow lines (0x12acf0): the back
  // buffer then holds counts for 0x11c490.
  const wire = tri => {
    if (!blackTriangle(tri, d.back)) return;
    const [A, B, C] = tri;
    glowLine(d.back, A.x, A.y, B.x, B.y);
    glowLine(d.back, C.x, C.y, B.x, B.y);
    glowLine(d.back, A.x, A.y, C.x, C.y);
  };
  const spin = st.spinTick = () => { st.spin += 2; };                             // 0x123384: [0x157d78] += 2
  d.addCallback(spin);                                                             // 0x123540(0x2b)
  do {
    if (d.skip) { yield d.back; flips++; continue; }
    warp.draw(d.work);
    drawMesh();
    yield d.back; flips++;
  } while (d.pos < d.b840 + 0xc0);
  function drawMesh() {
    // 0x123540(back)
    splitHalves(d.work, leftHalf, rightHalf);                                      // 0x11c3c4
    const t = st.spin;
    const b = f32(Math.sin(t * 0.011627906976744186) * 0.3);                       // 0x150931, 0x150939
    const a = f32(Math.cos(t * 0.006944444444444445 + 54) * 0.2);                  // 0x150941, 0x150949, 0x150951
    mesh.rot = rotation(a, b);                                                     // 0x114760 -> 0x1a12d4
    mesh.dist = f32(Math.sin(t * 0.005 + 1) * 150 + 50);                           // 0x150959, 0x150961, 0x150969
    if (!(0 <= mesh.dist)) mesh.dist = 0;
    if (mesh.transform()) {                                                        // 0x122be0
      mesh.shade(st.light);                                                        // 0x122e14
      mesh.draw(d.back, st.shownPal ? wire : fill);                               // 0x123170
    }
  }

  // ---- sub-scene 4 (0x12ef72): the camera flies over a shaded plane (0x127670), the chrome mesh on top; past b840 + 0x60 the
  // palette switches to "wire" and the frame becomes bd2.raw's picture lit by the back buffer (0x11c490 with wirecut.fad)
  vga.invert = 0;
  d.removeCallback(flash);
  const cam = st.cam;
  st.savedDamping = cam.damping; st.savedTurn = cam.turn;                          // 0x2493e0, 0x2493e4 (restored by a later sub-scene)
  cam.damping = f32(0.6);                                                          // 0x157d7c = 0x3f19999a
  cam.turn = f32(cam.turn * 0.20000000298023224);                                  // 0x157d80 *= 0x151664
  cam.pending = 0;                                                                 // [0x1c1d64] = 0
  st.toggle = 0;                                                                   // [0x2499fc] = 0
  d.b840 = (d.pos + 0x20) & ~0x3f;
  const ground = () => {
    cameraHome(cam, cam.clock, 230);                                               // 0x1278a4(230.0)
    cameraUpdate(cam, 3);                                                          // 0x127444(3)
    if (d.skip) return;
    planeGrid(d.grid, cam.matrix, cam.eye, 37.5, 290);                            // 0x127670(back) -> 0x127014(37.5, 290)
    gridExpandShaded(d.grid, st.shownPal ? wireTex : pics[1], heap.slot(0), d.back);   // 0x11cddc
    warp.draw(d.work);                                                             // 0x129ae8(work)
  };
  do {
    ground();
    if (!d.skip) drawMesh();                                                       // 0x123540(back)
    if (d.skip) yield d.back;
    else if (st.shownPal) {
      d.work.set(bd2.subarray(st.toggle * 64000, st.toggle * 64000 + 64000));       // [0x2493b0] + [0x2499fc] * 64000
      lightBy(wirecutFad, d.work, d.back);                                         // 0x11c490 with slot 0 = wirecut.fad for the call
      yield d.work;
    } else yield d.back;
    flips++;
    st.wantPal = d.b840 + 0x60 < d.pos ? 1 : 0;                                    // [0x2499e8]
  } while (d.pos < d.b840 + 0xc0);
  // 0x12f237: clean-up of sub-scene 4
  st.wantPal = 0;
  d.removeCallback(scalePulse);
  d.free(wirecutFad);                                                              // (freed, but still read below: nothing reuses it)

  // ---- sub-scene 5 (0x12f25a, frames 2425..2820): gold metaballs (fx/metaballs.js) over the plane, the camera circling them
  const balls = st.balls;
  d.addCallback(st.ballTick = () => { st.spin++; balls.tick(); });                // 0x126c14(0x2b): callback 0x12685c
  st.base.set([-1000, 0, 60]);                                                     // [0x1c1d34..3c]
  cam.home[1] = 0; cam.home[2] = -10; cam.target[1] = 0; cam.target[2] = 60;      // 0x1c1d50.., 0x1c1d44..
  cam.home[0] = -1000; cam.target[0] = -1000; cam.pending = 0;
  d.b840 = d.pos;
  // 0x12e438: the camera's turn rate creeps back up to what it was before sub-scene 4 (+0.0004 a tick). The damping test compares
  // [0x2493e0] with itself (fld; fld st0; fcompp), so the damping is never restored.
  d.addCallback(st.turnBack = () => {
    if (cam.turn < st.savedTurn) cam.turn = f32(cam.turn + 0.00039999998989515007);   // 0x151560
  });
  const blobs = () => {
    cameraHomeAround(cam, cam.clock, 130, st.base);                                // 0x127804(130.0)
    cameraUpdate(cam, 3);                                                          // 0x127444(3)
    if (d.skip) { balls.move(st.spin, st.base); return; }
    planeGrid(d.grid, cam.matrix, cam.eye, 37.5, 290);                            // 0x127670(back)
    gridExpandShaded(d.grid, st.shownPal ? wireTex : pics[1], heap.slot(0), d.back);
    balls.move(st.spin, st.base);                                                  // 0x126c14(back)
    balls.build(cam);
    balls.draw(d.back, heap.mem, pics[0].byteOffset - heap.mem.byteOffset, st.shownPal ? wire : null);
  };
  do {
    blobs();
    if (d.skip) { yield d.back; flips++; continue; }
    warp.draw(d.work);                                                             // 0x129ae8(work)
    drawMesh();                                                                    // 0x123540(back)
    yield d.back; flips++;
  } while (d.pos < d.b840 + 0x30);
  d.b840 = (d.pos + 0x20) & ~0x3f;
  do {
    blobs();
    if (st.shownPal) {
      st.toggle = 2;                                                               // [0x2499fc] = 2 (stops 0x12e534's toggling)
    }
    if (st.shownPal && !d.skip) {
      d.work.set(bd2.subarray(128000, 192000));                                    // bd2.raw's third picture
      lightBy(wirecutFad, d.work, d.back);                                         // 0x11c490, slot 0 = [0x2499f8] for the call
      yield d.work;
    } else yield d.back;
    flips++;
    if (d.b840 + 0x100 <= d.pos) st.wantPal = 1;
  } while (d.pos < d.b840 + 0x140);
  // 0x12f66d..0x12fb18: the spirals and the photo of vic (frames 2821-3202)
  yield* heaven2(d, st);
  yield* heaven3(d, st);
  // 0x12ffcb..: the face video with inset, the face on a quad, the falling squares in the grey tunnel, then the block's clean-up
  yield* heaven4(d, st);
}
