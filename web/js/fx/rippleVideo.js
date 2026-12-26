// Rippled pictures for the end of the 3D block (scene "heaven", frames 3548..3976): a 256-wide texture stretched over the screen
// through the grid (0x11d0dd) after a circular ripple (0x114920) has bent the grid's coordinates.
//
//   ripple(g, cx, cy, cu, cv, k1, k2, phase)   0x114920: every grid point (x, y) = (8 col, 8 row) has its (u, v) scaled around the
//                                              texel (cu, cv) by 1 + k1 sin(k2 |(x, y) - (cx, cy)| + phase)
//   new WeirdPicture(d, st)                     0x116970(0x17): weird.raw (palette into d.vga.pal, picture into a low heap buffer)
//                                              and the clock callback 0x116968; .draw(dst) = 0x116970(dst); .done(d) = 0x116970(0x48)
//   new RippleVideo(d, st)                      0x116b34(0x17): PARANOID.LZW, the luminance plane only (160 x 96 grey levels, a new
//                                              frame every 4 song steps, 44 frames looped) rippled over the screen;
//                                              .draw(dst) = 0x116b34(dst); .done(d) = 0x116b34(0x48)
// The clocks live in st (they are globals the set-ups never reset): st.weirdClock = [0x19c9b4] (+7 a tick), st.videoClock =
// [0x19c9b0] (+2 a tick), st.videoLastPos = [0x197ddc] (the song position the video's frame clock last saw).
import { f32, trunc, toInt, idiv } from '../core.js';
import { GRID_W, GRID_H, gridExpand } from './grid.js';
import { Video, LUMA_W, LUMA_H } from '../data/video.js';

// 0x114920(cx, cy, cv / 256, cu / 256; k1, k2, phase): the integer distance^2 goes through sqrt (0x13423a); the scale factor stays in
// an x87 register (double); u and v are moved around their centre and truncated (__CHP + fistp).
export function ripple(g, cx, cy, cu, cv, k1, k2, phase) {
  for (let row = 0, p = 0; row < GRID_H; row++) {
    const dy = row * 8 - cy;
    for (let col = 0; col < GRID_W; col++, p++) {
      const dx = col * 8 - cx;
      const f = Math.sin(Math.sqrt(dx * dx + dy * dy) * k2 + phase) * k1 + 1;
      g.u[p] = toInt(trunc((g.u[p] - cu) * f + cu));
      g.v[p] = toInt(trunc((g.v[p] - cv) * f + cv));
    }
  }
}

// a grid that spreads `rows` x `cols` texels (8.8) evenly over the 41 x 26 points: u = row * rows * 256 / 26, v = col * cols * 256 / 41
// (C integer divisions; the last row and column stop one step short of the texture's edge)
function stretchGrid(g, rows, cols) {
  for (let row = 0, p = 0; row < GRID_H; row++) {
    const u = idiv(row * rows * 256, 26);
    for (let col = 0; col < GRID_W; col++, p++) { g.u[p] = u; g.v[p] = idiv(col * cols * 256, 41); }
  }
}

export class WeirdPicture {
  constructor(d, st) {
    this.d = d; this.st = st;
    this.tex = d.allocLow();                                                   // [0x197dd8]
    const f = d.pak.open('weird.raw');                                         // 0x1503e1
    d.vga.pal.set(f.read(0x300));
    this.tex.set(f.read(0x10000));
    this.tick = () => { st.weirdClock = (st.weirdClock + 7) | 0; };            // 0x116968
    d.addCallback(this.tick);
  }
  done(d) { d.removeCallback(this.tick); d.free(this.tex); }
  // 0x116970(dst): the 256 x 200 picture over the screen, rippled from a centre that wanders on two sines
  draw(dst) {
    const g = this.d.grid, T = this.st.weirdClock;
    stretchGrid(g, 200, 256);
    const cy = toInt(trunc(Math.cos(T * 0.006993006993006993 + 34) * 50 + 100));   // 0x1503f3, 0x1503fb, 0x150403, 0x15040b
    const cx = toInt(trunc(Math.sin(T * 0.01 + 24) * 80 + 160));                    // 0x150413, 0x15041b, 0x150423, 0x15042b
    const phase = f32(T * 0.013888888888888888);                                    // 0x1503eb
    ripple(g, cx, cy, 100 * 256, 128 * 256, f32(0.3), f32(0.05), phase);
    gridExpand(g, this.tex, dst);                                                   // 0x11d0dd
  }
}

export class RippleVideo {
  constructor(d, st) {
    this.d = d; this.st = st;
    this.tex = d.allocLow();                                                   // [0x197de0]: the frame, 160 x 96 in a 256-wide texture
    this.luma = new Uint8Array(0x7800);                                        // [0x197de4] (malloc 0x7800)
    this.video = new Video(d.files['paranoid.lzw']);                           // 0x112ccc(0x150433)
    this.frameNo = 0;                                                          // [0x197de8]
    this.newFrame = true;                                                      // [0x19c9b8] = 0xff
    this.tick = () => {                                                        // 0x116b00
      const pos = this.d.pos;
      if (pos !== st.videoLastPos) {
        if ((pos & 3) === 0) this.newFrame = true;                             // a new frame every 4 song steps
        st.videoLastPos = pos;
      }
      st.videoClock = (st.videoClock + 2) | 0;
    };
    d.addCallback(this.tick);
  }
  done(d) { d.removeCallback(this.tick); d.free(this.tex); }                   // (+ 0x113154: close the file)
  // 0x116b34(dst)
  draw(dst) {
    if (this.newFrame) {
      if (this.frameNo === 0) this.video.rewind();                             // 0x111308([0x1978cc], 1)
      this.video.decodeLuma(this.luma);                                        // 0x113174
      for (let y = 0; y < LUMA_H; y++) this.tex.set(this.luma.subarray(y * LUMA_W, y * LUMA_W + LUMA_W), y * 256);
      this.frameNo = (this.frameNo + 1) % 44;
      this.newFrame = false;
    }
    if (this.d.skip) return;
    const g = this.d.grid;
    stretchGrid(g, LUMA_H, LUMA_W);
    const phase = f32(this.st.videoClock * 0.005813953488372093);             // 0x150440
    ripple(g, 160, 100, 48 * 256, 80 * 256, f32(0.07), f32(0.02), phase);
    gridExpand(g, this.tex, dst);                                              // 0x11d0dd
  }
}
