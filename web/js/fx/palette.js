// Colour search on the 6-bit palette.
// 0x110474: index of the palette entry closest to (r, g, b), given in 11-bit fixed point (6-bit component << 5). Negative components
// are taken as 0, each component is divided by 32 (C '/', truncating), and the distance is the sum of squared differences (looked up
// in a table of squares at 0x15f6a8). The first entry with the smallest distance wins; an exact match returns at once.
export function nearestColour(pal, r, g, b) {
  r = r < 0 ? 0 : (r / 32) | 0; g = g < 0 ? 0 : (g / 32) | 0; b = b < 0 ? 0 : (b / 32) | 0;
  let best = 0x7fffffff, idx = 0;
  for (let c = 0; c < 256; c++) {
    const dr = pal[3 * c] - r, dg = pal[3 * c + 1] - g, db = pal[3 * c + 2] - b, dist = dr * dr + dg * dg + db * db;
    if (dist < best) { best = dist; idx = c; if (dist === 0) return c; }
  }
  return idx;
}

// 256-entry remap table to the photographic negative of every colour (63 - component), as 0x129d1c builds it for its inset
export function negativeTable(pal, table = new Uint8Array(256)) {
  for (let c = 0; c < 256; c++) table[c] = nearestColour(pal, (63 - pal[3 * c]) << 5, (63 - pal[3 * c + 1]) << 5, (63 - pal[3 * c + 2]) << 5);
  return table;
}
