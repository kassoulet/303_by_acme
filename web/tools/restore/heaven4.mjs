// State the last part of the 3D block (scenes/heaven4.js, frames 3548..3976) inherits, read from the original's memory at frame 3548
// (MID dump: right after the last timer tick of frame 3547), plus the timer callbacks live there, rebuilt in the original's slots.
// In the chained run all of it comes from scenes/heaven.js .. heaven3.js (same st field names).
import heaven3 from './heaven3.mjs';
import { BallInside } from '../../js/fx/ballInside.js';
import { f32, f32bits } from '../../js/core.js';
export default (d, rd) => {
  heaven3(d, rd);              // d.heaven: pics, pal3d/palWire, base, fizz/fizzBuf, growth, level, flareLevel, sphereClock/Z, fly, install, ...
  const st = d.heaven, cam = d.camera, vga = d.vga;
  const dv = a => { const b = Uint8Array.from(rd(a, 4)); return new DataView(b.buffer); };
  const i32 = a => dv(a).getInt32(0, true), fl = a => dv(a).getFloat32(0, true);
  const slotAt = a => d.heap.slot((i32(a) - 0x4010000) / 0x10000);
  st.wireFad = slotAt(0x2499ec); st.threeDFad = slotAt(0x2499f0);
  st.shownPal = i32(0x157d74); st.wantPal = i32(0x2499e8);
  // the sheet inside the ball (0x12902c, set up at frame 3357): its env map is the low buffer [0x15b670] of the dump
  const used = d.heap.used.slice();
  st.sheet = new BallInside(d, st);
  d.heap.used = used; st.sheet.env = slotAt(0x15b670);
  // globals only this part uses (all still at their program values at 3548, read anyway)
  Object.assign(st, {
    weirdClock: i32(0x19c9b4), videoClock: i32(0x19c9b0), videoLastPos: i32(0x197ddc), videoFade: fl(0x1580bc),
    drop: i32(0x23efbc), dropSpeed: fl(0x2493ac), quadClock: i32(0x157d90), quadPending: i32(0x23efb8), quadMark: i32(0x1a12b8),
  });
  const fly = st.fly, eye = cam.eye;
  // 0x12e05c (scenes/heaven3.js's `flight`, a closure there; the same code here)
  st.flight = () => {
    let g = st.growth;
    fly.t = f32(fly.t + f32(0.01));
    if (cam.roll > -0.02) cam.roll = f32(cam.roll + f32(-0.0001));
    if (g > 900) {
      const roll = Math.sin(fly.t) * 0.04;
      fly.show = 1; cam.turn = f32(0.05); st.base.fill(0); cam.target[0] = 0; cam.target[1] = 0;
      const k = fly.push;
      eye[2] = f32(k + eye[2]); fly.push = f32(k + f32(0.1)); cam.roll = f32(roll); cam.target[2] = f32(g + 15000);
      g += 2;
      if (g > 1000) { vga.target = 0x4000; vga.speed = 150; fly.end = 1; }
    } else if (f32bits(eye[2]) > 0x44bb8000) {
      if (fly.flash) { vga.level = 0x8000; vga.target = 0x4000; vga.speed = 400; fly.flash = 0; }
      st.flareLevel = f32(st.flareLevel + f32(0.2));
      g += 7;
      if (f32bits(eye[2]) > 0x44d48000) { vga.speed = 100; vga.target = 0x8000; }
    }
    if (fly.speed < 6) fly.speed = f32(fly.speed + f32(0.02));
    eye[2] = f32(fly.speed + eye[2]);
    if (f32bits(eye[2]) > 0x43fa0000) st.flareLevel = f32(st.flareLevel + f32(0.01));
    st.growth = g;
  };
  // the callback table 0x18ec04 at 3548: 0x128a10, 0x12e05c, -, -, 0x12764c, 0x1280cc, -, 0x12e684
  d.callbacks.fill(null);
  [st.sheet.tick, st.flight, null, null, st.camTick, st.fizzTick, null, st.install].forEach((f, i) => { d.callbacks[i] = f; });
};
