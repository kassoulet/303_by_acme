// Scene 4 (script 0x131368..0x131374, frames 1450-1590): the sepia photo (alex.raw) through a breathing box blur and film grain,
// the "statix code" credits cut into it, and the spiked metal blob of scene 3, environment-mapped with phong.raw.
// The script adds the flash callback 0x12e798 and calls 0x115734(eax = 0): the whole scene (set-up, frame loop, clean-up) is that
// one function; eax picks the photo, the credit records and the blob placement (0 here; scene 12 runs the same function).
// Per frame: the focus (0x19c468, a damped spring kicked at random by the timer callback) sets the blur width |focus/128| + 1
// (at most 61) and its gain table; box blur of the photo into the back buffer (0x11c91d), grain (0x11c789), then, once the song
// has moved 32 / 64 steps past the scene's pattern start, one / two credit pictures are carved in (4 jittered subtract passes)
// and lit (5 jittered saturating add passes); then the blob (morphed once at set-up, fully spiked) is rotated and drawn.
// The scene ends when the callback sees the song 128 steps past the pattern start.
import { f32, trunc, idiv, toInt } from '../core.js';
import { makeBlurTable, boxBlur } from '../fx/blur.js';
import { makeGrainNoise, addGrain } from '../fx/grain.js';
import { shuffleJitter, jitterBytes } from '../fx/jitter.js';
import { texturedTriangle } from '../fx/triangles.js';
import { loadMesh } from '../data/contours.js';
import { wipeoutState } from './wipeout.js';

const PICKS = new Int8Array([0, 0, 1, 1, -1, -1, 2, -2, 6, -4, 2, 1, 4, -1, -6, -2]);   // 0x152f10 (also in fx/jitter.js)

// 0x152f20: the credit pictures' records {x, y, column in credits.raw, width}, 32 rows each; 0x115734(n) uses n, n + 3
const CREDITS = [[8, 8, 265, 91], [8, 158, 356, 44], [8, 8, 400, 106], [40, 35, 0, 73], [120, 160, 73, 96], [210, 155, 169, 96]];
const PHOTOS = ['alex.raw', 'vic.raw', 'jo.raw'];   // 0x152f80 (pointers to the names; scene 4 uses entry 0, the 3D block entry 1)
// 0x152f8c: per variant {morph amount, morph base, x, y, z}
const PLACES = [[1, 1, 140, 100, 900], [-1, f32(0.6), -240, -90, 1300], [f32(0.2), f32(1.1), -150, 180, 1100]];

// The globals of 0x115734 that outlive the scene's set-up (the clock 0x19c474 is inherited from scene 3's 0x1181c4)
export function photoState(d) {
  return d.photo ??= {
    focus: 0, focusVel: 0, countdown: 0,   // 0x19c468, 0x19c464, 0x19c46c
    phase: 0,                              // 0x19c470 (float32, +0.00125 per tick, unused by the drawing)
    stage: 0,                              // 0x19c480: 0..3, how far the song is past the pattern start
  };
}

// ---------- the blob: a copy of scene 3's Blob (web/js/scenes/contours.js, not exported there), environment-mapped path only
class Blob {
  constructor(d) {
    const m = d.mesh ??= loadMesh(d.pak), n = m.points;
    this.m = m;
    this.pos = new Float32Array(n * 3); this.nrm = new Float32Array(n * 3);
    this.sx = new Int32Array(n); this.sy = new Int32Array(n); this.bucket = new Int32Array(n);
    this.u = new Int32Array(n); this.v = new Int32Array(n);
    this.next = new Int32Array(m.triangles); this.heads = new Int32Array(100).fill(-1);
    this.tri = [{ x: 0, y: 0, u: 0, v: 0 }, { x: 0, y: 0, u: 0, v: 0 }, { x: 0, y: 0, u: 0, v: 0 }];
  }
  // 0x113e78(amount, b): radius base + (r - base) * amount (base = b * 50 + 120), then the normalised sum of the face normals
  morph(amount, b) {
    const { dir, radius, faces, points, triangles } = this.m, P = this.pos, N = this.nrm;
    const base = f32(b * 50 + 120);
    for (let i = 0; i < points; i++) {
      const s = base + (radius[i] - base) * amount;
      P[3 * i] = dir[3 * i] * s; P[3 * i + 1] = dir[3 * i + 1] * s; P[3 * i + 2] = dir[3 * i + 2] * s;
      N[3 * i] = N[3 * i + 1] = N[3 * i + 2] = 0;
    }
    for (let f = 0; f < triangles; f++) {
      const a = 3 * faces[3 * f], o = 3 * faces[3 * f + 1], c = 3 * faces[3 * f + 2];
      const e1x = P[a] - P[o], e1y = P[a + 1] - P[o + 1], e1z = P[a + 2] - P[o + 2];
      const e2x = P[c] - P[o], e2y = P[c + 1] - P[o + 1], e2z = P[c + 2] - P[o + 2];
      const nx = e2y * e1z - e1y * f32(e2z), ny = e2z * e1x - e1z * f32(e2x), nz = e2x * e1y - e1x * f32(e2y);
      for (const p of [a, o, c]) { N[p] = f32(N[p] + nx); N[p + 1] = f32(N[p + 1] + ny); N[p + 2] = f32(N[p + 2] + nz); }
    }
    for (let i = 0; i < 3 * points; i += 3) {
      const inv = 1 / Math.sqrt(Math.abs((N[i] * N[i] + N[i + 1] * N[i + 1]) + N[i + 2] * N[i + 2]));
      N[i] = N[i] * inv; N[i + 1] = N[i + 1] * inv; N[i + 2] = N[i + 2] * inv;
    }
  }
  // 0x11405c: rotate, translate, project with 600 / (z + tz); u, v = rotated normal * 120 + 128; depth buckets
  project(m, tx, ty, tz) {
    const P = this.pos, N = this.nrm, n = this.m.points;
    for (let i = 0; i < n; i++) {
      const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], nx = N[3 * i], ny = N[3 * i + 1], nz = N[3 * i + 2];
      const nu = f32((nx * m[0] + ny * m[1]) + nz * m[2]), nv = f32((nx * m[3] + ny * m[4]) + nz * m[5]);
      const X = f32(((x * m[0] + y * m[1]) + z * m[2]) + tx), Y = f32(((x * m[3] + y * m[4]) + z * m[5]) + ty);
      const Z = f32((x * m[6] + y * m[7]) + z * m[8]);
      this.u[i] = toInt(trunc(nu * 120 + 128)) & 0xffff;
      this.v[i] = toInt(trunc(nv * 120 + 128)) & 0xffff;
      const b = toInt(trunc(Z * 0.5 + 66)); this.bucket[i] = b < 0 ? 0 : b >= 0x85 ? 0x84 : b;
      const q = 600 / (Z + tz);
      this.sx[i] = toInt(trunc(q * X)); this.sy[i] = toInt(trunc(f32(q) * Y));
    }
    const { faces, triangles } = this.m;
    for (let f = 0; f < triangles; f++) {
      const k = (this.bucket[faces[3 * f]] + this.bucket[faces[3 * f + 1]] + this.bucket[faces[3 * f + 2]]) >> 2;
      this.next[f] = this.heads[k]; this.heads[k] = f;
    }
  }
  // 0x114290: the buckets in order, each list from its last-inserted triangle, environment-mapped; buckets emptied as drawn
  draw(dst, mem, texBase) {
    const { faces } = this.m, t = this.tri;
    for (let k = 0; k < 100; k++) {
      for (let f = this.heads[k]; f >= 0; f = this.next[f]) {
        for (let j = 0; j < 3; j++) {
          const p = faces[3 * f + j], v = t[j];
          v.x = this.sx[p] + 160; v.y = this.sy[p] + 100; v.u = this.u[p]; v.v = this.v[p];
        }
        texturedTriangle(t, dst, mem, texBase);
      }
      this.heads[k] = -1;
    }
  }
}

// ---------- the credit pictures (0x115b39..0x115e49): 32 rows of `width` bytes from credits.raw (512 wide, values 0..31),
// with jx, jy two jitter bytes. The carving (the shadow) is 3 pixels right and down of the lit copy (0x16016b = back + 3 * 320 + 3)
function carve(dst, credits, rec, jx, jy) {   // dst = max(dst - src, 0) as a signed byte test, at (x + 3 + jx, y + 3 + jy)
  const [x, y, col, w] = rec;
  for (let r = 0; r < 32; r++) {
    const o = 963 + x + jx + (y + jy + r) * 320, s = col + r * 512;
    for (let c = 0; c < w; c++) { const v = (dst[o + c] - credits[s + c]) & 0xff; dst[o + c] = v & 0x80 ? 0 : v; }
  }
}
function light(dst, credits, rec, jx, jy) {   // dst = min((dst + src) & 255, 127), at (x + jx, y + jy): no shadow offset
  const [x, y, col, w] = rec;
  for (let r = 0; r < 32; r++) {
    const o = x + jx + (y + jy + r) * 320, s = col + r * 512;
    for (let c = 0; c < w; c++) { const v = (dst[o + c] + credits[s + c]) & 0xff; dst[o + c] = v > 0x7f ? 0x7f : v; }
  }
}

// 0x1154d4, the scene's timer callback (0x15d698)
function photoTick(d, st) {
  const sum = st.focus + st.focusVel;
  st.focusVel -= idiv(sum, 300);
  st.focus = idiv(Math.imul(sum, 252), 256);                 // *63*4 then sar 8 rounded toward zero (the sbb trick)
  if (st.countdown) st.countdown--;
  if ((d.rand.next() & 0xff) < 5) st.focusVel += (d.rand.next() & 0x3f) + 150;   // a kick: the photo goes out of focus
  st.phase = f32(st.phase + 0.00125);
  d.blobClock += 4;
  if (!(d.frameTicks & 7)) shuffleJitter(d);
  const base = d.b840, pos = d.pos;
  if (base + 0x20 < pos) st.stage = 1;
  if (base + 0x40 < pos) st.stage = 2;
  if (base + 0x80 < pos) st.stage = 3;
  if (base + 0x78 < pos && !(pos & 1)) { d.vga.speed = 0x708; d.vga.level = 0x8000; }   // flashes to white near the end
}

// variant 0 = scene 4 (the script adds the flash callback 0x12e798 right before the call: done here), 1 = the 3D block's photo
// of vic (frames 2932..3076, called from 0x12f8b2 with every callback removed: no flash)
export function* photo(d, variant = 0) {
  const v = d.vga, ws = wipeoutState(d), st = photoState(d);
  jitterBytes(d);
  if (variant === 0) d.addCallback(() => {                                              // 0x12e798 (as in scenes 2 and 3): on new song steps
    const pos = d.pos;
    if (ws.flashPos === pos) return;
    ws.flashPos = pos;
    if ((pos & 3) === 0 && (d.rand.next() & 0xf) < 7) v.scale = f32(1.2);
    if ((pos & 3) === 0 && (d.rand.next() & 0xf) < 2) v.scale = f32(0.9);
    if ((pos & 0xff) > 0xef) { v.level = 0x8000; v.speed = 1000; v.invert = 1; }
    else v.invert = 0;
  });
  // ---- set-up (0x115734..0x1159d5)
  const photoBuf = d.allocLow(), noise = d.allocLow(), envMap = d.allocLow(), credits = d.allocLow();
  credits.set(d.pak.open('credits.raw').read(0x4000));
  for (let i = 0; i < 0x4000; i++) credits[i] >>= 3;
  let f = d.pak.open('phong.raw');
  v.pal.set(f.read(768)); envMap.set(f.read(0x10000));             // [0x15b674] = the environment map
  makeGrainNoise(noise, d.rand, PICKS);
  f = d.pak.open(PHOTOS[variant]);
  const pal = f.read(768);
  for (let i = 0; i < 128; i++) for (let c = 0; c < 3; c++) v.pal[3 * i + c] = pal[6 * i + c];   // every other colour -> 0..127
  photoBuf.set(f.read(64000), 320);                                // one blank row above (the blur reads before the first pixel)
  for (let i = 320; i < 64320; i++) photoBuf[i] >>= 1;
  st.stage = 0;
  v.target = 0x4000; v.level = 0x8000; v.speed = 300;
  v.paint(0x8000);                                                 // 0x11019c
  const [amount, base, tx, ty, tz] = PLACES[variant];
  const blob = new Blob(d);
  blob.morph(amount, base);
  st.focusVel = 5; st.focus = 4000; st.countdown = 200;
  const blurTable = new Uint8Array(0x4000);                        // malloc'd by 0x1186e8
  st.stage = 0; d.frameTicks = 0;
  d.sceneTick = () => photoTick(d, st);
  d.b840 = (d.pos + 0x20) & ~0x3f;
  const mem = d.heap.mem, J = d.jitter;
  // ---- frame loop
  do {
    if (d.skip) { d.rand.skip(4); yield d.back; continue; }                // not drawn: only the grain's random numbers
    // blur width from the focus, gain table so that a full window maps to about 0.8 of the input
    let w = idiv(st.focus, 128); if (w < 0) w = -w; if (w > 60) w = 60;
    const step = toInt(trunc(idiv(0xffff - (w + 1) * 0x44c, w + 1) * 0.8));
    makeBlurTable(blurTable, step, 0x4000);
    boxBlur(photoBuf, 320, 320, d.back, 0, w + 1, 320, 200, blurTable);   // 0x11c91d
    addGrain(noise, d.back, d.rand);                                       // 0x11c789
    if (d.probe) d.probe('grain', d.back);
    for (let i = 0; (st.stage % 3) * 3 > variant + 3 * i; i++) {
      const rec = CREDITS[variant + 3 * i];
      for (let j = 16 * i; j < 16 * i + 8; j += 2) carve(d.back, credits, rec, J[j], J[j + 1]);
      for (let j = 16 * i + 8; j < 16 * i + 16; j += 2) light(d.back, credits, rec, J[j], J[j + 1]);
      light(d.back, credits, rec, J[16 * i + 8], J[16 * i + 9]);
    }
    if (d.probe) d.probe('over', d.back);
    // 0x115e4b: rotation about two axes from the clock
    const t = d.blobClock, x = t * 0.0014285714285714286, y = t * 0.00411522633744856;
    const sx = Math.sin(x), sy = Math.sin(y), cx = Math.cos(x), cy = Math.cos(y);
    const fsx = f32(sx), fsy = f32(sy), fcx = f32(cx), fcy = f32(cy);
    const m = [f32(cx * fcy), fsx, f32(-fcx * fsy), f32(-fsx * fcy), fcx, f32(sx * fsy), fsy, 0, fcy];   // 0x152e28
    blob.project(m, tx, ty, tz);
    blob.draw(d.back, mem, envMap.byteOffset - mem.byteOffset);
    yield d.back;
  } while (st.stage < 3);
  // ---- clean-up: rotate the colours of entries 128..255 (r, g, b) -> (g, b, r), drop the callback, free the buffers
  for (let i = 0x180; i < 0x300; i += 3) { const r = v.pal[i]; v.pal[i] = v.pal[i + 1]; v.pal[i + 1] = v.pal[i + 2]; v.pal[i + 2] = r; }
  d.sceneTick = null;
  d.free(photoBuf); d.free(noise); d.free(envMap); d.free(credits);
}
