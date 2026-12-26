// Scene 7 (0x116198, called by the script at 0x131977; frames 1879-2010): "pink rings around a star".
// Every frame:
//  - a tube seen from inside (0x1137b8): each grid point is a view ray, rotated by a matrix from the slow clock, intersected with a
//    cylinder of radius 1 whose axis is offset by (a, b) (a, b swing with the scene clock); the hit gives the texture coordinates
//    (around: u, along: v + scroll) and the light (w = 1/128 / distance, at most 0x2300), drawn with the shaded grid expander 0x11cddc
//    over the first picture of tunnel.raw;
//  - the spiked blob (fx/spikeBlob.js), breathing, rotated, environment-mapped with the second picture into one of 64 small
//    128 x 128 pictures (a ring buffer, one new picture per frame: the rings are the blob's recent past). The player keeps the age of
//    those pictures, and the frame count S.steps, at the pace of the capture (fx/pace.js): its ring is longer, one picture per tick;
//  - 12 of those pictures (only the newest during the first 65 frames) are placed along the tube's axis, each projected
//    and drawn as a scaled sprite (0x11c5e3) through the shading table (colour 0 = transparent), the far ones darker;
//  - the sung words (0x12a34c, word mode 1) into the work screen, which lights the back buffer through the shading table (0x11c3f4).
// The timer callback 0x115ffc (the scene tick) runs the clocks, a flash and a slow fly-back near the end, and the exit flag.
import { SIN, f32, trunc, idiv, toInt } from '../core.js';
import { makeGrid, gridExpandShaded, GRID_W, GRID_H } from '../fx/grid.js';
import { lyricsInit, lyricsDraw, lyricsDone } from '../fx/lyricsOrder.js';
import { SpikeBlob } from '../fx/spikeBlob.js';
import { scaledSprite } from '../fx/sprites.js';
import { rotation } from './tunnel.js';
import { ringsPace } from '../fx/pace.js';

const TEXTURES = 64;                     // [0x152fc8]: number of 128 x 128 pictures in the ring
const TINY = f32(0.0001);                // 0x38d1b717: replaces an exact zero before a division

// 0x1137b8(m, a, b, c, zoom, scroll): the tube grid. m = 16.16 integer rotation (0x11cd4b), (a, b) = the cylinder axis offset,
// c = the position along the axis, zoom = distance of the view plane. x87 order kept; float32 where the asm stores.
function tubeGrid(g, m, a, b, c, zoom, scroll) {
  const R = f32((b * b + a * a) + -1);                              // [esp+0x10]: |offset|^2 - radius^2
  let px = f32(((Math.imul(m[6], zoom) >> 8) - m[0] * 20) - m[3] * 12.5);
  let py = f32(((Math.imul(m[7], zoom) >> 8) - m[1] * 20) - m[4] * 12.5);
  let pz = f32(((Math.imul(m[8], zoom) >> 8) - m[2] * 20) - m[5] * 12.5);
  let p = 0;
  for (let row = 0; row < GRID_H; row++) {
    for (let col = 0; col < GRID_W; col++, p++) {
      // ray (px, py, pz) from the axis offset: solve |(a, b) + t (px, py)| = 1 for the far root
      let r2 = f32(py * py + px * px); if (r2 === 0) r2 = TINY;
      const B2 = (px * a + py * b) * 2;
      const disc = B2 * B2 - (r2 * 4) * R;
      let t = f32((Math.sqrt(Math.abs(disc)) + -B2) / (r2 * 2));
      const hx = f32(a + px * t), hz = f32(pz * t + c);
      if (t === 0) t = TINY;
      let w = toInt(trunc(0.0078125 / t));
      g.u[p] = toInt(trunc(hz * 30 * 256 + 32768));
      g.v[p] = toInt(trunc(scroll + (32768 + hx * 100 * 256)));
      g.w[p] = w > 0x2300 ? 0x2300 : w;
      px = f32(m[0] + px); py = f32(m[1] + py); pz = f32(m[2] + pz);
    }
    px = f32((m[3] - Math.imul(m[0], 41)) + px);
    py = f32((m[4] - Math.imul(m[1], 41)) + py);
    pz = f32((m[5] - Math.imul(m[2], 41)) + pz);
  }
}

// 0x11c3f4: dst = shade[(32 + src / 8) * 256 + dst]
function lightBy(shade, src, dst) {
  for (let i = 0; i < 64000; i++) dst[i] = shade[((src[i] >> 3) + 32) * 256 + dst[i]];
}

export function* rings(d) {
  const v = d.vga, mem = d.heap.mem;
  // ---- set-up (0x116198..0x1162e8)
  const tubeTex = d.heap.slot(3), envMap = d.heap.slot(4), shade = d.heap.slot(0);   // [0x15b684], [0x15b688] = [0x15b674], [0x15b67c]
  const f = d.pak.open('tunnel.raw');
  v.pal.set(f.read(768)); tubeTex.set(f.read(65536)); envMap.set(f.read(65536));
  shade.set(d.pak.open('tunnel.fad').read(0x4000));                // 0x1106a8
  d.blobClock = 0;       // 0x19c474: the blob clock (+4 per tick), shared with scenes 3/4 and the photo of vic (0x115734 variant 1)
  const S = {
    swing: 0,            // 0x19c478: -5 per tick in the last part (the tube's rotation)
    along: 0,            // 0x19c47c (float32): the blob ring's position along the axis
    camZ: f32(-1),       // 0x19c658 (float32): the camera's position along the axis
    speedZ: f32(0.02),   // 0x19c65c
    speedAlong: f32(0.02), // 0x19c660
    wobble: 0,           // 0x19c664 (float32): amount of the axis offset
    frames: 0,           // 0x19c670: pictures shown
    steps: 0,            // the same in the original; held to one per `pace` pictures in the player
    exit: 0,             // 0x19c480
    current: 0,          // 0x19c668: the picture drawn this frame
  };
  d.sceneTick = () => {                                            // 0x115ffc
    S.along = f32(S.along - S.speedAlong);
    d.blobClock += 4;
    S.camZ = f32(S.camZ - S.speedZ);
    if (d.b840 + 0x80 < d.pos) {                                   // the last part: flash once, then fly back
      if (S.swing === 0) { v.speed = 300; v.level = 0x8000; }
      S.speedZ = f32(S.speedZ + f32(-0.0001));
      S.swing -= 5;
    }
    if (d.b840 + 0xc0 < d.pos) S.exit = 3;
    if (TEXTURES + 4 < S.steps && S.speedAlong < 0.05) {
      S.speedAlong = f32(S.speedAlong + f32(0.0001)); S.speedZ = f32(S.speedZ + f32(0.0001)); S.wobble = f32(S.wobble + f32(0.0001));
    }
  };
  // the blob's translation (0x152e1c..0x152e24) = (0, 0, 2000), then 0x113e78(1.0, 1.0)
  const blob = new SpikeBlob(d);
  blob.morph(1, 1);
  // the pictures of the blob (0x1186e8, malloc, x 64), each drawn when it is first looked at, from the scene clock it was made at
  const pace = ringsPace(d), RING = Math.round(TEXTURES * pace);
  const pics = []; for (let i = 0; i < RING; i++) pics.push({ clock: -1, drawn: true, img: new Uint8Array(0x4000) });
  const picture = i => { const p = pics[i]; if (!p.drawn) { drawBlob(p.clock, p.img); p.drawn = true; } return p.img; };
  v.level = 0x8000; v.target = 0x4000; v.speed = 300;
  const words = lyricsInit(d, d.lyrics);                           // 0x12a34c(0x17)
  words.byOrder = 1;                                               // [0x2473b8] = 1: the words as they are sung
  const g = makeGrid(), M = new Float64Array(9);
  // ---- frame loop
  do {
    S.frames++; S.steps = 1 + Math.floor((S.frames - 1) / pace);
    S.current = (S.current + 1) % RING;
    pics[S.current].clock = d.blobClock; pics[S.current].drawn = false;
    if (d.skip) { lyricsDraw(d, words, d.work); yield d.back; continue; }
    // the tube: rotation from the swing clock (0x11cd4b), axis offset from the scene clock
    const sw = S.swing;
    const rot = rotation(toInt(trunc(Math.sin(sw * 0.001) * 512)), toInt(trunc(Math.sin(sw * 0.0025) * 10)));
    const t = d.blobClock;
    const sa = Math.sin(t * 0.002364066193853428), cb = Math.cos(t * 0.0025 + 432);
    const scroll = (SIN[(idiv(t, 3) + 0x53e) & 1023] >> 2) + 15 * t;
    const offA = f32(sa * 15 * S.wobble), offB = f32(S.wobble * (cb * 12));   // 0x19c650, 0x19c654
    tubeGrid(g, rot, offA, offB, S.camZ, 5000, scroll);
    gridExpandShaded(g, tubeTex, shade, d.back);                   // 0x11cddc
    if (d.probe) d.probe('tube', d.back);
    // the sprites (0x1165a2): pictures of the ring placed along the tube's axis, from the far end to the near one
    const dir = rot[8] < 0 ? 1 : -1, spacing = idiv(TEXTURES, 6);
    let from = -6 * dir, to = 6 * dir, stepI = dir;
    if (TEXTURES + 1 > S.steps) { from = 0; to = 1; stepI = 1; }
    for (let i = from; i !== to; i += stepI) {
      const na = f32(-offA), nb = f32(-offB);
      const j = (toInt(trunc(S.camZ - S.along)) / 2 | 0) + i;
      let k = Math.imul(spacing, j) & (2 * TEXTURES - 1);
      if (k >= TEXTURES) k = 2 * TEXTURES - 1 - k;                // ping-pong through the ring
      const zf = f32((2 * j + S.along) - S.camZ);
      const X = (rot[1] * nb + rot[0] * na) + rot[2] * zf;
      const Y = (rot[3] * na + rot[4] * nb) + rot[5] * zf;
      const Z = (rot[7] * nb + rot[6] * na) + rot[8] * zf;
      const s = 1.52587890625e-05, Xs = f32(X * s), Ys = f32(Y * s), Zs = Z * s;
      const age = Math.round(((TEXTURES - k) & (TEXTURES - 1)) * pace);   // picture (current + k) & 63 is this many pictures old
      if (!(Zs > 0.1)) continue;
      const q = 156.25 / Zs, size = toInt(trunc(q * 0.8));
      const sx = toInt(trunc(q * Xs + 160)), sy = toInt(trunc(q * Ys + 100));
      let level = toInt(trunc(size * 1.2)); if (level > 32) level = 32;
      if (size <= 3) continue;
      const half = idiv(size, 2);
      scaledSprite(picture((S.current - age + RING) % RING), 128, shade, level, size, sx - half, sy - half, d.back);   // 0x11c5e3
    }
    lyricsDraw(d, words, d.work);                                   // 0x12a34c(work)
    lightBy(shade, d.work, d.back);                                 // 0x11c3f4
    yield d.back;
  } while (S.exit < 3);
  d.sceneTick = null;
  lyricsDone(d, words);                                             // 0x12a34c(0x48)
  // the blob: rotation about two axes (0x116417), breathing from two sines (0x113e78), projected 2000 away (0x11405c)
  function drawBlob(t, pic) {
    const A = f32(t * 0.00411522633744856), Bn = f32(t * 0.0014285714285714286);
    const sB = f32(Math.sin(Bn)), sA = f32(Math.sin(A)), cB = f32(Math.cos(Bn)), cA = f32(Math.cos(A));
    const m = [f32(cB * cA), sB, f32(-cB * sA), f32(-sB * cA), cB, f32(sB * sA), sA, 0, cA];   // 0x152e28
    blob.morph(f32(Math.sin(t * 0.003333333333333333)), f32(Math.sin(t * 0.01)));
    blob.project(m, 0, 0, 2000);
    pic.fill(0);                                                    // 0x132c30
    blob.drawInto128(pic, mem, envMap.byteOffset - mem.byteOffset); // 0x11438c
  }
}
