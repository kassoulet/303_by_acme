// Globals 0x12e8e4 ("heaven", frames 2011..3976) inherits: scene 2's d.wipeout (fans clock, tunnel depth, flash callback position:
// restore/wipeout.mjs) plus the palette-switch state of 0x12e534 / 0x12e684, whose values at frame 2011 are left by earlier scenes
// (0x157d74 = 2 here: not the program's initial value, so some earlier scene's callback wrote it).
import wipeout from './wipeout.mjs';
export default (d, rd) => {
  wipeout(d, rd);
  const i32 = a => { const b = rd(a, 4); return b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24; };
  d.heaven = { scalePos: i32(0x1580a0), shownPal: i32(0x157d74), wantPal: i32(0x2499e8), toggle: i32(0x2499fc), spin: i32(0x157d78),
    light: new Float32Array(rd(0x157d68, 12).slice().buffer) };
};
