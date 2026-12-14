// 0x123118: the hidden-line wireframe face of the 3D objects in the "wire" palette pair: the triangle is first filled with 0
// (0x11f88b, fx/blackTriangle.js), then, if it faces the viewer and passed the rejection tests, its three edges are drawn as glow
// lines (0x12acf0, fx/glow.js) in the order A-B, C-B, A-C.
//   wireTriangle(tri, dst)   tri = [A, B, C] each {x, y} (screen pixels); dst = 320 x 200 bytes
import { blackTriangle } from './blackTriangle.js';
import { glowLine } from './glow.js';

export function wireTriangle(tri, dst) {
  const [A, B, C] = tri;
  if (!blackTriangle(tri, dst)) return;
  glowLine(dst, A.x, A.y, B.x, B.y);
  glowLine(dst, C.x, C.y, B.x, B.y);
  glowLine(dst, A.x, A.y, C.x, C.y);
}
