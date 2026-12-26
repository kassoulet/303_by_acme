// 0x12b908: the "spiral" of the 3D block (frames 2821..2931 and 3077..3202): icosa.dat, a mesh cut into parts, each part turned by
// its own rotation matrix. Every frame the matrices shift down one slot (memmove 0x247f20 -> 0x247f44) and slot 0 gets one more
// small turn (an axis-angle rotation whose axis wanders on three sines of a clock), so part n shows the rotation the object had n
// frames ago: the parts trail each other into a twisting spiral. Seen through the camera of the scene (0x1a0120 matrix, 0x1a018c eye,
// moved by fx/squares.js), projected with a 300 focal length, depth-sorted into 100 buckets and drawn back to front in one of two
// styles chosen by a flag that the clean-up toggles (0x248538):
//   0: hidden-line wireframe: each face is first blanked (0x11f88b, fx/blackTriangle.js) then outlined with three glow lines
//      (0x12acf0), all into a private count buffer (0x248530, malloc), which then lights the frame through the shading table
//      (0x11c576);
//   1: environment-mapped faces (0x11ee85, fx/triangles.js) straight into the frame, u, v = the vertex normal * 120 + 128 into
//      sphere.raw's picture; the (empty) count buffer still goes through 0x11c576.
//
// API:  const m = new SpiralMesh(d, st)   0x12b908(0x17): loads sphere.raw (palette -> d.vga.pal, picture -> a low heap buffer) and
//                                          icosa.dat, resets the part rotations, adds the clock callback 0x12b8e4
//       m.draw(dst, cam)                   0x12b908(buffer); cam = {matrix, eye} (float32 arrays, shared with the other sub-scenes)
//       m.done()                           0x12b908(0x48): toggles st.style, drops the callback, frees the picture
// st keeps the globals that outlive one set-up: style (0x248538) and clock (0x24853c, +10 per tick).
import { spiralPace } from './pace.js';
import { f32, f32bits, trunc, toInt } from '../core.js';
import { mul3 } from './camera.js';
import { axisRotation } from './axisRotation.js';
import { rotation } from './engine3d.js';
import { glowLine } from './glow.js';
import { blackTriangle } from './blackTriangle.js';
import { texturedTriangle } from './triangles.js';

const NBUCKETS = 100;
const Z_NEAR = 0x41a00000;   // 20.0f: depths are compared as integers (cmp dword), so negative depths count as near too

export class SpiralMesh {
  constructor(d, st) {
    this.d = d; this.st = st;
    this.glow = new Uint8Array(64000);                                // 0x248530 (malloc 0xfa00)
    this.tex = d.allocLow();                                          // 0x23f004
    { const f = d.pak.open('sphere.raw'); d.vga.pal.set(f.read(0x300)); this.tex.set(f.read(0x10000)); }
    const f = d.pak.open('icosa.dat');
    const rd32 = () => { const b = f.read(4); return b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24; };
    const rdf = () => new Float32Array(f.read(4).slice().buffer)[0];
    this.parts = rd32() + 1;                                          // 0x247f1c (stored incremented)
    const nv = this.nv = rd32(), nf = this.nf = rd32();               // 0x23effc / 0x247f0c, 0x23f000 / 0x247f10
    // vertex record 0x38 bytes: model x, y, z (+0, scaled by 1/120 as float32), camera x, y, depth (+0xc..+0x14), screen x, y (+0x18,
    // +0x1c), part (+0x28), normal (+0x2c..+0x34). The original mallocs nf * 56 for them and nv * 28 for the faces (sizes swapped).
    this.x = new Float32Array(nv); this.y = new Float32Array(nv); this.z = new Float32Array(nv);
    this.cx = new Float32Array(nv); this.cy = new Float32Array(nv); this.depth = new Float32Array(nv);
    this.sx = new Int32Array(nv); this.sy = new Int32Array(nv); this.part = new Int32Array(nv);
    this.nx = new Float32Array(nv); this.ny = new Float32Array(nv); this.nz = new Float32Array(nv);
    const scale = 0.008333333767950535;                               // 0x150f24 (float32 1/120)
    for (let i = 0; i < nv; i++) {
      const x = rdf(), y = rdf(), z = rdf();
      this.part[i] = rd32();
      this.x[i] = f32(x * scale); this.y[i] = f32(y * scale); this.z[i] = f32(z * scale);
    }
    this.fa = new Int32Array(nf); this.fb = new Int32Array(nf); this.fc = new Int32Array(nf);
    for (let i = 0; i < nf; i++) { this.fa[i] = rd32(); this.fb[i] = rd32(); this.fc[i] = rd32(); }
    this.next = new Int32Array(nf);                                   // face +0x18: the bucket chain
    this.heads = new Int32Array(NBUCKETS).fill(-1);                   // 0x2483a0 (emptied as they are drawn)
    // 0x247f20: one 3 x 3 float32 matrix per part, all reset to 0x114760(0, 0). Here they are read from the object's past rotations
    // (`past`, a ring, newest at `now`): part n takes the one of n * pace pictures ago (pace = 1 in the original, see fx/pace.js)
    this.rot = new Float32Array(9 * this.parts);
    this.pace = spiralPace(d);
    this.past = Array.from({ length: Math.round((this.parts - 1) * this.pace) + 1 }, () => new Float32Array(rotation(0, 0)));
    this.now = 0;
    this.tick = () => { st.clock += 10; };                            // 0x12b8e4 (also adds 50 to 0x248534, never read)
    d.addCallback(this.tick);
    this.R = new Float32Array(9);
    this.tri = [{ x: 0, y: 0, u: 0, v: 0 }, { x: 0, y: 0, u: 0, v: 0 }, { x: 0, y: 0, u: 0, v: 0 }];
  }

  done() {                                                            // 0x12b908(0x48)
    this.st.style ^= 1;
    this.d.removeCallback(this.tick);
    this.d.free(this.tex);
  }

  // the object's next rotation = the last one * a small rotation
  turn() {
    // slot 0 = slot 1 * a small rotation about (0.12 sin(t / 700), 0.12 sin(t * 0.00107), 0.12 sin(t / 500)), t = the clock
    const t = this.st.clock;
    const az = f32(Math.sin(t * 0.002) * 0.12), ay = f32(Math.sin(t * 0.0010741138560687433) * 0.12);   // 0x150f04, 0x150f14, 0x150f0c
    const ax = f32(Math.sin(t * 0.0014285714285714286) * 0.12);                                          // 0x150f1c
    let part = 1;
    if (this.pace !== 1) {                                            // the player: 1 / pace of the angle (asin of the axis' length)
      const sin = Math.sqrt(ax * ax + ay * ay + az * az);
      part = sin > 0 ? Math.sin(Math.asin(sin) / this.pace) / sin : 1;
    }
    axisRotation(this.R, ax * part, ay * part, az * part);            // 0x12721c
    const { past } = this, last = past[this.now];
    this.now = (this.now + 1) % past.length;
    mul3(past[this.now], last, this.R);                               // 0x118b18
  }

  draw(dst, cam) {
    this.turn();
    if (this.d.skip) return;
    const { past, now } = this;                                       // (0x12b908 shifts the parts' matrices down by one: memmove)
    for (let n = 0; n < this.parts; n++) this.rot.set(past[(now - Math.round(n * this.pace) + past.length) % past.length], 9 * n);
    this.glow.fill(0);
    this.transform(cam.matrix, cam.eye);                              // 0x12b394
    this.normals();                                                   // 0x12b570
    this.drawFaces(dst);                                              // 0x12b780 (texture [0x15b674] = this.tex)
    // 0x11c576: dst = shade[(32 + min(count, 31)) * 256 + dst] with the shading table in heap slot 0 (counts not masked or doubled)
    const shade = this.d.heap.slot(0), g = this.glow;
    for (let i = 0; i < 64000; i++) { const c = g[i] > 31 ? 31 : g[i]; dst[i] = shade[(c + 32) * 256 + dst[i]]; }
  }

  // 0x12b394: every vertex through its part's rotation, then the camera (x87 order kept: double sums, float32 stores). A vertex
  // that projects more than 320 pixels left or right of the screen centre stops the loop (returns 0): the following vertices keep
  // last frame's values, and their normals are not cleared for 0x12b570's sums.
  transform(m, eye) {
    const ex = f32((eye[1] * m[1] + eye[0] * m[0]) + eye[2] * m[2]);
    const ey = f32((eye[1] * m[4] + eye[0] * m[3]) + eye[2] * m[5]);
    const ez = f32((eye[1] * m[7] + eye[0] * m[6]) + eye[2] * m[8]);
    const rot = this.rot;
    for (let i = 0; i < this.nv; i++) {
      const r = 9 * this.part[i], x = this.x[i], y = this.y[i], z = this.z[i];
      const depth = this.depth[i] = f32(((x * rot[r + 6] + y * rot[r + 7]) + z * rot[r + 8]) - ez);
      if (f32bits(depth) <= Z_NEAR) { this.sx[i] = this.sy[i] = 0; }
      else {
        const q = 300 / depth;                                         // 0x150ecb
        const cx = this.cx[i] = f32(((y * rot[r + 1] + x * rot[r]) + z * rot[r + 2]) - ex);
        const q32 = f32(q);
        const sx = toInt(trunc(cx * q32 + 160));                       // 0x150ecf
        const cy = this.cy[i] = f32(((x * rot[r + 3] + y * rot[r + 4]) + z * rot[r + 5]) - ey);
        this.sx[i] = sx;
        if (sx > 640 || sx < -320) return 0;
        this.sy[i] = toInt(trunc(cy * q32 + 100));                     // 0x150ed3
      }
      this.nx[i] = this.ny[i] = this.nz[i] = 0;
    }
    return 1;
  }

  // 0x12b570: each face's cross product added to its three vertices' normals (float32 sums); faces whose three vertices are beyond
  // the near depth go into bucket (sum of depths - 60) / 90, clamped to 0..99; then every normal is made unit length (at least 0.001).
  normals() {
    const { fa, fb, fc, depth, cx, cy, nx, ny, nz, heads, next } = this;
    for (let f = 0; f < this.nf; f++) {
      const a = fa[f], b = fb[f], c = fc[f];
      const ay = cy[a] - cy[b], w2 = f32(depth[c] - depth[b]), az = depth[a] - depth[b];
      const cxb = cx[c] - cx[b], ax = cx[a] - cx[b], cyb = cy[c] - cy[b];
      const u1 = f32(ay), u0 = f32(ax);
      const vx = ay * w2 - az * cyb, vy = az * cxb - w2 * u0, vz = ax * cyb - cxb * u1;
      nx[a] = f32(nx[a] + vx); ny[a] = f32(ny[a] + vy); nz[a] = f32(nz[a] + vz);
      nx[b] = f32(nx[b] + vx); ny[b] = f32(ny[b] + vy); nz[b] = f32(nz[b] + vz);
      nx[c] = f32(nx[c] + vx); ny[c] = f32(ny[c] + vy); nz[c] = f32(nz[c] + vz);
      if (f32bits(depth[a]) <= Z_NEAR || f32bits(depth[b]) <= Z_NEAR || f32bits(depth[c]) <= Z_NEAR) continue;
      let k = toInt(trunc((((depth[a] + depth[b]) + depth[c]) + -60) * 0.011111111380159855));   // 0x150edb, 0x150ed7
      if (k < 0) k = 0;
      if (k >= NBUCKETS) k = NBUCKETS - 1;
      next[f] = heads[k]; heads[k] = f;
    }
    for (let i = 0; i < this.nv; i++) {
      const len = Math.sqrt(Math.abs((nx[i] * nx[i] + ny[i] * ny[i]) + nz[i] * nz[i]));       // 0x13423a
      const len32 = len >= 0.001 ? f32(len) : f32(0.001);       // the test is on the double (0x150edf), the store float32 (0x3a83126f)
      const inv = f32(1 / len32);
      nx[i] = nx[i] * inv; ny[i] = ny[i] * inv; nz[i] = nz[i] * inv;
    }
  }

  // 0x12b780: buckets 99 down to 0, each chain from its last-inserted face; the bucket is emptied after it is drawn
  drawFaces(dst) {
    const { fa, fb, fc, sx, sy, nx, ny, heads, next, tri } = this, d = this.d;
    const style = this.st.style, mem = d.heap.mem, texBase = this.tex.byteOffset - mem.byteOffset;
    for (let k = NBUCKETS - 1; k >= 0; k--) {
      for (let f = heads[k]; f >= 0; f = next[f]) {
        const vs = [fa[f], fb[f], fc[f]];
        for (let j = 0; j < 3; j++) {
          const p = vs[j], v = tri[j];
          v.x = sx[p]; v.y = sy[p];
          v.u = toInt(trunc(nx[p] * 120 + 128)) & 0xffff;              // 0x150ee7, 0x150eeb
          v.v = toInt(trunc(ny[p] * 120 + 128)) & 0xffff;
        }
        if (d.probe) d.probe('spiralTri', tri);
        if (style === 1) texturedTriangle(tri, dst, mem, texBase);     // 0x11ee85
        if (style === 0) {                                             // 0x123118
          const [A, B, C] = tri;
          if (blackTriangle(tri, this.glow)) {                         // 0x11f88b
            glowLine(this.glow, A.x, A.y, B.x, B.y);
            glowLine(this.glow, C.x, C.y, B.x, B.y);
            glowLine(this.glow, A.x, A.y, C.x, C.y);
          }
        }
      }
      heads[k] = -1;
    }
  }
}
