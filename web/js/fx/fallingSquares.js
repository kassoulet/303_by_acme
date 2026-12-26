// 640 small spinning squares in the 3D block's tunnel (0x128c64, frames 3846..3976 of scene "heaven"): a 20 x 32 lattice of points
// (15 units apart, a sine bump in z), each one turning about the tunnel's axis at its own speed, tumbling on two angles, bobbing
// on a sine; each draws as a 15 x 15 square (two triangles) through the 3D engine's projection (0x126524) and depth buckets,
// filled with the "phong" filler 0x11e223 (fx/fillers.js): texture = tex3d.raw's 2nd picture mapped by world x/y, environment =
// the env map [0x15b670] at the square's first corner (flat). Every triangle is drawn twice, the second time with its first and
// last corners swapped (the filler culls back faces, so this draws both sides); in the "wire" palette the second pass is the
// hidden-line wireframe 0x123118 instead.
//
//   const sq = new FallingSquares(d, st)   0x128c64(0x17): the lattice (rand: 4 calls a square), callback 0x128a80
//   sq.cameraHome(cam)                     0x128aa0 (fx/tunnelPlane.js cameraHomeFall around [0x157d88])
//   sq.draw(dst)                           0x128c64(dst): 0x128b54 (one step per pending tick), the squares, 0x126524, 0x1287c4
//   sq.done(d)                             0x128c64(0x48)
// st fields: sphereClock [0x157d8c] (read at the set-up), quadClock [0x157d90], quadPending [0x23efb8], quadMark [0x1a12b8], sphereZ
// [0x157d88], drop [0x23efbc] (how far the squares have fallen, int), pics (tex3d.raw), sheet.env ([0x15b670], fx/ballInside.js), shownPal ([0x157d74]).
import { f32, f32bits, trunc, toInt } from '../core.js';
import { rotation } from './engine3d.js';
import { phongTriangle } from './fillers.js';
import { wireTriangle } from './wireTriangle.js';
import { cameraHomeFall } from './tunnelPlane.js';

const N = 640, NV = 4 * N, NF = 2 * N, NBUCKETS = 100;
// a square's record (0x2c bytes, float32): position, two tumbling angles and their per-tick steps, the turn about the axis
// (sin, cos of a fixed angle), the bob's phase and frequency
const X = 0, Y = 1, Z = 2, A = 3, B = 4, DA = 5, DB = 6, SIN = 7, COS = 8, PHASE = 9, FREQ = 10, REC = 11;

export class FallingSquares {
  constructor(d, st) {
    this.d = d; this.st = st;
    const p = this.p = new Float32Array(N * REC);                                // [0x23efb4] (0x1187b4: zeroed)
    const z0 = this.z0 = st.sphereClock;                                               // [0x23efb0] = [0x157d8c]
    const rand = () => d.rand.next();                                            // 0x134974
    let o = 0;
    for (let i = -10; i < 10; i++) for (let j = -16; j < 16; j++, o += REC) {
      const c = Math.cos(10 * i * f32(0.019999999552965164) - z0 * 0.013 + 34);  // 0x150d0a, 0x150d0e, 0x150d52
      const s = Math.sin(10 * j * f32(0.014285714365541935) + z0 * 0.0164375);    // 0x150d16, 0x150d1a
      p[o + X] = 15 * j; p[o + Y] = 15 * i;
      p[o + Z] = c * s * 15 * 4;                                                 // 0x150d22, 0x150d2a
      p[o + DA] = (rand() - 0x4000) * 3.3333333333333333e-06;                    // 0x150d32
      p[o + DB] = (rand() - 0x4000) * 3.3333333333333333e-06;
      p[o + PHASE] = rand() * 0.0003333333333333333;                             // 0x150d3a
      const r = rand(), q = (i * i + j * j) * 0.0001;                            // 0x150d4a: the turn speed falls off from the centre
      p[o + FREQ] = 0.1 / (r * 0.001 + 30);                                      // 0x150d42, 0x150d5a, 0x150d62
      p[o + SIN] = Math.sin(q); p[o + COS] = Math.cos(q);
    }
    // the engine's vertex and triangle arrays ([0x1c1d10] records of 0x38 bytes, [0x1c1d14] of 0x20): 4 corners, 2 triangles a square
    this.vx = new Float32Array(NV); this.vy = new Float32Array(NV); this.vz = new Float32Array(NV);
    this.nx = new Float32Array(N); this.ny = new Float32Array(N); this.nz = new Float32Array(N);   // the first corner's normal
    this.depth = new Float32Array(NV); this.sx = new Int32Array(NV); this.sy = new Int32Array(NV);
    this.eu = new Int32Array(N); this.ev = new Int32Array(N);
    this.next = new Int32Array(NF); this.heads = new Int32Array(NBUCKETS).fill(-1);  // 0x1a1308: the depth buckets
    this.tick = () => { st.quadClock = (st.quadClock + 1) | 0; st.quadPending = (st.quadPending + 1) | 0; };   // 0x128a80
    d.addCallback(this.tick);
    st.quadPending = 0;
    this.tri = [0, 1, 2].map(() => ({ x: 0, y: 0, eu: 0, ev: 0, u: 0, v: 0 }));
  }
  done(d) { d.removeCallback(this.tick); }
  cameraHome(cam) { cameraHomeFall(cam, this.st.sphereZ); }

  // 0x128b54: per pending tick, every square turns about the axis by its fixed angle (x scaled by 1.007 each time: they drift out),
  // tumbles, and bobs (z += 3 + 0.3 sin(clock * freq + phase))
  step() {
    const st = this.st, p = this.p;
    for (; st.quadPending > 0; st.quadPending--) {
      for (let o = 0; o < N * REC; o += REC) {
        const s = Math.sin(st.quadClock * p[o + FREQ] + p[o + PHASE]);
        const x = p[o + X], y = p[o + Y], sq = p[o + SIN], cq = p[o + COS];
        const nx = -sq * y + cq * x, ny = sq * x + cq * y;
        p[o + A] = p[o + A] + p[o + DA];
        p[o + B] = p[o + B] + p[o + DB];
        p[o + Y] = ny;
        p[o + X] = nx * 1.007;                                                   // 0x150cee
        p[o + Z] = (s * 0.3 + 3) + p[o + Z];                                     // 0x150cf6, 0x150cfe
      }
      if (st.quadMark <= 0) st.quadMark = 0x32;                                  // [0x1a12b8] (not read here)
    }
  }

  // 0x128c64(dst)
  draw(dst) {
    const st = this.st, p = this.p, cam = this.d.camera;
    this.step();
    if (this.d.skip) return;
    const z = st.sphereZ, drop = st.drop, k = f32(15);                           // 0x150d06
    for (let n = 0, o = 0, v = 0; n < N; n++, o += REC, v += 4) {
      const R = rotation(p[o + A], p[o + B]);                                    // 0x114760
      this.nx[n] = R[6]; this.ny[n] = R[7]; this.nz[n] = R[8];
      const px = p[o + X], py = p[o + Y], pz = p[o + Z];
      // the corners: P, P + 15 row0, P + 15 (row0 + row1), P + 15 row1; z moved to the tunnel ([0x157d88]) and down by the drop
      this.vx[v] = px; this.vy[v] = py; this.vz[v] = (pz + z) - drop;
      this.vx[v + 1] = R[0] * k + px; this.vy[v + 1] = R[1] * k + py; this.vz[v + 1] = ((R[2] * k + pz) + z) - drop;
      this.vx[v + 2] = (R[3] * k + R[0] * k) + px; this.vy[v + 2] = (R[1] * k + R[4] * k) + py;
      this.vz[v + 2] = (((R[2] * k + R[5] * k) + pz) + z) - drop;
      this.vx[v + 3] = R[3] * k + px; this.vy[v + 3] = R[4] * k + py; this.vz[v + 3] = ((R[5] * k + pz) + z) - drop;
    }
    this.project(cam);                                                           // 0x126524
    this.render(dst);                                                            // 0x1287c4
  }

  // 0x126524 (as fx/metaballs.js's project): view depth of each corner; in front (depth > 40), screen x/y = 300 / depth and, for the
  // first corner of a square, the environment coordinates 126 * (normal . view rows) + 128; then the triangles into 100 buckets
  project(cam) {
    const m = cam.matrix, e = cam.eye;
    for (let j = 0; j < NV; j++) {
      const dx = this.vx[j] - e[0], dy = this.vy[j] - e[1], dz = this.vz[j] - e[2];
      const depth = f32((dx * m[6] + dy * m[7]) + dz * m[8]);
      this.depth[j] = depth;
      if (f32bits(depth) <= 0x42200000) continue;                                // 40.0 (an int compare: negative depths too)
      const DX = f32(dx), DY = f32(dy), DZ = f32(dz);
      const Xv = f32((DY * m[1] + DX * m[0]) + DZ * m[2]);
      const Yv = f32((DX * m[3] + DY * m[4]) + DZ * m[5]);
      const q = f32(300 / depth);                                                // 0x150a09
      if ((j & 3) === 0) {                                                       // (the other corners' normals are stale memory;
        const n = j >> 2, nx = this.nx[n], ny = this.ny[n], nz = this.nz[n];     //  their env coordinates are never used)
        const U = f32((ny * m[1] + nx * m[0]) + nz * m[2]);
        const V = (nx * m[3] + ny * m[4]) + nz * m[5];
        this.eu[n] = toInt(trunc(U * 126 + 128));                                // 0x1509fd, 0x150a05
        this.ev[n] = toInt(trunc(V * 126 + 128));
      }
      this.sx[j] = toInt(trunc(Xv * q + 160));                                   // 0x150a0d
      this.sy[j] = toInt(trunc(Yv * q + 100));                                   // 0x150a11
    }
    const near = j => f32bits(this.depth[j]) <= 0x42200000;
    for (let f = 0; f < NF; f++) {
      const [a, b, c] = this.corners(f);
      if (near(a) || near(b) || near(c)) continue;
      let k = toInt(trunc((((this.depth[a] + this.depth[b]) + this.depth[c]) + -120) * 0.0833333358168602));   // 0x150a15, 0x150a01
      if (k < 0) k = 0;
      if (k >= NBUCKETS) k = NBUCKETS - 1;
      this.next[f] = this.heads[k]; this.heads[k] = f;
    }
  }
  // the set-up's triangle list: square n = (c0, c1, c2) and (c0, c2, c3)
  corners(f) { const v = (f >> 1) * 4; return f & 1 ? [v, v + 2, v + 3] : [v, v + 1, v + 2]; }

  // 0x1287c4: buckets far to near; texture coordinates (u, v) = 128 + world (x, y) * (0.78125, 1.25)
  render(dst) {
    const st = this.st, d = this.d, heap = d.heap.mem, t = this.tri;
    const texBase = st.pics[1].byteOffset - heap.byteOffset, envBase = st.sheet.env.byteOffset - heap.byteOffset, shade = d.heap.slot(0);
    const k1 = f32(0.0062500000931322575), k2 = f32(0.009999999776482582);     // 0x150c7a, 0x150c7e (and 125.0, 128.0)
    for (let b = NBUCKETS - 1; b >= 0; b--) {
      for (let f = this.heads[b]; f >= 0; f = this.next[f]) {
        const cs = this.corners(f), n = cs[0] >> 2;
        for (let i = 0; i < 3; i++) {
          const j = cs[i], T = t[i];
          T.x = this.sx[j]; T.y = this.sy[j];
          T.eu = this.eu[n] & 0xffff; T.ev = this.ev[n] & 0xffff;                // all three take the first corner's
          T.u = toInt(trunc(this.vx[j] * 125 * k1 + 128)) & 0xffff;
          T.v = toInt(trunc(this.vy[j] * 125 * k2 + 128)) & 0xffff;
        }
        phongTriangle(t, dst, heap, texBase, envBase, shade);
        const back = [t[2], t[1], t[0]];
        if (st.shownPal === 0) phongTriangle(back, dst, heap, texBase, envBase, shade);
        else wireTriangle(back, dst);                                            // 0x123118
      }
      this.heads[b] = -1;
    }
  }
}
