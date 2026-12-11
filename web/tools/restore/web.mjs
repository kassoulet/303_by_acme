// State scene 6 (web.js) inherits from earlier scenes, read from the original's memory at its start.
export default (d, rd) => {
  const i32 = a => { const b = rd(a, 4); return b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24; };
  d.webClock = i32(0x15805c);     // the clock of 0x12c360 (one per tick while scene 6 runs; also its camera's path)
  d.webLastPos = i32(0x157d9c);   // 0x12c360's last song position (-1: never ran)
  d.webFlip = i32(0x249390);      // toggled at every negative flash
};
