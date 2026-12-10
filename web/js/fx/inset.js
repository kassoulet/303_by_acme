// Picture in picture (WRITEUP-effects.md 3.3), used by scenes 2 and 16.
//   shrink3(src, remap, dst, dstOff)        0x11c0d6: every 3rd pixel of every 3rd row of a 320 x 200 picture -> 108 x 67, each
//                                           pixel through a 256-byte remap table, written with stride 320
//   copyFramed(src, srcOff, dst, dstOff, w, h)   0x11c117: copy w x h (stride 320) with a one-pixel frame of colour 255 around it
//   Inset: 0x129d1c, the routine the scenes call: set-up (0x17: grows from nothing, 0x2b: full size at once; remap = identity or the
//   negative of the palette), tick (0x129ce4, timer callback: size += 0.01 up to 1.0), draw(src, dst, dstOff)
import { f32, f32bits, trunc, toInt } from '../core.js';
import { negativeTable } from './palette.js';

export function shrink3(src, remap, dst, dstOff) {
  // the asm packs 4 pixels per dword: 27 dwords = 108 pixels per row (reading 324 source bytes, i.e. 1 pixel into the next row), 67 rows
  for (let y = 0; y < 67; y++) for (let x = 0; x < 108; x++) dst[dstOff + y * 320 + x] = remap[src[y * 960 + x * 3]];
}

export function copyFramed(src, srcOff, dst, dstOff, w, h) {
  if (w === 0 || h === 0) return;
  dst.fill(255, dstOff - 321, dstOff - 321 + w + 2);                       // top edge, one pixel wider on each side
  for (let y = 0; y < h; y++) {
    const s = srcOff + y * 320, o = dstOff + y * 320;
    dst[o - 1] = 255; dst.set(src.subarray(s, s + w), o); dst[o + w] = 255;
  }
  dst.fill(255, dstOff + h * 320 - 1, dstOff + h * 320 + w + 1);          // bottom edge
}

export class Inset {
  // mode 0x17 or 0x2b; negative = the script's edx (1: remap to the negative of the palette, else identity)
  constructor(d, mode, negative) {
    this.size = mode === 0x17 ? 0 : 1;                                        // float32 at 0x247398
    this.buf = d.allocLow();                                                  // 0x23efc0: remap table, then the shrunk picture at +0x100
    if (negative === 1) negativeTable(d.vga.pal, this.buf);
    else for (let c = 0; c < 256; c++) this.buf[c] = c;
    this.tick = () => {                                                       // 0x129ce4 (compares the float's bits as an int)
      if (f32bits(this.size) < 0x3f800000) this.size = f32(this.size + f32(0.01));
      if (f32bits(this.size) > 0x3f800000) this.size = 1;
    };
    d.addCallback(this.tick);
  }
  done(d) { d.removeCallback(this.tick); d.free(this.buf); }
  // 0x129d1c(src, dst + dstOff): the picture shrinks into the middle of the 106 x 66 inset and grows back to full size
  draw(src, dst, dstOff) {
    const s = this.size, img = 0x100;
    shrink3(src, this.buf, this.buf, img);
    const x = toInt(trunc((1 - s) * 53)), y = toInt(trunc((1 - s) * 33)), h = toInt(trunc(s * 66)), w = toInt(trunc(s * 106));
    const off = y * 320 + x;
    copyFramed(this.buf, img + off, dst, dstOff + off, w, h);
  }
}
