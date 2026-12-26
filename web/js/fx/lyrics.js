// The sung words over scenes 3, 5 and 7 (0x12a34c: called with 0x17 = set up, 0x48 = clean up, or a buffer to draw into; its timer
// callback is 0x12a0d4). A word ("on your joints", "screw the", ...) is set in the blurred font (fontblur.raw) into a 256-wide strip,
// stretched across the screen through the grid expander with a vertical squash that changes every beat, brightened into the target
// through two byte tables, and the target keeps what was there (the words leave trails: the target is the scene's back buffer).
// Only the "word list" mode ([0x2473b8] = 0) is ported here: it is the one scene 5 runs (the other mode picks words by song order/row).
import { f32 } from '../core.js';
import { gridExpand, GRID_W, GRID_H } from './grid.js';
import { jitterBytes, shuffleJitter } from './jitter.js';

// 0x157dc0: the words, in the order they come
const WORDS = ['screw the', 'robot', 'with a spoon', 'because', 'it mings', 'for earth', 'put mustard', 'on your joints', 'for beauty', 'and strength'];
const FONT_W = 560, FONT_H = 96, FONT_CHARS = 'abcdefghijklmnopqrstuvwxyz';   // 0x157da8 -> the first 26 letters of 0x1510f1

// 0x129578 (run once at start-up): cut fontblur.raw (560 x 96) into glyphs. A column is blank when rows 29..59 are all <= 8; a glyph is
// the next run of non-blank columns at least 4 wide. Returns the glyph of each byte (null = blank, 8 wide) and the font picture.
export function buildFont(pak) {
  const img = pak.open('fontblur.raw').read(FONT_W * FONT_H);
  const blank = x => { for (let y = 29; y < 60; y++) if (img[y * FONT_W + x] > 8) return false; return true; };
  const glyphs = new Array(256).fill(null);
  let x = 0;
  for (let i = 0; i < 26; i++) {
    let start, w;
    do {
      while (blank(x) && x < FONT_W) x++;
      start = x;
      while (!blank(x) && x < FONT_W) x++;
      w = x - start;
    } while (w < 4);
    glyphs[FONT_CHARS.charCodeAt(i)] = { x: start, w };
  }
  return { img, glyphs };
}

const advance = (font, ch) => { const g = font.glyphs[ch]; return (g ? g.w : 8) + 1; };

// set-up (0x12a34c with 0x17). `st` keeps the module's globals between scenes (0x2473a0..0x2473b8, 0x157d94..0x157dbc): pass the
// previous scene's object, or one restored from the original's memory.
// The values at start-up (flip-0 snapshot), for the first scene that uses the module.
export const lyricsState = () => ({ next: 0, flash: 0, lastPos: -1, squash: 2, y: 40, x: 30, width: 0, big: false, byOrder: 0 });

export function lyricsInit(d, st) {
  if (!d.font) d.font = buildFont(d.pak);
  st.warp = new Uint8Array(65536);                              // [0x23efc4] (0x1187b4: a zeroed block from the scene arena)
  st.dim = new Uint8Array(256);                                 // 0x2473bc: what is already there, dimmed to 70 %
  for (let i = 0; i < 256; i++) st.dim[i] = Math.trunc(i * 0.7);
  st.curve = new Uint8Array(256);                               // 0x2474bc: rebuilt every frame
  st.strip = d.allocLow();                                      // [0x24739c]: the word, 256 x 96
  st.tick = () => lyricsTick(d, st);
  d.addCallback(st.tick);
  st.tick();
  st.redraw = true; st.word = 40; st.byOrder = 0;               // 0x2473ac, 0x2473b4, 0x2473b8
  return st;
}

export function lyricsDone(d, st) { d.removeCallback(st.tick); d.free(st.strip); }

// 0x12a34c with a buffer
export function lyricsDraw(d, st, dst, always = false) {
  const font = d.font, jit = jitterBytes(d);
  if (st.redraw) {
    st.redraw = false;
    if (st.byOrder) throw new Error('lyrics: the song-position word mode is not ported');
    const text = WORDS[st.next];                                // 0x157dc0[[0x2473a8]]
    st.text = text;
    let width = 0; for (let i = 0; i < text.length; i++) width += advance(font, text.charCodeAt(i));
    st.width = width;                                           // [0x2473a4]
    st.next = (st.next + 1) % 10;
    st.y = d.rand.next() % 0x90;                                // [0x157db8]
    st.x = d.rand.next() % (320 - width);                       // [0x157db0]
    st.strip.fill(0, 0, 0x6000);
    let x = 8;
    for (let i = 0; i < text.length; i++) {                     // glyphs 96 rows tall, copied from the font picture
      const g = font.glyphs[text.charCodeAt(i)];
      if (g) for (let y = 0; y < FONT_H; y++) st.strip.set(font.img.subarray(y * FONT_W + g.x, y * FONT_W + g.x + g.w), y * 256 + x);
      x += advance(font, text.charCodeAt(i));
    }
  }
  // where the strip goes: normally its own size at (x, y) shaken by the jitter bytes; on some beats ([0x2473a0]) twice as wide
  if (d.skip && !(always && d.drawFrom < Infinity)) return;   // not drawn (Demo.frames)
  const w = st.width;
  if (st.big) stretch(d, st, st.x - w, st.y - 0x38, 2 * w + st.x + jit[2] * 4, jit[3] * 4 + st.y + 0x70, w);
  else stretch(d, st, st.x + jit[0] * 2, st.y + jit[1] * 2, w + (jit[2] * 4 + st.x), jit[3] + st.y + 0x38, w);
  // 0x12a648: the brightness curve, a blend between identity and its negative by `flash` ([0x2473b0]), shifted by 5 * jitter[7]
  const keep = f32(1 - st.flash);
  for (let i = 0; i < 256; i++) {
    const b = i + jit[7] * 5;
    let v = Math.trunc(b * keep + (255 - b) * st.flash);
    st.curve[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  // 0x11c058: dst = curve[min(255, dim[dst] + warp / 2)]
  const { dim, curve, warp } = st;
  for (let i = 0; i < 64000; i++) { const s = dim[dst[i]] + (warp[i] >> 1); dst[i] = curve[s > 255 ? 255 : s]; }
}

// 0x129eac: grid for the expander that maps the strip (columns 0..width+16, texel rows 25..61 of the glyphs) onto the box (x0, y0) -
// (x1, y1). Grid rows inside the box sample rows 16 + 56 * (y - y0) / (y1 - y0); rows above/below it sample 25 - squash / 61 + squash
// (squash = [0x157db4], 0..11, redrawn each beat); the first and last grid rows always 25 and 61.
function stretch(d, st, x0, y0, x1, y1, width) {
  const g = d.grid, squash = st.squash, dx = x1 - x0, dy = y1 - y0, last = width + 16;
  const top = Math.trunc((y0 + 7) / 8), bottom = Math.trunc((y1 + 7) / 8);
  for (let row = 0, p = 0; row < GRID_H; row++) {
    let texRow;
    if (row === 0) texRow = 25;
    else if (row === 25) texRow = 61;
    else if (row <= top) texRow = 25 - squash;
    else if (row >= bottom) texRow = squash + 61;
    else texRow = f32((row * 8 - y0) * (56 / dy) + 16);
    const u = f32(texRow * 256);
    for (let col = 0; col < GRID_W; col++, p++) {
      let tx = f32(width / dx * (col * 8 - x0) + 8);
      if (0 > tx) tx = 0;
      if (tx > last) tx = last;
      g.u[p] = Math.trunc(u);
      g.v[p] = Math.trunc(tx * 256);
    }
  }
  gridExpand(g, st.strip, st.warp);
}

// 0x12a0d4, a timer callback: on each new song position, every 2 rows new jitter bytes, every 4 rows a new squash and sometimes a big
// placement or a toggled flash, every 32 rows a new word; the flash decays by 0.021 per tick.
function lyricsTick(d, st) {
  if (st.byOrder) throw new Error('lyrics: the song-position word mode is not ported');
  if (st.lastPos !== d.pos) {
    st.lastPos = d.pos;                                         // [0x157d94]
    if (!(st.lastPos & 1)) shuffleJitter(d);
    if (!(st.lastPos & 3)) {
      if (!(d.rand.next() & 15)) st.flash = st.flash > 0.5 ? 0 : 1;
      st.squash = d.rand.next() % 12;
      st.big = false;
      if ((d.rand.next() & 15) < 2) {
        st.y = d.rand.next() % 0x90;
        st.x = d.rand.next() % (320 - st.width);
        st.big = true;
      }
    }
    if (!(st.lastPos & 0x1f) && !st.byOrder) st.redraw = true;
  }
  if (0 < st.flash) st.flash = f32(st.flash + f32(-0.020999999716877937));
  if (0 > st.flash) st.flash = 0;
}
