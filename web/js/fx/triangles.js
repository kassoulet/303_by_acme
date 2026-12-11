// 0x11ee85: the affine texture-mapped triangle of the 3D objects (scenes 3, 4, 9-18; WRITEUP-asm.md sections 7 and 10).
// The siblings 0x11e223, 0x11f88b and 0x1221cc are the same filler with other span loops / a 128-line target; this module keeps the
// shared machinery (outcode rejection, edge tables, the per-triangle step table) in one place so they can be added next to it.
//
//   texturedTriangle(tri, dst, tex, texBase)   tri = [A, B, C], each {x, y, u, v}: screen pixel x, y (ints) and texel u, v (16-bit words,
//                                              the integer texel is the high byte: 8.8 fixed point); dst = 320 x 200 bytes (the asm
//                                              writes to [0x15624c] + y * 320 + x); tex = a byte array holding the 256 x 256 texture at
//                                              tex[texBase + u + 256 * v] (the span loop can step a little outside the 64 KB, into
//                                              whatever is next to it, so pass the whole heap and the texture's offset in it).
//   Returns 1 when the triangle faces the viewer and got past the rejection tests ([0x156250]), else 0.
//
// What the asm does, and what is kept exactly here because it decides pixels:
//  - rejection: each vertex scores -1 / 0 / +1 for above / inside / below the screen, a triangle is dropped when the sum is +-3; the
//    same for x, but against 0x1400000 (320 in 16.16) although x is a plain integer here, so only "all three left of 0" ever rejects;
//  - back faces (cross product >= 0) are dropped;
//  - the edges are walked in 16.16 with slopes dx * [0x15c694 + 4 * dy] (a table of 65536 / n, truncated), clamped to 0..320 per row
//    with three small state machines (inside / clamped left / clamped right) that let one overshoot through when they switch back;
//  - u and v ride along the left edge packed in one dword (u << 8 | v << 24): the carries out of u leak into the fraction byte of v;
//  - the spans start on the integer texel of that packed value (the left-edge fraction is dropped) and then add, per pixel, an address
//    increment from a table built once per triangle (0x156278) that already contains the fraction carries: one load and one add;
//  - every row picks its direction from the sign of (right - left): the row loops of both directions jump into each other;
//  - the edge tables and the step table are globals that keep their contents between triangles (spans can read a few entries past
//    the ones built for the current triangle), so they live here at module level.
const ROWS = 200, XMAX = 0x1400000;
const left = new Int32Array(ROWS), right = new Int32Array(ROWS);   // 0x156db8, 0x1570d8: 16.16 x of each row's two ends
const texAcc = new Int32Array(ROWS);                                // 0x157718: packed u/v at the left end of each row
const stepBuf = new ArrayBuffer(720 * 4);                           // 0x156278..0x156db8: per-pixel address increments
const steps = new Int32Array(stepBuf), stepBytes = new Uint8Array(stepBuf);
export const triangleTables = { left, right, texAcc, steps };      // (for tools that restore the original's stale contents)
export const triangleStats = { outsideTexture: 0 };

const sx16 = x => (x << 16) >> 16;                                  // cwde
// 0x15c694: 65536 / n truncated, n = -1024..1024 (0 -> 0); built at start-up by 0x1109c8
function recip(n) {
  if (n > 1024 || n < -1024) throw new Error('triangles: reciprocal table index out of range ' + n);
  return n === 0 ? 0 : Math.trunc(65536 / n);
}

// The right edge (0x11f024 and its clamped twins 0x11f17a / 0x11f196): `rows` rows from y, x in 16.16
function walkRight(x, slope, y, rows) {
  let mode = x < 0 ? -1 : x > XMAX ? 1 : 0;
  do {
    if (mode === 0) { right[y] = x; x = (x + slope) | 0; if (x < 0) mode = -1; else if (x > XMAX) mode = 1; }
    else if (mode < 0) { right[y] = 0; x = (x + slope) | 0; if (x >= 0) mode = 0; }
    else { right[y] = XMAX; x = (x + slope) | 0; if (x <= XMAX) mode = 0; }
    y++;
  } while (--rows > 0);
}

// One triangle's state (globals 0x157d58.. in the original)
const st = { top: 0, bottom: 0, width: 0, slope: 0, du: 0, dv: 0, dux: 0, dvx: 0 };

// edge from P down to Q into the right table (A->B at 0x11efd8, B->C at 0x11f043): may move the top to 0 and the bottom to 200.
// (The asm computes A->B as (B.x - A.x) * recip(B.y - A.y) and B->C as (B.x - C.x) * recip(B.y - C.y): the same value, the table
// being odd.)
function edgeRight(P, Q) {
  const slope = Math.imul(Q.x - P.x, recip(Q.y - P.y));
  let x = (P.x << 16) | 0, y = P.y, end = Q.y;
  if (y < 0) { x = (x - Math.imul(y, slope)) | 0; y = 0; st.top = 0; }
  if (end > 200) { end = 200; st.bottom = 200; }
  walkRight(x, slope, y, end - y);
}

// the long edge A->C: its x slope and the u, v steps per row (8.8, kept as 16-bit words)
function longEdge(A, C) {
  const r = recip(C.y - A.y);
  st.slope = Math.imul(C.x - A.x, r);
  st.du = (Math.imul(sx16(C.u - A.u), r) >>> 8) & 0xffff;
  st.dv = (Math.imul(sx16(C.v - A.v), r) >>> 8) & 0xffff;
}

// u, v steps per pixel across a row of the given width, from the u, v difference over that width
function rowSteps(width, du, dv) {
  const r = recip(width);
  st.width = width;
  st.dux = (Math.imul(sx16(du), r) >>> 8) & 0xffff;
  st.dvx = (Math.imul(sx16(dv), r) >>> 8) & 0xffff;
}

// 0x11f5c1 / 0x11f6d3: the address increments for `count` pixels. Each entry is the integer step (u byte + 256 * v byte) plus the
// carries of the two fraction accumulators; the byte arithmetic (adc on single bytes, a borrow propagated with dec when the byte
// went negative, judged by jge on the adc flags) is kept as is.
function buildSteps(count) {
  const ui = (st.dux >> 8) & 0xff, vi = (st.dvx >> 8) & 0xff, uf = st.dux & 0xff, vf = st.dvx & 0xff;
  let accU = 0, accV = 0;
  for (let i = 0, o = 0; i < count; i++, o += 4) {
    let b0 = ui, b1 = vi, hi = 0;
    accU += uf; let c = accU > 255 ? 1 : 0; accU &= 255;
    let r = b0 + c; const of0 = b0 === 0x7f && c === 1; b0 = r & 255;
    if ((b0 & 0x80) && !of0) b1 = (b1 - 1) & 255;                      // jge not taken: u went negative, borrow from v
    accV += vf; c = accV > 255 ? 1 : 0; accV &= 255;
    r = b1 + c; const of1 = b1 === 0x7f && c === 1; b1 = r & 255;
    if ((b1 & 0x80) && !of1) hi = 0xffff;                              // v negative: the upper word becomes -1
    stepBytes[o] = b0; stepBytes[o + 1] = b1; stepBytes[o + 2] = hi & 255; stepBytes[o + 3] = hi >> 8;
  }
}

// 0x11f611 (left to right: start texel, then step) and 0x11f729 (right to left: step, then texel), two pixels per word store after
// aligning the destination on an even address; the pair count is a byte counter (dec cl).
function spanRow(dst, tex, texBase, y) {
  const xl = left[y] >> 16, xr = right[y] >> 16;
  if (xl === xr) return;
  const a = texAcc[y];
  let t = ((a >>> 8) & 0xff) | (((a >>> 24) & 0xff) << 8);            // bytes 1 and 3 of the packed u/v: integer u, integer v
  let o = y * 320 + xl, i = 0, n;
  const rd = () => { const k = texBase + t; if (t < 0 || t > 0xffff) triangleStats.outsideTexture++; return tex[k]; };
  if (xr > xl) {
    n = xr - xl;
    if (o & 1) { dst[o++] = rd(); t = (t + steps[i++]) | 0; if (--n === 0) return; }
    const pairs = n >>> 1, odd = n & 1;
    if (pairs) for (let p = (pairs & 0xff) || 256; p > 0; p--) {
      const c0 = rd(); t = (t + steps[i]) | 0; const c1 = rd(); t = (t + steps[i + 1]) | 0;
      dst[o] = c0; dst[o + 1] = c1; o += 2; i += 2;
    }
    if (odd) dst[o] = rd();
  } else {
    n = xl - xr;
    if (o & 1) { o--; t = (t + steps[i++]) | 0; dst[o] = rd(); if (--n === 0) return; }
    const pairs = n >>> 1, odd = n & 1;
    if (pairs) for (let p = (pairs & 0xff) || 256; p > 0; p--) {
      t = (t + steps[i]) | 0; const hiPx = rd(); t = (t + steps[i + 1]) | 0; const loPx = rd();
      o -= 2; dst[o] = loPx; dst[o + 1] = hiPx; i += 2;
    }
    if (odd) { t = (t + steps[i]) | 0; dst[--o] = rd(); }
  }
}

// 0x11ee85
export function texturedTriangle(tri, dst, tex, texBase = 0) {
  let [A, B, C] = tri;
  // 0x11ee9e: outcodes, summed (section 10)
  const code = (v, max) => v < 0 ? -1 : v >= max ? 1 : 0;
  let s = code(A.y, 200) + code(B.y, 200) + code(C.y, 200);
  if (s === 3 || s === -3) return 0;
  s = code(A.x, XMAX) + code(B.x, XMAX) + code(C.x, XMAX);
  if (s === 3 || s === -3) return 0;
  // 0x11ef40: back faces
  if ((Math.imul(B.x - A.x, C.y - B.y) | 0) >= (Math.imul(B.y - A.y, C.x - B.x) | 0)) return 0;
  // 0x11ef6c: order the vertices by y: general (A above B above C), flat bottom (B.y = C.y) or flat top (A.y = B.y)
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
  if (shape === 'general') {                                     // 0x11efba
    if (B.y > 0) edgeRight(A, B);
    if (B.y < 200) edgeRight(B, C);
    longEdge(A, C);
    // 0x11f0f4: the row through B: its width and the u, v difference across it
    const dy = B.y - A.y;
    const width = ((Math.imul(st.slope, dy) >> 16) + A.x - B.x) | 0;
    rowSteps(width, (Math.imul(sx16(st.du), dy) >> 8) + A.u - B.u, (Math.imul(sx16(st.dv), dy) >> 8) + A.v - B.v);
  } else if (shape === 'flatBottom') {                           // 0x11f218
    if (B.y > 0) edgeRight(A, B);
    longEdge(A, C);
    if (C.x === B.x) return 1;
    rowSteps(C.x - B.x, C.u - B.u, C.v - B.v);
  } else {                                                       // 0x11f37f
    if (B.y < 200) edgeRight(B, C);
    longEdge(A, C);
    if (A.x === B.x) return 1;
    rowSteps(A.x - B.x, A.u - B.u, A.v - B.v);
  }
  // 0x11f4eb: the left (long) edge with the packed u/v; when clamped to the screen side, u/v are moved by the clipped width
  const duv = (st.du | (st.dv << 16)) | 0, uvx = (st.dux | (st.dvx << 16)) | 0;
  let x = (A.x << 16) | 0, y = A.y, acc = ((A.u | (A.v << 16)) << 8) | 0;
  if (y <= 0) { x = (x - Math.imul(y, st.slope)) | 0; acc = (acc - Math.imul(y, duv)) | 0; y = 0; }
  let rows = (C.y > 200 ? 200 : C.y) - y, mode = x < 0 ? -1 : x > XMAX ? 1 : 0;
  do {
    if (mode === 0) { left[y] = x; texAcc[y] = acc; }
    else if (mode < 0) { left[y] = 0; texAcc[y] = (acc + Math.imul(-(x >> 16), uvx)) | 0; }
    else { left[y] = XMAX; texAcc[y] = (acc + Math.imul((XMAX - x) >> 16, uvx)) | 0; }
    acc = (acc + duv) | 0; x = (x + st.slope) | 0;
    if (mode === 0) { if (x < 0) mode = -1; else if (x > XMAX) mode = 1; }
    else if (mode < 0) { if (x >= 0) mode = 0; }
    else if (x <= XMAX) mode = 0;
    y++;
  } while (--rows > 0);
  // 0x11f558: rows to draw, then the step table for the widest row (one more pixel), built in the direction of that row
  if (st.top >= 200 || st.bottom <= 0) return 1;
  if (st.top < 0) st.top = 0;
  if (st.bottom > 200) st.bottom = 200;
  if (st.width > 0) {
    st.width++;
    st.dux = (-st.dux) & 0xffff; st.dvx = (-st.dvx) & 0xffff;
    if (st.width > 320) st.width = 320;
    buildSteps(st.width);
  } else {
    st.width--;
    if (st.width < -320) st.width = -320;
    buildSteps(-st.width);
  }
  for (let row = st.top; ; ) { spanRow(dst, tex, texBase, row); if (++row === st.bottom) break; }
  return 1;
}
