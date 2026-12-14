// Globals 0x12e8e4 ("heaven", frames 2011..3976) inherits: scene 2's d.wipeout (fans clock, tunnel depth, flash callback position:
// restore/wipeout.mjs) plus the palette-switch state of 0x12e534 / 0x12e684, whose values at frame 2011 are left by earlier scenes
// (0x157d74 = 2 here: not the program's initial value, so some earlier scene's callback wrote it).
import wipeout from './wipeout.mjs';
import { heavenState } from '../../js/scenes/heaven.js';
const heavenDefaults = d => { const s = heavenState({}); return s; };
export default (d, rd) => {
  wipeout(d, rd);
  const f32a = (a, n) => new Float32Array(new Uint8Array(rd(a, 4 * n)).buffer);   // (a copy: rd() is a view into the whole dump)
  const i32 = a => { const b = rd(a, 4); return b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24; };
  d.heaven = { ...heavenDefaults(d), scalePos: i32(0x1580a0), shownPal: i32(0x157d74), wantPal: i32(0x2499e8), toggle: i32(0x2499fc), spin: i32(0x157d78),
    light: f32a(0x157d68, 3) };
  // the shared chase camera (fx/camera.js d.camera), left by scene 6 (web.js): matrix 0x1a0120, eye 0x1a018c, target 0x1c1d40,
  // home 0x1c1d4c, velocity 0x1c1d58, pending 0x1c1d64, roll 0x1c1d68, clock 0x1c1d6c, turn rate 0x157d80, damping 0x157d7c
  d.camera = { matrix: f32a(0x1a0120, 9), eye: f32a(0x1a018c, 3), target: f32a(0x1c1d40, 3), home: f32a(0x1c1d4c, 3), vel: f32a(0x1c1d58, 3),
    pending: i32(0x1c1d64), roll: f32a(0x1c1d68, 1)[0], clock: f32a(0x1c1d6c, 1)[0], turn: f32a(0x157d80, 1)[0], damping: f32a(0x157d7c, 1)[0] };
  d.heaven.cam = d.camera;
  // callback 0x1280cc's clocks (0x128100), untouched since the program start
  d.heaven.fizz = { count: i32(0x157d84), phase: f32a(0x23efa0, 1)[0], step: rd(0x23ef9c, 1)[0] };
};
