// Glow lines (WRITEUP-asm.md section 5): lines and circle outlines drawn into a 320 x 200 buffer of *counts*, not colours; the scene's
// palette or shading table turns the counts into light. Every step stamps a small brush with unaligned 32-bit adds: 0x10201 adds
// 1, 2, 1 to three consecutive bytes and 0x100 adds 1 to the middle one. There is no saturation: a byte that passes 255 carries into
// the next byte of the same dword (and the carry out of the dword's top byte is lost), so the adds are done exactly that way, in the
// original order (overlapping dwords make the order matter once a count overflows).
//
// API (buf: a Uint8Array whose index 0 is the top-left pixel, stride 320):
//   glowLine(buf, x0, y0, x1, y1)          0x12acf0: clip to [3, 317] x [3, 197] and draw (brushes 0x11bfb7 / 0x11bf7e)
//   glowCircle(buf, cx, cy, r, spans)      0x12bc1c + 0x11bdff: circle outline of radius r (float32 arguments)
//   add32(buf, o, v)                       one dword add, as the asm does it
import { idiv, trunc, toInt, f32 } from '../core.js';

const W = 320, TOP = 3, BOTTOM = 197, LEFT = 3, RIGHT = 317;   // 0xc5 / 0x13d: the clipper keeps the 3-pixel brush inside

// `add dword [buf+o], v`: little-endian 32-bit add, carries between the four bytes, the last carry dropped.
// Bytes past the end of buf (the original writes into whatever follows the buffer) are dropped.
export function add32(m, o, v) {
  let c = 0;
  for (let k = 0; k < 4; k++, o++) {
    const s = m[o] + (v & 255) + c; v >>>= 8;
    if (o >= m.length) return;
    m[o] = s; c = s >> 8;
    if (!c && !v) return;
  }
}

// 0x11bfb7: x-major line from offset o, n steps to the right. slope = |dy/dx| in 16.16 (signed: negative = going up). The asm keeps
// the slope in the top half of a 32-bit accumulator (shl 16), so the carry out of bit 31 *is* the "next row" decision. A slope of
// exactly +-1.0 (0x10000) shifts to 0 and the line comes out horizontal: kept.
function brushX(m, o, slope, n) {
  if (n <= 0) return;
  let acc = 0;
  if (slope >= 0) {
    const step = (slope << 16) >>> 0;
    for (; n > 0; n--) {
      add32(m, o - 322, 0x100); add32(m, o - 2, 0x10201); add32(m, o + 318, 0x100);   // 1 / 1 2 1 / 1
      o++; acc += step; if (acc > 0xffffffff) { acc -= 0x100000000; o += W; }
    }
  } else {
    const step = ((-slope) << 16) >>> 0;
    for (; n > 0; n--) {                                         // going up: a taller brush, 1 / 1 2 1 / 1 2 1 / 1
      add32(m, o - 322, 0x100); add32(m, o - 2, 0x10201); add32(m, o + 318, 0x10201); add32(m, o + 638, 0x100);
      o++; acc += step; if (acc > 0xffffffff) { acc -= 0x100000000; o -= W; }
    }
  }
}

// 0x11bf7e: y-major line from offset o, n rows down; slope = dx/dy in 16.16 (signed), the column is acc >> 16 (arithmetic).
function brushY(m, o, slope, n) {
  let acc = 0;
  for (; n > 0; n--) {
    const p = o + (acc >> 16);
    add32(m, p - 322, 0x100); add32(m, p - 2, 0x10201); add32(m, p + 318, 0x100);
    o += W; acc = (acc + slope) | 0;
  }
}

// 0x12acf0: order the endpoints along the major axis, reject or clip against the box, then draw. The clipping moves an endpoint along
// the line with 16.16 divisions (C '/' truncating, as idiv); the minor-axis clip of the start point uses a multiply (imul, sar 16).
export function glowLine(m, x0, y0, x1, y1) {
  let dx = x1 - x0, dy = y1 - y0;
  if (dx === 0 && dy === 0) return;
  if (Math.abs(dy) < Math.abs(dx)) {                            // x-major
    if (dx < 0) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; dy = -dy; dx = -dx; }
    if (x0 >= RIGHT || x1 < LEFT) return;
    const slope = idiv(dy << 16, dx);
    if (dy < 0) {
      if (y0 <= TOP || y1 > BOTTOM) return;
      if (y0 > BOTTOM) { x0 -= idiv((y0 - BOTTOM) << 16, slope); y0 = BOTTOM; }
      if (y1 < TOP) x1 += idiv((TOP - y1) << 16, slope);
    } else {
      if (y0 >= BOTTOM || y1 < TOP) return;
      if (y0 < TOP) { x0 += idiv((TOP - y0) << 16, slope); y0 = TOP; }
      if (y1 > BOTTOM) x1 -= idiv((y1 - BOTTOM) << 16, slope);
    }
    if (x0 < LEFT) { y0 += Math.imul(LEFT - x0, slope) >> 16; x0 = LEFT; }
    if (x1 > RIGHT) x1 = RIGHT;
    brushX(m, y0 * W + x0, slope, x1 - x0);
  } else {                                                       // y-major
    if (dy < 0) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; dx = -dx; dy = -dy; }
    if (y0 >= BOTTOM || y1 < TOP) return;
    const slope = dy !== 0 ? idiv(dx << 16, dy) : 0;
    if (dx < 0) {
      if (x0 <= LEFT || x1 > RIGHT) return;
      if (x0 > RIGHT) { y0 -= idiv((x0 - RIGHT) << 16, slope); x0 = RIGHT; }
      if (x1 < LEFT) y1 += idiv((LEFT - x1) << 16, slope);
    } else {
      if (x0 >= RIGHT || x1 < LEFT) return;
      if (x0 < LEFT) { y0 += idiv((LEFT - x0) << 16, slope); x0 = LEFT; }
      if (x1 > RIGHT) y1 -= idiv((x1 - RIGHT) << 16, slope);
    }
    if (y0 < TOP) { x0 += Math.imul(TOP - y0, slope) >> 16; y0 = TOP; }
    if (y1 > BOTTOM) y1 = BOTTOM;
    brushY(m, y0 * W + x0, slope, y1 - y0);
  }
}

// 0x12bc1c: circle outline. For each row the half-width trunc(sqrt(r^2 - dy^2)) gives a left and a right column (clamped to 0..320,
// kept in a 200-row table at 0x248540), then 0x11bdff joins each row's column to the previous row's with a horizontal run of 0x10201
// adds, so steep parts of the circle stay connected. cx, cy, r are float32; the centre is shifted 2 left (the brush covers x..x+2).
// Runs at x = 318..320 spill into the next row's first bytes (the callers clear them, see the string-art layers).
export function glowCircle(m, cx, cy, r, spans = new Int32Array(400)) {
  const left = f32(cx + -2);
  let y0 = toInt(trunc(cy - r)), y1 = toInt(trunc((r + cy) + 2));
  if (y1 <= 0 || y0 >= 200) return;
  if (y0 < 0) y0 = 0;
  if (y1 > 200) y1 = 200;
  let dy = f32(y0 - cy);
  const r2 = f32(r * r);
  for (let y = y0; y < y1; y++) {
    const d2 = r2 - dy * dy, q = trunc(d2 >= 0 ? Math.sqrt(d2) : 0), qi = toInt(q);
    let a = toInt(trunc(left - q)), b = toInt(trunc(qi + left));
    a = a < 0 ? 0 : a > 320 ? 320 : a; b = b < 0 ? 0 : b > 320 ? 320 : b;
    spans[2 * y] = a; spans[2 * y + 1] = b;
    dy = f32(1 + dy);
  }
  glowSpans(m, spans, y0, y1);
}

// 0x11bdff: rows y0..y1-1 (at least one), each joins spans[2y] to the previous row's left column and spans[2y+1] to its right one
function glowSpans(m, spans, y0, y1) {
  let prevL = spans[2 * y0], prevR = spans[2 * y0 + 1], y = y0;
  do {
    const l = spans[2 * y], r = spans[2 * y + 1], row = y * W;
    for (let x = Math.min(prevL, l), e = Math.max(prevL, l); x <= e; x++) add32(m, row + x, 0x10201);
    for (let x = Math.min(prevR, r), e = Math.max(prevR, r); x <= e; x++) add32(m, row + x, 0x10201);
    prevL = l; prevR = r; y++;
  } while (y !== y1);
}
