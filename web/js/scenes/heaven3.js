// Sub-scenes of the 3D block 0x12e8e4 (scenes/heaven.js) from the code after the spiral's clean-ups (0x12fad0) to the exit of the
// loop after frame 3547 (0x12ffbb), frames 3203..3547:
//   3203..3311  (0x12fbb5) the plasma ball grows in the hexagon tunnel: the camera circles the base point (0x127804(230)), the
//               plane (0x127670), the metaballs (0x126c14, fx/metaballs.js) and the two-layer plasma ball (0x128100,
//               fx/plasmaBall.js); the loop ends when callback 0x12e3ac has faded the second charge's strength to 0.001;
//   3312..3357  (0x12fd3c) the same without the metaballs, a wider circle (0x127804(300)), the flare (0x128330, fx/flare.js) coming up
//               with [0x23efa4] (callback 0x12e360) until it reaches 1.0;
//   3358..3547  (0x12fe96) the camera flies down the tunnel (0x1276f8, callback 0x12e05c), the ball's inside appears (0x12902c,
//               fx/ballInside.js) once the flight has gone far enough, until 0x12e05c raises the end flag [0x2493dc].
// Shared state (scenes/heaven.js heavenState, st): savedCallbacks (put back first, 0x12fb18), pal3d (0x2496e8), shownPal / wantPal,
// spin (0x157d78), base (0x1c1d34..3c), fizz {count, phase, step} (0x157d84, 0x23efa0, 0x23ef9c), fizzBuf (0x23efa8), pics
// (tex3d.raw, 0x1c1d1c..), wireTex (0x2499f4), balls (the metaballs), the callbacks ballTick (0x12685c), spinTick (0x123384), warp
// (its tick 0x129aac), meshBuffers (the three low buffers 0x123540(0x48) frees). New fields: growth (0x1c1d70), level (0x23efac),
// fadeCount (0x15809c), flareRamp (0x158098), flareLevel (0x23efa4), sphereClock / sphereZ (0x157d8c / 0x157d88, fx/ballInside.js),
// st.sheet (the BallInside object, freed later by 0x12902c(0x48)) and the flight state of 0x12e05c, st.fly = {t 0x2493d0,
// speed 0x2493d4, show 0x2493d8, end 0x2493dc, push 0x1580b4, flash 0x1580b8}. Callback 0x12e05c (st.flight) and the sheet's
// tick 0x128a10 stay installed at the exit, as in the original. Status: frames 3203..3547 bit-exact (scenetest from the MID dump).
import { f32, f32bits, trunc, toInt } from '../core.js';
import { gridExpandShaded, GRID_W, GRID_H } from '../fx/grid.js';
import { cameraUpdate } from '../fx/camera.js';
import { wireTriangle } from '../fx/wireTriangle.js';
import { drawPlasmaBall } from '../fx/plasmaBall.js';
import { drawFlare } from '../fx/flare.js';
import { BallInside } from '../fx/ballInside.js';
import { heavenState, cameraHomeAround, planeGrid } from './heaven.js';   // 0x127804, 0x127014

export function* heaven3(d, st = heavenState(d)) {
  const { vga, heap } = d, cam = d.camera, mem = heap.mem;
  // program values of the globals only this code changes (the flip-0 snapshot; unchanged up to 3203)
  st.fadeCount ??= -500;                                                 // 0x15809c
  st.flareRamp ??= f32(-0.8);                                            // 0x158098
  st.flareLevel ??= 0;                                                   // 0x23efa4
  st.level ??= 0;                                                        // 0x23efac (0: the first frame's textures go through row 0)
  st.sphereClock ??= f32(523); st.sphereZ ??= f32(15000);                // 0x157d8c, 0x157d88
  st.fly ??= { t: f32(0), speed: f32(0), show: 0, end: 0, push: f32(1), flash: 1 };   // 0x2493d0, 0x2493d4, 0x2493d8, 0x2493dc, 0x1580b4, 0x1580b8
  // ---- 0x12fad0: flash from white, the turn rate halved, the callbacks put aside at 0x12f66d back in place
  vga.level = 0x8000; vga.speed = 0; vga.scale = 1;
  vga.white();
  // (0x132c30: the VGA page is cleared too; not visible, every frame is a full flip)
  cam.turn = f32(cam.turn * 0.5);                                        // [0x157d80] *= 0x15166c
  vga.target = 0x4000;
  for (let i = 0; i < 16; i++) d.callbacks[i] = i < 8 ? st.savedCallbacks[i] ?? null : null;
  vga.pal.set(st.pal3d);                                                 // 0x2496e8
  st.shownPal = 1; st.wantPal = 0;                                       // so 0x12e684 flashes the 3d pair in at the next tick
  st.growth = -100;                                                      // [0x1c1d70]
  const balls = st.balls, second = balls.balls[1];
  second.w = 1;                                                          // [0x1a1558]: the second charge's strength
  // 0x12e3ac: a counter (from [0x15809c]) whose tenth sets how far the ball has grown (0x1c1d70, up to 0) and the shading row its
  // textures go through (0x23efac, up to 32 = none); past -100 it fades the four charges out (0.003 a tick)
  const grow = () => {
    const n = ++st.fadeCount, q = (n / 10) | 0;
    let level = q + 32; if (level < 0) level = 0; if (level > 32) level = 32;
    if (n > -100) for (let i = 0; i < 4; i++) {
      const b = balls.balls[i];
      b.w = 0 >= b.w ? 0 : f32(b.w + f32(-0.003));                       // 0x15155c
    }
    st.growth = q > 0 ? 0 : q; st.level = level;
  };
  d.addCallback(grow);
  vga.speed = 100;
  const pics = st.pics, wire = t => wireTriangle(t, d.back);
  const ground = () => {                                                 // 0x127670(back): 0x127014(37.5, 290) + 0x11cddc
    planeGrid(d.grid, cam.matrix, cam.eye, 37.5, 290);
    gridExpandShaded(d.grid, st.shownPal ? st.wireTex : pics[1], heap.slot(0), d.back);
  };
  do {
    cameraHomeAround(cam, cam.clock, 230, st.base);                      // 0x127804(230.0)
    cameraUpdate(cam, 3);                                                 // 0x127444(3)
    if (d.skip) { balls.move(st.spin, st.base); yield d.back; continue; }
    ground();
    balls.move(st.spin, st.base);                                        // 0x126c14(back)
    balls.build(cam);
    balls.draw(d.back, mem, pics[0].byteOffset - mem.byteOffset, st.shownPal ? wire : null);
    drawPlasmaBall(d, st, d.back);                                       // 0x128100(back, 0xfa00)
    yield d.back;
  } while (second.w > 0.001);                                            // 0x151680
  // ---- 0x12fd0c: the metaballs, the chrome mesh's buffers and the warp go
  d.removeCallback(grow);
  st.level = 0x20;                                                       // [0x23efac]: the textures unshaded
  d.removeCallback(st.ballTick);                                         // 0x126c08
  d.removeCallback(st.spinTick);                                         // 0x123540(0x48)
  for (const b of st.meshBuffers) heap.free(b);
  d.removeCallback(st.warp.tick);                                        // 0x129ae8(0x48)
  // 0x12e360: the flare level follows a ramp (0.008 a tick, from [0x158098], capped at 1.0 compared as an int)
  const rise = () => {
    st.flareLevel = 0 > st.flareRamp ? 0 : st.flareRamp;
    st.flareRamp = f32(st.flareRamp + 0.008);                            // 0x151554
    if (f32bits(st.flareRamp) > 0x3f800000) st.flareRamp = 1;
  };
  d.addCallback(rise);
  d.b840 = (d.pos + 0x20) & ~0x3f;
  // ---- frames 3312..3357 (0x12fd3c): the flare comes up
  do {
    cameraHomeAround(cam, cam.clock, 300, st.base);                      // 0x127804(300.0)
    cameraUpdate(cam, 3);                                                 // 0x127444(3)
    if (d.skip) { yield d.back; continue; }
    ground();
    drawPlasmaBall(d, st, d.back);                                       // 0x128100(back)
    drawFlare(d, st, d.back);                                            // 0x128330(back)
    yield d.back;
  } while (f32bits(st.flareLevel) < 0x3f800000);
  d.removeCallback(rise);
  // ---- 0x12fe73: the sheet inside the ball (fx/ballInside.js) and the flight into the tunnel (0x12e05c)
  const sheet = new BallInside(d, st);                                   // 0x12902c(0x17)
  st.sheet = sheet;
  const fly = st.fly, eye = cam.eye;
  // 0x12e05c: the eye moves down +z, faster up to 6 (0.02 a tick); the roll drifts to -0.02. Past z 1500 the ball flashes once and
  // grows ([0x1c1d70] += 7 a tick) while the flare brightens; past 1700 the screen fades to white; once the ball has grown past 900,
  // the sheet shows, everything re-centres on the origin, the roll swings with a sine, the eye is pushed on; past 1000 the fade
  // comes back and the sub-scene ends.
  const flight = () => {
    let g = st.growth;
    fly.t = f32(fly.t + f32(0.01));                                      // 0x151504
    if (cam.roll > -0.02) cam.roll = f32(cam.roll + f32(-0.0001));       // 0x151508, 0x151510
    if (g > 900) {
      const roll = Math.sin(fly.t) * 0.04;                               // 0x151518
      fly.show = 1;
      cam.turn = f32(0.05);
      st.base.fill(0); cam.target[0] = 0; cam.target[1] = 0;
      const k = fly.push;
      eye[2] = f32(k + eye[2]);
      fly.push = f32(k + f32(0.1));                                      // 0x151520
      cam.roll = f32(roll);
      cam.target[2] = f32(g + 15000);
      g += 2;
      if (g > 1000) { vga.target = 0x4000; vga.speed = 150; fly.end = 1; }
    } else if (f32bits(eye[2]) > 0x44bb8000) {                           // 1500.0
      if (fly.flash) { vga.level = 0x8000; vga.target = 0x4000; vga.speed = 400; fly.flash = 0; }
      st.flareLevel = f32(st.flareLevel + f32(0.2));                     // 0x151514
      g += 7;
      if (f32bits(eye[2]) > 0x44d48000) { vga.speed = 100; vga.target = 0x8000; }   // 1700.0
    }
    if (fly.speed < 6) fly.speed = f32(fly.speed + f32(0.02));           // 0x151524, 0x151528
    eye[2] = f32(fly.speed + eye[2]);
    if (f32bits(eye[2]) > 0x43fa0000) st.flareLevel = f32(st.flareLevel + f32(0.01));   // 500.0
    st.growth = g;
  };
  st.flight = flight;
  d.addCallback(flight);
  // ---- frames 3358..3547 (0x12fe96)
  do {
    cameraHomeTunnel(cam, cam.clock, st.base);                           // 0x1276f8
    cameraUpdate(cam, 1);                                                 // 0x127444(1)
    if (d.skip) { yield d.back; continue; }
    ground();
    drawPlasmaBall(d, st, d.back);                                       // 0x128100(back)
    drawFlare(d, st, d.back);                                            // 0x128330(back)
    if (fly.show) sheet.draw(d, st, d.back);                             // 0x12902c(back)
    yield d.back;
  } while (!fly.end);
  // (0x12ffbb: the loop exit; 0x12ffcb onward is the next sub-scene's)
}

// ---------- 0x1276f8: the tunnel flight's home point (x and y only): a circle of radius (50 sin(a) + 290) sin(3 c / 700 + 34)
// at the angle 3 c / 1100, around the base point
function cameraHomeTunnel(cam, clock, base) {
  const sA = Math.sin(clock * 0.0005000000237487257 + 64);              // 0x150aaf, 0x150ab3
  const X = clock * 0.0009090909090909091 * 3;                          // 0x150a8f, 0x150a97
  const Y = 3 * (clock * 0.0014285714285714286) + 34;                   // 0x150a9f, 0x150aa7
  const W = Math.sin(Y) * (sA * 50 + 290);                              // 0x150ab7, 0x150abf
  cam.home[1] = f32(Math.sin(X) * W + base[1]);
  cam.home[0] = f32(Math.cos(X) * W + base[0]);
}


