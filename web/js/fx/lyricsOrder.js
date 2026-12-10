// The sung words (0x12a34c, see fx/lyrics.js) with both word modes: [0x2473b8] = 0 takes the next word of the list every 32 song rows
// (what fx/lyrics.js does), [0x2473b8] = 1 shows the word sung at this point of the song: on each new song position the timer callback
// 0x12a0d4 looks the (order, row) pair up in a 41-entry cue table (rows 0x157de8, orders 0x157e8c, words 0x157f30) and asks for a
// redraw when it finds a new cue. Scene 19 (scenes/office.js: "... can never be surpassed by you") runs in mode 1.
// Same API and state object as fx/lyrics.js (d.lyrics: next, flash, lastPos, squash, y, x, width, big, byOrder, word, redraw):
//   const st = lyricsInit(d, d.lyrics);   // 0x12a34c(0x17): sets byOrder = 0, the caller sets st.byOrder = 1 afterwards (0x131a36)
//   lyricsDraw(d, st, dst);               // 0x12a34c(buffer)
//   lyricsDone(d, st);                    // 0x12a34c(0x48)
// The stretch, brightness curve and blend are fx/lyrics.js's lyricsDraw, called once the word strip is up to date.
import { f32 } from '../core.js';
import { buildFont, lyricsDraw as drawStrip } from './lyrics.js';
import { shuffleJitter } from './jitter.js';

// 0x157dc0: mode 0's word list
const WORDS = ['screw the', 'robot', 'with a spoon', 'because', 'it mings', 'for earth', 'put mustard', 'on your joints', 'for beauty', 'and strength'];

// mode 1's cues: [row, order, word] (0x157de8[i], 0x157e8c[i], 0x157f30[i]). The 41st entry (row 0, order 0, "") is a terminator:
// the search runs over all 41 but index 40 means "no cue" (0x12a14c), so it can never be picked.
const CUES = [
  [8, 15, 'nothing is'], [22, 15, 'as hard'], [26, 15, 'as me'], [40, 15, 'hiding'], [50, 15, 'in the dark'], [62, 15, "you'll see"],
  [8, 16, 'every'], [18, 16, 'turn'], [22, 16, 'i'], [26, 16, 'take'], [30, 16, 'is fast'], [40, 16, 'every move'], [54, 16, 'cannot be'], [62, 16, 'surpassed'],
  [8, 31, 'once'], [16, 31, 'you know'], [24, 31, 'what'], [28, 31, 'i control'], [40, 31, 'i have'], [50, 31, 'power'], [58, 31, 'over'], [62, 31, 'your soul'],
  [7, 32, 'at last'], [16, 32, 'you see'], [24, 32, 'that'], [28, 32, 'all i do'], [38, 32, 'can never'], [50, 32, 'be surpassed'], [58, 32, 'by you'],
  [0, 17, 'chill'], [18, 17, 'like you'], [22, 17, 'never'], [32, 17, 'feel'], [50, 17, 'like you'], [54, 17, 'never'],
  [0, 18, 'live'], [18, 18, 'like you'], [22, 18, 'never'], [32, 18, 'did'], [38, 18, 'before'],
  [0, 0, ''],
];
const NO_CUE = 40;

export function lyricsInit(d, st) {                             // 0x12a34c(0x17)
  if (!d.font) d.font = buildFont(d.pak);
  st.warp = new Uint8Array(65536);                              // [0x23efc4]
  st.dim = new Uint8Array(256);                                 // 0x2473bc: i * 0.7
  for (let i = 0; i < 256; i++) st.dim[i] = Math.trunc(i * 0.7);
  st.curve = new Uint8Array(256);                               // 0x2474bc
  st.strip = d.allocLow();                                      // [0x24739c]
  st.tick = () => lyricsTick(d, st);
  d.addCallback(st.tick);
  st.tick();                                                    // runs in the mode the previous scene left ([0x2473b8])
  st.redraw = true; st.word = NO_CUE; st.byOrder = 0;           // 0x2473ac, 0x2473b4, 0x2473b8
  return st;
}

export function lyricsDone(d, st) { d.removeCallback(st.tick); d.free(st.strip); }

export function lyricsDraw(d, st, dst) {                        // 0x12a34c(buffer)
  if (st.redraw) {                                              // 0x12a40e..0x12a5a2
    st.redraw = false;
    setWord(d, st, st.byOrder ? CUES[st.word][2] : WORDS[st.next]);
  }
  drawStrip(d, st, dst);                                        // the strip is current: fx/lyrics.js does the rest
}

// the word into the 256 x 96 strip (8 columns in), glyphs from the blurred font, 8 + 1 columns for a character without a glyph
function setWord(d, st, text) {
  const font = d.font, advance = ch => { const g = font.glyphs[ch]; return (g ? g.w : 8) + 1; };
  st.text = text;
  let width = 0; for (let i = 0; i < text.length; i++) width += advance(text.charCodeAt(i));
  st.width = width;                                             // [0x2473a4]
  st.next = (st.next + 1) % 10;                                 // [0x2473a8] moves on in both modes
  st.y = d.rand.next() % 0x90;                                  // [0x157db8]
  st.x = d.rand.next() % (320 - width);                         // [0x157db0]
  st.strip.fill(0, 0, 0x6000);
  let x = 8;
  for (let i = 0; i < text.length; i++) {
    const g = font.glyphs[text.charCodeAt(i)];
    if (g) for (let y = 0; y < 96; y++) st.strip.set(font.img.subarray(y * 560 + g.x, y * 560 + g.x + g.w), y * 256 + x);
    x += advance(text.charCodeAt(i));
  }
}

// 0x12a0d4, the timer callback. The song's (order, row) are [0x19b84c] / [0x19b850], written with the song position by 0x1133b0 at
// every tick: position = 2 * (order * 64 + row) - 2 ([0x249a04] = 0), so they are recovered from d.pos.
function lyricsTick(d, st) {
  if (st.lastPos !== d.pos) {
    if (st.byOrder) {
      const k = (d.pos + 2) >> 1, row = k & 63;
      let order = k >> 6;
      if (order === 0x15 || order === 0x19 || order === 0x1b) order = 0x11;   // repeats of the "chill like you never feel" patterns
      if (order === 0x16 || order === 0x1a || order === 0x1c) order = 0x12;
      let cue = CUES.findIndex(c => c[0] === row && c[1] === order);
      if (cue < 0) cue = NO_CUE;
      if (cue !== NO_CUE && cue !== st.word) { st.word = cue; st.redraw = true; }
    }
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
