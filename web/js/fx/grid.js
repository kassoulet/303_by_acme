// The grid expanders (0x11d0dd plain, 0x11cddc shaded): a 41 x 26 grid of points, one per corner of the 40 x 25 blocks of 8 x 8
// pixels, gives texture coordinates (u, v, 8.8 fixed point) and, for the shaded one, a light level w (8.8). Inside each block the
// coordinates are interpolated: along a row by a step that itself changes linearly from one row to the next, so the four corners are
// met exactly (a bilinear patch done with additions only). The texture is 256 x 256, addressed tex[u * 256 + v].
//
// The asm keeps u and v in one 40-bit accumulator (edx + one more byte): v in bits 24-39, u in bits 0-15, and an 8-bit gap in
// between, preset to 0x80, which absorbs the carries and borrows of u so that u can wrap without disturbing v. The steps are added
// to the whole 40-bit value. Reproducing that (and not two separate counters) keeps the rare cases where the gap overflows exact.
// Here the accumulator is two integers, its low 24 bits (u and the gap) and its high 16 (v), with the carry from one to the other.
export const GRID_W = 41, GRID_H = 26;
export const makeGrid = () => ({ u: new Int32Array(GRID_W * GRID_H), v: new Int32Array(GRID_W * GRID_H), w: new Int32Array(GRID_W * GRID_H) });

const LOW = 0xffffff;
// the block's start value and steps: (lo, hi) pairs, for the first pixel, the step along a row, the change of that step from one row to
// the next, and the step down the left edge
let startLo, startHi, stepLo, stepHi, bendLo, bendHi, downLo, downHi;
function blockSetup(g, i) {                                     // the four corners of block i (top-left point index)
  const { u, v } = g, j = i + GRID_W;
  const du = (u[i + 1] - u[i]) >> 3, ddu = ((u[j + 1] - u[j]) - (u[i + 1] - u[i])) >> 6, dU = (u[j] - u[i]) >> 3;
  const dv = (v[i + 1] - v[i]) >> 3, ddv = ((v[j + 1] - v[j]) - (v[i + 1] - v[i])) >> 6, dV = (v[j] - v[i]) >> 3;
  startLo = 0x800000 + (u[i] & 0xffff); startHi = v[i] & 0xffff;
  stepLo = du & LOW; stepHi = (dv + (du >> 24)) & 0xffff;       // a negative u step borrows from v
  bendLo = ddu & LOW; bendHi = (ddv + (ddu >> 24)) & 0xffff;
  downLo = dU & LOW; downHi = (dV + (dU >> 24)) & 0xffff;
}

// 0x11d0dd: dst (320 x 200) = tex through the grid
export function gridExpand(g, tex, dst) {
  for (let by = 0; by < 25; by++) for (let bx = 0; bx < 40; bx++) {
    blockSetup(g, by * GRID_W + bx);
    let rowLo = startLo, rowHi = startHi, sLo = stepLo, sHi = stepHi, o = by * 8 * 320 + bx * 8;
    for (let y = 0; y < 8; y++, o += 320) {
      let lo = rowLo, hi = rowHi;
      for (let x = 0; x < 8; x++) {
        dst[o + x] = tex[(lo & 0xff00) | (hi >> 8)];
        lo += sLo; hi = (hi + sHi + (lo >> 24)) & 0xffff; lo &= LOW;
      }
      rowLo += downLo; rowHi = (rowHi + downHi + (rowLo >> 24)) & 0xffff; rowLo &= LOW;
      sLo += bendLo; sHi = (sHi + bendHi + (sLo >> 24)) & 0xffff; sLo &= LOW;
    }
  }
}

// 0x11cddc: the same, each texel then looked up in a shading table at the interpolated light level: dst = shade[w * 256 + texel].
// w is a 16-bit 8.8 value; its steps are interpolated like u and v (low 16 bits only).
export function gridExpandShaded(g, tex, shade, dst) {
  const lights = g.w;
  for (let by = 0; by < 25; by++) for (let bx = 0; bx < 40; bx++) {
    const i = by * GRID_W + bx, j = i + GRID_W;
    blockSetup(g, i);
    let dw = ((lights[i + 1] - lights[i]) >> 3) & 0xffff;
    const ddw = (((lights[j + 1] - lights[j]) - (lights[i + 1] - lights[i])) >> 6) & 0xffff, dW = ((lights[j] - lights[i]) >> 3) & 0xffff;
    let rowLo = startLo, rowHi = startHi, sLo = stepLo, sHi = stepHi, wrow = lights[i] & 0xffff, o = by * 8 * 320 + bx * 8;
    for (let y = 0; y < 8; y++, o += 320) {
      let lo = rowLo, hi = rowHi, w = wrow;
      for (let x = 0; x < 8; x++) {
        dst[o + x] = shade[(w & 0xff00) | tex[(lo & 0xff00) | (hi >> 8)]];
        lo += sLo; hi = (hi + sHi + (lo >> 24)) & 0xffff; lo &= LOW; w = (w + dw) & 0xffff;
      }
      rowLo += downLo; rowHi = (rowHi + downHi + (rowLo >> 24)) & 0xffff; rowLo &= LOW;
      sLo += bendLo; sHi = (sHi + bendHi + (sLo >> 24)) & 0xffff; sLo &= LOW;
      wrow = (wrow + dW) & 0xffff; dw = (dw + ddw) & 0xffff;
    }
  }
}
