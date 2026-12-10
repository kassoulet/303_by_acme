// State scene 5 (breakdance.js) inherits from earlier scenes, read from the original's memory at its start.
import fs from 'fs';
export default (d, rd) => {
  const i32 = a => new DataView(rd(a, 4).buffer, rd(a, 4).byteOffset, 4).getInt32(0, true);
  const f32 = a => new DataView(rd(a, 4).buffer, rd(a, 4).byteOffset, 4).getFloat32(0, true);
  // the jitter bytes 0x19c630..0x19c64f (fx/jitter.js), last redrawn by scene 3/4's callbacks
  d.jitter = new Int8Array(rd(0x19c630, 32));
  // the sung-words module's globals (fx/lyrics.js), left by scene 3 (0x12a34c / 0x12a0d4) and 0x157d94 by scene 4
  d.lyrics = {
    next: i32(0x2473a8), flash: f32(0x2473b0), lastPos: i32(0x157d94), squash: i32(0x157db4),
    y: i32(0x157db8), x: i32(0x157db0), width: i32(0x2473a4), big: rd(0x2473a0, 1)[0] !== 0, byOrder: i32(0x2473b8),
  };
  // the video frame clock (0x130990's countdown [0x2493b4]): 0 from start-up, scene 5 is the first to run that callback
  d.videoCountdown = i32(0x2493b4);
  // Demo does not keep the .LZW files yet (it only keeps MUSTARD.PAK): give them to the scene
  const root = new URL('../../../', import.meta.url).pathname;
  d.files = d.files || {};
  for (const n of ['harl.lzw', 'vs.lzw', 'alex.lzw', 'paranoid.lzw']) d.files[n] = d.files[n] || fs.readFileSync(root + n.toUpperCase());
};
