// Scene "heaven" (0x12e8e4), its last part: frames 3548..3976, script 0x12ffcb..0x13098e (the function's end).
//   a) 3548..3720 (0x12ffcb..0x1301e4, until [0x19b840] + 0x80): a face video (PARANOID.LZW, grey levels only) rippled over the
//      screen (0x116b34) lights a rippled picture (weird.raw, 0x116970) through pinfx3.fad (0x11c3f4); the frame then shows itself
//      again in a small framed negative inset that grows from nothing (0x129d1c). The 3D sub-scene's timer callbacks are put aside.
//   b) 3721..3730 (0x1302d0..0x1304e1, until the eye is 1000 short of [0x157d88]): back in the tunnel of the previous sub-scene
//      (plane 0x127670, plasma ball 0x128100, flare 0x128330, particle grid 0x12902c), the face video fading out on top
//      (its grey levels scaled by [0x1580bc], which callback 0x12e838 lowers by 0.005 a tick).
//   c) 3731..3845 (0x1304f7..0x1306f2, until [0x19b840] + 0x80): the tunnel and the grid without the ball; callback 0x12e2fc flies
//      the eye on.
//   d) 3846..3976 (0x1306f8..0x1308d7, until the fade level reaches 0): 640 small spinning squares falling through the tunnel
//      (0x128c64, fx/fallingSquares.js) in the negative fade, fading to black.
//   then the block's clean-up (0x1308dd..0x13096f) and the return (0x12dfa3, the function's epilogue).
// Shared state read from the chain (scenes/heaven.js heavenState, st): pics, pal3d, wireFad, threeDFad, wireTex, shownPal, base,
// growth, level, flareLevel, fizz / fizzBuf / fizzTick, camTick, install, sphereZ / sphereClock, fly, sheet (fx/ballInside.js),
// flight (callback 0x12e05c), d.camera. New fields (program values if absent): weirdClock, videoClock, videoLastPos, videoFade,
// drop, dropSpeed, quadClock, quadPending, quadMark. Leaves d.lyrics.byOrder = 1 for scene 19.
// Status: frames 3548..3976 bit-exact (scenetest from the MID dump), and chained into scene 19 exact up to 4282.
import { f32, trunc, toInt } from '../core.js';
import { heavenState, planeGrid } from './heaven.js';
import { Inset } from '../fx/inset.js';
import { WeirdPicture, RippleVideo } from '../fx/rippleVideo.js';
import { lyricsState } from '../fx/lyrics.js';
import { rotation } from '../fx/engine3d.js';
import { cameraUpdate } from '../fx/camera.js';
import { gridExpandShaded } from '../fx/grid.js';
import { cameraHomeTunnel } from '../fx/tunnelPlane.js';
import { drawPlasmaBall } from '../fx/plasmaBall.js';
import { drawFlare } from '../fx/flare.js';
import { FallingSquares } from '../fx/fallingSquares.js';

// 0x11c3f4: dst = shade[(32 + (src >> 3)) * 256 + dst] (heap slot 0 = the shading table: src lights dst)
function lightWith(shade, src, dst) {
  for (let i = 0; i < 64000; i++) dst[i] = shade[((src[i] >> 3) + 32) * 256 + dst[i]];
}
// 0x1303c0 / 0x1305d9: the video's grey levels scaled by the fade amount: table[i] = trunc(i * fade) (low byte), over the work screen
// (the asm remaps 65536 bytes from 0x16f7a8, i.e. 1536 bytes past the work screen too: globals the port does not keep there)
function scaleLevels(buf, fade) {
  const table = new Uint8Array(256);
  for (let i = 0; i < 256; i++) table[i] = toInt(trunc(i * fade)) & 0xff;
  for (let i = 0; i < 64000; i++) buf[i] = table[buf[i]];
}

export function* heaven4(d, st = heavenState(d)) {
  const { vga, heap } = d, cam = d.camera;
  // program values of the globals only this part uses (the flip-0 snapshot; not touched before frame 3548)
  st.weirdClock ??= 0; st.videoClock ??= 0; st.videoLastPos ??= 0;   // 0x19c9b4, 0x19c9b0, 0x197ddc
  st.videoFade ??= f32(1);                                             // 0x1580bc
  st.drop ??= 0; st.dropSpeed ??= f32(0);                              // 0x23efbc, 0x2493ac
  st.quadClock ??= 45; st.quadPending ??= 0; st.quadMark ??= 0;        // 0x157d90, 0x23efb8, 0x1a12b8
  const fly = st.fly, sheet = st.sheet;

  // ---- a) 0x12ffcb: the callback table put aside on the stack, the shading table too, all callbacks removed
  const savedCallbacks = d.callbacks.slice();
  d.removeCallback(null);                                                          // 0x110c0c(0)
  const savedShade = d.allocLow(); savedShade.set(heap.slot(0));                   // [esp+0x248]
  vga.scale = 1; vga.level = 0x8000; vga.speed = 0;
  vga.white();
  vga.target = 0x4000;
  const weird = new WeirdPicture(d, st);                                           // 0x116970(0x17)
  let video = new RippleVideo(d, st);                                              // 0x116b34(0x17)
  d.b840 = (d.pos + 0x20) & ~0x3f;
  heap.slot(0).set(d.pak.open('pinfx3.fad').read(0x4000));                         // 0x1106a8
  vga.speed = 100;
  const inset = new Inset(d, 0x17, 1);                                             // 0x129d1c(0x17), negative
  do {
    if (d.skip) { video.draw(d.work); yield d.back; continue; }                    // (decodes the next frame when it is due)
    weird.draw(d.back);                                                            // 0x116970(back)
    video.draw(d.work);                                                            // 0x116b34(work)
    lightWith(heap.slot(0), d.work, d.back);                                       // 0x11c3f4(work, back)
    inset.draw(d.back, d.back, 0x7d20);                                            // 0x129d1c(back, 0x167ac8): at (32, 100)
    yield d.back;
  } while (d.b840 + 0x80 > d.pos);
  // 0x1301ea
  inset.done(d);                                                                   // 0x129d1c(0x48)
  weird.done(d);                                                                   // 0x116970(0x48)
  video.done(d);                                                                   // 0x116b34(0x48)
  vga.level = 0x8000; vga.speed = 0; vga.scale = 1;
  vga.white();
  vga.target = 0x4000;
  for (let i = 0; i < 16; i++) d.callbacks[i] = savedCallbacks[i];                 // the table copied back
  vga.pal.set(st.pal3d);                                                           // 0x2496e8
  heap.slot(0).set(savedShade); d.free(savedShade);

  // ---- b) 0x1302d0: the eye back on the tunnel's axis, 1500 before [0x157d88]
  cam.eye[0] = 0; cam.eye[1] = 0;
  cam.eye[2] = f32(st.sphereZ + f32(-1500));                                       // 0x151670
  cam.matrix.set(rotation(0, 0));                                                  // 0x114760(0, 0) -> 0x1a0120
  vga.speed = 100;
  video = new RippleVideo(d, st);                                                  // 0x116b34(0x17)
  const fadeVideo = () => {                                                        // 0x12e838
    if (0 < st.videoFade) st.videoFade = f32(st.videoFade + f32(-0.005));          // 0x1515db
    if (0 > st.videoFade) st.videoFade = 0;
  };
  d.addCallback(fadeVideo);
  const plane = () => {                                                            // 0x127670(back)
    planeGrid(d.grid, cam.matrix, cam.eye, 37.5, 290);                            // 0x127014(37.5, 290)
    gridExpandShaded(d.grid, st.shownPal ? st.wireTex : st.pics[1], heap.slot(0), d.back);   // 0x11cddc
  };
  const videoOnTop = () => {                                                       // 0x13035a / 0x130577
    if (0 < st.videoFade) {
      video.draw(d.work);                                                          // 0x116b34(work)
      if (d.skip) return;
      scaleLevels(d.work, st.videoFade);
      lightWith(heap.slot(0), d.work, d.back);                                     // 0x11c3f4(work, back)
    }
  };
  do {
    cameraHomeTunnel(cam, st.base);                                                // 0x1276f8
    cameraUpdate(cam, 1);                                                          // 0x127444(1)
    if (d.skip) { videoOnTop(); yield d.back; continue; }
    plane();
    drawPlasmaBall(d, st, d.back);                                                 // 0x128100(back)
    drawFlare(d, st, d.back);                                                      // 0x128330(back)
    if (fly.show) sheet.draw(d, st, d.back);                                       // 0x12902c(back)
    videoOnTop();
    yield d.back;
  } while (st.sphereZ + f32(-1000) > cam.eye[2]);                                  // 0x151688

  // ---- c) 0x1304f7
  d.removeCallback(st.flight);                                                     // 0x12e05c
  d.removeCallback(st.fizzTick); d.free(st.fizzBuf);                               // 0x128100(0x48)
  const flyOn = () => {                                                            // 0x12e2fc
    const a = fly.t + f32(0.01);                                                   // 0x151548 (kept unrounded for the sine)
    fly.t = f32(a);
    const roll = Math.sin(a) * 0.004;                                              // 0x15154c
    const step = fly.speed + fly.push;
    st.sphereZ = f32(st.sphereZ + step);
    cam.eye[2] = f32(step + cam.eye[2]);
    cam.target[2] = st.sphereZ;
    cam.roll = f32(roll);
  };
  d.addCallback(flyOn);
  d.b840 = (d.pos + 0x20) & ~0x3f;
  do {
    cameraHomeTunnel(cam, st.base);                                                // 0x1276f8
    cam.home[0] = f32(cam.home[0] * f32(3));                                       // 0x151674
    cam.home[1] = f32(cam.home[1] * 1.5);                                          // 0x151678
    cameraUpdate(cam, 1);                                                          // 0x127444(1)
    if (d.skip) { videoOnTop(); yield d.back; continue; }
    plane();
    sheet.draw(d, st, d.back);                                                     // 0x12902c(back)
    videoOnTop();
    yield d.back;
  } while (d.b840 + 0x80 > d.pos);

  // ---- d) 0x130708
  d.removeCallback(flyOn);
  video.done(d);                                                                   // 0x116b34(0x48)
  d.removeCallback(fadeVideo);
  vga.level = 0x8000; vga.invert = 1; vga.speed = 0x46; vga.target = 0x4000;
  (d.lyrics ??= lyricsState()).byOrder = 1;                                        // [0x2473b8] = 1 (0x130758): scene 19's word mode
  const squares = new FallingSquares(d, st);                                       // 0x128c64(0x17)
  st.base.fill(0);                                                                 // 0x1c1d34..3c
  const fall = () => {                                                             // 0x12e240
    st.sphereZ = f32(st.sphereZ + f32(15));                                        // 0x151530
    fly.t = f32(fly.t + f32(0.01));                                                // 0x15152c
    if (d.b840 + 0x20 < d.pos) {                                                   // the squares start to drop
      const v = st.dropSpeed;
      st.dropSpeed = f32(v + f32(0.4));                                            // 0x151534
      st.drop = toInt(trunc(st.drop + v));
    }
    const roll = Math.sin(fly.t) * 0.004;                                          // 0x151540
    cam.target[2] = st.sphereZ;
    cam.home[2] = f32(st.sphereZ + f32(3000));                                     // 0x151538
    cam.eye[2] = f32(cam.eye[2] + f32(14));                                        // 0x15153c
    cam.roll = f32(roll);
  };
  d.addCallback(fall);
  d.b840 = (d.pos + 0x20) & ~0x3f;
  do {                                                                             // the stale edx = 0xa0000 (no turn, no z spring)
    cameraHomeTunnel(cam, st.base);                                                // 0x1276f8
    squares.cameraHome(cam);                                                       // 0x128aa0
    cameraUpdate(cam, 1);                                                          // 0x127444(1) (esi = edx = 1 at every pass, measured)
    cam.eye[0] = 0; cam.eye[1] = 0;
    if (!d.skip) plane();                                                          // 0x127670(back)
    squares.draw(d.back);                                                          // 0x128c64(back)
    if (d.b840 + 0x28 < d.pos) { vga.target = 0; vga.speed = 100; }
    yield d.back;
  } while (vga.level > 0);

  // ---- 0x1308ed: the block's clean-up
  d.removeCallback(fall);
  vga.invert = 0;
  d.removeCallback(st.camTick); cam.pending = 0;                                   // 0x127670(0x48)
  sheet.done(d);                                                                   // 0x12902c(0x48)
  squares.done(d);                                                                 // 0x128c64(0x48)
  for (const p of st.pics) d.free(p);                                              // 0x126fd8
  d.removeCallback(st.install);                                                    // 0x12e684
  d.free(st.wireFad); d.free(st.threeDFad); d.free(st.wireTex);                    // [0x2499ec], [0x2499f0], [0x2499f4]
  d.b840 = (d.pos + 0x20) & ~0x3f;                                                 // (0x1133b0 re-reads the song position first)
  d.free(null); d.removeCallback(null); d.sceneTick = null;                        // 0x110bac(0), 0x110c0c(0), [0x15d698] = 0
}
