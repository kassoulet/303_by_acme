// 0x12d81c: 256 floating squares of glow lines and the camera that flies among them (frames 2821..2931 and 3077..3202).
// The set-up scatters 256 points on the integer lattice -20..20 (three rand() % 41 each) and resets the view matrix; every frame
// the eye moves on a slowly wobbling sphere of radius 30 (two sines of the clock 0x158094, +6 per timer tick) and the view turns
// toward the origin by the turn rate [0x157d80] once per pending tick (0x12d6a4); each point beyond depth 5 then becomes the outline
// of a 1 x 1 square in the world x/y plane (corners point, +x, +x+y, +y), projected with a 300 focal length and drawn as four glow
// lines into a cleared count buffer.
//
// API:  const sq = new Squares(d, st)   0x12d81c(0x17); st = the 3D block's shared state (heaven.js heavenState): uses st.cam.matrix
//                                        (0x1a0120), st.cam.eye (0x1a018c), st.cam.roll (0x1c1d68), st.cam.turn (0x157d80) and keeps its
//                                        clock in st.squaresClock (0x158094, not reset by the set-up) and pending ticks in
//                                        st.squaresPending (0x2493a0)
//       sq.draw(buf)                    0x12d81c(buffer): camera step, then the squares into buf (cleared first)
//       sq.done()                       0x12d81c(0x48): drops the tick callback
import { f32, f32bits, trunc, toInt } from '../core.js';
import { mul3 } from './camera.js';
import { axisRotation } from './axisRotation.js';
import { rotation } from './engine3d.js';
import { glowLine } from './glow.js';

const N = 256;   // 0x246384..0x246f84, 12 bytes each

export class Squares {
  constructor(d, st) {
    this.d = d; this.st = st;
    st.cam.matrix.set(rotation(0, 0));                            // 0x114760(0, 0, 0x1a0120)
    this.pts = new Int32Array(3 * N);
    for (let i = 0; i < 3 * N; i++) this.pts[i] = d.rand.next() % 41 - 20;
    st.squaresPending = 0;
    this.tick = () => { st.squaresPending++; st.squaresClock += 6; };   // 0x12d680
    d.addCallback(this.tick);
    this.R1 = new Float32Array(9); this.R2 = new Float32Array(9); this.T = new Float32Array(9);
  }

  done() { this.d.removeCallback(this.tick); }

  draw(buf) {
    const st = this.st, cam = st.cam, e = cam.eye, m = cam.matrix;
    // the eye: (30 cos a sin b, 30 cos a cos b, 30 sin a), a = 5 sin(c / 1500 + 435), b = 5 sin(c / 1630 + 1435), c = the clock
    const c = st.squaresClock;
    const s1 = Math.sin(c * 0.0006666666666666666 + 435), s2 = Math.sin(c * 0.0006134969325153375 + 1435);   // 0x1510a0.. 0x1510c0
    const a = s1 * 5, b = s2 * 5;                                                                           // 0x1510b0
    const cR = Math.cos(a) * 30;                                                                            // 0x1510c8
    e[2] = f32(Math.sin(a) * 30);
    e[0] = f32(Math.sin(b) * cR);
    e[1] = f32(cR * Math.cos(b));
    this.aim();                                                   // 0x12d6a4
    if (this.d.skip) return;
    buf.fill(0);
    const p = this.pts;
    for (let i = 0; i < 3 * N; i += 3) {
      const xe = p[i] - e[0], ye = p[i + 1] - e[1], ze = p[i + 2] - e[2];
      const X = f32(xe), Y = f32(ye), Z = f32(ze);
      const D = f32((xe * m[6] + ye * m[7]) + ze * m[8]);
      if (f32bits(D) <= 0x40a00000) continue;                     // depth <= 5.0 (an integer compare: negative depths too)
      // camera x, y of the four corners: the point, then + column 0, + column 1, - column 0 of the matrix (world x, y); the x87
      // keeps each sum in a register for the projection while storing its float32 copy for the next corner
      const cx0 = (Y * m[1] + X * m[0]) + Z * m[2], CX = f32(cx0);
      const cx1 = CX + m[0], CX2 = f32(cx1);
      const cx2 = CX2 + m[1], CX3 = f32(cx2);
      const cx3 = CX3 - m[0];
      const cy0 = (X * m[3] + Y * m[4]) + Z * m[5], CY = f32(cy0);
      const CY2 = f32(cy0 + m[3]), CY3 = f32(CY2 + m[4]);
      const cy3 = CY3 - m[3];
      const D2 = f32(D + m[6]), D3 = f32(D2 + m[7]), D4 = f32(D3 - m[6]);
      const i0 = f32(1 / D), i1 = f32(1 / D2), i2 = f32(1 / D3), i3 = f32(1 / D4);
      const x0 = toInt(trunc(cx0 * 300 * i0 + 160)), y0 = toInt(trunc(CY * 300 * i0 + 100));   // 0x1510d0, 0x1510d4, 0x1510d8
      const x1 = toInt(trunc(cx1 * 300 * i1 + 160)), y1 = toInt(trunc(CY2 * 300 * i1 + 100));
      const x2 = toInt(trunc(cx2 * 300 * i2 + 160)), y2 = toInt(trunc(CY3 * 300 * i2 + 100));
      const x3 = toInt(trunc(cx3 * 300 * i3 + 160)), y3 = toInt(trunc(cy3 * 300 * i3 + 100));
      glowLine(buf, x0, y0, x1, y1);                              // 0x12acf0
      glowLine(buf, x0, y0, x3, y3);
      glowLine(buf, x2, y2, x1, y1);
      glowLine(buf, x2, y2, x3, y3);
    }
  }

  // 0x12d6a4: per pending tick, turn the view toward the origin: the axis is the forward row (m6, m7, m8) crossed with the
  // direction to the origin scaled to the turn rate, rotated by asin(|axis|) (0x12721c), then the roll (0x1c1d68) on the left -
  // fx/camera.js's 0x127444 with the target at the origin, no spring, and a 0.01 threshold (0x151098)
  aim() {
    const st = this.st, cam = st.cam, e = cam.eye, m = cam.matrix, { R1, R2, T } = this;
    while (st.squaresPending) {
      const dx = -e[0], dy = -e[1], dz = -e[2];
      const len = Math.sqrt((dx * dx + dy * dy) + dz * dz);       // 0x13423a
      st.squaresPending--;
      if (!(len > 0.01)) continue;
      const sc = f32(cam.turn / f32(len));                        // [0x157d80]
      const ux = dx * sc, uy = dy * sc, uz = dz * sc;
      const ux32 = f32(ux), uy32 = f32(uy), uz32 = f32(uz);
      const ax = f32(uy * m[8] - uz32 * m[7]), ay = f32(uz * m[6] - ux32 * m[8]), az = f32(ux * m[7] - uy32 * m[6]);
      axisRotation(R1, ax, ay, az);
      mul3(T, m, R1);
      if ((f32bits(cam.roll) & 0x7fffffff) === 0) m.set(T);
      else { axisRotation(R2, 0, 0, cam.roll); mul3(m, R2, T); }
    }
  }
}
