// Scene "heaven" (script 0x1319c0..0x1319ca, one C function 0x12e8e4, frames 2011..3976): about sixteen sub-scenes in one routine,
// each a loop that ends on a song position. Ported so far: the set-up and sub-scenes 1-3 (frames 2011..2293, bit-exact); the
// generator throws when sub-scene 4 (0x12ef72) would start.
//   sub-scene 1 (2011..2047, until song position 0x840): the string-art tunnel of scene 2 (0x12bdb4) drawn as glow counts into the
//   back buffer, lighting a texture (tex3d.raw, 6th picture) warped by three wandering "gravity wells" (0x129ae8) in the work screen.
//   sub-scene 2 (2048..2129, until 0x878): scene 2's zooming line fans (0x12b110) darkening the same warped texture (0x11c503).
//   sub-scene 3 (2130..2293, until [0x19b840] + 0xc0): a rotating chrome mesh (faceo.dat, environment map phong1.raw) whose planar
//   texture is the warped screen split in two 256-wide halves (0x123540, fx/engine3d.js + fx/fillers.js), drawn into the back buffer.
// Globals shared with scene 2 (fans clock, tunnel depth, flash callback's last position) live in d.wipeout (wipeoutState).
import { f32, trunc, toInt, idiv } from '../core.js';
import { gridExpand, GRID_W, GRID_H } from '../fx/grid.js';
import { Fans, StringArt, wipeoutState } from './wipeout.js';
import { Mesh, rotation, splitHalves } from '../fx/engine3d.js';
import { phongTriangle } from '../fx/fillers.js';

export function heavenState(d) {
  return d.heaven ??= {
    scalePos: -1,        // 0x1580a0: last song position seen by the palette-scale callback 0x12e534
    shownPal: 0,         // 0x157d74: which palette/shading pair is installed (0x12e684 installs [0x2499e8]'s when it changes)
    wantPal: 0,          // 0x2499e8: which one the sub-scenes ask for (0 = 3d, else wire)
    toggle: 0,           // 0x2499fc: flipped every 32 song steps by 0x12e534 while below 2
    spin: 200,           // 0x157d78: sub-scene 3's clock, +2 per tick (0x123384); 200 = the program's initial value
    light: new Float32Array([0.1, -0.2, 1]),   // 0x157d68: the 3D engine's light direction (initial values), normalised in place every frame
  };
}

// 0x11c490: dst = shade[(32 + min(2 * (count & 127), 31)) * 256 + dst] (four pixels per dword in the asm; the doubling is a rotate of
// the counts masked with 0x7f7f7f7f, so no bit crosses into the neighbouring byte). Same as scene 2's lightBy (toward white).
// 0x11c503 (darken): the dark half of the table, reversed (row 31 - level).
function lightBy(shade, dst, counts, darken) {
  for (let i = 0; i < 64000; i++) {
    let l = (counts[i] & 127) * 2; if (l > 31) l = 31;
    dst[i] = shade[(darken ? l ^ 31 : l + 32) * 256 + dst[i]];
  }
}

// ---------- 0x129ae8: a texture warped by three wells that wander on sines (grid 0x198648, expanded by 0x11d0dd)
export class Warp {
  constructor(d, tex) {
    this.d = d; this.tex = tex;
    const rand = d.rand, slope = 1.1111111111111112e-06;              // 0x150dc1
    // 0x247334 + 0x20 * n: two phases, their per-tick drifts and the well's strength (float32)
    this.wells = [];
    for (let n = 0; n < 3; n++) {
      const a = f32(rand.next()), b = f32(rand.next());
      const da = f32((rand.next() - 0x4000) * slope), db = f32((rand.next() - 0x4000) * slope);
      this.wells.push({ a, b, da, db, strength: 25600 });
    }
    this.t = 0;                                                        // 0x247394, ticks since the set-up
    this.tick = () => {                                                // 0x129aac
      for (const w of this.wells) { w.a = f32(w.a + w.da); w.b = f32(w.b + w.db); }
      this.t++;
    };
    d.addCallback(this.tick);
  }
  done(d) { d.removeCallback(this.tick); }
  // each grid point (X, Y) is pushed by every well at (160 + 120 sin a, 100 + 80 sin b) by strength * 100 / (distance^2 + 1) along
  // the offset to the well; v (texture column) also scrolls by t, one texel per tick. x87 order: v stays in a register (double)
  // across the three wells, u is stored as a float32 after each one.
  draw(dst) {
    const g = this.d.grid, wells = this.wells, scroll = f32(this.t * 256);
    for (let row = 0, p = 0; row < GRID_H; row++) {
      const Y = row * 8;
      for (let col = 0; col < GRID_W; col++, p++) {
        const X = col * 8;
        let v = scroll, u = f32(0);
        for (const w of wells) {
          const s1 = Math.sin(w.a), s2 = Math.sin(w.b), k = w.strength * f32(100);   // 0x150dd9 (float32 100)
          const dx = s1 * 120 + 160 - X, dy = s2 * 80 + 100 - Y;
          const q = k / (dx * dx + dy * dy + 1);
          v = v + dx * q;
          u = f32(q * dy + u);
        }
        g.v[p] = toInt(trunc(v)); g.u[p] = toInt(trunc(u));
      }
    }
    gridExpand(g, this.tex, dst);                                      // 0x11d0dd
  }
}

// ---------- 0x1268bc (set-up only): 16 particles of a later sub-scene. Only the random draws are needed so far (they decide the
// rand state the warp's set-up sees); the fields are kept as the asm computes them but are NOT verified yet. The first half of the
// routine (tables 0x1532a1.., 0x1a18e4) and its mallocs are not ported.
function particles(d) {
  const rand = d.rand, out = [];
  for (let i = 0; i < 16; i++) {
    const a = f32(rand.next() * 3.14159265493 * 3.0517578125e-05);
    const b = rand.next() * 3.14159265493 * 1.52587890625e-05;
    const p = { dir: [f32(Math.cos(a) * Math.sin(b)), f32(Math.sin(b) * Math.sin(a)), f32(Math.cos(b))], dist: 50 };
    p.size = [0, 0, 0].map(() => f32(idiv(rand.next(), 250) + 48));
    p.r0 = f32(rand.next()); p.r1 = f32(rand.next()); p.one = 1; p.r2 = f32(rand.next());
    out.push(p);
  }
  return out;
}

export function* heaven(d) {
  const { vga, heap } = d, st = heavenState(d), ws = wipeoutState(d);
  // the script's 0x12e798 (scene 2's flash), added again right before 0x12e8e4
  const flash = () => {
    const pos = d.pos;
    if (ws.flashPos === pos) return;
    ws.flashPos = pos;
    if ((pos & 3) === 0 && (d.rand.next() & 0xf) < 7) vga.scale = f32(1.2);
    if ((pos & 3) === 0 && (d.rand.next() & 0xf) < 2) vga.scale = f32(0.9);
    if ((pos & 0xff) > 0xef) { vga.level = 0x8000; vga.speed = 1000; vga.invert = 1; }
    else vga.invert = 0;
  };
  d.addCallback(flash);

  // ---- 0x12e8e4 set-up
  const wireFad = d.allocLow(), threeDFad = d.allocLow(), wireTex = d.allocLow();   // 0x2499ec, 0x2499f0, 0x2499f4
  vga.scale = 1; vga.speed = 0; vga.level = 0x8000;
  vga.white();
  vga.target = 0x4000;
  const pal3d = new Uint8Array(0x300), palWire = new Uint8Array(0x300);           // 0x2496e8, 0x2493e8
  { const f = d.pak.open('wire.raw'); palWire.set(f.read(0x300)); wireTex.set(f.read(0x10000)); }
  const wirecutFad = d.allocLow();                                                 // 0x2499f8
  const bd2 = new Uint8Array(0x2ee00);                                             // 0x2493b0 (malloc)
  { const f = d.pak.open('bd2.raw'); palWire.set(f.read(0x300)); bd2.set(f.read(0x2ee00)); }
  // 0x12e534: palette scale; while the shown palette is "wire", a random pulse every 4 song steps, easing back to 1
  const scalePulse = () => {
    if (st.shownPal === 0) { vga.scale = 1; return; }
    const pos = d.pos;
    if (st.scalePos !== pos) {
      st.scalePos = pos;
      if ((pos & 3) === 0) vga.scale = f32(d.rand.next() * 0.000125 + 0.5);
      if ((pos & 0x1f) === 0 && st.toggle < 2) st.toggle ^= 1;
    }
    vga.scale = f32((vga.scale + -1) * 0.9575 + 1);
  };
  d.addCallback(scalePulse);
  wirecutFad.set(d.pak.open('wirecut.fad').read(0x4000));                         // 0x1106a8 into slot 0, then copied
  wireFad.set(d.pak.open('wire.fad').read(0x4000));
  const fans = new Fans(d);                                                        // 0x12b110(0x17)
  const art = new StringArt(d);                                                    // 0x12bdb4(0x17)
  // 0x126f04: tex3d.raw = a palette and six 256 x 256 pictures
  const pics = [];
  for (let i = 0; i < 6; i++) pics.push(d.allocLow());                             // 0x1c1d1c..0x1c1d30
  { const f = d.pak.open('tex3d.raw'); vga.pal.set(f.read(0x300)); for (const p of pics) p.set(f.read(0x10000)); }
  particles(d);                                                                    // 0x1268bc
  // 0x127670(0x17), 0x128100(0x17): set-ups of later sub-scenes, NOT PORTED (no random draws, no palette change seen in the frames
  // below; 0x128100 takes one more low buffer, kept so the slots stay where the original has them)
  d.allocLow();                                                                    // 0x128100's 0x110ab4
  // 0x123540(0x17) = 0x12338c: sub-scene 3's object: two 256 x 200 texture halves, the environment map, the mesh
  const leftHalf = d.allocLow(), rightHalf = d.allocLow(), phong = d.allocLow();  // 0x1a12fc, 0x1a1300, 0x1a1304
  phong.set(d.pak.open('phong1.raw').read(0x10000));
  const mesh = new Mesh(d.pak.open('faceo.dat'), leftHalf, rightHalf);
  const warp = new Warp(d, pics[5]);                                               // 0x129ae8(0x17), texture [0x1c1d30]
  heap.slot(0).set(d.pak.open('3d.fad').read(0x4000));
  heap.slot(1).set(d.pak.open('3d.gst').read(0x10000));                           // 0x110824
  pal3d.set(vga.pal);
  threeDFad.set(heap.slot(0));
  // 0x12e684: installs the palette + shading table the sub-scenes ask for, with a flash from white
  const install = () => {
    if (st.wantPal === st.shownPal) return;
    st.shownPal = st.wantPal;
    vga.level = 0x8000; vga.target = 0x4000; vga.speed = 1000;
    if (st.wantPal) { vga.pal.set(palWire); heap.slot(0).set(wireFad); }
    else { vga.pal.set(pal3d); heap.slot(0).set(threeDFad); }
  };
  d.addCallback(install);
  vga.speed = 300;
  d.b840 = (d.pos + 0x20) & ~0x3f;

  // ---- sub-scene 1: string art lighting the warped texture
  let flips = 0;                                                                   // frames shown since the scene start (2011)
  do {
    d.back.fill(0);
    art.draw(d.back);
    warp.draw(d.work);
    lightBy(heap.slot(0), d.work, d.back);
    yield d.work; flips++;
  } while (d.pos < 0x840);
  art.done(d);                                                                     // 0x12bdb4(0x48)

  // ---- sub-scene 2 (0x12ec53): scene 2's zooming line fans darkening the warped texture, the fade flashing from the negative
  vga.scale = 1; vga.speed = 0; vga.level = 0x8000; vga.invert = 1;
  vga.white();
  vga.target = 0x4000; vga.speed = 200;
  d.b840 = (d.pos + 0x20) & ~0x3f;
  do {
    fans.draw(d.back);                                                             // 0x12b110(back)
    warp.draw(d.work);
    lightBy(heap.slot(0), d.work, d.back, true);                                   // 0x11c503
    yield d.work; flips++;
  } while (d.pos < 0x878);
  fans.done(d);                                                                    // 0x12b110(0x48)

  // ---- sub-scene 3 (0x12ee0f, frames 2130..2293, bit-exact): a chrome object textured with the warp (3D engine 0x123540,
  // fx/engine3d.js; filler 0x11e223, fx/fillers.js), drawn over whatever the back buffer holds (it is never cleared here).
  vga.invert = 1; d.b840 = (d.pos + 0x20) & ~0x3f; vga.level = 0x8000; vga.speed = 100;
  // 0x11e223: environment-lit textured triangle (fx/fillers.js); texture = the face's half of the warp, env = phong1.raw, shade = slot 0
  const fill = (tri, dst, tex) => phongTriangle(tri, dst, heap.mem, tex.byteOffset, phong.byteOffset, heap.slot(0));
  const spin = () => { st.spin += 2; };                                           // 0x123384: [0x157d78] += 2
  d.addCallback(spin);                                                             // 0x123540(0x2b)
  do {
    warp.draw(d.work);
    // 0x123540(back)
    splitHalves(d.work, leftHalf, rightHalf);                                      // 0x11c3c4
    const t = st.spin;
    const b = f32(Math.sin(t * 0.011627906976744186) * 0.3);                       // 0x150931, 0x150939
    const a = f32(Math.cos(t * 0.006944444444444445 + 54) * 0.2);                  // 0x150941, 0x150949, 0x150951
    mesh.rot = rotation(a, b);                                                     // 0x114760 -> 0x1a12d4
    mesh.dist = f32(Math.sin(t * 0.005 + 1) * 150 + 50);                           // 0x150959, 0x150961, 0x150969
    if (!(0 <= mesh.dist)) mesh.dist = 0;
    if (mesh.transform()) {                                                        // 0x122be0
      mesh.shade(st.light);                                                        // 0x122e14
      mesh.draw(d.back, fill);                                                    // 0x123170
    }
    yield d.back; flips++;
  } while (d.pos < d.b840 + 0xc0);
  throw new Error(`0x12e8e4: not ported past frame ${2010 + flips} (sub-scene 4, 0x12ef72.., not ported)`);
}
