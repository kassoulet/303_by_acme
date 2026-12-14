// The inside of the plasma ball (0x12902c, frames 3358..3976 of scene "heaven"): once the camera has flown into the tunnel, a
// rippling sheet of 33 x 21 vertices 15 units apart (two travelling sine waves, amplitude 60, pushed back to z = [0x157d88]) is
// rebuilt every frame, projected by the metaballs' routine 0x126524 (fx/metaballs.js: depth, screen x/y, environment u/v from the
// normals, z buckets) and drawn back to front with the environment-lit filler 0x11e223 (fx/fillers.js): environment map phong1.raw
// (low heap buffer [0x15b670]), planar texture tex3d.raw's 3rd picture ([0x15b674] = [0x1c1d24]) at u = x * 125 / 320 + 128,
// v = y * 125 / 200 + 128, shading table slot 0; in the "wire" palette, 0x123118 (fx/wireTriangle.js) instead.
//
// API:  const sheet = new BallInside(d, st) 0x12902c(0x17): the environment map, callback 0x128a10 (st.sphereClock += 3 a tick)
//       sheet.draw(d, st, dst)              0x12902c(dst); reads st.sphereClock, st.sphereZ, st.pics[2], st.shownPal
//       sheet.done(d)                       0x12902c(0x48)
// State in st (scenes/heaven.js heavenState): st.sphereClock ([0x157d8c], float, program value 523), st.sphereZ ([0x157d88], 15000).
import { f32 } from '../core.js';
import { Metaballs } from './metaballs.js';
import { phongTriangle } from './fillers.js';
import { wireTriangle } from './wireTriangle.js';

const COLS = 33, ROWS = 21, NV = COLS * ROWS, NF = 32 * 20 * 2;   // 0x2b5, 0x500
const NBUCKETS = 100;

export class BallInside {
  constructor(d, st) {
    this.env = d.allocLow();                                         // 0x110ab4 -> [0x15b670]
    this.env.set(d.pak.open('phong1.raw').read(0x10000));           // 0x110f94 / 0x1115a0 / 0x1112d0 ("phong1.raw" at 0x150d6a)
    this.tick = () => { st.sphereClock = f32(st.sphereClock + f32(3)); };   // 0x128a10 (0x150c86)
    d.addCallback(this.tick);
    // the vertex fields 0x126524 reads and writes (the metaballs' layout, 0x38 bytes per vertex in the original)
    this.px = new Float32Array(NV); this.py = new Float32Array(NV); this.pz = new Float32Array(NV);
    this.nx = new Float32Array(NV); this.ny = new Float32Array(NV); this.nz = new Float32Array(NV);
    this.depth = new Float32Array(NV);
    this.sx = new Int32Array(NV); this.sy = new Int32Array(NV); this.eu = new Int32Array(NV); this.ev = new Int32Array(NV);
    this.fa = new Int32Array(NF); this.fb = new Int32Array(NF); this.fc = new Int32Array(NF); this.fnext = new Int32Array(NF);
    this.heads = new Int32Array(NBUCKETS).fill(-1);                 // 0x1a1308
    this.nverts = NV; this.nfaces = NF;                              // [0x1a12bc], [0x1a12c0]
    // two triangles per cell: (r+1, c+1), (r, c+1), (r, c) and (r, c), (r+1, c), (r+1, c+1) (0x12928f)
    for (let r = 0, f = 0; r < ROWS - 1; r++) {
      for (let c = 0; c < COLS - 1; c++, f += 2) {
        const v = r * COLS + c;
        this.fa[f] = v + COLS + 1; this.fb[f] = v + 1; this.fc[f] = v;
        this.fa[f + 1] = v; this.fb[f + 1] = v + COLS; this.fc[f + 1] = v + COLS + 1;
      }
    }
    this.tri = [0, 1, 2].map(() => ({ x: 0, y: 0, eu: 0, ev: 0, u: 0, v: 0 }));   // 0x1a1498
  }
  done(d) { d.removeCallback(this.tick); d.heap.free(this.env); }

  // 0x1290b0: the sheet. Height h(c, r) = 60 sin(c 10 k1 + P) cos(r 10 k2 - Q + 34) (k1 = 1/70, k2 = 1/50 as float32, P = 0.0164375 t,
  // Q = 0.013 t, t = the clock copied to [0x23efb0]); the normal from the differences to the heights one unit (in the 10x grid) to
  // the right and below, (du, dv, 1) / |(du, dv, 1)|.
  build(T, z0) {
    const P = T * 0.0164375, Q = T * 0.013;        // 0x150d85, 0x150d79
    const k1 = f32(0.014285714365541935), k2 = f32(0.019999999552965164);   // 0x150d81, 0x150d75
    for (let r = -10, j = 0; r <= 10; r++) {
      const cB0 = Math.cos((10 * r * k2 - Q) + 34), cB1 = Math.cos(((10 * r + 1) * k2 - Q) + 34);   // 0x150d9d
      for (let c = -16; c <= 16; c++, j++) {
        const sA0 = Math.sin(10 * c * k1 + P), sA1 = Math.sin((10 * c + 1) * k1 + P);
        const h = sA0 * cB0 * 15 * 4;                                // 0x150d8d, 0x150d95
        const du = sA1 * cB0 * 15 * 4 - h, dv = cB1 * sA0 * 15 * 4 - h;
        const n = f32(1 / Math.sqrt(du * du + dv * dv + 1));         // 0x13423a
        this.px[j] = 15 * c; this.py[j] = 15 * r; this.pz[j] = z0 + h;   // float32 stores
        this.nx[j] = du * n; this.ny[j] = dv * n; this.nz[j] = n;
      }
    }
  }

  draw(d, st, dst) {
    this.build(st.sphereClock, st.sphereZ);                         // [0x23efb0] = [0x157d8c]
    Metaballs.prototype.project.call(this, d.camera);               // 0x126524
    // 0x1285d8: buckets 99 down to 0, each from its last-inserted triangle
    const t = this.tri, heap = d.heap, tex = st.pics[2];             // [0x15b674] = [0x1c1d24]
    for (let k = NBUCKETS - 1; k >= 0; k--) {
      for (let f = this.heads[k]; f >= 0; f = this.fnext[f]) {
        const vs = [this.fa[f], this.fb[f], this.fc[f]];
        for (let i = 0; i < 3; i++) {
          const j = vs[i], e = t[i];
          e.x = this.sx[j]; e.y = this.sy[j]; e.eu = this.eu[j] & 0xffff; e.ev = this.ev[j] & 0xffff;
          e.u = Math.trunc(this.px[j] * 125 * f32(0.0031250000465661287) + 128) & 0xffff;   // 0x150c66, 0x150c6a, 0x150c72
          e.v = Math.trunc(this.py[j] * 125 * f32(0.004999999888241291) + 128) & 0xffff;    // 0x150c6e
        }
        if (st.shownPal) wireTriangle(t, dst);                       // 0x123118
        else phongTriangle(t, dst, heap.mem, tex.byteOffset - heap.mem.byteOffset, this.env.byteOffset - heap.mem.byteOffset, heap.slot(0));
      }
      this.heads[k] = -1;
    }
  }
}
