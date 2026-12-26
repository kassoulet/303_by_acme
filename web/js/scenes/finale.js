// Scene 20 (script 0x13203f..0x1321cc, scene function 0x12a840, frames 4283-5207): the end of the demo.
// A wall of 5 x 7 icons (guns, globes, telephones, question marks: final.raw rows 70-109), redrawn every frame at a third of their
// brightness and reshuffled 16 at a time on every 4th song row; on each pattern start a horizontal band of final.raw (four bands, the
// last one the TB-303 photograph, 200 rows) is box blurred with a width that narrows from 64 to the music's jitter and laid over the
// wall (brighter pixel wins). The result is mixed into the previous frame (feedback: old * 0.65 + new / 2) and remapped through a
// contrast/negative curve. From the 4th band on the palette fades to black, which ends the scene and the demo.
//
// Script (0x13203f): set up (0x12a840(0x17)), DAC all white, fade level 0x8000 (white) -> 0x4000 at 100 per tick, then
// draw + flip the work screen until the fade level reaches 0, clean up (0x12a840(0x48)).
import { f32, trunc, idiv, toInt } from '../core.js';
import { makeBlurTable, boxBlur } from '../fx/blur.js';
import { jitterBytes, shuffleJitter } from '../fx/jitter.js';

const ICON_X = [3, 48, 99, 140, 177, 228, 272, 293];    // 0x157fd4: where each of the 8 icons starts in final.raw (columns)
const ICON_W = [37, 43, 34, 29, 42, 37, 14, 25];        // 0x157ff4: icon widths
const ICON_ROW = 70, ICON_H = 40;                       // final.raw + 0x5780: the icon strip, rows 70-109
const BANDS = [[1, 31], [32, 32], [124, 26], [150, 200]];   // 0x158014: (first row, rows) of the band shown in each phase
const PIC_SIZE = 0x1b580;                               // final.raw: 320 x 350

// 0x11c01e: copy a block of 40 rows (stride 320 both sides), every byte divided by 8. The asm moves dwords (shr eax,3 then
// and 0x1f1f1f1f), so the width is rounded up to a multiple of 4 and the extra bytes are copied too.
export function copyDiv8(src, srcOff, dst, dstOff, width) {
  const w = (width + 3) & ~3;
  for (let y = 0; y < ICON_H; y++) {
    const s = srcOff + y * 320, o = dstOff + y * 320;
    for (let x = 0; x < w; x++) dst[o + x] = src[s + x] >> 3;
  }
}

// 0x11c058: feedback mix. out = curve[min(255, decay[old] + (new >> 1))], over the 64000 bytes; the asm adds two bytes and
// saturates on the carry (jae / mov dl,0xff), and halves 4 pixels at once (shr ebx,1 + and 0x7f7f7f7f).
export function feedbackMix(src, dst, decay, curve) {
  for (let i = 0; i < 64000; i++) {
    const v = decay[dst[i]] + (src[i] >> 1);
    dst[i] = curve[v > 255 ? 255 : v];
  }
}

export function* finale(d) {
  // ---- set up (0x12a840 with eax = 0x17)
  const decay = new Uint8Array(256);                    // 0x2473bc: i * 0.65
  for (let i = 0; i < 256; i++) decay[i] = toInt(trunc(i * 0.65)) & 255;
  // the C heap (0x1186e8): the picture, the blur output, the blur table, the screen. The picture and the blur output are one
  // array, as the allocator lays them out (0x41f2488 and 0x420da08, back to back): the last band's blur reads up to 32 bytes past
  // the end of the picture, which are the start of the blur output (the band's first rows, just written). Kept for faithfulness: with
  // a gap of zeros instead, frames 4283-5207 are still all exact (the bytes there are near black).
  const heap = new Uint8Array(2 * PIC_SIZE);
  const pic = heap.subarray(0, PIC_SIZE), blurred = heap.subarray(PIC_SIZE);
  const blurTable = new Uint8Array(0x4000);
  const screen = new Uint8Array(64000);
  const pal = d.vga.pal;                                // grey ramp: colour c = (c/4, c/4, c/4)
  for (let c = 0; c < 256; c++) pal[3 * c] = pal[3 * c + 1] = pal[3 * c + 2] = c >> 2;
  pic.set(d.pak.open('final.raw').read(PIC_SIZE));
  let phase = -1;                                       // 0x2475e0: which band (-1 = none yet)
  const wall = new Uint8Array(35);                      // 0x2475bc: icon number of each of the 5 x 7 cells
  for (let i = 0; i < 35; i++) wall[i] = d.rand.next() & 7;
  const iconX = ICON_W.map(w => (45 - w) >> 1);         // 0x23efd8: centre each icon in its 45-pixel cell
  let blurWidth = 0xc0, blurGoal = 0;                   // 0x2475e4 / 0x2475e8: blur width * 3 and where it is heading
  let lastPos = -1;                                     // 0x157d98 (only this scene uses it; -1 in the data segment)
  const jitter = jitterBytes(d);
  const L = d.lyrics ??= { flash: 0 };                  // 0x2473b0 = the sung words' `flash` (fx/lyrics.js): 0 = normal, 1 = negative, decays by 0.021 per tick

  // 0x12a6d8: the timer callback
  const tick = () => {
    if (lastPos !== d.pos) {
      lastPos = d.pos;
      shuffleJitter(d);                                 // 0x115494
      if ((lastPos & 3) === 0) {                        // every 4th row
        if ((d.rand.next() & 0x1f) === 0) L.flash = L.flash > 0.5 ? 0 : 1;   // 1 in 32: flip to (or back from) the negative
        for (let n = 0; n < 16; n++) {                  // reshuffle 16 cells
          const icon = d.rand.next() & 7, row = d.rand.next() % 5, col = d.rand.next() % 7;
          wall[row * 7 + col] = icon;
        }
      }
      if ((lastPos & 0x3f) === 0 && phase < 3) { blurGoal = 0; phase++; blurWidth = 0xc0; }   // pattern start: next band, blurred
      if ((lastPos & 0x3f) > 0x32 && phase < 3) blurGoal = 0x400;                             // its last rows: blur it away
    }
    if (blurWidth < blurGoal) blurWidth += 3;
    if (blurWidth > blurGoal) blurWidth -= 2;
    if (0 < L.flash) L.flash = f32(L.flash + f32(-0.021));
    if (0 > L.flash) L.flash = 0;
  };
  d.addCallback(tick);

  // ---- the script's own set-up after 0x12a840(0x17): white, then fade down to normal
  const v = d.vga;
  v.level = 0x8000; v.speed = 0; v.scale = 1; v.white();
  d.b840 = 0; v.target = 0x4000; v.speed = 100;

  const curve = new Uint8Array(256);                    // 0x2474bc
  do {
    if (phase > 2) { v.speed = 10; v.target = 0; }     // the photograph: fade to black
    if (d.skip) { yield d.work; continue; }
    // ---- a frame (0x12a840 with eax = the work screen)
    screen.fill(0);
    for (let row = 0; row < 5; row++)
      for (let col = 0; col < 7; col++) {
        const icon = wall[row * 7 + col];
        copyDiv8(pic, ICON_ROW * 320 + ICON_X[icon], screen, row * ICON_H * 320 + col * 45 + iconX[icon], ICON_W[icon]);
      }
    if (phase >= 0) {
      let w = idiv(blurWidth, 3);
      if (w < 10) w += 3 * jitter[0];                   // narrow: shake with the music (0x19c630)
      if (w < 64) {
        const width = Math.abs(w) + 1, [y0, rows] = BANDS[phase];
        makeBlurTable(blurTable, idiv(0x10000 - 1000 * width, width), 0x4000);
        boxBlur(pic, y0 * 320, 320, blurred, 0, width, 320, rows, blurTable);
        const top = (100 - idiv(rows, 2)) * 320;        // centred on row 100; the brighter pixel wins
        for (let i = 0; i < rows * 320; i++) if (screen[top + i] < blurred[i]) screen[top + i] = blurred[i];
      }
    }
    // the curve: contrast 1 + 0.2 * |jitter 0x19c637| (clamped at 255), then a mix toward the negative by L.flash
    const contrast = Math.abs(jitter[7]) * 0.2 + 1, neg = L.flash;
    for (let i = 0; i < 256; i++) {
      let c = toInt(trunc(contrast * i)); if (c > 255) c = 255;
      let o = toInt(trunc((1 - neg) * c + neg * (255 - c)));
      if (o < 0) o = 0; if (o > 255) o = 255;
      curve[i] = o;
    }
    feedbackMix(screen, d.work, decay, curve);
    yield d.work;
  } while (0 < v.level);                                // 0x1321ab
  d.removeCallback(tick);                               // 0x12a840(0x48)
}
