// The spiked blob (spikey.dat, 899 points, 1794 triangles) as scenes 3, 4 and 7 move it: a copy of scene 3's Blob
// (scenes/contours.js, not exported there) with the drawing of scene 7 (0x11438c: into a 128 x 128 texture with 0x1221cc).
//   const blob = new SpikeBlob(d);
//   blob.morph(amount, b);              // 0x113e78
//   blob.project(m, tx, ty, tz);        // 0x11405c (m = 9 float32, 0x152e28; t = 0x152e1c..0x152e24)
//   blob.drawInto128(dst, mem, texBase) // 0x11438c: environment-mapped, centred on (64, 64), buckets emptied as drawn
import { f32, trunc, toInt } from '../core.js';
import { loadMesh } from '../data/contours.js';
import { texturedTriangle128 } from './texTriangles.js';

export class SpikeBlob {
  constructor(d) {
    const m = d.mesh ??= loadMesh(d.pak), n = m.points;
    this.m = m;
    this.pos = new Float32Array(n * 3); this.nrm = new Float32Array(n * 3);
    this.sx = new Int32Array(n); this.sy = new Int32Array(n); this.bucket = new Int32Array(n);
    this.u = new Int32Array(n); this.v = new Int32Array(n);
    this.next = new Int32Array(m.triangles); this.heads = new Int32Array(100).fill(-1);   // 0x19c498: 100 depth buckets
    this.tri = [{ x: 0, y: 0, u: 0, v: 0 }, { x: 0, y: 0, u: 0, v: 0 }, { x: 0, y: 0, u: 0, v: 0 }];   // 0x152e58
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
  // 0x11438c: the buckets in order, each list from its last-inserted triangle, vertices at (sx + 64, sy + 64) with the
  // environment-map u, v, drawn with 0x1221cc into the 128 x 128 dst; each bucket is emptied once drawn
  drawInto128(dst, mem, texBase) {
    const { faces } = this.m, t = this.tri;
    for (let k = 0; k < 100; k++) {
      for (let f = this.heads[k]; f >= 0; f = this.next[f]) {
        for (let j = 0; j < 3; j++) {
          const p = faces[3 * f + j], v = t[j];
          v.x = this.sx[p] + 64; v.y = this.sy[p] + 64; v.u = this.u[p]; v.v = this.v[p];
        }
        texturedTriangle128(t, dst, mem, texBase);
      }
      this.heads[k] = -1;
    }
  }
}
