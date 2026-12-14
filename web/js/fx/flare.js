// The flare of the 3D block (0x128330, frames 3312..3976 of scene "heaven"): a star of light around the base point (0x1c1d34..3c),
// projected by the camera, sized by the flare level ([0x23efa4]) and added onto the frame through the mixing table (heap slot 1).
// It is a polar texture lookup: a start-up table (0x1284f4, at 0x1c1e9c: 640 x 400 pixels around a centre, two bytes each: the
// angle in 256ths of a turn and the distance, both capped at 255) and a 256-entry radial profile rebuilt every frame (0x127f58, at
// 0x1c1d9c: for each angle, a row of tex3d.raw's 5th picture, made of two turning sine lobes, a fixed noise byte and the level).
// 0x11c1bf: texel = tex[profile[angle] << 8 | distance], dst = mix[dst << 8 | texel], over the flare's box rounded to 4 pixels.
//
// API:  drawFlare(d, st, dst)    0x128330(dst). Reads st.base, st.flareLevel ([0x23efa4]), st.fizz.phase / st.fizz.step
//                                (0x23efa0, 0x23ef9c: callback 0x1280cc's clocks), st.pics[4] (0x1c1d2c), camera d.camera.
import { f32, f32bits, trunc, toInt, Rand } from '../core.js';

// One flat block as in memory: the profile (0x1c1d9c, 256 bytes), the polar table (0x1c1e9c, 512000 bytes) and the noise bytes
// (0x23ee9c, 256): 0x11c1bf can read a few bytes past a row (it walks from the box's left edge, rounded up to 4, relative to its
// unrounded centre), so the neighbours are kept where the original has them.
const PROFILE = 0, POLAR = 256, NOISE = POLAR + 640 * 400 * 2, CENTRE = POLAR + 200 * 0x500 + 320 * 2;   // 0x20091c
const mem = new Uint8Array(NOISE + 256);

// ---------- 0x110328(x, y): the angle of (x, y) in 0x20000ths of a turn, from the arctangent table 0x15e6a4 (set up by 0x1108f2:
// T[i] = trunc(atan(i / 1024) * 20860.7), i = 0..1024), by octant (y down, the angle turning from +y toward +x)
const ATAN = new Int32Array(1025);
for (let i = 0; i <= 1024; i++) ATAN[i] = toInt(trunc(Math.atan(i * 0.0009765625) * 20860.7));   // 0x150045, 0x15004d
const q = (a, b) => ATAN[(Math.trunc((a << 10) / b))];
function angle(x, y) {
  if (x === 0) return y >= 0 ? 0 : 0x10000;
  if (y === 0) return x >= 0 ? 0x8000 : 0x18000;
  if (x > 0) {
    if (y > 0) return x < y ? q(x, y) : 0x8000 - q(y, x);
    return x > -y ? q(-y, x) + 0x8000 : 0x10000 - q(x, -y);
  }
  if (y < 0) return -x < -y ? q(-x, -y) + 0x10000 : 0x18000 - q(-y, -x);
  return -x > y ? q(y, -x) + 0x18000 : 0x20000 - q(-x, y);
}

// ---------- 0x1284f4 (start-up): the noise bytes (rand() & 15, the 2081st..2336th rand() calls of the program: 0x117af8's 2048 and
// 32 others come first) and the polar table
{
  const r = new Rand(1).skip(2080);
  for (let i = 0; i < 256; i++) mem[NOISE + i] = r.next() & 15;
  let p = POLAR;
  for (let y = -200; y < 200; y++) {
    for (let x = -320; x < 320; x++) {
      const a = (angle(x, y) << 8) / 0x20000 | 0;                   // shl 8, sar 17 rounding toward zero (never negative here)
      mem[p++] = a > 255 ? 255 : a;
      const r = toInt(trunc(Math.sqrt(x * x + y * y)));             // 0x13423a
      mem[p++] = r > 255 ? 255 : r;
    }
  }
}

// ---------- 0x127f58(level): the radial profile, one row of the texture per angle (x87 order, float32 where the asm stores)
function buildProfile(phase, step, level) {
  for (let i = 0; i < 256; i++) {
    const t2 = Math.sin(phase * 0.0453 + i * 3.14159265493 * 0.125);   // 0x150b7b, 0x150b6b, 0x150b73
    let a = f32(t2 * t2 * 30 + -15 + Math.sin(phase * 0.142 + 43) * 7);   // 0x150b83, 0x150bb7, 0x150b8b, 0x150bbf, 0x150b93
    if (0 > a) a = 0;
    const n = mem[NOISE + ((step + i) & 0xff)];
    const t5 = Math.sin(i * 3.14159265493 * 0.03125 + (12 - phase * 0.1345));   // 0x150ba3, 0x150bc7, 0x150b9b
    const s = f32(n + a);
    let b = f32(t5 * t5 * 100 + -70);                                // 0x150bab, 0x150bcf
    if (0 > b) b = 0;
    let v = f32((b + 30 + s) * level);                               // 0x150bb3 (float 30)
    if (f32bits(v) > 0x437f0000) v = 255;                            // compared as an int with 255.0
    mem[PROFILE + i] = toInt(trunc(v)) & 0xff;
  }
}

// ---------- 0x11c1bf(x0, x1, y0, y1): the box, the polar table centred on its middle
function polarBlend(x0, x1, y0, y1, dst, tex, mix) {
  const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1;
  x0 = (x0 + 3) & ~3; x1 = (x1 + 3) & ~3;
  if (x0 >= 320 || y0 >= 200 || x1 <= 0 || y1 <= 0) return;
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > 320) x1 = 320;
  if (y1 > 200) y1 = 200;
  if (x0 >= x1 || y0 >= y1) return;
  for (let y = y0; y < y1; y++) {
    let s = CENTRE + (x0 - cx) * 2 + (y - cy) * 0x500, o = y * 320 + x0;
    for (let x = x0; x < x1; x++, s += 2, o++) {
      const texel = tex[mem[PROFILE + mem[s]] << 8 | mem[s + 1]];
      dst[o] = mix[dst[o] << 8 | texel];
    }
  }
}

// ---------- 0x128330(dst)
export function drawFlare(d, st, dst) {
  const m = d.camera.matrix, e = d.camera.eye, c = st.base;
  const dxd = c[0] - e[0], dyd = c[1] - e[1], dzd = c[2] - e[2];
  const dx = f32(dxd), dy = f32(dyd), dz = f32(dzd);
  const zd = (dxd * m[6] + dyd * m[7]) + dzd * m[8];                 // the depth, from the unrounded differences
  if (zd <= 40) return;                                              // 0x150c3b
  const k = f32(300 / f32(zd));                                      // 0x150c3f
  const sx = f32(((dy * m[1] + dx * m[0]) + dz * m[2]) * k + 160);   // 0x150c43
  const sy = f32(((dx * m[3] + dy * m[4]) + dz * m[5]) * k + 100);   // 0x150c47
  const L = st.flareLevel * k;
  let rx = f32(L * 88), ry = rx;                                     // 0x150c4b
  if (rx > 320) rx = 320;                                            // 0x150c4f
  if (ry > 200) ry = 200;                                            // 0x150c53
  buildProfile(st.fizz.phase, st.fizz.step, f32(L));
  polarBlend(toInt(trunc(sx - rx)), toInt(trunc(sx + rx)), toInt(trunc(sy - ry)), toInt(trunc(sy + ry)),
    dst, st.pics[4], d.heap.slot(1));                                // [0x15b674] = [0x1c1d2c]; [0x15b678]: the mixing table
}
