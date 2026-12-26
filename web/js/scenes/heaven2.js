// Sub-scenes of the 3D block 0x12e8e4 (scenes/heaven.js) from the code after sub-scene 6's loop (0x12f65d) to the clean-up after
// frame 3202's loop (0x12facb), frames 2821..3202:
//   2821..2931  the spiral: icosa.dat's parts trailing each other's rotation (fx/spiralMesh.js, 0x12b908), drawn as hidden-line
//               glow wireframes, lit by 256 floating glow squares (fx/squares.js, 0x12d81c) that the camera flies through, in
//               fish.fad's shading;
//   2932..3076  the photo of vic, the copper blob and "vic music": scene 4's routine 0x115734 called with 1 (scenes/photo.js variant 1);
//   3077..3202  the spiral again, its faces now environment-mapped with sphere.raw (the clean-up toggled the style).
// Each spiral frame: back cleared, the spiral drawn into it, the squares counted into the work screen, then the back buffer lit by
// the counts (0x11c490) and shown.
// Shared with heaven.js (heavenState): the camera st.cam (matrix 0x1a0120, eye 0x1a018c, roll 0x1c1d68, turn rate 0x157d80) and
// new fields: st.spiral = {style 0x248538, clock 0x24853c}, st.squaresClock (0x158094), st.squaresPending (0x2493a0),
// st.savedCallbacks (the timer callbacks put aside at 0x12f66d, put back by the code after 3202: 0x12fb18), and st.turnBack, the
// callback 0x12e438 (the turn rate / damping going back to their saved values) that the previous sub-scene added and this one drops.
import { f32 } from '../core.js';
import { heavenState } from './heaven.js';
import { photo } from './photo.js';
import { SpiralMesh } from '../fx/spiralMesh.js';
import { Squares } from '../fx/squares.js';

// 0x11c490: dst = shade[(32 + min(2 * (count & 127), 31)) * 256 + dst] (the counts doubled by a rotate of the masked dword)
function lightBy(shade, dst, counts) {
  for (let i = 0; i < 64000; i++) {
    let l = (counts[i] & 127) * 2; if (l > 31) l = 31;
    dst[i] = shade[(l + 32) * 256 + dst[i]];
  }
}

export function* heaven2(d, st = heavenState(d)) {
  const { vga, heap } = d, cam = st.cam;
  st.spiral ??= { style: 0, clock: 0 };                            // program initial values (only this code uses them)
  st.squaresClock ??= 2354;                                          // 0x158094's initial value
  // ---- 0x12f66d: drop 0x12e438, put the other callbacks aside (a copy of the table on the stack), clear them all
  if (st.turnBack) d.removeCallback(st.turnBack);
  st.savedCallbacks = d.callbacks.slice(0, 8);
  st.wantPal = 0;                                                    // [0x2499e8] = 0
  d.removeCallback(null);
  cam.turn = f32(cam.turn * 2);                                      // [0x157d80] *= 2.0 (0x151668)

  function* spiralLoop(fadeSpeed, byOrder) {
    const mesh = new SpiralMesh(d, st.spiral);                       // 0x12b908(0x17)
    const squares = new Squares(d, st);                              // 0x12d81c(0x17)
    if (byOrder && d.lyrics) d.lyrics.byOrder = 1;                   // [0x2473b8] = 1 (second time only; read by the sung words later)
    heap.slot(0).set(d.pak.open('fish.fad').read(0x4000));          // 0x1106a8 (16 KB into slot 0, the rest of the slot kept)
    vga.scale = 1; vga.speed = 0; vga.level = 0x8000;
    d.b840 = (d.pos + 0x20) & ~0x3f;
    vga.white();                                                     // out 0x3c9 loop: 768 x 63
    // (0x132c30: the VGA page is cleared too; not visible, every frame is a full flip)
    vga.target = 0x4000; vga.speed = fadeSpeed;
    do {
      if (d.skip) { mesh.draw(d.back, cam); squares.draw(d.work); yield d.back; continue; }   // (they only move)
      d.back.fill(0);
      mesh.draw(d.back, cam);                                        // 0x12b908(back)
      squares.draw(d.work);                                          // 0x12d81c(work)
      lightBy(heap.slot(0), d.back, d.work);                         // 0x11c490(work, back)
      yield d.back;
    } while (d.b840 + 0x80 > d.pos);
    squares.done();                                                  // 0x12d81c(0x48)
    mesh.done();                                                     // 0x12b908(0x48)
  }

  // ---- frames 2821..2931 (0x12f6c9)
  yield* spiralLoop(1000, false);
  // ---- frames 2932..3076 (0x12f8ab): the photo of vic; then the scene tick is cleared and every callback removed again
  yield* photo(d, 1);
  d.sceneTick = null;
  d.removeCallback(null);
  // ---- frames 3077..3202 (0x12f8d4)
  yield* spiralLoop(500, true);
}
