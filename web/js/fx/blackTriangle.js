// 0x11f88b: a triangle filled with colour 0 - the hidden-surface pass of 0x123118 (wireframe objects: each face first blanks what
// the faces behind it drew, then draws its own three outlines as glow lines). It is 0x11ee85 (fx/triangles.js) with the texture
// machinery taken out: the same outcode rejection (y against 0..200, x against 0x1400000 although x is a plain integer, so only
// "all three left of 0" rejects), back-face test, vertex ordering, 16.16 edge walks clamped to 0..320 with their three-state
// machines, and the same "return 1 once past the back-face test" result; each row is then cleared with rep stosw / stosb between
// its two ends, whichever is on the left.
//
//   blackTriangle(tri, dst)   tri = [A, B, C], each {x, y} screen pixels (ints); dst = 320 x 200 bytes. Returns 1 when the triangle
//                             faces the viewer and got past the rejection tests ([0x156250]), else 0.
//
// The edge tables (0x156db8 / 0x1570d8) are shared with 0x11ee85 in the original; every row this filler clears is written by the
// current triangle's walks first, so a private copy changes nothing.
const ROWS = 200, XMAX = 0x1400000;
const left = new Int32Array(ROWS), right = new Int32Array(ROWS);

// 65536 / n truncated (the table 0x15c694, n = -1024..1024)
function recip(n) {
  if (n > 1024 || n < -1024) throw new Error('blackTriangle: reciprocal table index out of range ' + n);
  return n === 0 ? 0 : Math.trunc(65536 / n);
}

// right edge from y, `rows` rows (0x11fcxx, clamped twins): x in 16.16, clamped to 0 / 320 with the state machine of 0x11ee85
function walkRight(x, slope, y, rows) {
  let mode = x < 0 ? -1 : x > XMAX ? 1 : 0;
  do {
    if (mode === 0) { right[y] = x; x = (x + slope) | 0; if (x < 0) mode = -1; else if (x > XMAX) mode = 1; }
    else if (mode < 0) { right[y] = 0; x = (x + slope) | 0; if (x >= 0) mode = 0; }
    else { right[y] = XMAX; x = (x + slope) | 0; if (x <= XMAX) mode = 0; }
    y++;
  } while (--rows > 0);
}

const st = { top: 0, bottom: 0 };   // 0x157d58, 0x157d5c

function edgeRight(P, Q) {
  const slope = Math.imul(Q.x - P.x, recip(Q.y - P.y));
  let x = (P.x << 16) | 0, y = P.y, end = Q.y;
  if (y < 0) { x = (x - Math.imul(y, slope)) | 0; y = 0; st.top = 0; }
  if (end > 200) { end = 200; st.bottom = 200; }
  walkRight(x, slope, y, end - y);
}

export function blackTriangle(tri, dst) {
  let [A, B, C] = tri;
  const code = (v, max) => v < 0 ? -1 : v >= max ? 1 : 0;
  let s = code(A.y, 200) + code(B.y, 200) + code(C.y, 200);
  if (s === 3 || s === -3) return 0;
  s = code(A.x, XMAX) + code(B.x, XMAX) + code(C.x, XMAX);
  if (s === 3 || s === -3) return 0;
  if ((Math.imul(B.x - A.x, C.y - B.y) | 0) >= (Math.imul(B.y - A.y, C.x - B.x) | 0)) return 0;   // back face
  // from here on the result is 1 ([0x156250] = 1 at 0x11f968)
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
    if (A.y === C.y) return 1;
    if (A.y < C.y) shape = 'flatTop';
    else { [A, C] = [C, A]; shape = 'flatBottom'; }
  }
  st.top = A.y; st.bottom = C.y;
  if (C.y <= 0 || A.y >= 200) return 1;
  if (shape === 'general') {
    if (B.y > 0) edgeRight(A, B);
    if (B.y < 200) edgeRight(B, C);
  } else if (shape === 'flatBottom') {
    if (B.y > 0) edgeRight(A, B);
    if (C.x === B.x) return 1;
  } else {
    if (B.y < 200) edgeRight(B, C);
    if (A.x === B.x) return 1;
  }
  // 0x11fe35: the long edge A -> C into the left table
  const slope = Math.imul(C.x - A.x, recip(C.y - A.y));
  let x = (A.x << 16) | 0, y = A.y;
  if (y <= 0) { x = (x - Math.imul(y, slope)) | 0; y = 0; }
  let rows = (C.y > 200 ? 200 : C.y) - y, mode = x < 0 ? -1 : x > XMAX ? 1 : 0;
  do {
    left[y] = mode === 0 ? x : mode < 0 ? 0 : XMAX;
    x = (x + slope) | 0;
    if (mode === 0) { if (x < 0) mode = -1; else if (x > XMAX) mode = 1; }
    else if (mode < 0) { if (x >= 0) mode = 0; }
    else if (x <= XMAX) mode = 0;
    y++;
  } while (--rows > 0);
  if (st.top >= 200 || st.bottom <= 0) return 1;
  if (st.top < 0) st.top = 0;
  if (st.bottom > 200) st.bottom = 200;
  // 0x11fefa / 0x11ff6d: each row cleared from its leftmost end, (right - left) or (left - right) bytes
  for (let row = st.top; ; ) {
    const xl = left[row] >> 16, xr = right[row] >> 16, o = row * 320;
    if (xr > xl) dst.fill(0, o + xl, o + xr); else if (xl > xr) dst.fill(0, o + xr, o + xl);
    if (++row === st.bottom) break;
  }
  return 1;
}
