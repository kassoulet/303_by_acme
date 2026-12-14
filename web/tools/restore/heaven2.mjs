// State the sub-scenes 2821..3202 of the 3D block (scenes/heaven2.js) inherit, read from the original's memory at frame 2821
// (MID dump: right after the last timer tick of frame 2820).
import heaven from './heaven.mjs';
import photo from './photo.mjs';
export default (d, rd) => {
  heaven(d, rd);                                    // d.heaven, d.camera (matrix, eye, roll, turn rate 0x157d80, ...)
  photo(d, rd);                                     // jitter bytes, blob clock 0x19c474, focus spring, lyrics globals (for 0x115734(1))
  const i32 = a => { const b = rd(a, 4); return b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24; };
  // which low heap buffers are taken (0x18ebb4: 20 pointers, entry n = slot n + 2): 0x110ab4 hands out the first free one, and the
  // texture fillers read a little past their 64 KB, so the slots must be the original's
  for (let n = 0; n < 20; n++) d.heap.used[n + 2] = i32(0x18ebb4 + 4 * n) !== 0;
  const st = d.heaven;
  st.spiral = { style: i32(0x248538), clock: i32(0x24853c) };   // 0x12b908's draw style and clock (not reset by its set-up)
  st.squaresClock = i32(0x158094);                  // 0x12d81c's clock (not reset by its set-up)
  st.squaresPending = i32(0x2493a0);
};
