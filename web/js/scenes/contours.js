// Scene 3 (script 0x131142..0x131324, frames 1303-1449): the spiked blob ("zebra contours"), the sung words, a negative inset.
// Every frame (0x1182e4 with the back buffer): the tunnel of scene 1 (same grid code, 4x the texture scale) over one of the two
// pictures of blobby.raw; the blob (spikey.dat, 899 points, 1794 triangles) breathes between a sphere and its spikes, is lit by
// recomputed normals, rotated, projected, bucket-sorted on depth and drawn with the affine triangle filler 0x11ee85, either with
// black and white stripes indexed by depth (the "contours") or environment-mapped with the first picture (u, v = rotated normal).
// Then the inset (0x129d1c) puts a third-size negative of the frame at the top right, the words (0x12a34c) are drawn into the
// work screen, which keeps their trails, and that lights the back buffer through the shading table (0x11c3f4).
// A timer callback (0x1181c4) advances the clock, redraws the jitter bytes every 4 song steps, and every 16 steps, one time in
// four, flashes, switches texture/drawing mode and picks a new breathing phase.
import { SIN, f32, trunc, idiv, toInt } from '../core.js';
import { gridExpand } from '../fx/grid.js';
import { nearestColour } from '../fx/palette.js';
import { Inset } from '../fx/inset.js';
import { lyricsInit, lyricsDraw, lyricsDone, lyricsState } from '../fx/lyrics.js';
import { shuffleJitter } from '../fx/jitter.js';
import { texturedTriangle } from '../fx/triangles.js';
import { loadMesh } from '../data/contours.js';
import { rotation, tunnelGrid } from './tunnel.js';
import { wipeoutState } from './wipeout.js';

// The scene's globals, with the program's initial values (only this scene uses them)
export function contoursState(d) {
  return d.contours ??= {
    lastPos: -1,         // 0x152dc0: last song position seen by 0x1181c4
    mode: 0,             // 0x19d305: bit 0 = which picture under the tunnel, bit 1 = environment map instead of stripes
    phaseX: 0, phaseY: 0, phaseZ: 1000,   // 0x153058, 0x15305c, 0x153060 (float32): phases of the three breathing sines
  };
}

// ---------- the blob
class Blob {
  constructor(d) {
    const m = d.mesh ??= loadMesh(d.pak), n = m.points;
    this.m = m;
    this.pos = new Float32Array(n * 3);      // +0x10: morphed position
    this.nrm = new Float32Array(n * 3);      // +0x1c: normal (sum of face normals, then normalised)
    this.depth = new Float32Array(n);        // +0x28: rotated z
    this.sx = new Int32Array(n); this.sy = new Int32Array(n);   // +0x2c, +0x30: projected, relative to the screen centre
    this.bucket = new Int32Array(n);         // +0x34: depth bucket 0..132
    this.u = new Int32Array(n); this.v = new Int32Array(n);     // +0x38, +0x3a: environment-map texel (words)
    this.next = new Int32Array(m.triangles); // +0xc of a triangle: next one in its bucket
    this.heads = new Int32Array(100).fill(-1);                  // 0x19c498: 100 buckets (sum of three buckets >> 2)
    this.tri = [{ x: 0, y: 0, u: 0, v: 0 }, { x: 0, y: 0, u: 0, v: 0 }, { x: 0, y: 0, u: 0, v: 0 }];   // 0x152e58
  }
  // 0x113e78(amount, 1.0): every point at radius base + (r - base) * amount along its direction (base = 1.0 * 50 + 120), then
  // normals: the sum of the (unnormalised) normals of the faces around each point, normalised. The face normal is the cross
  // product of e1 = P0 - P1 and e2 = P2 - P1 with x87 operand order (one factor of each product went through a float32 store).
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
  // 0x11405c: rotate (m, 9 float32), translate (t), project with 600 / (z + tz); u, v = rotated normal * 120 + 128; bucket on depth
  project(m, tx, ty, tz) {
    const P = this.pos, N = this.nrm, n = this.m.points;
    for (let i = 0; i < n; i++) {
      const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2], nx = N[3 * i], ny = N[3 * i + 1], nz = N[3 * i + 2];
      const nu = f32((nx * m[0] + ny * m[1]) + nz * m[2]), nv = f32((nx * m[3] + ny * m[4]) + nz * m[5]);
      const X = f32(((x * m[0] + y * m[1]) + z * m[2]) + tx), Y = f32(((x * m[3] + y * m[4]) + z * m[5]) + ty);
      const Z = f32((x * m[6] + y * m[7]) + z * m[8]);
      this.u[i] = toInt(trunc(nu * 120 + 128)) & 0xffff;
      this.v[i] = toInt(trunc(nv * 120 + 128)) & 0xffff;
      let b = toInt(trunc(Z * 0.5 + 66)); this.bucket[i] = b < 0 ? 0 : b >= 0x85 ? 0x84 : b;
      this.depth[i] = Z;
      const q = 600 / (Z + tz);
      this.sx[i] = toInt(trunc(q * X)); this.sy[i] = toInt(trunc(f32(q) * Y));
    }
    const { faces, triangles } = this.m;
    for (let f = 0; f < triangles; f++) {
      const k = (this.bucket[faces[3 * f]] + this.bucket[faces[3 * f + 1]] + this.bucket[faces[3 * f + 2]]) >> 2;
      this.next[f] = this.heads[k]; this.heads[k] = f;
    }
  }
  // 0x1180b8 (stripes: u = depth, v = 64, texture = the stripe picture) / 0x114290 (environment map): buckets from near... the low
  // bucket numbers first, each list from its last-inserted triangle; the buckets are emptied as they are drawn
  draw(dst, mem, texBase, envMap) {
    const { faces } = this.m, t = this.tri;
    for (let k = 0; k < 100; k++) {
      for (let f = this.heads[k]; f >= 0; f = this.next[f]) {
        for (let j = 0; j < 3; j++) {
          const p = faces[3 * f + j], v = t[j];
          v.x = this.sx[p] + 160; v.y = this.sy[p] + 100;
          if (envMap) { v.u = this.u[p]; v.v = this.v[p]; } else { v.u = toInt(trunc(this.depth[p])) & 0xffff; v.v = 0x40; }
        }
        texturedTriangle(t, dst, mem, texBase);
      }
      this.heads[k] = -1;
    }
  }
}

// ---------- 0x1182e4: set-up (0x17), draw, clean-up (0x48)
function blobInit(d, st) {
  const S = {}; d.blobClock = 0;                                               // 0x19c474: the scene clock (+3 per tick)
  S.pic1 = d.allocLow(); S.stripes = d.allocLow(); S.pic2 = d.allocLow();   // [0x197e3c], [0x197e40], [0x197e44]
  const f = d.pak.open('blobby.raw');
  d.vga.pal.set(f.read(768)); S.pic1.set(f.read(65536)); S.pic2.set(f.read(65536));
  // the stripe picture: every row the same, grey level clamp(sin(i * pi / 16) * 1500 - 1000) as the nearest palette entry
  for (let i = 0; i < 256; i++) {
    let g = toInt(trunc(Math.sin(i * 3.14159265493 * 0.0625) * 1500 + -1000));
    g = g < 0 ? 0 : g > 63 ? 63 : g;
    S.stripes[i] = nearestColour(d.vga.pal, g << 5, g << 5, g << 5);
  }
  for (let r = 1; r < 256; r++) S.stripes.copyWithin(r * 256, 0, 256);
  S.blob = new Blob(d);
  S.tick = () => blobTick(d, st, S);
  d.addCallback(S.tick);
  d.vga.invert = 1;
  return S;
}

function blobDone(d, S) {
  d.removeCallback(S.tick);
  d.free(S.pic1); d.free(S.stripes); d.free(S.pic2);
  d.vga.invert = 0;
}

function blobDraw(d, st, S, dst) {
  const t = d.blobClock;
  // the tunnel (as scene 1, with the texture scale 4.0)
  const rot = rotation(idiv(t, 2), idiv(t, 7));
  const scroll = 15 * t + (SIN[(idiv(t, 3) + 0x53e) & 1023] >> 2);
  const zoom = (SIN[(idiv(t, 2) + 0x156) & 1023] >> 5) + 0xd48;
  tunnelGrid(d.grid, rot, zoom, scroll, 4);
  gridExpand(d.grid, st.mode & 1 ? S.pic1 : S.pic2, dst);
  if (d.probe) d.probe('tunnel', dst);
  // 0x118522: breathing amount and position from four sines
  const amount = f32(Math.sin(t * 0.0014285714285714286));
  const ty = f32(Math.sin(st.phaseY + t * 0.001845018450184502) * 100);
  const tz = f32(Math.sin(st.phaseZ + t * 0.004484304932735427) * 600 + 1200);
  const tx = f32(Math.sin(t * 0.003333333333333333 + st.phaseX) * 100);
  S.blob.morph(amount, 1);
  // 0x1185ba: rotation about two axes
  const a = f32(Math.sin(t * 0.0014285714285714286)), b = f32(Math.sin(t * 0.00411522633744856));
  const c = f32(Math.cos(t * 0.0014285714285714286)), e = f32(Math.cos(t * 0.00411522633744856));
  const m = [f32(c * e), a, f32(-c * b), f32(-a * e), c, f32(a * b), b, 0, e];   // 0x152e28
  S.blob.project(m, tx, ty, tz);
  const mem = d.heap.mem;
  if (st.mode & 2) S.blob.draw(dst, mem, S.pic1.byteOffset - mem.byteOffset, true);
  else S.blob.draw(dst, mem, S.stripes.byteOffset - mem.byteOffset, false);
}

// 0x1181c4, timer callback
function blobTick(d, st, S) {
  d.blobClock += 3;
  if (st.lastPos === d.pos) return;
  st.lastPos = d.pos;
  if (!(st.lastPos & 3)) shuffleJitter(d);
  if (st.lastPos & 0xf) return;
  if (d.rand.next() & 3) return;
  const v = d.vga;
  v.level = 0x8000; v.target = 0x4000; v.speed = 400;
  st.mode = (st.mode + 3) & 3;
  st.phaseX = f32(d.rand.next() % 400 - 200);
  st.phaseY = f32(d.rand.next() % 400 - 200);
  st.phaseZ = f32(d.rand.next() % 500 + 500);
}

// 0x11c3f4: dst = shade[(32 + src / 8) * 256 + dst] (rows 32..63 of the shading table brighten toward white)
function lightBy(shade, src, dst) {
  for (let i = 0; i < 64000; i++) dst[i] = shade[((src[i] >> 3) + 32) * 256 + dst[i]];
}

export function* contours(d) {
  const v = d.vga, st = contoursState(d), ws = wipeoutState(d);
  // 0x131142: palette at full white, fading in
  v.speed = 0; v.level = 0x8000; v.scale = 1;
  v.white();
  d.vram.fill(0);
  v.target = 0x4000;
  d.addCallback(() => {                                              // 0x12e798 (as in scene 2): on new song steps
    const pos = d.pos;
    if (ws.flashPos === pos) return;
    ws.flashPos = pos;
    if ((pos & 3) === 0 && (d.rand.next() & 0xf) < 7) v.scale = f32(1.2);
    if ((pos & 3) === 0 && (d.rand.next() & 0xf) < 2) v.scale = f32(0.9);
    if ((pos & 0xff) > 0xef) { v.level = 0x8000; v.speed = 1000; v.invert = 1; }
    else v.invert = 0;
  });
  d.heap.slot(0).set(d.pak.open('blobby.fad').read(0x4000));        // 0x1106a8: shading table
  const words = lyricsInit(d, d.lyrics || (d.lyrics = lyricsState()));   // 0x12a34c(0x17)
  const blob = blobInit(d, st);                                     // 0x1182e4(0x17)
  const inset = new Inset(d, 0x17, 1);                              // 0x129d1c(0x17, edx = 1): grows, negative colours
  v.speed = 1000;
  do {
    if (d.skip) { lyricsDraw(d, words, d.work); yield d.back; continue; }
    blobDraw(d, st, blob, d.back);                                  // 0x1182e4(back)
    if (d.probe) d.probe('blob', d.back, blob);
    inset.draw(d.back, d.back, 0x160ae9 - 0x15fda8);                // 0x129d1c(back, row 10, column 193)
    lyricsDraw(d, words, d.work);                                   // 0x12a34c(work)
    lightBy(d.heap.slot(0), d.work, d.back);                        // 0x11c3f4(work, back)
    yield d.back;
  } while (d.pos < 0x540);
  blobDone(d, blob);                                                // 0x1182e4(0x48)
  lyricsDone(d, words);                                             // 0x12a34c(0x48)
  inset.done(d);                                                    // 0x129d1c(0x48)
}
