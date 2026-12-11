// State scene 4 (photo.js) inherits from earlier scenes, read from the original's memory at its start (frame 1450).
import wipeout from './wipeout.mjs';
export default (d, rd) => {
  const i32 = a => { const b = rd(a, 4); return b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24; };
  const f32 = a => new DataView(rd(a, 4).buffer, rd(a, 4).byteOffset, 4).getFloat32(0, true);
  wipeout(d, rd);                                   // d.wipeout.flashPos = [0x1580a8], left by scene 3's 0x12e798
  d.jitter = new Int8Array(rd(0x19c630, 32));       // fx/jitter.js bytes, last redrawn by scene 3's 0x1181c4
  d.lyrics = {                                      // fx/lyrics.js globals left by scene 3 (scene 4 does not touch them; scene 5 reads them)
    next: i32(0x2473a8), flash: f32(0x2473b0), lastPos: i32(0x157d94), squash: i32(0x157db4),
    y: i32(0x157db8), x: i32(0x157db0), width: i32(0x2473a4), big: rd(0x2473a0, 1)[0] !== 0, byOrder: i32(0x2473b8),
  };
  d.blobClock = i32(0x19c474);                      // the blob clock, left by scene 3 (contours.js blobInit's S.t, +3 per tick)
  d.photo = { focus: i32(0x19c468), focusVel: i32(0x19c464), countdown: i32(0x19c46c), phase: f32(0x19c470), stage: i32(0x19c480) };
};
