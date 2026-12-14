// The gold blobs of the 3D block 0x12e8e4 (sub-scene 5, frames 2425..2820): up to four "metaballs" (0x126c14, set-up 0x1268bc)
// polygonised every frame by a marching-cubes walk over the integer grid, projected by the chase camera and drawn as environment-
// mapped triangles (0x11ee85) or, in the "wire" palette, as hidden-line wireframe (0x123118).
//
// Field: f(p) = sum over the live balls of w / (|p - c|^2 + 1e-5) (w = 1, c = the ball centre), x87 doubles summed in ball order and
// stored as a float32; a grid point is inside when f32(f) - 0.2 > 0.
// Walk (0x125d00 and its six copies 0x1244ec.. 0x125900, one per direction): from a seed cube (found by stepping +x from the ball's
// truncated centre while the next corner is inside), each cube not yet visited (a 8192-entry hash of (x, y, z), cleared every frame)
// gets its eight corner values and case (corner k = (x + (k >> 2), y + (k >> 1 & 1), z + (k & 1)), bit k when inside), emits its
// triangles (0x123a3c), then visits the face neighbours whose four corners are mixed (table 0x1a18e4), in the order -x, +x, -y, +y,
// -z, +z (depth first; the copies only skip the face they came from, which is visited anyway).
// Triangles (0x123a3c): the case's table (0x1532a4, 38 bytes a case: vertex count, the cut edges, triangle count, triangles as
// local vertex numbers) gives one new vertex per cut edge (no sharing between cubes): its position along the edge
// t = 4 v_a / (v_a - v_b) (0x1236c4, the cube is 4 units wide in vertex space, so vertex = 4 * grid point + offset, each offset
// clamped to [0, 4]), and a normal = the normalised sum over the balls of (4 c - p) / |4 c - p|^3.
// Projection (0x126524): view-space depth, screen x/y = 300 / depth, and the environment coordinates 126 * (normal . view rows
// 0 and 1) + 128; triangles with a vertex at depth <= 40 are dropped, the others bucketed by (sum of depths - 120) / 12 into the
// same 100 buckets the 3D engine uses (0x1a1308), drawn far to near.
import { f32, trunc, toInt, idiv } from '../core.js';
import { texturedTriangle } from './triangles.js';

// 0x1532a4: the 256 cases' triangles, as the cut edges (hex digits, three per triangle; edge numbers below). The table also lists
// each case's cut edges in increasing order: that order numbers the case's vertices (0x1268bc rewrites the triangles into those
// local numbers once, at the set-up), so it is rebuilt here from the triangles.
const CASES = [
  '- 048 185 045051 294 029098 184142129195 029095051 359 048359 189193 049093031 235254 023035058 184142123 023031',
  '0a6 48a4a6 08505101a0a6 1a6164145 0a6062029094 29828a2a6 0841a6162129195 1a6162129195 0a6359 35948a4a6 08909303101a0a6 1a6164149193 0a6062023035054 23525828a2a6 0841a6162123 1a6162123',
  '17a 04817a 57a5a8 04505707a 17a294 02909817a 29525727a2a8284 02909505707a 15919313717a 04815919313717a 37a3a8389 04909303707a 15414212313717a 02303707a0a1015058 23727a2a8284 02303707a',
  '017076 176164148 085057076 457476 017076062029094 176162129198 084295257276 295257276 015059093037076 159193137176164148 089093037076 376364349 015054237276 158237276 084237276 237276',
  '26b 04826b 18526b 04505126b 46b4b9 06b0b9098 18414616b1b9195 06b0b9095051 26b2b3235259 04826b2b3235259 18919212616b1b3 04909202606b0b3031 35434636b 06b0b3035058 18414616b1b3 06b0b3031',
  '0ab0b2 24828a2ab 08505101a0ab0b2 1ab1b2124145 0ab0b9094 8ab8b9 0841ab1b9195 1ab1b9195 0ab0b3035059092 24828a2ab2b3235259 0890921ab1b3 1ab1b3249 0ab0b3035054 35838a3ab 0841ab1b3 1ab1b3',
  '17b1b212616a 04817b1b212616a 26a2a828525727b 04505707b0b202606a 17b1b919414616a 06a0a101707b0b9098 46a4a857b5b9 06a57b5b9 15919212616a37b 04815919212616a37b 26a2a828937b 04909202606a37b 15414616a37b 06a0a101505837b 37b46a4a8 06a37b',
  '01707b0b2 17b1b2124148 08505707b0b2 24525727b 01707b0b9094 17b1b9198 08457b5b9 57b5b9 01505909237b 15919212414837b 08909237b 24937b 01505437b 15837b 08437b 37b',
  '3b7 0483b7 1853b7 0450513b7 2943b7 0290983b7 1841421291953b7 0290950513b7 59b5b7 04859b5b7 18919b1b7 04909b0b7071 2b7275254 02b0b7075058 18414212b1b7 02b0b7071',
  '0a63b7 3b748a4a6 08505101a0a63b7 1a61641453b7 0a60620290943b7 29828a2a63b7 0841a61621291953b7 1a61621291953b7 0a659b5b7 48a4a659b5b7 08909b0b707101a0a6 1a616414919b1b7 0a606202b0b7075054 2b727525828a2a6 0841a616212b1b7 1a616212b1b7',
  '13b1ba 04813b1ba 3ba3a8385 04505303b0ba 13b1ba294 02909813b1ba 29525323b2ba2a8284 02909505303b0ba 15919b1ba 04815919b1ba 89b8ba 04909b0ba 15414212b1ba 02b0ba0a1015058 2ba2a8284 02b0ba',
  '01303b0b6 13b1b6164148 08505303b0b6 3b6364345 01303b0b6062029094 13b1b6162129198 08429525323b2b6 29525323b2b6 01505909b0b6 15919b1b6164148 08909b0b6 49b4b6 0150542b6 1582b6 0842b6 2b6',
  '267273 048267273 185267273 045051267273 394346367 067073039098 184146167173139195 067073039095051 267275259 048267275259 189192126167 049092026067071 467475 067075058 184146167 067071',
  '0a7073032 24828a2a7273 08505101a0a7073032 1a7173132124145 0a7073039094 39838a3a7 0841a7173139195 1a7173139195 0a7075059092 24828a2a7275259 0890921a7 1a7249 0a7075054 58a5a7 0841a7 1a7',
  '13212616a 04813212616a 26a2a8285253 04505303202606a 13919414616a 06a0a1013039098 39546a4a8 06a395 15919212616a 04815919212616a 26a2a8289 04909202606a 15414616a 06a0a1015058 46a4a8 06a',
  '013032 132124148 085053032 245253 013039094 139198 084395 395 015059092 159192124148 089092 249 015054 158 084 -',
].join(' ').split(' ').map(c => c === '-' ? [] : [...c].map(h => parseInt(h, 16)));
export const MC_EDGES = CASES.map(t => [...new Set(t)].sort((a, b) => a - b));            // vertex i of a case = its i-th cut edge
export const MC_TRIS = CASES.map((t, c) => t.map(e => MC_EDGES[c].indexOf(e)));           // triangles as local vertex numbers
// 0x1a18e4 (built by 0x1268bc): bit f set when the four corners of face f (-x, +x, -y, +y, -z, +z) are neither all in nor all out
export const FACE_MASK = Array.from({ length: 256 }, (_, c) => [0x0f, 0xf0, 0x33, 0xcc, 0x55, 0xaa]
  .reduce((m, f, i) => (c & f) && (c & f) !== f ? m | 1 << i : m, 0));
// 0x1236c4: edge e joins corners a and b along axis `axis`; the other two offsets are fixed (0 or 4)
const EDGE = [
  [0, 4, 0, 0, 0], [1, 5, 0, 0, 4], [2, 6, 0, 4, 0], [3, 7, 0, 4, 4],     // along x: [a, b, axis, fixed y, fixed z]
  [0, 2, 1, 0, 0], [1, 3, 1, 0, 4], [4, 6, 1, 4, 0], [5, 7, 1, 4, 4],     // along y: fixed x, z
  [0, 1, 2, 0, 0], [2, 3, 2, 0, 4], [4, 5, 2, 4, 0], [6, 7, 2, 4, 4],     // along z: fixed x, y
];
const f32bits = (() => { const f = new Float32Array(1), i = new Int32Array(f.buffer); return x => { f[0] = x; return i[0]; }; })();
const MAXV = 30000 + 12, MAXF = 10000 + 8;
const NBUCKETS = 100;

export class Metaballs {
  // 0x1268bc (set-up, at the 3D block's start): 16 balls from rand (only the first four can ever be live); count = 1
  constructor(rand) {
    this.balls = [];
    for (let i = 0; i < 16; i++) {
      const a = f32(rand.next() * 3.14159265493 * 3.0517578125e-05);                         // 0x150a21, 0x150a29
      const b = rand.next() * 3.14159265493 * 1.52587890625e-05;                              // 0x150a31
      const ball = {
        pos: new Float32Array(3),                                                             // +0x00 (0x1a14e4)
        dir: new Float32Array([Math.cos(a) * Math.sin(b), Math.sin(b) * Math.sin(a), Math.cos(b)]),   // +0x0c: where it flies in from
        dist: f32(50),                                                                        // +0x18: how far out (0.99 a tick)
        period: new Float32Array(3), phase: new Float32Array(3), w: f32(1),                   // +0x1c, +0x28, +0x34
      };
      for (let k = 0; k < 3; k++) ball.period[k] = idiv(Math.abs(rand.next()), 250) + 48;
      ball.phase[0] = rand.next(); ball.phase[1] = rand.next(); ball.phase[2] = rand.next();
      this.balls.push(ball);
    }
    this.count = 1;                                                                           // 0x1a14dc
    this.ticks = 0;                                                                           // 0x1a14d8 (not read)
    // per-frame output: vertices (0x1c1d10, 0x38 bytes each) and triangles (0x1c1d14, 0x20 bytes each)
    this.px = new Float32Array(MAXV); this.py = new Float32Array(MAXV); this.pz = new Float32Array(MAXV);
    this.nx = new Float32Array(MAXV); this.ny = new Float32Array(MAXV); this.nz = new Float32Array(MAXV);
    this.depth = new Float32Array(MAXV);
    this.sx = new Int32Array(MAXV); this.sy = new Int32Array(MAXV); this.eu = new Int32Array(MAXV); this.ev = new Int32Array(MAXV);
    this.fa = new Int32Array(MAXF); this.fb = new Int32Array(MAXF); this.fc = new Int32Array(MAXF); this.fnext = new Int32Array(MAXF);
    this.nverts = 0; this.nfaces = 0;
    this.heads = new Int32Array(NBUCKETS).fill(-1);
    this.v = new Float32Array(8);                       // 0x1c1ce4: the current cube's corner values (minus the threshold)
    this.frac = new Float32Array(3);                    // 0x1c1d04: the last edge offset (a component is kept when v_a = v_b)
    this.tri = [{ x: 0, y: 0, u: 0, v: 0 }, { x: 0, y: 0, u: 0, v: 0 }, { x: 0, y: 0, u: 0, v: 0 }];
  }

  // 0x12685c, every tick: the balls still flying in get 1 % closer
  tick() {
    this.ticks++;
    for (let i = 0; i < this.count; i++) { const b = this.balls[i]; if (0 < b.dist) b.dist = f32(b.dist * 0.99); }   // 0x150a19
  }

  // the field at grid point (x, y, z), as the float32 the asm stores
  field(x, y, z) {
    let s = 0;
    for (let i = 0; i < this.count; i++) {
      const c = this.balls[i].pos, dy = y - c[1], dx = x - c[0], dz = z - c[2];
      const q = Math.abs((dy * dy + dx * dx) + dz * dz);
      s = this.balls[i].w / (q + 1e-05) + s;                                                  // 0x150995 (double 1e-5)
    }
    return f32(s);
  }

  // 0x126c14(buf), first half: add a ball when the last one has come within 2 (at most 4), move the live balls
  move(spin, base) {
    if (this.count < 4 && f32bits(this.balls[this.count - 1].dist) < 0x40000000) this.count++;
    const sx = f32(base[0] * 0.25), sy = f32(base[1] * 0.25), sz = f32(base[2] * 0.25);       // 0x150a41
    for (let i = 0; i < this.count; i++) {
      const b = this.balls[i], k = b.w * 3.8 / (1 + b.dist);                                 // 0x150a39 (double 3.8)
      // each ball wanders on three sines of the clock around the point it flies in from (dist along dir), offset by the base
      b.pos[0] = f32((k * Math.sin(spin / b.period[0] + b.phase[0]) + b.dist * b.dir[0]) + sx);
      b.pos[1] = f32((k * Math.sin(spin / b.period[1] + b.phase[1]) + b.dist * b.dir[1]) + sy);
      b.pos[2] = f32((k * Math.sin(spin / b.period[2] + b.phase[2]) + b.dist * b.dir[2]) + sz);
    }
  }

  // 0x126c14, second half: walk the surface from each ball, then project (0x126524)
  build(cam) {
    this.nverts = 0; this.nfaces = 0;
    const visited = new Set(), stack = [];
    for (let i = 0; i < this.count; i++) {
      const c = this.balls[i].pos;
      let x = toInt(trunc(c[0])), y = toInt(trunc(c[1])), z = toInt(trunc(c[2]));
      while (!(0 >= this.field(x + 1, y, z) + -0.20000000298023224)) x++;                    // 0x150a4d
      stack.push(x, y, z);
      while (stack.length) {                                                                  // 0x125d00 and its six copies
        const cz = stack.pop(), cy = stack.pop(), cx = stack.pop();
        const key = `${cx},${cy},${cz}`;
        if (visited.has(key)) continue;
        visited.add(key);
        const kase = this.cube(cx, cy, cz), m = FACE_MASK[kase];
        // children pushed in reverse so they are visited -x, +x, -y, +y, -z, +z, each subtree before the next
        if (m & 0x20) stack.push(cx, cy, cz + 1);
        if (m & 0x10) stack.push(cx, cy, cz - 1);
        if (m & 0x08) stack.push(cx, cy + 1, cz);
        if (m & 0x04) stack.push(cx, cy - 1, cz);
        if (m & 0x02) stack.push(cx + 1, cy, cz);
        if (m & 0x01) stack.push(cx - 1, cy, cz);
      }
    }
    this.project(cam);
  }

  // 0x123a3c: the corner values, the case, and the case's vertices and triangles
  cube(x, y, z) {
    const v = this.v;
    let kase = 0;
    for (let k = 0; k < 8; k++) {
      v[k] = f32(this.field(x + (k >> 2), y + (k >> 1 & 1), z + (k & 1)) + -0.20000000298023224);   // 0x15098d
      if (!(0 >= v[k])) kase |= 1 << k;
    }
    const edges = MC_EDGES[kase], base = this.nverts, fr = this.frac, balls = this.balls, n = this.count;
    for (let i = 0; i < edges.length; i++) {
      const [a, b, axis, f1, f2] = EDGE[edges[i]];
      // 0x1236c4: the fixed offsets, and the crossing along the edge (not written when v_a = v_b)
      if (axis === 0) { fr[1] = f1; fr[2] = f2; } else if (axis === 1) { fr[0] = f1; fr[2] = f2; } else { fr[0] = f1; fr[1] = f2; }
      if (v[a] !== v[b]) fr[axis] = v[a] * 4 / (v[a] - v[b]);                                // 0x150989
      for (let k = 0; k < 3; k++) {
        if (0 > fr[k]) fr[k] = 0;
        if (f32bits(fr[k]) > 0x40800000) fr[k] = 4;                                          // (an integer compare of the bits)
      }
      const j = base + i, px = f32(x * 4 + fr[0]), py = f32(y * 4 + fr[1]), pz = f32(z * 4 + fr[2]);
      this.px[j] = px; this.py[j] = py; this.pz[j] = pz;
      // the normal: sum over the balls of d / |d|^3, d = 4 c - p (float32 sums; |d| as the asm squares it, half double, half float)
      let Nx = f32(0), Ny = f32(0), Nz = f32(0);
      for (let k = 0; k < n; k++) {
        const c = balls[k].pos;
        const dx = c[0] * 4 - px, dy = c[1] * 4 - py, dz = c[2] * 4 - pz;                   // 0x150991
        const DX = f32(dx), DY = f32(dy), DZ = f32(dz);
        const r = Math.sqrt(Math.abs((dx * DX + dy * DY) + dz * DZ));                          // 0x13423a
        const r32 = f32(r), qd = r * r32 * r32;
        let q = f32(qd);
        if (!(qd >= 1e-05)) q = f32(1e-05);
        const inv = f32(1 / q);
        Nx = f32(DX * inv + Nx); Ny = f32(DY * inv + Ny); Nz = f32(DZ * inv + Nz);
      }
      const len = Math.sqrt(Math.abs((Nx * Nx + Ny * Ny) + Nz * Nz));
      let l32 = f32(len);
      if (!(len >= 1e-05)) l32 = f32(1e-05);
      const inv = f32(1 / l32);
      this.nx[j] = Nx * inv; this.ny[j] = Ny * inv; this.nz[j] = Nz * inv;
    }
    for (const [a, b, c] of MC_TRIS[kase].reduce((t, e, i) => (i % 3 ? t[t.length - 1].push(e) : t.push([e]), t), [])) {
      const f = this.nfaces++;
      this.fa[f] = base + a; this.fb[f] = base + b; this.fc[f] = base + c;
    }
    this.nverts += edges.length;
    if (this.nverts > 30000 || this.nfaces > 10000) throw new Error('metaballs: too many vertices / triangles (the original exits)');
    return kase;
  }

  // 0x126524: view-space depth and screen position of each vertex in front (depth > 40), then the triangles into the buckets
  project(cam) {
    const m = cam.matrix, e = cam.eye;
    for (let j = 0; j < this.nverts; j++) {
      const dx = this.px[j] - e[0], dy = this.py[j] - e[1], dz = this.pz[j] - e[2];
      const depth = f32((dx * m[6] + dy * m[7]) + dz * m[8]);
      this.depth[j] = depth;
      if (f32bits(depth) <= 0x42200000) continue;                                             // 40.0
      const DX = f32(dx), DY = f32(dy), DZ = f32(dz), nx = this.nx[j], ny = this.ny[j], nz = this.nz[j];
      const U = f32((ny * m[1] + nx * m[0]) + nz * m[2]);     // the normal along the view's x and y rows
      const V = (nx * m[3] + ny * m[4]) + nz * m[5];
      const X = f32((DY * m[1] + DX * m[0]) + DZ * m[2]);
      const Y = f32((DX * m[3] + DY * m[4]) + DZ * m[5]);
      const q = f32(300 / depth);                                                             // 0x150a09
      this.eu[j] = toInt(trunc(U * 126 + 128));                                               // 0x1509fd, 0x150a05
      this.ev[j] = toInt(trunc(V * 126 + 128));
      this.sx[j] = toInt(trunc(X * q + 160));                                                 // 0x150a0d
      this.sy[j] = toInt(trunc(Y * q + 100));                                                 // 0x150a11
    }
    for (let f = 0; f < this.nfaces; f++) {
      const a = this.fa[f], b = this.fb[f], c = this.fc[f];
      if (f32bits(this.depth[a]) <= 0x42200000 || f32bits(this.depth[b]) <= 0x42200000 || f32bits(this.depth[c]) <= 0x42200000) continue;
      let k = toInt(trunc((((this.depth[a] + this.depth[b]) + this.depth[c]) + -120) * 0.0833333358168602));   // 0x150a15, 0x150a01
      if (k < 0) k = 0;
      if (k >= NBUCKETS) k = NBUCKETS - 1;
      this.fnext[f] = this.heads[k]; this.heads[k] = f;
    }
  }

  // 0x126784: buckets 99 down to 0, each list from its last-inserted triangle, emptied as drawn; wire = the 0x123118 drawer, or null
  // for the environment-mapped filler 0x11ee85 (texture: tex[texBase..], u = the x-row coordinate, v = the y-row one)
  draw(dst, tex, texBase, wire) {
    const t = this.tri;
    for (let k = NBUCKETS - 1; k >= 0; k--) {
      for (let f = this.heads[k]; f >= 0; f = this.fnext[f]) {
        const vs = [this.fa[f], this.fb[f], this.fc[f]];
        for (let i = 0; i < 3; i++) {
          const j = vs[i];
          t[i].x = this.sx[j]; t[i].y = this.sy[j]; t[i].u = this.eu[j] & 0xffff; t[i].v = this.ev[j] & 0xffff;
        }
        if (wire) wire(t); else texturedTriangle(t, dst, tex, texBase);
      }
      this.heads[k] = -1;
    }
  }
}
