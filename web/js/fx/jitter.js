// 0x115494: the "jitter" bytes 0x19c630..0x19c64f, 32 small signed numbers redrawn (typically once per song row) by the scenes that
// shake something with the music. Each one is a random pick from a 16-entry table of signed bytes (0x152f10: 0 0 1 1 -1 -1 2 -2 6 -4
// 2 1 4 -1 -6 -2) scaled by 0.7 and truncated (fild word, fmul 0.7, __CHP, fistp; only the low byte is kept).
// The demo keeps them in d.jitter (Int8Array(32)); scenes read single entries (e.g. the finale reads 0x19c630 and 0x19c637).
const PICKS = new Int8Array([0, 0, 1, 1, -1, -1, 2, -2, 6, -4, 2, 1, 4, -1, -6, -2]);

export function jitterBytes(d) {
  if (!d.jitter) d.jitter = new Int8Array(32);
  return d.jitter;
}

export function shuffleJitter(d) {
  const j = jitterBytes(d);
  for (let i = 0; i < 32; i++) j[i] = Math.trunc(PICKS[d.rand.next() & 15] * 0.7);
}
