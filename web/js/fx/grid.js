// The grid expanders (0x11d0dd plain, 0x11cddc shaded): a 41 x 26 grid of points, one per corner of the 40 x 25 blocks of 8 x 8
// pixels, gives texture coordinates (u, v, 8.8 fixed point) and, for the shaded one, a light level w (8.8). Inside each block the
// coordinates are interpolated: along a row by a step that itself changes linearly from one row to the next, so the four corners are
// met exactly (a bilinear patch done with additions only). The texture is 256 x 256, addressed tex[u * 256 + v].
//
// The asm keeps u and v in one 40-bit accumulator (edx + one more byte): v in bits 24-39, u in bits 0-15, and an 8-bit gap in
// between, preset to 0x80, which absorbs the carries and borrows of u so that u can wrap without disturbing v. The steps are added
// to the whole 40-bit value. Reproducing that (and not two separate counters) keeps the rare cases where the gap overflows exact.
export const GRID_W = 41, GRID_H = 26;
export const makeGrid = () => ({ u: new Int32Array(GRID_W * GRID_H), v: new Int32Array(GRID_W * GRID_H), w: new Int32Array(GRID_W * GRID_H) });

const M40 = 2 ** 40, M16 = 65536;
const wrap40 = x => { x %= M40; return x < 0 ? x + M40 : x; };
const pack = (u, v) => wrap40(u + v * 16777216);              // signed (du, dv) -> 40-bit step: u in the low bits, v * 2^24
const texel = (tex, a) => tex[(Math.floor(a / 256) & 255) * 256 + (Math.floor(a / 4294967296) & 255)];

function blockSetup(g, i) {                                     // the four corners of block i (top-left point index)
  const j = i + GRID_W;
  const du = (g.u[i + 1] - g.u[i]) >> 3, ddu = ((g.u[j + 1] - g.u[j]) - (g.u[i + 1] - g.u[i])) >> 6, dU = (g.u[j] - g.u[i]) >> 3;
  const dv = (g.v[i + 1] - g.v[i]) >> 3, ddv = ((g.v[j + 1] - g.v[j]) - (g.v[i + 1] - g.v[i])) >> 6, dV = (g.v[j] - g.v[i]) >> 3;
  return {
    start: (g.v[i] & 0xffff) * 16777216 + 0x800000 + (g.u[i] & 0xffff),
    step: pack(du, dv), stepStep: pack(ddu, ddv), down: pack(dU, dV),
  };
}

// 0x11d0dd: dst (320 x 200) = tex through the grid
export function gridExpand(g, tex, dst) {
  for (let by = 0; by < 25; by++) for (let bx = 0; bx < 40; bx++) {
    const b = blockSetup(g, by * GRID_W + bx);
    let row = b.start, step = b.step, o = by * 8 * 320 + bx * 8;
    for (let y = 0; y < 8; y++, o += 320) {
      let a = row;
      for (let x = 0; x < 8; x++) { dst[o + x] = texel(tex, a); a = (a + step) % M40; }
      row = (row + b.down) % M40; step = (step + b.stepStep) % M40;
    }
  }
}

// 0x11cddc: the same, each texel then looked up in a shading table at the interpolated light level: dst = shade[w * 256 + texel].
// w is a 16-bit 8.8 value; its steps are interpolated like u and v (low 16 bits only).
export function gridExpandShaded(g, tex, shade, dst) {
  for (let by = 0; by < 25; by++) for (let bx = 0; bx < 40; bx++) {
    const i = by * GRID_W + bx, j = i + GRID_W, b = blockSetup(g, i);
    let dw = ((g.w[i + 1] - g.w[i]) >> 3) & 0xffff;
    const ddw = (((g.w[j + 1] - g.w[j]) - (g.w[i + 1] - g.w[i])) >> 6) & 0xffff, dW = ((g.w[j] - g.w[i]) >> 3) & 0xffff;
    let row = b.start, step = b.step, wrow = g.w[i] & 0xffff, o = by * 8 * 320 + bx * 8;
    for (let y = 0; y < 8; y++, o += 320) {
      let a = row, w = wrow;
      for (let x = 0; x < 8; x++) { dst[o + x] = shade[(w >> 8) * 256 + texel(tex, a)]; a = (a + step) % M40; w = (w + dw) & 0xffff; }
      row = (row + b.down) % M40; step = (step + b.stepStep) % M40;
      wrow = (wrow + dW) & 0xffff; dw = (dw + ddw) & 0xffff;
    }
  }
}
