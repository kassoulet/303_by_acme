// The 3D object engine of scene "heaven"'s sub-scene 3 (0x122be0..0x123540, object set-up 0x12338c, per frame 0x123540(buffer)):
// a mesh (faceo.dat) rotated by a matrix built from two angles, pushed away from the camera, projected, given per-vertex normals
// (sum of the face cross products, normalised) lit by one directional light, depth-sorted into 100 buckets and drawn back to front.
// Each triangle carries two texture coordinates per vertex: an environment ("phong") one from the normal's x/y, and a planar one
// from the rotated (pre-camera) x/y, into one of two 256 x 200 halves of the warped screen (left half for faces whose first vertex
// has x < 0, right half otherwise).
//
// STATUS (2026-12-11): bit-exact through heaven.js sub-scene 3 (frames 2130..2293, 164/164 frames, scenetest). Also checked on its
// own: the triangle structs 0x123170 hands to the filler (screen x/y, environment u/v, planar u/v, texture half, draw order) are
// identical to the oracle's on frames 2130..2260 (1422 triangles per frame). Not exercised: the early `return false` of transform().
import { f32, trunc, toInt } from '../core.js';

// vertex record, 56 bytes (0x38) in the original, kept as 14 dwords here (float or int per field):
export const V = {
  X: 0, Y: 1, Z: 2,          // object space (faceo.dat)
  CX: 3, CY: 4, DEPTH: 5,    // camera space x, y and depth (+0xc, +0x10, +0x14)
  SX: 6, SY: 7,              // screen x, y (+0x18, +0x1c)
  TY: 8, TX: 9,              // trunc of the rotated y, x before the camera (+0x20, +0x24): the planar texture coordinates
  NX: 11, NY: 12, NZ: 13,    // normal accumulator, then the unit normal (+0x2c..+0x34)
  LIGHT: 10,                 // (+0x28) the light intensity, int (written by 0x122e14, not read by this scene's drawing)
};
const REC = 14;
const NBUCKETS = 100;
const i32of = f => new Int32Array(new Float32Array([f]).buffer)[0];
const f32FromBits = b => new Float32Array(new Int32Array([b]).buffer)[0];

export class Mesh {
  // 0x12338c: faceo.dat = vertex count, face count, count * 3 floats, then per face three vertex indices
  constructor(file, texLeft, texRight) {
    const rd32 = () => { const b = file.read(4); return b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24; };
    this.nv = rd32(); this.nf = rd32();
    this.buf = new ArrayBuffer(this.nv * REC * 4);                    // 0x1a12cc (malloc nv * 56)
    this.f = new Float32Array(this.buf); this.i = new Int32Array(this.buf);
    for (let n = 0; n < this.nv; n++) this.i.set(new Int32Array(file.read(12).slice().buffer), n * REC);
    this.fa = new Int32Array(this.nf); this.fb = new Int32Array(this.nf); this.fc = new Int32Array(this.nf);
    this.ftex = new Array(this.nf); this.fnext = new Int32Array(this.nf);   // 0x1a12d0 (malloc nf * 32): +0x18 texture, +0x1c next
    for (let n = 0; n < this.nf; n++) {
      this.fa[n] = rd32(); this.fb[n] = rd32(); this.fc[n] = rd32();
      // 0x1234cc: 0 > x of the LAST vertex read (the third index is what is left in the read buffer) -> left half ([0x1a12fc]), else right half ([0x1a1300])
      this.ftex[n] = 0 > this.f[this.fc[n] * REC + V.X] ? texLeft : texRight;
    }
    this.texRight = texRight;
    this.buckets = new Int32Array(NBUCKETS).fill(-1);                // 0x1a1308, face lists by depth (-1 = empty)
    this.rot = new Float32Array(9);                                  // 0x1a12d4
    this.cam = rotation(0, 0);                                       // 0x1a0120: 0x114760(0, 0)
    this.camPos = [0, 0, f32(-290)];                                 // 0x1a018c..0x1a0194
    this.dist = f32(1000);                                           // 0x1a12f8
  }

  // 0x122be0: transform and project every vertex; returns false (and stops) when one lands outside x in [-320, 640]
  transform() {
    const f = this.f, ip = this.i, m = this.rot, c = this.cam, P = this.camPos;
    for (let n = 0, o = 0; n < this.nv; n++, o += REC) {
      let tx, ty, tz;
      if (f[o + V.Z] < -1) {
        const x = f[o + V.X], y = f[o + V.Y], z = f[o + V.Z];
        tx = f32(y * m[1] + x * m[0] + z * m[2]);
        ty = f32(y * m[4] + x * m[3] + z * m[5]);
        tz = f32(y * m[7] + x * m[6] + z * m[8] + this.dist);
        if (!(0 >= tz)) tz = 0;                                      // 0x122cc0: never in front of z = 0
      } else { tx = f[o + V.X]; ty = f[o + V.Y]; tz = 0; }           // 0x122c2c: z >= -1 is left as it is, flat on z = 0
      // 0x122ccf: relative to the camera; depth keeps the doubles, x/y are stored as float32 first
      const X = tx - P[0], Y = ty - P[1], Z = tz - P[2];
      const xs = f32(X), ys = f32(Y), zs = f32(Z);
      const depth = f32(X * c[6] + Y * c[7] + Z * c[8]);
      f[o + V.DEPTH] = depth;
      ip[o + V.TY] = toInt(trunc(ty)); ip[o + V.TX] = toInt(trunc(tx));
      if (i32of(depth) > 0x42200000) {                               // depth > 40.0 (as a signed dword compare)
        const inv = f32(300 / depth);
        const cx = f32(ys * c[1] + xs * c[0] + zs * c[2]);
        const cy = f32(xs * c[3] + ys * c[4] + zs * c[5]);
        f[o + V.CX] = cx; f[o + V.CY] = cy;
        const sx = toInt(trunc(cx * inv + 160));
        ip[o + V.SX] = sx;
        if (sx > 640 || sx < -320) return false;
        ip[o + V.SY] = toInt(trunc(cy * inv + 100));
      }
      ip[o + V.NX] = 0; ip[o + V.NY] = 0; ip[o + V.NZ] = 0;
    }
    return true;
  }

  // 0x122e14: normalise the light (in place, persistent), accumulate the face normals into the vertices, sort the faces whose three
  // vertices are beyond depth 40 into the buckets, then normalise the vertex normals and light them (light = trunc(max(dot, 0)^4 ... * 30 + 128), see below)
  shade(light) {
    const f = this.f, ip = this.i;
    let len = Math.sqrt(light[1] * light[1] + light[0] * light[0] + light[2] * light[2]);
    const lenf = len < 1e-05 ? f32FromBits(0x3727c5ac) : f32(len);      // (0x3727c5ac = 1e-05f)
    const il = f32(1 / lenf);
    light[0] = f32(light[0] * il); light[1] = f32(light[1] * il); light[2] = f32(light[2] * il);
    for (let n = 0; n < this.nf; n++) {
      const a = this.fa[n] * REC, b = this.fb[n] * REC, c = this.fc[n] * REC;
      const p = f[a + V.CY] - f[b + V.CY], q = f32(f[c + V.DEPTH] - f[b + V.DEPTH]);
      const r = f[c + V.CX] - f[b + V.CX], s = f[a + V.DEPTH] - f[b + V.DEPTH];
      const t = f[a + V.CX] - f[b + V.CX], w = f[c + V.CY] - f[b + V.CY];
      const N0 = p * q - s * w, N1 = s * r - t * q, N2 = t * w - r * f32(p);
      for (const v of [a, b, c]) {
        f[v + V.NX] = f32(f[v + V.NX] + N0); f[v + V.NY] = f32(f[v + V.NY] + N1); f[v + V.NZ] = f32(f[v + V.NZ] + N2);
      }
      if (ip[a + V.DEPTH] > 0x42200000 && ip[b + V.DEPTH] > 0x42200000 && ip[c + V.DEPTH] > 0x42200000) {
        let k = toInt(trunc((f[a + V.DEPTH] + f[b + V.DEPTH] + f[c + V.DEPTH] + -120) * f32(1 / 12)));
        if (k < 0) k = 0; if (k >= NBUCKETS) k = NBUCKETS - 1;
        this.fnext[n] = this.buckets[k]; this.buckets[k] = n;
      }
    }
    for (let n = 0, o = 0; n < this.nv; n++, o += REC) {
      const nx = f[o + V.NX], ny = f[o + V.NY], nz = f[o + V.NZ];
      const l = Math.sqrt(Math.abs(nx * nx + ny * ny + nz * nz));
      const lf = l < 0.001 ? f32FromBits(0x3a83126f) : f32(l);             // (0x3a83126f = 0.001f)
      const inv = f32(1 / lf);
      const ux = nx * inv, uy = ny * inv, uz = nz * inv;
      f[o + V.NY] = f32(uy); f[o + V.NX] = f32(ux); f[o + V.NZ] = f32(uz);
      let d = f32(uy * light[1] + ux * light[0] + uz * light[2]);
      if (!(0 >= d)) d = f32(d * d * d * d);
      ip[o + V.LIGHT] = toInt(trunc(d * 30 + 128));
    }
  }

  // 0x123170: buckets 99 down to 0 (far to near), each list emptied as it is drawn; fill(tri, dst, texRight) draws one triangle
  draw(dst, fill) {
    const f = this.f, ip = this.i;
    for (let k = NBUCKETS - 1; k >= 0; k--) {
      for (let n = this.buckets[k]; n >= 0; n = this.fnext[n]) {
        const tex = this.ftex[n], off = tex === this.texRight ? 0x60 : 0xa0;
        const tri = [this.fa[n], this.fb[n], this.fc[n]].map(v => {
          const o = v * REC;
          return { x: ip[o + V.SX], y: ip[o + V.SY],
                   // environment coordinates from the unit normal: 120 * n + 128 (words)
                   eu: toInt(trunc(f[o + V.NX] * 120 + 128)) & 0xffff, ev: toInt(trunc(f[o + V.NY] * 120 + 128)) & 0xffff,
                   // planar coordinates into the chosen half of the warped screen
                   u: (ip[o + V.TX] + off) & 0xffff, v: (ip[o + V.TY] + 100) & 0xffff };
        });
        fill(tri, dst, tex);
      }
      this.buckets[k] = -1;
    }
  }
}

// 0x114760(a, b): the rotation matrix used by the engine (float32 products of float32 sines/cosines)
export function rotation(a, b) {
  const sA = f32(Math.sin(a)), cA = f32(Math.cos(a)), sB = f32(Math.sin(b)), cB = f32(Math.cos(b));
  return new Float32Array([cA * cB, sA, -cA * sB, -sA * cB, cA, sA * sB, sB, 0, cB]);
}

// 0x11c3c4: the two 256 x 200 textures of the planar mapping, the left and right 256 columns of a 320 x 200 screen
export function splitHalves(src, left, right) {
  for (let y = 0; y < 200; y++) {
    left.set(src.subarray(y * 320, y * 320 + 256), y * 256);
    right.set(src.subarray(y * 320 + 64, y * 320 + 320), y * 256);
  }
}
