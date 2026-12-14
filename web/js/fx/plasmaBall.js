// The plasma ball of the 3D block (0x128100, frames 3203..3547 of scene "heaven"): two concentric spheres, each ray-traced into a
// list of spans (0x127958) and painted with a turning texture (tex3d.raw's 3rd and 4th pictures) added onto the frame through the
// mixing table of heap slot 1 (0x11c302: dst = mix[texel * 256 + dst]); while the "wire" palette pair is installed ([0x157d74] != 0)
// the spans only brighten the frame (0x11c37f). The textures can first be pushed through a row of the shading table (0x11c18a) to
// fade them in.
//
// 0x127958(centre, radius) works per scan line: in camera space (matrix 0x1a0120, eye 0x1a018c, focal 300) the sphere's projection
// is a conic; each row's x range comes from a quadratic, and every 8 pixels (and at both ends) the ray's hit point on the sphere
// is found (the smaller root of |t * ray - centre|^2 = r^2), turned by the ball's own rotation (0x1c1d78, built by 0x114760 from
// the clock) and scaled to texture coordinates (u along the matrix's first row plus a scroll of clock / 10, v along its second
// row). The span list (0x1c1d74, malloc 0xfa00): per row [screen offset, start (u | v << 16)], then [count, end (u | v << 16)]
// segments, a 0 count, ...; a 0 offset ends the list. 0x11c302 interpolates u and v (bytes, 8.8 steps from the 65536 / n table)
// along each segment, from where the previous segment stopped.
//
// API:  drawPlasmaBall(d, st, dst)    0x128100(dst). Reads the 3D block's state (scenes/heaven.js heavenState): st.fizz.count
//                                     (clock 0x157d84, +7 a tick by callback 0x1280cc), st.base (centre 0x1c1d34..3c), st.growth
//                                     (0x1c1d70), st.level (0x23efac), st.fizzBuf (0x23efa8, the remapped texture), st.pics
//                                     (tex3d.raw), st.shownPal ([0x157d74]); camera d.camera.
import { f32, trunc, toInt } from '../core.js';
import { rotation } from './engine3d.js';

const recip = n => n === 0 ? 0 : Math.trunc(65536 / n);                     // 0x15c694 (65536 / n, truncated)
const sqrtChecked = x => x >= 0 ? Math.sqrt(x) : 0;                          // 0x13423a
const sbyte = x => (x << 24) >> 24;

const spans = new Int32Array(0xfa00 / 4);   // 0x1c1d74 (malloc 0xfa00 by 0x128100(0x17)): the span list
const matrix = new Float32Array(9);          // 0x1c1d78: the ball's own rotation

// 0x11c18a: dst = shade[level * 256 + src] over 64 KB
export function remapTexture(src, dst, shade, level) {
  const row = level * 256;
  for (let i = 0; i < 65536; i++) dst[i] = shade[row + src[i]];
}

// 0x128100(dst)
export function drawPlasmaBall(d, st, dst) {
  const t = st.fizz.count, base = st.growth;                                    // [0x157d84], [0x1c1d70]
  let r1 = f32((base + 0x3c) - Math.sin(t * 9.43e-05 * 25 + 43) * 6);        // 0x150bdb, 0x150be3, 0x150beb, 0x150bf3
  let r2 = f32(6 * Math.cos(25 * (t * 5.3e-05) + 23) + (base + 0x44));       // 0x150bfb, 0x150c03
  if (0 > r1) r1 = 0;
  if (0 > r2) r2 = 0;
  const layer = (pic, a, b, r) => {
    let tex = pic;
    if (st.level !== 0x20) { remapTexture(pic, st.fizzBuf, d.heap.slot(0), st.level & 0xff); tex = st.fizzBuf; }   // [0x23efac]
    matrix.set(rotation(a, b));                                         // 0x114760 -> 0x1c1d78
    sphereSpans(t, st.base, r, d.camera);                               // 0x127958
    if (st.shownPal === 0) paintSpans(spans, dst, tex, d.heap.slot(1)); // 0x11c302
    else brightenSpans(spans, dst);                                     // 0x11c37f
  };
  layer(st.pics[2], f32(t * 0.001), f32(t * 0.000732), r1);                // [0x1c1d24]; 0x150c13, 0x150c0b
  layer(st.pics[3], f32(t * 0.001124 + 4), f32(7 - t * 0.000532), r2);     // [0x1c1d28]; 0x150c2b, 0x150c33, 0x150c23, 0x150c1b
}

// 0x127958(centre x, y, z, radius): the span list of a sphere. All float32 where the asm stores, doubles in the x87 between.
function sphereSpans(clock, center, radius, cam) {
  const out = spans, m = cam.matrix, e = cam.eye, R = matrix, scroll = clock * 0.1;   // 0x150b63: the u scroll
  let p = 0;
  out[0] = 0;
  // the centre relative to the eye: the camera-space depth uses the unrounded differences, the other two rows the float32 ones
  const cxd = center[0] - e[0], cyd = center[1] - e[1], czd = center[2] - e[2];
  const cx = f32(cxd), cy = f32(cyd), cz = f32(czd), r = f32(radius);
  const Z = f32(-((cxd * m[6] + cyd * m[7]) + czd * m[8]));                 // minus the depth
  if (0 < Z) return;                                                         // behind the eye
  const Xd = -((cy * m[1] + cx * m[0]) + cz * m[2]), X = f32(Xd);
  const Yd = -((cy * m[4] + cx * m[3]) + cz * m[5]), Y = f32(Yd);
  const YY = f32(Yd * Y), ZZ = f32(Z * Z), RR = f32(r * r);
  const C = f32(((Xd * X + YY) + ZZ) - RR);                                  // |centre|^2 - r^2
  if (0 > C) return;                                                         // the eye is inside
  const invB = f32(1 / ((YY + ZZ) - RR));
  const F = f32(300);                                                        // the focal length ([esp+0x5c])
  const FF = f32(90000);                                                     // its square ([esp+0x4c], 0x47afc800)
  const Y300 = f32(Y * 300), XZ300 = f32(300 * (X * Z)), invR = f32(300 / r);   // 0x150b5b, 0x150b5f
  let disc = f32((RR * 90000) / invB);
  if (0 >= disc) return;
  // the rows the sphere covers
  const zz = ZZ - RR;
  const mid = f32(trunc((Y300 * Z) / zz));
  disc = f32(sqrtChecked(disc) / zz);
  let y0 = toInt(trunc(mid - disc));
  if (y0 >= 100) return;
  let y1 = toInt(trunc(mid + disc));
  if (y1 < -100) return;
  if (y0 < -100) y0 = -100;
  if (y1 > 100) y1 = 100;
  for (let y = y0; y < y1; y++) {
    const yf = f32(y), yy = y * y;
    const a = Z * yf - Y300;
    let w = f32(((a * a) - (yy + FF) * RR) * -C);
    if (0 > w) continue;
    w = f32(sqrtChecked(w) * invB);
    const c = (((X * Y) * yf) + XZ300) * invB;
    let x0 = toInt(trunc(c - w)), x1 = toInt(trunc(c + w));
    if (x0 >= 160 || x1 <= -160) continue;
    if (x0 < -160) x0 = -160;
    if (x1 > 160) x1 = 160;
    // first hit: b = the ray . centre (float32, kept as the unrounded double for its own square), q = |ray|^2
    let bd = (X * x0 + Y * y) + Z * F, b = f32(bd);
    const yyFF = f32(yy + FF);                                               // [esp+0x58]
    let q = x0 * x0 + yyFF;
    let s = (sqrtChecked(bd * b - q * C) + -b) / q;
    out[p++] = x0 + y * 320 + 0x7da0;                                        // screen offset (0x7da0 = 100 * 320 + 160)
    out[p++] = texel(R, (x0 * s + X) * invR, (Y + y * s) * invR, invR * (s * F + Z), scroll);
    let x = x0;
    while (x < x1) {
      let n = 8, nx = x + 8;
      if (nx > x1) { n = x1 - x; nx = x1; }
      bd = n * X + b; b = f32(bd);                                           // b moves by n * X along the row
      q = nx * nx + yyFF;
      s = (-b - sqrtChecked(bd * b - q * C)) / q;
      out[p++] = n;
      out[p++] = texel(R, (X + nx * s) * invR, (y * s + Y) * invR, invR * (s * F + Z), scroll);
      x = nx;
    }
    out[p++] = 0;
  }
  out[p] = 0;
}
// the texture coordinates of a hit point (px, py, pz) turned by R: u (low word) along row 0 plus the scroll, v (high word) along row 1
function texel(R, px, py, pz, scroll) {
  const v = toInt(trunc(((R[3] * px) + py * R[4]) + pz * R[5]));
  const u = toInt(trunc(scroll + (((R[1] * py) + px * R[0]) + R[2] * pz)));
  return ((v << 16) + u) | 0;
}

// 0x11c302: each segment steps u and v (bytes) toward its end point in 8.8. The v step and the fraction of the u step share one
// 32-bit accumulator: v in bits 0-15 (8.8), u's fraction in bits 24-31; bits 16-23 take the sign extension of a negative v step,
// whose borrows reach u's fraction - the carry out of bit 31 then steps u (adc), exactly as the asm adds them.
function paintSpans(spans, dst, tex, mix) {
  let p = 0;
  for (;;) {
    let o = spans[p];
    if (o === 0) return;
    let u = spans[p + 1] & 0xff, acc = (spans[p + 1] >>> 16 & 0xff) << 8;
    p += 2;
    for (;;) {
      const n = spans[p];
      if (n === 0) { p++; break; }
      const end = spans[p + 1], r = recip(n);
      const stepV = Math.imul(sbyte((end >>> 16 & 0xff) - (acc >>> 8 & 0xff)), r) >> 8;
      const stepU = Math.imul(sbyte((end & 0xff) - u), r) >> 8;
      const uInt = (stepU >> 8) & 0xff, step = (stepV + (stepU << 24)) >>> 0;
      for (let k = n; k > 0; k--) {
        const texel = tex[((acc >>> 8 & 0xff) << 8) | u];
        const sum = acc + step;
        acc = sum >>> 0;
        u = (u + uInt + (sum > 0xffffffff ? 1 : 0)) & 0xff;
        dst[o] = mix[(texel << 8) | dst[o]];
        o++;
      }
      p += 2;
    }
  }
}

// 0x11c37f: the wire look: +8 along the spans (saturating), the first pixel twice, +16 at the end of each row
function brightenSpans(spans, dst) {
  const add = (o, v) => { const s = dst[o] + v; dst[o] = s > 255 ? 255 : s; };
  let p = 0;
  for (;;) {
    let o = spans[p];
    if (o === 0) return;
    add(o, 8);
    p += 2;
    for (;;) {
      const n = spans[p];
      if (n <= 0) break;
      for (let k = n; k > 0; k--) { add(o, 8); o++; }
      p += 2;
    }
    add(o, 16);
    p++;
  }
}
