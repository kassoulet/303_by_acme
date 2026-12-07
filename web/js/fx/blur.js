// 0x11c91d: horizontal box blur with a running sum. For each output pixel the sum of `width` source bytes centred on it is kept up to
// date with one add and one subtract, and turned into a value through a table: table[sum] = (sum * step) >> 16, clamped, so the
// division by the width (and any gain) costs nothing. The asm keeps the sum in bx with 8-bit adds and carries (16-bit sum).
// src, dst: byte arrays with offsets; rows of `cols` pixels; the source has its own stride, the destination stride is 320
// (an immediate the demo patches through 0x11c9d4; every caller sets 320).
export function makeBlurTable(table, step, count) {
  let acc = 0;
  for (let i = 0; i < count; i++) { table[i] = (acc >>> 16) & 255; acc += step; if (acc >= 0x1000000) acc = 0xffffff; }
}
export function boxBlur(src, srcOff, srcStride, dst, dstOff, width, cols, rows, table) {
  for (let y = 0; y < rows; y++) {
    let s = srcOff + y * srcStride - (width >> 1), sum = 0;
    for (let i = 0; i < width; i++) sum = (sum + src[s + i]) & 0xffff;
    const o = dstOff + y * 320;
    for (let x = 0; x < cols; x++, s++) { dst[o + x] = table[sum]; sum = (sum + src[s + width] - src[s]) & 0xffff; }
  }
}
