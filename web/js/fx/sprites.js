// 0x11c5e3: a square picture (side `side` bytes, 128 in scene 7) scaled to size x size pixels onto the 320 x 200 dst, each texel
// looked up in a shading table row (shade[level * 256 + texel]); 0 after the lookup is transparent.
//   scaledSprite(src, side, shade, level, size, x, y, dst)
// What the asm does, kept because it decides pixels:
//  - the step is 0x800000 / size (16.16 texels per pixel, unsigned divide): the integer part is added per pixel, the fraction only
//    through its high byte (bits 8-15) into an 8-bit accumulator that restarts at 0 on every row; down the rows the same byte
//    accumulates in another 8-bit register that is never reset;
//  - the rows clipped at the top skip trunc(-y * step) >> 16 whole rows, the columns clipped at the left skip (x * step) >> 16 texels
//    (an arithmetic shift of a negative product);
//  - the columns are drawn 4 at a time from the next multiple of 4: a sprite starting at x > 0 with x & 3 != 0 skips
//    (4 - x & 3) * step >> 16 texels first (table 0x11c73e = 0, 3, 2, 1); the right edge (min(x + size, 320)) is rounded down to whole
//    groups of 4;
//  - limits: nothing if y > 200, y + size < 0, x > 316, x + size < 4.
export const spriteStats = { outside: 0 };   // texel reads outside src (would read the neighbouring heap block in the original)
export function scaledSprite(src, side, shade, level, size, x, y, dst) {
  const packed = (level << 16) + size;
  if ((packed | 0) <= 0) return;
  const row0 = level * 256, step = Math.floor(0x800000 / size) >>> 0;
  const intStep = step >>> 16, fracByte = (step >>> 8) & 0xff;
  let s = 0;
  let bottom = size + y;
  if (y > 200 || bottom < 0) return;
  if (y < 0) { s += (Math.floor(Math.imul(-y, step) / 65536) | 0) * side; y = 0; }
  if (bottom > 200) bottom = 200;
  let rows = bottom - y;
  if (rows <= 0) return;
  rows &= 0xff;
  let right = size + x;
  if (x > 316 || right < 4) return;
  if (x < 0) { s -= Math.imul(x, step) >> 16; x = 0; }
  else if (x & 3) s += Math.imul([0, 3, 2, 1][x & 3], step) >> 16;
  x = (x + 3) & ~3;
  if (right > 320) right = 320;
  let groups = right - x;
  if (groups <= 0) return;
  groups >>>= 2;
  if (groups === 0) return;
  let o = y * 320 + x, vacc = 0;
  for (let r = rows || 256; r > 0; r--) {
    let t = s, hacc = 0, p = o;
    for (let n = groups * 4; n > 0; n--, p++) {
      if (t < 0 || t >= src.length) spriteStats.outside++;
      const c = shade[row0 + src[t]];
      hacc += fracByte; t += intStep + (hacc >> 8); hacc &= 0xff;
      dst[p] = c !== 0 ? c : dst[p];
    }
    o += 320;
    vacc += fracByte; s += (intStep + (vacc >> 8)) * side; vacc &= 0xff;
  }
}
