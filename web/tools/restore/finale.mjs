// Globals the finale (scene 20, frames 4283-5207) inherits from earlier scenes and Demo.restore does not map:
//   0x19c630..0x19c64f (32 signed bytes) -> d.jitter  : the music jitter bytes, last drawn by 0x115494 (or 0x1155b1 / 0x11822b)
//   0x2473b0 (float32)                   -> d.lyrics.flash : negative-mix amount, shared with the scene at 0x12a34c (scene 19)
export default (d, rd) => {
  const b = rd(0x19c630, 32);                       // a Node Buffer view: copy the bytes (Buffer.slice shares the pool)
  d.jitter = new Int8Array(32); for (let i = 0; i < 32; i++) d.jitter[i] = b[i] << 24 >> 24;
  const f = rd(0x2473b0, 4);
  (d.lyrics ??= {}).flash = new DataView(Uint8Array.from(f).buffer).getFloat32(0, true);
};
