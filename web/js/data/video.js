// The demo's video codec (WRITEUP-asm.md section 1): a stream of LZW-packed frames (HARL.LZW, VS.LZW, ALEX.LZW), each one a 160 x 96
// luminance plane and two 80 x 48 colour planes, coded as 4x4 blocks of quantised transform coefficients. Decoding is table-driven
// (no multiplications at run time): the tables are built once per file by 0x112ccc from the file's first byte (the quality q).
//
//   const v = new Video(bytes);         // 0x112ccc: open the file, read q, build the tables
//   v.rewind();                          // 0x111308(file, 1): back to the first frame (restart the LZW, skip the q byte)
//   v.decodeLuma(Y);                     // 0x113174: 0x3c00 bytes of records -> Y (Uint8Array(160 * 96))
//   v.decodeChroma(C);                   // 0x1131ac: 2 x 0xf00 bytes of records -> C (A plane at 0, B plane at 0xf00, 80 x 48 each)
//   v.render(Y, C, dst, at);             // 0x11b819: the planes -> 320 x 192 dithered pixels at dst[at..] (palette: see videoPalette)
import { LzwStream } from './lzw.js';

export const LUMA_W = 160, LUMA_H = 96, CHROMA_W = 80, CHROMA_H = 48, CHROMA_B = 0xf00;

// 0x152dac: the 4x4 Bayer matrix (dither thresholds, row by row)
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// 0x11b648: where the 16 bytes of a block record go (zigzag scan) and which dequantisation table each uses (its anti-diagonal)
const ZIGZAG = [0, 1, 4, 8, 5, 2, 3, 6, 9, 12, 13, 10, 7, 11, 14, 15];
const DIAGONAL = [0, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 6];

const sbyte = i => (i << 24) >> 24;

export class Video {
  constructor(bytes) {
    this.bytes = bytes;
    this.lzw = new LzwStream(bytes);
    const q = this.lzw.read(1)[0];                              // 0x1115f8: the quality byte
    this.q = q;
    // dequantisation: 8 tables of 256 bytes ([0x1978c4]); table t scales a signed coefficient byte by ((t+1) * q + 2) / 4 (the
    // constant is 0.2499937501562461, just under 1/4), truncated, low byte kept
    this.dequant = new Uint8Array(8 * 256);
    for (let t = 0; t < 8; t++) for (let i = 0; i < 256; i++) {
      this.dequant[t * 256 + i] = Math.trunc(Math.imul((t + 1) * q + 2, sbyte(i)) * 0.2499937501562461) & 255;
    }
    // the 4-point inverse DCT, one table per (frequency k, output n): basis[k][n] * c for every signed byte c, rounded half away from
    // zero, low byte kept ([0x1978c8] + k * 0x400 + n * 0x100). basis[0][n] = 1/2, basis[k][n] = cos((2n+1) * pi * k / 8) * sqrt(1/2),
    // computed as the x87 code does: pi = 4 * atan(1), ((2n+1) * pi * k) * 0.125.
    const pi = 4 * Math.atan(1), s = Math.sqrt(0.5);
    this.idct = new Uint8Array(4 * 4 * 256);
    for (let k = 0; k < 4; k++) for (let n = 0; n < 4; n++) {
      const b = k === 0 ? 1 / Math.sqrt(4) : Math.cos((((2 * n + 1) * pi) * k) * 0.125) * s;
      for (let c = 0; c < 256; c++) {
        const v = b * sbyte(c);
        this.idct[k * 1024 + n * 256 + c] = Math.trunc(0 > v ? v + -0.5 : v + 0.5) & 255;
      }
    }
    // 0x1978d0: the last step of the column transform, signed sum s -> clamp(trunc((s + 32) * 4.0001), 0, 255)
    this.clip = new Uint8Array(256);
    for (let i = 0; i < 256; i++) { const v = Math.trunc((sbyte(i) + 32) * 4.0001); this.clip[i] = v < 0 ? 0 : v > 255 ? 255 : v; }
    // 0x1979d0 + row * 0x100: colour dither, one dword per 6-bit colour sample a and output row of a 4x4 block; byte j =
    // min(3, (bayer[row][j] + a) >> 4) * 0x40 (4 levels per colour axis, ordered dithered like the luminance)
    this.colour = new Uint8Array(4 * 64 * 4);
    for (let row = 0; row < 4; row++) for (let a = 0; a < 64; a++) for (let j = 0; j < 4; j++) {
      this.colour[(row * 64 + a) * 4 + j] = Math.min(3, (BAYER[row * 4 + j] + a) >> 4) << 6;
    }
    this.records = new Uint8Array(0x3c00);                      // [0x1978c0]: the LZW output of one plane set
    this.coef = new Uint8Array(16); this.rows = new Uint8Array(16);   // 0x155bb4 / 0x155ba4
  }

  rewind() { this.lzw = new LzwStream(this.bytes); this.lzw.read(1); }

  decodeLuma(Y) {                                               // 0x113174
    this.lzw.readInto(this.records, 0, 0x3c00);
    this.decodePlane(this.records, 0, Y, 0, LUMA_W, LUMA_H);
  }
  decodeChroma(C) {                                             // 0x1131ac (the DC predictor restarts for each plane)
    this.lzw.readInto(this.records, 0, 0x1e00);
    this.decodePlane(this.records, 0, C, 0, CHROMA_W, CHROMA_H);
    this.decodePlane(this.records, 0xf00, C, CHROMA_B, CHROMA_W, CHROMA_H);
  }

  // 0x11b648: one plane (w x h) from its 16-byte block records, in raster order of 4x4 blocks. All sums are bytes that wrap (the asm adds
  // in al); the DC byte is a difference from the previous block's DC.
  decodePlane(src, at, dst, out, w, h) {
    const { dequant, idct, clip, coef, rows } = this;
    let dc = 0;                                                 // [0x1978b8]
    for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4, at += 16) {
      dc = (dc + src[at]) & 255;
      coef[0] = dequant[dc];
      for (let i = 1; i < 16; i++) coef[ZIGZAG[i]] = dequant[DIAGONAL[i] * 256 + src[at + i]];
      // rows: rows[r][n] = sum over k of idct[k][n][coef[r][k]]
      for (let r = 0; r < 4; r++) for (let n = 0; n < 4; n++) {
        let sum = 0;
        for (let k = 0; k < 4; k++) sum += idct[k * 1024 + n * 256 + coef[r * 4 + k]];
        rows[r * 4 + n] = sum;
      }
      // columns, then the level shift: pixel (n, c) = clip[sum over k of idct[k][n][rows[k][c]]]
      for (let n = 0; n < 4; n++) for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let k = 0; k < 4; k++) sum += idct[k * 1024 + n * 256 + rows[k * 4 + c]];
        dst[out + (by + n) * w + bx + c] = clip[sum & 255];
      }
    }
  }

  // 0x11b819: each colour sample covers a 4x4 block of pixels, each luminance byte a 2x2 group. Pixel = colour group base (0x00..0xf0,
  // plane A level * 0x10 + plane B level * 0x40, both dithered) + luminance level (0..15, Bayer dithered: (y + threshold) >> 4, or 15
  // when y + threshold overflows a byte). The asm builds 4 pixels per dword and takes the colour bytes of its two halves crossed over
  // (it rotates the colour register by 16 bits between the two luminance samples): pixel j of a row uses colour byte (j + 2) & 3.
  render(Y, C, dst, at) {
    const tab = this.colour;
    for (let cy = 0; cy < CHROMA_H; cy++) for (let cx = 0; cx < CHROMA_W; cx++) {
      const a = C[cy * CHROMA_W + cx] >> 2, b = C[CHROMA_B + cy * CHROMA_W + cx] >> 2;
      for (let row = 0; row < 4; row++) {
        const ly = (cy * 2 + (row >> 1)) * LUMA_W + cx * 2, o = at + (cy * 4 + row) * 320 + cx * 4;
        for (let j = 0; j < 4; j++) {
          const cb = (row * 64) * 4 + ((j + 2) & 3);
          const base = (tab[cb + a * 4] >> 2) | tab[cb + b * 4];
          const y = Y[ly + (j >> 1)] + BAYER[row * 4 + j];
          dst[o + j] = base + (y > 255 ? 15 : y >> 4);
        }
      }
    }
  }
}

// 0x113244: the palette of the video scenes, 16 colour groups of 16 shades: index = 16 * (a + 4 * b) + s, with s the luminance level
// (0..15) and a, b the two colour levels (0..3). A YUV-to-RGB matrix (doubles, rounded toward zero, clamped to 0..63) on
// Y = 4s, U = 16a, V = 16b.
export function videoPalette(pal) {
  for (let c = 0; c < 256; c++) {
    const y = (c & 15) * 4, u = ((c >> 4) & 3) * 16, v = ((c >> 6) & 3) * 16;
    const r = Math.trunc((y * 1.003 + u * 0.9548) + v * 0.6178);
    const g = Math.trunc((y * 0.9967 + u * -0.27) + v * -0.644);
    const b = Math.trunc((y * 1.0084 + u * -1.11) + v * 1.6995);
    pal[c * 3] = Math.max(0, Math.min(63, r)); pal[c * 3 + 1] = Math.max(0, Math.min(63, g)); pal[c * 3 + 2] = Math.max(0, Math.min(63, b));
  }
}
