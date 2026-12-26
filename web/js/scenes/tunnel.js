// Scene 1 (0x114f04, frames 0-978): the opening tunnel of light trails.
// Phase 0: a 256 x 256 texture (neuron.raw) is mapped through a 41 x 26 grid of rotating, perspective-projected points (one per 8x8
// block), mixed into the previous frame through the mixing table (trails), and lit through a second grid that bends the title
// lettering (opening1.raw: "statix", "vic", "acme") into a rippling brightness mask.
// Phase 1 (at song position 0x280, a flash to the negative): the mask is gone; a band of "303" digits (303b.raw) rolls across, box
// blurred with a width that pulses with the music, and lights the lower part of the picture. Phase 2 adds a ripple from the centre
// (a radial distance map read through a ramp that scrolls outward 12 steps per tick). Phase 3 ends the scene.
import { SIN, cos1024, sin1024, f32, f32bits, trunc, idiv, toInt } from '../core.js';
import { makeGrid, gridExpand, gridExpandShaded, GRID_W, GRID_H } from '../fx/grid.js';
import { mixInto, shadeBy, shadeByLevel } from '../fx/tables.js';
import { makeBlurTable, boxBlur } from '../fx/blur.js';

// 0x11cd4b: rotation matrix (16.16) from two angles (1024 per turn): a around y, b around x
export function rotation(a, b) {
  const ca = cos1024(a), sa = sin1024(a), cb = cos1024(b), sb = sin1024(b), fix = (x, y) => Math.floor(x * y / 65536);
  return [ca, 0, -sa, fix(-sa, sb), cb, -fix(ca, sb), fix(sa, cb), sb, fix(ca, cb)];
}

// 0x1135dc: the tunnel's texture coordinates. Each grid point is a view ray (a corner of the screen grid, centred on column 20.5 and
// row 13, rotated by m and pushed forward by `zoom`), normalised: u = 32768 + 32768 * ray.y / |ray|, v = 32768 + 32768 * ray.x / |ray|
// + scroll. Same operation order and float32 stores as the x87 code; rows restart from the stored (float32) row start.
export function tunnelGrid(g, m, zoom, scroll, scale) {
  const C = 20.5, F = f32(scale * 32768);
  let px = f32(((Math.imul(m[6], zoom) >> 8) - m[0] * C) - Math.imul(m[3], 13));
  let py = f32(((Math.imul(m[7], zoom) >> 8) - m[1] * C) - Math.imul(m[4], 13));
  let pz = f32(((Math.imul(m[8], zoom) >> 8) - m[2] * C) - Math.imul(m[5], 13));
  let p = 0;
  for (let row = 0; row < GRID_H; row++) {
    let x = px, y = py, z = pz;
    for (let col = 0; col < GRID_W; col++, p++) {
      const q = F / Math.sqrt((x * x + y * y) + z * z);
      g.u[p] = toInt(trunc(q * y + 32768));
      g.v[p] = toInt(trunc(scroll + (x * q + 32768)));
      x = m[0] + x; y = m[1] + y; z = m[2] + z;
    }
    px = f32((m[3] - Math.imul(m[0], 41)) + f32(x));
    py = f32((m[4] - Math.imul(m[1], 41)) + f32(y));
    pz = f32((m[5] - Math.imul(m[2], 41)) + f32(z));
  }
}

// --- the lettering mask (0x114a34: called with 0x17 = set up, 0x48 = clean up, or a buffer to draw into)
function lettersInit(d) {
  d.lift.a = 1; d.lift.b = 1;                                   // 0x19c628 / 0x19c62c: 1 = letters flat, 0 = fully bent
  const img = d.alloc(), shade = d.alloc();
  for (let l = 0; l < 64; l++) for (let c = 0; c < 256; c++) shade[l * 256 + c] = (c * l) >> 6;   // brightness = colour * level / 64
  img.set(d.pak.open('opening1.raw').read(0xc800));            // 256 x 200, values 0-255 -> 0-31
  for (let i = 0; i < 0xc800; i++) img[i] >>= 3;
  const clock = () => { d.clock6 += 6; };                       // 0x114a2c, a timer callback: the letters' own clock
  d.addCallback(clock);
  return { img, shade, clock };
}
function lettersDone(d, L) { d.removeCallback(L.clock); d.free(L.shade); d.free(L.img); }

function lettersDraw(d, L, dst) {
  const g = d.grid, T = d.clock6;
  // identity grid: point (col, row) looks at texel (row * 8, col * 8 - 32)
  for (let row = 0, p = 0; row < GRID_H; row++) for (let col = 0; col < GRID_W; col++, p++) { g.u[p] = row * 8 * 256; g.v[p] = (col * 8 - 32) * 256; }
  // 0x114920: a circular ripple from a wandering centre scales the coordinates around texel (100, 128)
  const cy = trunc(Math.cos(T * 0.0013458950201884253 + 34) * 50 + 100), cx = trunc(Math.sin(T * 0.001 + 24) * 50 + 160);
  const phase = f32(T * 0.005813953488372093), k1 = f32(0.3), k2 = f32(0.03);
  for (let row = 0, p = 0; row < GRID_H; row++) {
    const yy = row * 8 - cy;
    for (let col = 0; col < GRID_W; col++, p++) {
      const xx = col * 8 - cx, f = Math.sin(Math.sqrt(xx * xx + yy * yy) * k2 + phase) * k1 + 1;
      g.u[p] = toInt(trunc((g.u[p] - 25600) * f + 25600));
      g.v[p] = toInt(trunc((g.v[p] - 32768) * f + 32768));
    }
  }
  // a swirling sine field; `lift.b` brings the light in, `lift.a` blends the coordinates from the ripple toward the field
  const q = Math.sin(T * 0.001) * 7;
  const kx = f32(Math.sin(T * 0.000651890482398957 + 235) * 5 + 10), ky = f32(10 + 5 * Math.sin(T * 0.000697350069735007 + 1235));
  const ks = f32(Math.sin(q)), kc = f32(Math.cos(q)), c30 = f32(0.03333333507180214), a = d.lift.a;
  for (let row = 0, p = 0; row < GRID_H; row++) {
    for (let col = 0; col < GRID_W; col++, p++) {
      const sx = Math.sin((col * kx) * c30 + T * 0.0005) * 128;
      const cy2 = Math.cos(c30 * (row * ky) - T * 0.00030921459492888067) * 100;
      const sr = Math.sin(Math.sqrt((row - 13) * (row - 13) + (col - 20) * (col - 20)) + T * 0.004273504273504274);
      let light = f32(((1 - d.lift.b) * 64 - f32(20 + sr * 20)) * 256);
      let pu = f32((sx * kc + cy2 * ks) + 128), pv = f32((kc * cy2 - ks * sx) + 100);
      if (light < 0) light = 0; if (f32bits(light) > 0x467c0000) light = 16128;
      let nv = f32(g.v[p] * (1 - a) + pu * 256 * a), nu = f32((1 - a) * g.u[p] + a * (256 * pv));
      if (nv < 0) nv = 0; if (f32bits(nv) > 0x477f0000) nv = 65280;
      if (nu < 0) nu = 0; if (f32bits(nu) > 0x477f0000) nu = 65280;
      g.w[p] = toInt(trunc(light)); g.v[p] = toInt(trunc(nv)); g.u[p] = toInt(trunc(nu));
    }
  }
  gridExpandShaded(g, L.img, L.shade, dst);
}

export function* tunnel(d) {
  const { pak, vga, heap } = d;
  // --- set-up (before the first frame)
  const xs = [-117, -82, -38, -9, 12, 37, 64, 92, 118, 0, 0];   // 0x152e8c: where each digit of the "303" strip goes
  const from = [1, 21, 42, 60, 75, 140, 160, 180, 199, 219, 240];  // 0x152eb8 / 0x152ee4: the digit's columns in 303b.raw
  const to = [15, 34, 55, 73, 138, 153, 173, 192, 213, 233, 252].map(x => x + 1);
  const off = xs.map((_, i) => from[i] + idiv(to[i] - from[i], 2) - 128);   // centre of each glyph, relative to the strip centre
  const A = heap.slot(2), B = heap.slot(3), tex = heap.slot(4), D = heap.slot(5), radial = heap.slot(6);
  let f = pak.open('303b.raw'); A.fill(0); B.fill(0); A.set(f.read(0x2600)); for (let i = 0; i < 0x2600; i++) A[i] >>= 2;
  f = pak.open('neuron.raw'); vga.pal.set(f.read(768)); tex.set(f.read(65536));
  vga.paint(0);
  heap.slot(1).set(pak.load('intro.gst'));                     // mixing table
  for (let y = -100; y < 100; y++) for (let x = -80; x < 80; x++) {   // radial distance, 160 x 200 (one byte per 2 pixels)
    let r = trunc(Math.sqrt(x * x + y * y) * 2); r = r > 255 ? 255 : r < 0 ? 0 : r;
    radial[(y + 100) * 160 + x + 80] = 255 - r;
  }
  heap.slot(0).set(pak.load('intro.fad'));                     // shading table
  d.work.fill(0);
  const st = { trail: f32(0.7), kick: 50, beat: 10000, settle: 400, t: 0, phase: 0 };   // 0x19c470, 0x19c464, 0x19c468, 0x19c46c, 0x19c474, 0x19c480
  const blurTable = new Uint8Array(0x4000);
  const ramp = 0xfc00;                                          // 0x19c484 = A + 0xfc00: 256 zeros, then 0,0,1,1,..63, then 63s
  for (let i = 0; i < 128; i++) A[ramp + 0x100 + i] = i >> 1;
  for (let i = 0; i < 0x200; i++) A[ramp + 0x180 + i] = 0x3f;
  vga.level = 0; vga.target = 0x4000; vga.speed = 13; d.frameTicks = 0;
  for (let i = 0; i < 3; i++) d.tick();                          // (timer ticks that fell inside the set-up in the captured run)
  const letters = lettersInit(d);
  d.sceneTick = () => tunnelTick(d, st);
  let first = true;

  const g = d.grid;
  while (st.phase < 3) {
    if (d.skip) {                                               // not drawn (see Demo.frames): the "303" band is kept up to date
      if (first) { first = false; for (let i = 0; i < 4; i++) d.tick(); }
      if (st.phase !== 0) band();
      yield d.work;
      continue;
    }
    const t = st.t;
    const rot = rotation(idiv(t, 2), idiv(t, 7));
    const scroll = 15 * t + (SIN[(idiv(t, 3) + 0x53e) & 1023] >> 2);
    const zoom = (SIN[(idiv(t, 2) + 0x156) & 1023] >> 5) + 0xd48;
    tunnelGrid(g, rot, zoom, scroll, 1);
    gridExpand(g, tex, d.back);
    mixInto(heap.view(1), d.work, d.back);
    if (first) { first = false; for (let i = 0; i < 4; i++) d.tick(); }   // (in the captured run 4 ticks fell here, inside frame 0)
    if (st.phase === 0) {
      lettersDraw(d, letters, D);
      shadeBy(heap.view(0), d.work, D);
      yield d.work;
      continue;
    }
    band();
    if (st.phase >= 2) ripple(heap.view(0), D, radial, A.subarray(ramp, ramp + 256), d.work);
    else D.set(d.work);
    shadeByLevel(heap.view(0), heap.view(5, 0x6540), B, 0x2e40 * 4);   // runs past D's 64 KB into the next buffer, as in the original
    yield D;
  }
  lettersDone(d, letters);
  d.sceneTick = null;
  function band() {                                             // the digits at their places, blurred into B
    for (let i = 0; i < 11; i++) digit(A, from[i], to[i], trunc(off[i] * st.trail + 256));
    const w = Math.abs(idiv(st.beat, 128)) + idiv(st.settle, 8);
    if (w < 64) {
      const width = Math.abs(w) + 1;
      makeBlurTable(blurTable, idiv(0x10000 - width * 1000, width), 0x4000);
      boxBlur(A, 0x8060, 512, B, 0, width, 320, 48, blurTable);
    }
  }
}

// 0x113c80: copy one glyph (columns from..to-1 of the 256-wide strip, 37 rows) to x in a 512-wide band, with a blank column each side
function digit(A, from, to, x) {
  const w = to - from; x -= idiv(w, 2);
  if (x < 1 || x > 0x1be) return;
  for (let y = 0; y < 37; y++) {
    const o = 0x8000 + x + y * 512, s = from + y * 256;
    A[o - 1] = 0;
    for (let i = 0; i < w; i++) A[o + i] = A[s + i];
    A[o + w] = 0;
  }
}

// 0x11c7fb: dst = shade[ramp[radial] * 256 + src]; one radial byte covers two pixels
function ripple(shade, dst, radial, ramp, src) {
  for (let i = 0; i < 64000; i++) dst[i] = shade[ramp[radial[i >> 1]] * 256 + src[i]];
}

// 0x11448c: the scene's timer callback (70 Hz)
function tunnelTick(d, st) {
  const pos = d.pos, L = d.lift;
  if (pos > 0x260) { L.a = f32(L.a + f32(0.005)); L.b = f32(L.b + f32(0.001)); }   // the lettering grid relaxes into the picture
  else if (pos > 0x140) {
    if (pos > 0x160) { if (L.a > 0) L.a = f32(L.a + f32(-0.002)); if (L.a < 0) L.a = 0; }
    if (L.b > 0) L.b = f32(L.b + f32(-0.002)); if (L.b < 0) L.b = 0;
  }
  if (f32bits(L.a) > 0x3f800000) L.a = 1;
  if (f32bits(L.b) > 0x3f800000) L.b = 1;
  if (st.phase !== 0) {                                         // the blur width: a damped "beat" kicked at random
    const s = st.beat + st.kick;
    st.kick -= idiv(s, 1200);
    st.beat = idiv(Math.imul(s, 253), 256);
    if (st.settle) st.settle--;
    if ((d.rand.next() & 0xff) < 5) st.kick += (d.rand.next() & 0x7f) + 50;
    st.trail = f32(st.trail + 0.00125);
  }
  if (st.phase === 2) d.heap.slot(2).copyWithin(0xfc00, 0xfc0c, 0xfc0c + 0x200);   // the ripple ramp moves out
  st.t += 3;
  if (d.lastPos !== pos) {                                      // once per row of the music
    if ((d.lastPos & 0x3f) === 0) d.vga.scale = 3;             // a flash on every pattern start
    d.lastPos = pos;
    if (pos >= 0x280 && st.phase === 0) { st.phase = 1; d.vga.invert = 1; d.vga.level = 0x8000; d.vga.speed = 400; }
    if (pos >= 0x300 && !(pos & 1) && st.phase < 3) {
      d.vga.level = Math.min(0x8000, (pos - 0x300) * 128 + 0x4000); d.vga.speed = 2500; d.vga.invert = 0;
    }
    if (pos >= 0x378 && st.phase === 1) st.phase = 2;
    if (pos >= 0x380 && st.phase === 2) st.phase = 3;
  }
}
