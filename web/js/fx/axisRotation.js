// 0x12721c: rotation matrix about the axis (ax, ay, az) by asin(|axis|) (Rodrigues), into out[0..8] (row-major float32).
// A variant of fx/camera.js's axisRotation with one more float32 store the asm makes: x * y is stored ([esp+0x14]) before it is
// multiplied by 1 - cos, while x * z and y * z stay in registers. (fx/camera.js multiplies the unrounded x * y; the camera of
// scene 6 is exact either way, the spiral of the 3D block (fx/spiralMesh.js, fx/squares.js) is not: its matrices drift by one ulp.)
import { f32 } from '../core.js';

export function axisRotation(out, ax, ay, az) {
  const len = Math.sqrt(ax * ax + ay * ay + az * az);           // 0x13423a
  if (len < 1e-8) { out.set([1, 0, 0, 0, 1, 0, 0, 0, 1]); return; }   // 0x150a73
  const inv = 1 / f32(len);
  const angle = Math.atan2(len, Math.sqrt(1 - len * len));      // 0x134cf8: asin(len) = fpatan(len, sqrt(1 - len^2))
  const c = f32(Math.cos(angle)), s = f32(Math.sin(angle));
  const x = f32(ax * inv), y = f32(ay * inv), z = f32(az * inv);  // the axis, normalised in place (float32)
  const xx = f32(x * x), yy = f32(y * y), zz = f32(z * z);
  const xs = f32(x * s), ys = f32(y * s), zs = f32(z * s);
  const k = 1 - c;
  const p = f32(x * y) * k, q = x * z * k, r = y * z * k;       // x * y rounded to float32 first; the products then kept in registers
  const p32 = f32(p), q32 = f32(q);
  out[0] = f32((1 - xx) * c + xx);
  out[1] = f32(p - zs);
  out[2] = f32(q + ys);
  out[3] = f32(p32 + zs);
  out[4] = f32((1 - yy) * c + yy);
  out[5] = f32(r - xs);
  out[6] = f32(q32 - ys);
  out[7] = f32(r + xs);
  out[8] = f32((1 - zz) * c + zz);
}
