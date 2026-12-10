// Scene 2 (wipeout.js) globals that persist across scenes; at frame 979 they still hold the program's initial values (the scene's
// defaults), read here from the dump so the test does not depend on that.
export default (d, rd) => {
  const i32 = a => { const b = rd(a, 4); return b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24; };
  d.wipeout = {
    fanT: i32(0x158054), fanStep: i32(0x158058), ringK: i32(0x158088), ringPos: i32(0x157da0), flashPos: i32(0x1580a8),
    insetX: i32(0x15808c), insetY: i32(0x158090), tunnelT: i32(0x248b80),
  };
};
