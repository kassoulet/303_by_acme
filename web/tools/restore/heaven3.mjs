// State the sub-scenes 3203..3547 of the 3D block (scenes/heaven3.js) inherit, read from the original's memory at frame 3203 (MID
// dump: right after the last timer tick of frame 3202, before the 0x48 clean-ups of 0x12d81c / 0x12b908 that heaven2.js does).
// In the chained run these come from scenes/heaven.js (set-up 2011, sub-scenes 1-5) and heaven2.js (st.savedCallbacks).
import heaven2 from './heaven2.mjs';
import { Warp } from '../../js/scenes/heaven.js';
import { Metaballs } from '../../js/fx/metaballs.js';
import { f32 } from '../../js/core.js';
export default (d, rd) => {
  heaven2(d, rd);                                   // d.heaven (palette pair, spin, camera d.camera), heap slots in use
  const i32 = a => { const b = rd(a, 4); return b[0] | b[1] << 8 | b[2] << 16 | b[3] << 24; };
  const fl = a => new Float32Array(new Uint8Array(rd(a, 4)).buffer)[0];
  const f32a = (a, n) => new Float32Array(new Uint8Array(rd(a, 4 * n)).buffer);
  const slotAt = a => d.heap.slot((i32(a) - 0x4010000) / 0x10000);
  const st = d.heaven, cam = d.camera, vga = d.vga, heap = d.heap;
  st.spin = i32(0x157d78);
  st.pics = [0, 1, 2, 3, 4, 5].map(i => slotAt(0x1c1d1c + 4 * i));            // tex3d.raw's pictures (0x1c1d1c..0x1c1d30)
  st.wireTex = slotAt(0x2499f4);
  st.pal3d = new Uint8Array(rd(0x2496e8, 768)); st.palWire = new Uint8Array(rd(0x2493e8, 768));
  const wireFad = slotAt(0x2499ec), threeDFad = slotAt(0x2499f0);
  st.base = f32a(0x1c1d34, 3);                                                   // 0x1c1d34..3c
  st.fizz = { count: i32(0x157d84), phase: fl(0x23efa0), step: rd(0x23ef9c, 1)[0] };
  st.fizzBuf = slotAt(0x23efa8);
  st.growth = i32(0x1c1d70); st.level = i32(0x23efac);
  st.fadeCount = i32(0x15809c); st.flareRamp = fl(0x158098); st.flareLevel = fl(0x23efa4);
  st.sphereClock = fl(0x157d8c); st.sphereZ = fl(0x157d88);
  st.fly = { t: fl(0x2493d0), speed: fl(0x2493d4), show: i32(0x2493d8), end: rd(0x2493dc, 1)[0], push: fl(0x1580b4), flash: rd(0x1580b8, 1)[0] };
  st.meshBuffers = [slotAt(0x1a12fc), slotAt(0x1a1300), slotAt(0x1a1304)];      // freed by 0x123540(0x48)
  // the metaballs (0x1268bc's 16 charges at 0x1a14e4, 64 bytes each), built with a throw-away rand and overwritten
  const seed = d.rand.seed;
  st.balls = new Metaballs(d.rand);
  st.balls.balls.forEach((b, i) => {
    const o = 0x1a14e4 + 64 * i;
    b.pos.set(f32a(o, 3)); b.dir.set(f32a(o + 0xc, 3)); b.dist = fl(o + 0x18);
    b.period.set(f32a(o + 0x1c, 3)); b.phase.set(f32a(o + 0x28, 3)); b.w = fl(o + 0x34);
  });
  st.balls.count = i32(0x1a14dc); st.balls.ticks = i32(0x1a14d8); st.balls.frac.set(f32a(0x1c1d04, 3));
  // the warp of sub-scenes 1-4 (only its tick runs here, until 0x129ae8(0x48))
  st.warp = new Warp(d, st.pics[5]);
  d.removeCallback(st.warp.tick);
  st.warp.wells.forEach((w, n) => { const o = 0x247334 + 0x20 * n; w.a = fl(o); w.b = fl(o + 4); w.da = fl(o + 8); w.db = fl(o + 12); w.strength = fl(o + 16); });
  st.warp.t = i32(0x247394);
  d.rand.seed = seed;
  // the timer callbacks the original's table (copied aside at 0x12f66d) holds: slots 0, 2, 4, 5, 6, 7
  st.ballTick = () => { st.spin++; st.balls.tick(); };                          // 0x12685c
  st.spinTick = () => { st.spin += 2; };                                         // 0x123384
  st.camTick = () => { cam.clock = f32(cam.clock + 4); cam.pending++; };          // 0x12764c
  st.fizzTick = () => { const z = st.fizz; z.phase = f32(z.phase + 0.23000000417232513); z.step = (z.step + 1) & 0xff; z.count = (z.count + 7) | 0; };   // 0x1280cc
  st.install = () => {                                                           // 0x12e684
    if (st.wantPal === st.shownPal) return;
    st.shownPal = st.wantPal;
    vga.level = 0x8000; vga.target = 0x4000; vga.speed = 1000;
    if (st.wantPal) { vga.pal.set(st.palWire); heap.slot(0).set(wireFad); }
    else { vga.pal.set(st.pal3d); heap.slot(0).set(threeDFad); }
  };
  st.savedCallbacks = [st.ballTick, null, st.spinTick, null, st.camTick, st.fizzTick, st.warp.tick, st.install];
};
