// 0x11e223: the "phong" textured triangle of scene "heaven"'s 3D object (sub-scene 3): the same filler as 0x11ee85 (fx/triangles.js:
// outcode rejection, back faces, edge tables, per-triangle step table, row direction from the sign of right - left) but carrying two
// texture coordinate pairs, and each pixel is shade[(env << 8) | tex]:
//   env = the environment map [0x15b670] at the (eu, ev) pair (vertex +8, +0xa), lighting;
//   tex = the face's texture [0x15b674] at the planar (u, v) pair (vertex +0xc, +0xe);
//   shade = the shading table in heap slot 0 ([0x15b67c]).
// The two step tables are interleaved (0x156278 planar, 0x15627c environment, 8 bytes apart) and the left edge carries two packed
// accumulators (0x157718 planar, 0x1573f8 environment). A copy of the triangles.js machinery generalised to two pairs, because
// that module is shared and read-only here; its tables are separate from triangles.js's (in the original both fillers share the
// same globals, so stale entries one filler leaves could be read by the other: not modelled).
//
//   phongTriangle(tri, dst, heap, texBase, envBase, shade)  tri = [A, B, C] each {x, y, eu, ev, u, v} (words); heap = the whole heap
//                                                            byte array, texBase/envBase = byte offsets of the two textures in it.
// STATUS (2026-12-11): bit-exact on heaven.js sub-scene 3 (frames 2130..2293, about 1400 triangles a frame, scenetest).
const ROWS = 200, XMAX = 0x1400000;
const left = new Int32Array(ROWS), right = new Int32Array(ROWS);   // 0x156db8, 0x1570d8
const accTex = new Int32Array(ROWS), accEnv = new Int32Array(ROWS); // 0x157718, 0x1573f8
const stepsTex = new Int32Array(722), stepsEnv = new Int32Array(722); // 0x156278 + 8i, 0x15627c + 8i
const sx16 = x => (x << 16) >> 16;
function recip(n) {
  if (n > 1024 || n < -1024) throw new Error('fillers: reciprocal table index out of range ' + n);
  return n === 0 ? 0 : Math.trunc(65536 / n);
}
const st = { top: 0, bottom: 0, width: 0, slope: 0, d: [0, 0, 0, 0], dx: [0, 0, 0, 0] };   // d/dx: eu, ev, u, v

function walkRight(x, slope, y, rows) {
  let mode = x < 0 ? -1 : x > XMAX ? 1 : 0;
  do {
    if (mode === 0) { right[y] = x; x = (x + slope) | 0; if (x < 0) mode = -1; else if (x > XMAX) mode = 1; }
    else if (mode < 0) { right[y] = 0; x = (x + slope) | 0; if (x >= 0) mode = 0; }
    else { right[y] = XMAX; x = (x + slope) | 0; if (x <= XMAX) mode = 0; }
    y++;
  } while (--rows > 0);
}
function edgeRight(P, Q) {
  const slope = Math.imul(Q.x - P.x, recip(Q.y - P.y));
  let x = (P.x << 16) | 0, y = P.y, end = Q.y;
  if (y < 0) { x = (x - Math.imul(y, slope)) | 0; y = 0; st.top = 0; }
  if (end > 200) { end = 200; st.bottom = 200; }
  walkRight(x, slope, y, end - y);
}
const K = ['eu', 'ev', 'u', 'v'];
function longEdge(A, C) {
  const r = recip(C.y - A.y);
  st.slope = Math.imul(C.x - A.x, r);
  for (let i = 0; i < 4; i++) st.d[i] = (Math.imul(sx16(C[K[i]] - A[K[i]]), r) >>> 8) & 0xffff;
}
function rowSteps(width, diffs) {
  const r = recip(width);
  st.width = width;
  for (let i = 0; i < 4; i++) st.dx[i] = (Math.imul(sx16(diffs[i]), r) >>> 8) & 0xffff;
}
// 0x11ea62 / 0x11eaa0: as triangles.js buildSteps, once per pair
function buildSteps(out, dux, dvx, count) {
  const ui = (dux >> 8) & 0xff, vi = (dvx >> 8) & 0xff, uf = dux & 0xff, vf = dvx & 0xff;
  let accU = 0, accV = 0;
  for (let i = 0; i < count; i++) {
    let b0 = ui, b1 = vi, hi = 0;
    accU += uf; let c = accU > 255 ? 1 : 0; accU &= 255;
    const of0 = b0 === 0x7f && c === 1; b0 = (b0 + c) & 255;
    if ((b0 & 0x80) && !of0) b1 = (b1 - 1) & 255;
    accV += vf; c = accV > 255 ? 1 : 0; accV &= 255;
    const of1 = b1 === 0x7f && c === 1; b1 = (b1 + c) & 255;
    if ((b1 & 0x80) && !of1) hi = 0xffff;
    out[i] = (b0 | b1 << 8 | hi << 16) | 0;
  }
}
function spanRow(dst, heap, texBase, envBase, shade, y) {
  const xl = left[y] >> 16, xr = right[y] >> 16;
  if (xl === xr) return;
  const a = accTex[y], e = accEnv[y];
  let t = ((a >>> 8) & 0xff) | (((a >>> 24) & 0xff) << 8);
  let s = ((e >>> 8) & 0xff) | (((e >>> 24) & 0xff) << 8);
  let o = y * 320 + xl, i = 0, n;
  const rd = () => shade[heap[envBase + s] << 8 | heap[texBase + t]];
  const step = () => { t = (t + stepsTex[i]) | 0; s = (s + stepsEnv[i]) | 0; i++; };
  if (xr > xl) {
    n = xr - xl;
    if (o & 1) { dst[o++] = rd(); step(); if (--n === 0) return; }
    const pairs = n >>> 1, odd = n & 1;
    if (pairs) for (let p = (pairs & 0xff) || 256; p > 0; p--) { const c0 = rd(); step(); const c1 = rd(); step(); dst[o] = c0; dst[o + 1] = c1; o += 2; }
    if (odd) dst[o] = rd();
  } else {
    n = xl - xr;
    if (o & 1) { o--; step(); dst[o] = rd(); if (--n === 0) return; }
    const pairs = n >>> 1, odd = n & 1;
    if (pairs) for (let p = (pairs & 0xff) || 256; p > 0; p--) { step(); const hiPx = rd(); step(); const loPx = rd(); o -= 2; dst[o] = loPx; dst[o + 1] = hiPx; }
    if (odd) { step(); dst[--o] = rd(); }
  }
}

// 0x11e223
export function phongTriangle(tri, dst, heap, texBase, envBase, shade) {
  let [A, B, C] = tri;
  const code = (v, max) => v < 0 ? -1 : v >= max ? 1 : 0;
  let s = code(A.y, 200) + code(B.y, 200) + code(C.y, 200);
  if (s === 3 || s === -3) return 0;
  s = code(A.x, XMAX) + code(B.x, XMAX) + code(C.x, XMAX);
  if (s === 3 || s === -3) return 0;
  if ((Math.imul(B.x - A.x, C.y - B.y) | 0) >= (Math.imul(B.y - A.y, C.x - B.x) | 0)) return 0;
  let shape;
  if (A.y < B.y || A.y > B.y) {
    if (A.y > B.y) [A, B] = [B, A];
    if (C.y === B.y) shape = 'flatBottom';
    else if (C.y > B.y) shape = 'general';
    else {
      [B, C] = [C, B];
      if (A.y === B.y) shape = 'flatTop';
      else { if (A.y > B.y) [A, B] = [B, A]; shape = 'general'; }
    }
  } else {
    if (A.y === C.y) return 0;
    if (A.y < C.y) shape = 'flatTop';
    else { [A, C] = [C, A]; shape = 'flatBottom'; }
  }
  st.top = A.y; st.bottom = C.y;
  if (C.y <= 0 || A.y >= 200) return 1;
  if (shape === 'general') {
    if (B.y > 0) edgeRight(A, B);
    if (B.y < 200) edgeRight(B, C);
    longEdge(A, C);
    const dy = B.y - A.y;                                          // 0x11e4b6
    const width = ((Math.imul(st.slope, dy) >> 16) + A.x - B.x) | 0;
    rowSteps(width, K.map((k, i) => (Math.imul(sx16(st.d[i]), dy) >> 8) + A[k] - B[k]));
  } else if (shape === 'flatBottom') {
    if (B.y > 0) edgeRight(A, B);
    longEdge(A, C);
    if (C.x === B.x) return 1;
    rowSteps(C.x - B.x, K.map(k => C[k] - B[k]));
  } else {
    if (B.y < 200) edgeRight(B, C);
    longEdge(A, C);
    if (A.x === B.x) return 1;
    rowSteps(A.x - B.x, K.map(k => A[k] - B[k]));
  }
  // 0x11e979: the long edge with both packed accumulators
  const dEnv = (st.d[0] | (st.d[1] << 16)) | 0, dTex = (st.d[2] | (st.d[3] << 16)) | 0;
  const xEnv = (st.dx[0] | (st.dx[1] << 16)) | 0, xTex = (st.dx[2] | (st.dx[3] << 16)) | 0;
  let x = (A.x << 16) | 0, y = A.y, ae = ((A.eu | (A.ev << 16)) << 8) | 0, at = ((A.u | (A.v << 16)) << 8) | 0;
  if (y <= 0) { x = (x - Math.imul(y, st.slope)) | 0; ae = (ae - Math.imul(y, dEnv)) | 0; at = (at - Math.imul(y, dTex)) | 0; y = 0; }
  let rows = (C.y > 200 ? 200 : C.y) - y, mode = x < 0 ? -1 : x > XMAX ? 1 : 0;
  do {
    if (mode === 0) { left[y] = x; accEnv[y] = ae; accTex[y] = at; }
    else if (mode < 0) { left[y] = 0; const k = -(x >> 16); accEnv[y] = (ae + Math.imul(k, xEnv)) | 0; accTex[y] = (at + Math.imul(k, xTex)) | 0; }
    else { left[y] = XMAX; const k = (XMAX - x) >> 16; accEnv[y] = (ae + Math.imul(k, xEnv)) | 0; accTex[y] = (at + Math.imul(k, xTex)) | 0; }
    ae = (ae + dEnv) | 0; at = (at + dTex) | 0; x = (x + st.slope) | 0;
    if (mode === 0) { if (x < 0) mode = -1; else if (x > XMAX) mode = 1; }
    else if (mode < 0) { if (x >= 0) mode = 0; }
    else if (x <= XMAX) mode = 0;
    y++;
  } while (--rows > 0);
  if (st.top >= 200 || st.bottom <= 0) return 1;
  if (st.top < 0) st.top = 0;
  if (st.bottom > 200) st.bottom = 200;
  let count;
  if (st.width > 0) {
    st.width++;
    for (let i = 0; i < 4; i++) st.dx[i] = (-st.dx[i]) & 0xffff;
    if (st.width > 320) st.width = 320;
    count = st.width;
  } else {
    st.width--;
    if (st.width < -320) st.width = -320;
    count = -st.width;
  }
  buildSteps(stepsTex, st.dx[2], st.dx[3], count);
  buildSteps(stepsEnv, st.dx[0], st.dx[1], count);
  for (let row = st.top; ; ) { spanRow(dst, heap, texBase, envBase, shade, row); if (++row === st.bottom) break; }
  return 1;
}
