// State scene 3 (contours.js) inherits from earlier scenes, read from the original's memory at its start (frame 1303).
import wipeout from './wipeout.mjs';
export default (d, rd) => {
  const dv = (a, n) => { const b = rd(a, n); return new DataView(b.buffer, b.byteOffset, n); };
  const i32 = a => dv(a, 4).getInt32(0, true), f32 = a => dv(a, 4).getFloat32(0, true);
  wipeout(d, rd);                                   // d.wipeout.flashPos = [0x1580a8], left by scene 2's 0x12e798
  d.jitter = new Int8Array(rd(0x19c630, 32));       // fx/jitter.js bytes (redrawn before use, but read them anyway)
  d.lyrics = {                                      // fx/lyrics.js globals (program initial values at this point)
    next: i32(0x2473a8), flash: f32(0x2473b0), lastPos: i32(0x157d94), squash: i32(0x157db4),
    y: i32(0x157db8), x: i32(0x157db0), width: i32(0x2473a4), big: rd(0x2473a0, 1)[0] !== 0, byOrder: i32(0x2473b8),
  };
  d.contours = {                                    // this scene's own globals (program initial values)
    lastPos: i32(0x152dc0), mode: rd(0x19d305, 1)[0], phaseX: f32(0x153058), phaseY: f32(0x15305c), phaseZ: f32(0x153060),
  };
};
