// Shared machinery of the demo: sine table, the C library's rand(), the VGA palette with its fades, the 70 Hz timer callbacks.
// Everything here is written from the original code (addresses in the comments) and checked against it frame by frame.

// 0x15d6a4: 1024-entry sine table, 16.16 fixed point, truncated (built at start-up).
export const SIN = new Int32Array(1024);
for (let i = 0; i < 1024; i++) SIN[i] = Math.trunc(Math.sin(i * 2 * Math.PI / 1024) * 65536);
export const sin1024 = a => SIN[a & 1023], cos1024 = a => SIN[(a + 256) & 1023];

// Watcom C rand() (0x134974): 32-bit LCG, 15-bit result.
export class Rand {
  constructor(seed = 1) { this.seed = seed >>> 0; }
  next() { this.seed = (Math.imul(this.seed, 0x41c64e6d) + 0x3039) >>> 0; return (this.seed >>> 16) & 0x7fff; }
  skip(n) { for (let i = 0; i < n; i++) this.next(); return this; }
}

// x87 helpers. The original's C code runs on the FPU; the values that matter are rounded to float32 when stored ("fstp dword"),
// and C casts truncate. f32() marks every such store so the arithmetic below follows the original's order of operations.
export const f32 = Math.fround, trunc = Math.trunc;
const fb = new Float32Array(1), ib = new Int32Array(fb.buffer);
export const f32bits = x => { fb[0] = x; return ib[0]; };   // some code compares floats as integers (cmp dword, 0x3f800000)

// Integer helpers for C's division and shifts.
export const idiv = (a, b) => (a / b) | 0;                   // C '/' on ints: truncates toward zero
export const toInt = x => (x >= -2147483648 && x < 2147483648) ? x | 0 : -2147483648;   // fistp: out of range gives 0x80000000

// The palette (0x15faa8, 6-bit RGB) and its global brightness, written to the DAC on every timer tick (0x110124 -> 0x11019c).
// level (0x152918, 8.8): 0x40xx = normal, below = toward black, above = toward white (or, with `invert` set, toward the negative).
// The fade moves level toward target (0x15291c) by speed (0x18eba8) per tick. scale (0x152920, float) multiplies every component
// and relaxes toward 1.0 by 2% per tick: setting it to 3.0 gives a flash.
export class Vga {
  constructor() {
    this.pal = new Uint8Array(768); this.dac = new Uint8Array(768);
    this.level = 0x4000; this.target = 0x4000; this.speed = 0; this.scale = 1; this.invert = 0;
  }
  // 0x110124, once per tick
  step() {
    let l = this.level; const t = this.target;
    if (l === t) this.speed = 0;
    if (l < t) { l += this.speed; if (l > t) l = t; }
    if (l > t) { l -= this.speed; if (l < t) l = t; }
    this.scale = f32((this.scale + -1) * 0.98 + 1);
    this.level = l;
    this.paint(l);
  }
  // 0x11019c: DAC = palette at brightness level (the VGA keeps the low 6 bits of what is written)
  paint(level) {
    const lv = level >> 8, s = this.scale, p = this.pal, d = this.dac;
    const put = (i, v) => { v = trunc(v * s); d[i] = (v > 63 ? 63 : v) & 63; };
    if (lv === 0x40) for (let i = 0; i < 768; i++) put(i, p[i]);
    else if (lv > 0x40) {
      const a = lv - 0x41, b = 63 - a;
      if (this.invert) for (let i = 0; i < 768; i++) put(i, ((63 - p[i]) * a + p[i] * b) >> 6);
      else for (let i = 0; i < 768; i++) put(i, a + ((p[i] * b) >> 6));
    } else for (let i = 0; i < 768; i++) put(i, (p[i] * lv) >> 6);
  }
  white() { this.dac.fill(63); }                              // what the script writes to the DAC directly between scenes
}
