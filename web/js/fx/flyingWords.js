// The words of scene 6 (0x12d038's frame call and its helpers): a word is set in the outline font (fontout.raw) into rows 96..159 of a
// 256 x 256 texture, centred on column 128 (0x1299c0), a 41 x 26 grid maps it onto the screen as a plane seen at depth z with the
// camera's matrix (0x12c428), and the grid expander 0x11d256 adds it, saturating, into a buffer.
import { f32, trunc } from '../core.js';
import { GRID_W } from './grid.js';

// 0x129860 (run once at start-up): fontout.raw is 1024 x 64; each byte is divided by 8. A column is blank when its 64 bytes are all
// <= 1; the glyphs of 'a'..'z' are the successive runs of non-blank columns at least 4 wide.
export function buildOutlineFont(pak) {
  const img = pak.open('fontout.raw').read(0x10000).map(b => b >> 3);
  const blank = x => { for (let y = 0; y < 64; y++) if (img[y * 0x400 + x] > 1) return false; return true; };
  const glyphs = new Array(256).fill(null);
  let x = 0;
  for (let i = 0; i < 26; i++) {
    let start, w;
    do {
      while (blank(x) && x < 0x400) x++;
      start = x;
      while (!blank(x) && x < 0x400) x++;
      w = x - start;
    } while (w < 4);
    glyphs[97 + i] = { x: start, w };
  }
  return { img, glyphs };
}

// 0x1299c0: one glyph into the texture at offset `pen` (rows of 256), keeping the brighter byte; returns its width (12 if none)
function drawGlyph(font, tex, pen, ch) {
  const g = font.glyphs[ch];
  if (!g) return 12;
  for (let y = 0; y < 64; y++) {
    const s = g.x + y * 0x400, o = pen + y * 256;
    for (let c = 0; c < g.w; c++) if (tex[o + c] < font.img[s + c]) tex[o + c] = font.img[s + c];
  }
  return g.w;
}

// 0x12d201..0x12d2bf: clear rows 0x60..0x9f and set the word centred on column 0x80 (glyphs overlap by 4 pixels)
export function setWord(font, tex, word) {
  tex.fill(0, 0x6000, 0xa000);
  let width = 0;
  for (let i = 0; i < word.length; i++) { const g = font.glyphs[word.charCodeAt(i)]; width += (g ? g.w : 12) - 4; }
  let pen = 0x6080 - trunc(width / 2);
  for (let i = 0; i < word.length; i++) pen += drawGlyph(font, tex, pen, word.charCodeAt(i)) - 4;
}

// 0x12c428(x, y, ux, uy, vx, vy) (float32): the grid of a plane: screen point (column c, row r) of the 41 x 26 grid looks up
// texel u = 256 * clamp(q), v = 256 * clamp(p) (8.8), with p, q stepping by (ux, uy) along a row and starting at
// (vx, vy) * (r - 12.5) + 128 - (x, y) * 0.125 * 16 + (ux, uy) * -20 on each row. Clamped to 0..255.
export function planeGrid(g, x, y, ux, uy, vx, vy) {
  const x0 = x * 0.125, y0 = y * 0.125;
  const cx = f32(x0 * 16), cy = f32(y0 * 16);                   // [esp+0x2c], [esp+0x18]
  const ox = f32(ux * -20), oy = f32(uy * -20);                 // [esp+0x30], [esp+0x20]
  for (let r = 0; r < 26; r++) {
    const rr = r + -12.5;
    let p = f32(((vx * rr + ox) + 128) - cy);
    let q = f32(((vy * rr + oy) + 128) - cx);
    for (let c = 0, i = r * GRID_W; c < GRID_W; c++, i++) {
      let pc = p, qc = q;
      if (0 > pc) pc = 0;
      if (0 > qc) qc = 0;
      if (pc > 255) pc = 255;
      if (qc > 255) qc = 255;
      g.v[i] = trunc(pc * 256); g.u[i] = trunc(qc * 256);
      p = f32(p + ux); q = f32(q + uy);
    }
  }
}

// The grid expander's per-block set-up (as in fx/grid.js: u and v in one 40-bit accumulator, v in bits 24-39, u in bits 0-15, an
// 8-bit gap preset to 0x80 between them).
const M40 = 2 ** 40;
const wrap40 = x => { x %= M40; return x < 0 ? x + M40 : x; };
const pack = (u, v) => wrap40(u + v * 16777216);
function blockSetup(g, i) {
  const j = i + GRID_W;
  const du = (g.u[i + 1] - g.u[i]) >> 3, ddu = ((g.u[j + 1] - g.u[j]) - (g.u[i + 1] - g.u[i])) >> 6, dU = (g.u[j] - g.u[i]) >> 3;
  const dv = (g.v[i + 1] - g.v[i]) >> 3, ddv = ((g.v[j + 1] - g.v[j]) - (g.v[i + 1] - g.v[i])) >> 6, dV = (g.v[j] - g.v[i]) >> 3;
  return {
    start: (g.v[i] & 0xffff) * 16777216 + 0x800000 + (g.u[i] & 0xffff),
    step: pack(du, dv), stepStep: pack(ddu, ddv), down: pack(dU, dV),
  };
}
const uByte = a => Math.floor(a / 256) & 255, vByte = a => Math.floor(a / 4294967296) & 255;

// 0x11d256: dst = min(255, dst + texel), through the grid. Unlike 0x11d0dd, each texel's column byte (v) is read *after* the
// accumulator has stepped (the asm does `add edx, step; adc bl, cl` before the load, but took the row byte bh before the add), so
// pixels 0..6 of a block row read tex[u(k) * 256 + v(k + 1)]; the 8th reads tex[u(7) * 256 + v(7)] (its adc comes after the load).
export function gridAddSaturate(g, tex, dst) {
  for (let by = 0; by < 25; by++) for (let bx = 0; bx < 40; bx++) {
    const b = blockSetup(g, by * GRID_W + bx);
    let row = b.start, step = b.step, o = by * 8 * 320 + bx * 8;
    for (let y = 0; y < 8; y++, o += 320) {
      let a = row;
      for (let x = 0; x < 8; x++) {
        const next = (a + step) % M40;
        const t = tex[uByte(a) * 256 + (x < 7 ? vByte(next) : vByte(a))];
        const s = dst[o + x] + t;
        dst[o + x] = s > 255 ? 255 : s;
        a = next;
      }
      row = (row + b.down) % M40; step = (step + b.stepStep) % M40;
    }
  }
}
