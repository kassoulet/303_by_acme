// State scene 19 (office.js) inherits from earlier scenes, read from the original's memory at its start.
export default (d, rd) => {
  const dv = a => { const b = Uint8Array.from(rd(a, 4)); return new DataView(b.buffer); };
  const i32 = a => dv(a).getInt32(0, true), f32 = a => dv(a).getFloat32(0, true);
  // the jitter bytes 0x19c630..0x19c64f (fx/jitter.js)
  const j = rd(0x19c630, 32); d.jitter = new Int8Array(32); for (let i = 0; i < 32; i++) d.jitter[i] = j[i] << 24 >> 24;
  // the sung-words module's globals (fx/lyrics.js / fx/lyricsOrder.js): scene 7 last ran 0x12a34c; scene 18 (0x12e8e4, 0x130758)
  // set the word mode [0x2473b8] = 1, which the set-up's first callback run (0x12a3cb) sees
  d.lyrics = {
    next: i32(0x2473a8), flash: f32(0x2473b0), lastPos: i32(0x157d94), squash: i32(0x157db4), y: i32(0x157db8), x: i32(0x157db0),
    width: i32(0x2473a4), big: rd(0x2473a0, 1)[0] !== 0, byOrder: i32(0x2473b8), word: i32(0x2473b4),
  };
  // the video frame clock's countdown [0x2493b4] (0x130990), last run by an earlier video scene
  d.videoCountdown = i32(0x2493b4);
};
