// A "chase" camera (0x127444 with its helpers 0x12721c, 0x118b18): the view matrix turns a little toward the target at every timer
// tick (an axis-angle rotation by the cross product of the view's forward row and the direction to the target, scaled to 0.05), may
// roll, and the eye's x/y (and z with flag 2) are pulled toward a second point by a damped spring. Used by scene 6 (scenes/web.js).
// All values are float32 in memory; the x87 keeps the intermediate results in double (PC53), so the order of operations and every
// float32 store (f32) follow the asm.
import { f32 } from '../core.js';

// 0x12721c: rotation matrix about axis (ax, ay, az) by asin(|axis|) (Rodrigues), into out[0..8] (row-major float32).
export function axisRotation(out, ax, ay, az) {
  const len = Math.sqrt(ax * ax + ay * ay + az * az);           // 0x13423a
  if (len < 1e-8) { out.set([1, 0, 0, 0, 1, 0, 0, 0, 1]); return; }
  const inv = 1 / f32(len);
  const angle = Math.atan2(len, Math.sqrt(1 - len * len));      // 0x134cf8: asin(len) = fpatan(len, sqrt(1 - len^2))
  const c = f32(Math.cos(angle)), s = f32(Math.sin(angle));
  const x = f32(ax * inv), y = f32(ay * inv), z = f32(az * inv);  // the axis, normalised in place (float32)
  const xx = f32(x * x), yy = f32(y * y), zz = f32(z * z);
  const xs = f32(x * s), ys = f32(y * s), zs = f32(z * s);
  const k = 1 - c;
  const p = f32(x * y) * k, q = x * z * k, r = y * z * k;       // x * y stored as float32 first ([esp+0x14]); the products kept in registers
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

// 0x118b18: out = a * b (3 x 3, float32)
export function mul3(out, a, b) {
  const t = new Float32Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) t[i * 3 + j] = a[i * 3 + 1] * b[3 + j] + a[i * 3] * b[j] + a[i * 3 + 2] * b[6 + j];
  out.set(t);
}

export const cameraState = () => ({
  matrix: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]),       // 0x1a0120
  eye: new Float32Array(3),                                     // 0x1a018c
  target: new Float32Array(3),                                  // 0x1c1d40: where the view turns to
  home: new Float32Array(3),                                    // 0x1c1d4c: where the spring pulls the eye
  vel: new Float32Array(3),                                     // 0x1c1d58: the spring's velocity
  pending: 0,                                                   // 0x1c1d64: timer ticks not yet applied
  roll: 0,                                                      // 0x1c1d68 (float)
  turn: f32(0.05),                                              // 0x157d80: turn rate (scene 6: 0.05; the 3D block's sub-scene 4: 0.01)
  damping: f32(0.79),                                           // 0x157d7c: the spring's velocity damping (sub-scene 4: 0.6)
  clock: 0,                                                     // 0x1c1d6c (float): the 3D block's camera-path clock (0x12764c: +4 a tick)
});
// One camera for the whole demo: the original keeps these in fixed globals that scenes hand to each other (scene 6 leaves its
// target, velocity, roll and pending ticks to the 3D block). Scenes use d.camera, created on first use.
export const demoCamera = d => d.camera ??= cameraState();

const R1 = new Float32Array(9), R2 = new Float32Array(9), T = new Float32Array(9);
// 0x127444(flags): one step per pending tick (turn rate [0x157d80], damping [0x157d7c] from the camera object). flags & 1: turn toward the target; flags & 2: the spring moves z too.
export function cameraUpdate(cam, flags) {
  const m = cam.matrix, e = cam.eye, t = cam.target;
  while (cam.pending) {
    const dxd = t[0] - e[0], dyd = t[1] - e[1], dzd = t[2] - e[2];
    const dx = f32(dxd), dy = f32(dyd), dz = f32(dzd);
    const len = Math.sqrt(dxd * dx + dyd * dy + dzd * dz);
    cam.pending--;
    if (len > 0.01) {
      const sc = f32(cam.turn / f32(len));                       // [0x157d80]
      const ux = dx * sc, uy = dy * sc, uz = dz * sc;           // the direction, scaled to 0.05
      const ux32 = f32(ux), uy32 = f32(uy), uz32 = f32(uz);
      // cross product with the forward row (m6, m7, m8)
      let ax = f32(uy * m[8] - uz32 * m[7]), ay = f32(uz * m[6] - ux32 * m[8]), az = f32(ux * m[7] - uy32 * m[6]);
      if (!(flags & 1)) ax = ay = az = 0;
      axisRotation(R1, ax, ay, az);
      mul3(T, m, R1);
      if (cam.roll === 0) m.set(T);                            // (+0 or -0: the asm tests the bits & 0x7fffffff)
      else { axisRotation(R2, 0, 0, cam.roll); mul3(m, R2, T); }   // the roll is applied on the left
    }
    const n = flags & 2 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const v = (cam.home[i] - e[i]) * 0.002 + cam.vel[i] * cam.damping;   // 0x150a7b, [0x157d7c]
      cam.vel[i] = v;
      e[i] = f32(v + e[i]);
    }
  }
}
