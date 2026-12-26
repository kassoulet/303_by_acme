// Scene 2 (script 0x130eb1..0x1310fe, frames 979-1302): colour rings, glow-line string art, and the frame itself shrunk into a
// framed inset in negative colours.
// Every frame: the back buffer gets rings of colour (wipeout.raw mapped through the 41 x 26 grid, 0x12d458); a buffer of glow counts
// (the work screen) gets either a zooming feedback of rotating line fans (0x12b110, first half of every 128 song steps) or a tunnel of
// string-art circles and spokes (0x12bdb4, second half); the counts then light the rings through the shading table (wipeout.fad,
// toward white or, after a random toggle, toward black: 0x11c490 / 0x11c503); finally the inset (0x129d1c) copies a third-size
// negative of the result to a random place.
// Globals that outlive the scene (scene 8 runs 0x12b110 and 0x12bdb4 again) are kept in d.wipeout, with the program's initial values.
import { f32, f32bits, trunc, toInt, idiv } from '../core.js';
import { gridExpand, GRID_W, GRID_H } from '../fx/grid.js';
import { glowLine, glowCircle } from '../fx/glow.js';
import { Inset } from '../fx/inset.js';

export function wipeoutState(d) {
  return d.wipeout ??= {
    fanT: 8763008, fanStep: 1,        // 0x158054, 0x158058: clock of the line fans and its per-fan increment (both grow every tick)
    ringK: 354,                       // 0x158088: the rings' phase (+1 per tick, +50 on every 16th song step)
    ringPos: -1, flashPos: -1,        // 0x157da0, 0x1580a8: last song position seen by the two timer callbacks
    insetX: 10, insetY: 10,           // 0x15808c, 0x158090: where the inset goes
    tunnelT: 0,                       // 0x248b80: the string-art tunnel's depth, 0..1023
  };
}

// ---------- 0x12b110: zoom feedback with rotating line fans (into the work screen)
export class Fans {
  constructor(d) {
    this.st = wipeoutState(d);
    // 0x17: a grey ramp palette (overwritten by the scene's next set-up) and a remap that dims the fed-back counts to 3/4
    this.remap = new Uint8Array(256);                                  // 0x2475ec
    for (let i = 0; i < 256; i++) {
      const v = i > 63 ? 63 : i;
      this.remap[i] = toInt(trunc(v * 0.75));
      d.vga.pal[3 * i] = d.vga.pal[3 * i + 1] = d.vga.pal[3 * i + 2] = v;
    }
    this.buf = new Uint8Array(64000);                                  // 0x23eff8 (malloc)
    // zoom by 1/0.9 around the centre: source column/row of every destination column/row (rebuilt every frame in the original)
    this.col = new Int32Array(320); this.row = new Int32Array(200);    // 0x2476ec, 0x247bec (row offsets)
    for (let i = -160; i < 160; i++) this.col[i + 160] = toInt(trunc(i * 0.9 + 160));
    for (let j = -100; j < 100; j++) this.row[j + 100] = toInt(trunc(j * 0.9 + 100)) * 320;
    this.tick = () => { this.st.fanT += 5; this.st.fanStep += 4; };     // 0x12b0ec
    d.addCallback(this.tick);
  }
  done(d) { d.removeCallback(this.tick); }
  draw(work) {
    const { buf, col, row, remap, st } = this;
    // 0x11bf0f: buf = remap[work zoomed in]
    for (let y = 0, o = 0; y < 200; y++) for (let x = 0; x < 320; x++, o++) buf[o] = remap[work[row[y] + col[x]]];
    // four fans; each is one line (two points wandering on sines) rotated 12 times around the centre (0x12afb4)
    let t = st.fanT;
    for (let n = 0; n < 4; n++) {
      const yEnd = toInt(trunc(100 - Math.sin(t * 0.00351 + 42) * 100));
      const xEnd = toInt(trunc(Math.sin(172 - t * 0.00253) * 160 + 160));
      const yStart = toInt(trunc(Math.sin(t * 0.00251 + 72) * 100 + 100));
      const xStart = toInt(trunc(Math.sin(t * 0.001 + 23) * 160 + 160));
      fan(buf, xStart - 160, yStart - 100, xEnd - 160, yEnd - 100);
      t += st.fanStep;
    }
    work.set(buf);
  }
}

// 0x12afb4: the segment (ax, ay)-(bx, by) (centred coordinates) rotated by k/12 of a turn, k = 0..11
function fan(buf, ax, ay, bx, by) {
  for (let k = 0; k < 12; k++) {
    const a = k * 3.14159265493 * 2 * 0.08333333333333333, s = Math.sin(a), c = Math.cos(a);
    const y1 = toInt(trunc(by * c + bx * s + 100)), y0 = toInt(trunc(ay * c + ax * s + 100));
    const x1 = toInt(trunc(bx * c - by * s + 160)), x0 = toInt(trunc(ax * c - ay * s + 160));
    glowLine(buf, x0, y0, x1, y1);
  }
}

// ---------- 0x12d458: rings of colour (wipeout.raw through the grid, into the back buffer)
export class Rings {
  constructor(d) {
    this.d = d; this.st = wipeoutState(d);
    this.tex = d.allocLow();                                           // 0x246380
    const f = d.pak.open('wipeout.raw'); d.vga.pal.set(f.read(0x300)); this.tex.set(f.read(0x10000));
    this.cx = 100; this.cy = 30; this.mode = 1;                        // 0x249394, 0x249398 (float32), 0x24939c
    this.invertBlend = 0;                                              // 0x249a00: 1 = the counts darken instead of lighten
    this.tick = () => this.onTick();
    d.addCallback(this.tick);
  }
  done(d) { d.removeCallback(this.tick); d.free(this.tex); }
  // 0x12d354, timer callback: on every 16th song step a new centre and shape, a flash (level 0x8000 fading at 600), maybe a toggle of
  // the blend direction; on every 32nd a new place for the inset
  onTick() {
    const d = this.d, st = this.st, pos = d.pos;
    if (st.ringPos !== pos) {
      st.ringPos = pos;
      if ((pos & 0xf) === 0) {
        if ((pos & 0x1f) === 0) { st.insetX = d.rand.next() % 200 + 5; st.insetY = d.rand.next() % 120 + 5; }
        if ((d.rand.next() & 0xf) < 8) this.invertBlend ^= 1;
        d.vga.level = 0x8000; d.vga.speed = 600;
        st.ringK += 50;
        this.cx = f32(d.rand.next() % 320 - 160); this.cy = f32(d.rand.next() % 200 - 100);
        this.mode = d.rand.next() & 3;
      }
    }
    st.ringK++;
  }
  // texture column (v) = a function of the grid point, scrolled by 100 * K; texture row (u) = 0xf000 + noise (the bottom 16 rows
  // of wipeout.raw hold the colour stripes, the noise dithers between them)
  draw(dst) {
    const g = this.d.grid, rand = this.d.rand, phase = 100 * this.st.ringK;
    let p = 0, y = f32(-100);
    for (let row = 0; row < GRID_H; row++) {
      let x = f32(-160);
      for (let col = 0; col < GRID_W; col++, p++) {
        if (this.mode !== 0) {                                         // circles around (cx, -cy), rings widening to the right
          const ex = x - this.cx, ey = y + this.cy, s = x + 200;
          g.v[p] = toInt(trunc((ex * ex + ey * ey) * ((s >= 0 ? Math.sqrt(s) : 0) + 1) * 0.03333333333333333 + phase));
          g.u[p] = (rand.next() & 0xfff) + 0xf000;
        } else {                                                       // bands bent by two arctangents
          g.v[p] = toInt(trunc(Math.atan((y - Math.atan(x * 0.03) * 28) * 0.03) * 100 * 256 + phase));
          g.u[p] = toInt(trunc(((rand.next() & 0xfff) + 0xf000) - y * y * 6));
        }
        x = f32(x + 8);
      }
      y = f32(y + 8);
    }
    gridExpand(g, this.tex, dst);
  }
}

// ---------- 0x12bdb4: a tunnel of string art (circles and spokes) flying toward the viewer (into the work screen)
export class StringArt {
  constructor(d) {
    const rand = d.rand, st = this.st = wipeoutState(d);
    // radii (0x23f00c: R[1..n]): roughly every 12 pixels from 10, with jitter and occasional doubles
    const R = [0];
    for (let base = 10; base < 200 && R.length - 1 < 40; base += 12) {
      let r = base + (rand.next() & 7);
      if ((rand.next() & 0x1f) < 25) R.push(r);
      if ((rand.next() & 0x1f) < 5) R.push((rand.next() & 7) + r - 3);
      if ((rand.next() & 0x1f) < 5) { r = r + (rand.next() & 7) - 3; R.push(r); }
    }
    const nR = R.length - 1;
    // spokes (0x23f0d4: angle in 1/1024 of a radian-ish unit, inner and outer radius): 15 groups of up to 4, 60 apart ...
    const spokes = [];
    const full = () => spokes.length > 500;
    for (let j = 0; j < 15; j++) {
      let a = toInt(trunc(j * 6.28318530986 * 1024 * 0.06666666666666667)) + (rand.next() & 0xff);
      spokes.push([a, R[1] - 1, R[nR] - 1]);
      for (let chance = 8; chance > 5; chance--) {
        if ((rand.next() & 0x1f) < chance) { a += 60; spokes.push([a, R[2 + (rand.next() & 3)] - 1, R[nR] - 1]); }
      }
      if (full()) break;
    }
    // ... then 8 rings of evenly spaced spokes between two neighbouring radii (the first one all around, every 100)
    const n1 = spokes.length;                                          // 0x240848 is only updated at the end: picks use phase 1's count
    for (let m = 0; m < 8 && !full(); m++) {
      let from = rand.next() % n1;
      const to0 = (rand.next() % 4 + from) % n1;
      let step = 50; from = spokes[from][0]; let to = spokes[to0][0];
      if (to < from) to += 0x1921;
      let ring = rand.next() % (nR - 1);
      if (m === 0) { to = 0x1921; step = 100; ring = 1; from = 0; }
      const inner = R[ring + 1] - 1, outer = R[ring + 2] - 1;
      for (let a = from; a < to; a += step) { spokes.push([a, inner, outer]); if (full()) break; }
    }
    // The original keeps 0x240844 (radius count) right after the 500th spoke slot: a 501st spoke would overwrite it. Not met here.
    if (spokes.length > 500) throw new Error('0x12bdb4: spoke table overflow not modelled');
    this.R = R; this.nR = nR; this.spokes = spokes;
    this.buf = d.allocLow();                                           // 0x23f008 (unused by the drawing)
    this.spans = new Int32Array(400);                                  // 0x248540
    this.tick = () => { st.tunnelT = (st.tunnelT + 4) % 1024; };      // 0x12bd94
    d.addCallback(this.tick);
  }
  done(d) { d.removeCallback(this.tick); d.free(this.buf); }
  // 200 layers 1.7 apart in depth, moving 0.04 per tick; the visible ones (0.07 < z < 15) are drawn far to near, each a set of circles
  // and spokes centred on a point that swings with 1/z (perspective), turned by a per-layer angle
  draw(m) {
    const T = this.st.tunnelT, { R, nR, spokes, spans } = this;
    for (let i = -100; i < 100; i++) {
      const z = i * 1.7 + T * 0.01, zf = f32(z);
      if (!(z > 0.07) || f32bits(zf) >= 0x41700000) continue;         // 15.0
      const s1 = Math.sin(T * 0.0013368983957219253 + 5342), s2 = Math.sin(T * 0.001567398119122257 + 342);
      const s3 = Math.sin(10 * i + T * 0.001);
      const iz = 1 / zf, izf = f32(iz), turn = f32(s3 * 4);
      const cx = f32(s1 * iz * 50 + 160), cy = f32(s2 * iz * 50 + 100);
      for (let b = 1; b <= nR; b++) glowCircle(m, cx, cy, f32(R[b] * izf), spans);
      for (const [a, r0, r1] of spokes) {
        const ang = a * 0.0009765625 + turn, sn = Math.sin(ang), cs = Math.cos(ang);
        const x0 = toInt(trunc(r0 * sn * izf + cx)), y0 = toInt(trunc(r0 * cs * izf + cy));
        const x1 = toInt(trunc(r1 * sn * izf + cx)), y1 = toInt(trunc(r1 * cs * izf + cy));
        glowLine(m, x0, y0, x1, y1);
      }
      for (let y = 0; y < 200; y++) m.fill(0, y * 320, y * 320 + 4);  // wipe what the circles spilled past column 319
    }
  }
}

// 0x11c490 (toward white) / 0x11c503 (toward black): dst = shade[level * 256 + dst], level from the glow count: min(2 * (count & 127),
// 31), on the bright half of the 64-row table (32 + level) or the dark half reversed (31 - level)
function lightBy(shade, dst, counts, darken) {
  for (let i = 0; i < 64000; i++) {
    let l = (counts[i] & 127) * 2; if (l > 31) l = 31;
    dst[i] = shade[(darken ? l ^ 31 : l + 32) * 256 + dst[i]];
  }
}

export function* wipeout(d) {
  const { vga, heap } = d, st = wipeoutState(d);
  const fans = new Fans(d);
  const rings = new Rings(d);
  const inset = new Inset(d, 0x2b, 1);                                 // full size, negative colours of the wipeout.raw palette
  const art = new StringArt(d);
  const flash = () => {                                                // 0x12e798: on new song steps
    const pos = d.pos;
    if (st.flashPos === pos) return;
    st.flashPos = pos;
    if ((pos & 3) === 0 && (d.rand.next() & 0xf) < 7) vga.scale = f32(1.2);
    if ((pos & 3) === 0 && (d.rand.next() & 0xf) < 2) vga.scale = f32(0.9);
    if ((pos & 0xff) > 0xef) { vga.level = 0x8000; vga.speed = 1000; vga.invert = 1; }   // the last 16 steps of 256: flash to negative
    else vga.invert = 0;
  };
  d.addCallback(flash);
  heap.slot(0).set(d.pak.open('wipeout.fad').read(0x4000));            // 0x1106a8: shading table
  vga.scale = 1; vga.speed = 0; vga.level = 0x8000;
  vga.white();
  vga.target = 0x4000; vga.speed = 1000;
  d.b840 = 0;
  rings.invertBlend = 0;

  do {
    if (d.skip) { d.rand.skip(GRID_W * GRID_H); yield d.back; continue; }   // not drawn: only the rings' random numbers
    rings.draw(d.back);
    if ((d.pos & 0x7f) < 0x40) fans.draw(d.work);
    else { d.work.fill(0); art.draw(d.work); }
    lightBy(heap.slot(0), d.back, d.work, rings.invertBlend !== 0);
    inset.draw(d.back, d.back, st.insetY * 320 + st.insetX);
    yield d.back;
  } while (d.pos < 0x480);

  art.done(d); fans.done(d); rings.done(d);
}
