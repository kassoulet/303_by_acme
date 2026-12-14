// The camera paths of the 3D block's last sub-scenes (frames 3548..3976), flying down the tunnel (plane: scenes/heaven.js planeGrid).
//   cameraHomeTunnel(cam, base)            0x1276f8: the spring's x/y target circles the tunnel's axis (base = [0x1c1d34..3c])
//   cameraHomeFall(cam, z)                 0x128aa0: the same kind of circle around z (= [0x157d88]), the turn target on the axis at z,
//                                          damping 0.87
import { f32 } from '../core.js';

// 0x1276f8: three sines of the camera clock [0x1c1d6c]; radius h = 290 + 50 sin(..), the circle tilted by a second angle
export function cameraHomeTunnel(cam, base) {
  const c = cam.clock;
  const sA = Math.sin(c * f32(0.0005000000237487257) + 64);             // 0x150aaf, 0x150ab3 (float32 constants)
  const B = (c * 0.0009090909090909091) * 3;                             // 0x150a8f, 0x150a97
  const C = 3 * (c * 0.0014285714285714286) + 34;                        // 0x150a9f, 0x150aa7
  const hs = Math.sin(C) * (sA * 50 + 290);                              // 0x150ab7, 0x150abf
  cam.home[1] = f32(Math.sin(B) * hs + base[1]);
  cam.home[0] = f32(Math.cos(B) * hs + base[0]);
}

// 0x128aa0(z): the same circle with the z of the spring's target swinging too, around z; the view turns toward (0, 0, z)
export function cameraHomeFall(cam, z) {
  const c = cam.clock;
  const sA = Math.sin(c * f32(0.0005000000237487257) + 64);             // 0x150cd2, 0x150cd6
  const B = c * 0.0009090909090909091;                                   // 0x150cba
  const C = c * 0.0014285714285714286 + 34;                              // 0x150cc2, 0x150cca
  const sC = Math.sin(C), sB = Math.sin(B), cB = Math.cos(B), cC = Math.cos(C);
  const h = sA * 50 + 300;                                               // 0x150cda, 0x150ce2
  const hs = sC * h;
  cam.target[2] = z; cam.target[1] = 0; cam.target[0] = 0;               // 0x1c1d48, 0x1c1d44, 0x1c1d40
  cam.damping = f32(0.8700000047683716);                                 // 0x157d7c = 0x3f5eb852
  cam.home[0] = f32(cB * hs);
  cam.home[1] = f32(sB * hs);
  cam.home[2] = f32(cC * (h * 2) + z);                                   // 0x150cea (float 2.0)
}
