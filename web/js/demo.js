// The demo: shared state + the scene script (0x130aa4), frame by frame.
// The original is a straight C function: each scene runs its own frame loop until the song position reaches its end, a 70 Hz timer
// interrupt advances the song clock, the palette fade and the scene's timer callback. Here each scene is a generator that yields the
// buffer to show at every page flip; Demo.frames() runs the script and, after each flip, the timer ticks up to the next one.
// The original never waits: it draws as fast as the PC allows. The player shows one picture per timer tick (70 a second, the rate of
// mode 13h). The node tests also run the slower schedule of the emulator capture (re/oracle/timeline-capture.json).
import { Pak } from './data/pak.js';
import { Rand, Vga } from './core.js';
import { makeGrid } from './fx/grid.js';
import { tunnel } from './scenes/tunnel.js';
import { wipeout } from './scenes/wipeout.js';
import { contours } from './scenes/contours.js';
import { photo } from './scenes/photo.js';
import { breakdance } from './scenes/breakdance.js';
import { web } from './scenes/web.js';
import { rings } from './scenes/rings.js';
import { heaven } from './scenes/heaven.js';
import { office } from './scenes/office.js';
import { finale } from './scenes/finale.js';

// The 64 KB buffers the demo works in (heap from 0x4010000): 0 shading table, 1 mixing table, 2-6 the scene buffers
// (0x15b680..0x15b690), 8-21 a pool handed out by 0x110b2c. They are one contiguous array because some loops run past the end of a
// buffer into the next one, exactly as in the original.
class Heap {
  constructor() { this.mem = new Uint8Array(22 * 65536); this.used = new Array(22).fill(false); }
  slot(n) { return this.mem.subarray(n * 65536, n * 65536 + 65536); }
  view(n, off = 0) { return this.mem.subarray(n * 65536 + off); }   // from a buffer to the end of the heap
  alloc(from = 8) { for (let n = from; n < 22; n++) if (!this.used[n]) { this.used[n] = true; const s = this.slot(n); s.fill(0); return s; } throw new Error('out of buffers'); }
  free(buf) { if (!buf) { this.used.fill(false); return; } this.used[(buf.byteOffset - this.mem.byteOffset) / 65536] = false; }
}

const SKIP = new Set(['timeline', 'files', 'pak', 'onScene', 'scenes', 'original', 'drawFrom', 'skip']);   // read-only data and the player's hook: not part of a snapshot

// The schedule: timer ticks per picture, the song position at every tick and the frame each scene starts at.
//   web/assets/timeline.json (the player's): 1 tick per picture (re/oracle/mktimeline.mjs from the run of re/oracle/run70.mjs)
//   re/oracle/timeline-capture.json (node tests): ticks[k] = what the emulator capture saw after flip k
export class Timeline {
  constructor(j) {
    this.ticks = j.ticks; this.pos0 = j.pos0; this.n = j.ticks.length ?? 0; this.scenes = j.scenes; this.frames = j.frames; this.knots = j.knots;
    const pos = []; for (const [v, c] of j.pos) for (let i = 0; i < c; i++) pos.push(v);
    this.pos = Int32Array.from(pos);
  }
  // timer ticks after flip k. The capture ends at flip 5207, before the end of the last fade: 3 ticks per picture after it.
  ticksAfter(k) { return typeof this.ticks === 'number' ? this.ticks : k < this.n ? this.ticks[k] : 3; }
  // when picture k is shown, in seconds of the music (knots: [picture, second] pairs; after the last one the timer goes on, 1/70 s each)
  secondsOf(k) {
    const K = this.knots; let i = Math.min(Math.floor(k / K[1][0]), K.length - 1);
    if (i === K.length - 1) return K[i][1] + (k - K[i][0]) / 70;
    const [a, ta] = K[i], [b, tb] = K[i + 1]; return ta + (tb - ta) * (k - a) / (b - a);
  }
  pictureAt(sec) { let lo = 0, hi = this.frames - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.secondsOf(m) <= sec) lo = m; else hi = m - 1; } return lo; }
  posAt(n) { return n < 0 ? this.pos0 : this.pos[Math.min(n, this.pos.length - 1)]; }   // song position (2 * (order * 64 + row) - 2) at tick n
}

export class Demo {
  // original = true: the two effects that advance one step per picture in the original (rings.js, spiralMesh.js) do so here too. That is
  // for the comparison with the original in node; the player holds them at the speed they had in the capture (fx/pace.js).
  constructor(files, timeline, { original = false } = {}) {
    this.original = original;
    this.scenes = timeline.scenes.map((k, i) => [k, Demo.SCRIPT[i]]);
    this.drawFrom = 0; this.skip = false;            // see frames()
    this.timeline = timeline; this.files = files;   // the .lzw video files are read by the video scenes
    this.pak = new Pak(files['mustard.pak']);
    this.vga = new Vga(); this.heap = new Heap();
    this.rand = new Rand(1).skip(2336);              // rand() calls made while loading (noise for the contours of scene 3)
    const low = new Uint8Array(128000);              // 0x15fda8 and 0x16f7a8: the back buffer and the work screen, adjacent
    this.back = low.subarray(0, 64000); this.work = low.subarray(64000, 128000);
    this.grid = makeGrid();                          // 0x198648, shared by the grid expanders
    this.lift = { a: 0, b: 0 };                      // 0x19c628 / 0x19c62c (scene 1's lettering)
    this.clock6 = 25034;                             // 0x152e88
    this.lastPos = -1;                               // 0x152dbc
    this.callbacks = new Array(16).fill(null); this.sceneTick = null;
    this.frameTicks = 0;                             // 0x15d69c
    this.tickNo = -7;                                // 7 timer ticks fall inside scene 1's set-up, before the first frame (tunnel.js)
    this.pos = timeline.pos0;
    this.vram = new Uint8Array(64000);
  }
  // 0x110ab4 hands out buffers from slot 2 (over the fixed scene buffers 2-6), 0x110b2c from slot 8; both zero the buffer
  alloc() { return this.heap.alloc(); }
  allocLow() { return this.heap.alloc(2); }
  free(b) { this.heap.free(b); }
  addCallback(f) { if (this.callbacks.includes(f)) return; const i = this.callbacks.indexOf(null); if (i >= 0) this.callbacks[i] = f; }   // 0x110bd8
  removeCallback(f) { for (let i = 0; i < 16; i++) if (!f || this.callbacks[i] === f) this.callbacks[i] = null; }                  // 0x110c0c
  // the timer interrupt's demo callback (0x11bc01)
  tick() {
    this.frameTicks++;
    this.pos = this.timeline.posAt(this.tickNo++);
    this.vga.step();
    for (let i = 0; i < 8; i++) if (this.callbacks[i]) this.callbacks[i]();
    if (this.sceneTick) this.sceneTick();
  }
  // what the script does between two scenes (e.g. 0x130e6e..0x130e67): refresh the song position, round it to the next pattern
  // start (0x19b840), free every buffer (0x110bac(0)), remove every timer callback (0x110c0c(0)) and the scene's own one (0x15d698)
  between() {
    this.b840 = (this.pos + 0x20) & ~0x3f;
    this.heap.free(); this.removeCallback(null); this.sceneTick = null;
  }
  // The scenes in order; this.scenes adds the frame each one starts at (from the timeline). script(i) runs the demo from scene i on; onScene(i, k) is
  // called as scene i begins, after the ticks that follow the previous scene's last frame: the player takes its seek snapshots there.
  static SCRIPT = [tunnel, wipeout, contours, photo, breakdance, web, rings, heaven, office, finale];   // office: the script runs a second between block first (no effect)
  *script(from = 0) {
    const S = this.scenes;
    for (let i = from; i < S.length; i++) {
      if (this.onScene) this.onScene(i, S[i][0]);
      yield* S[i][1](this);
      if (i < S.length - 1) this.between();
    }
  }
  // Seek snapshots: the whole JS state of the demo object (every field except the read-only data), copied deeply. Typed arrays are
  // copied by value and written back in place (several are views of one buffer, e.g. back and work); plain objects and arrays keep
  // their identity and get their fields back; fields added later (a scene's state object) are removed. Between scenes no generator
  // and no callback is alive, so this is the complete state.
  snapshot() {
    const seen = new Map();
    const snap = v => {
      if (v === null || typeof v !== 'object') return { v };
      if (seen.has(v)) return seen.get(v);
      if (ArrayBuffer.isView(v)) { const r = { t: v, c: v.slice() }; seen.set(v, r); return r; }
      const r = { o: v, keys: null }; seen.set(v, r);
      r.keys = Object.keys(v).filter(k => !(v === this && SKIP.has(k))).map(k => [k, snap(v[k])]);
      if (Array.isArray(v)) r.len = v.length;
      return r;
    };
    return snap(this);
  }
  restore(state) {
    const done = new Set();
    const put = r => {
      if ('v' in r) return r.v;
      if (done.has(r)) return r.t || r.o;
      done.add(r);
      if (r.t) { r.t.set(r.c); return r.t; }
      const o = r.o, want = new Set(r.keys.map(([k]) => k));
      for (const k of Object.keys(o)) if (!want.has(k) && !(o === this && SKIP.has(k))) delete o[k];
      if (r.len !== undefined) o.length = r.len;
      for (const [k, c] of r.keys) o[k] = put(c);
      return o;
    };
    put(state);
  }
  // Start from the original's state at a scene boundary (re/oracle/scenestate.mjs dump, taken at the between-scenes block after
  // frame k-1): the shared state only; a scene's own variables are set up by the scene itself. Used by web/tools/scenetest.mjs.
  restoreDump(buf) {
    const lo = buf.subarray(0, 0x200000), hi = buf.subarray(0x200000, 0x400000), dacs = buf.subarray(0x400000, 0x400300);
    const info = JSON.parse(Buffer.from(buf.subarray(0x400300)).toString());
    const dv = new DataView(lo.buffer, lo.byteOffset, lo.byteLength), i32 = a => dv.getInt32(a - 0x100000, true), f32at = a => dv.getFloat32(a - 0x100000, true);
    const v = this.vga;
    v.pal.set(lo.subarray(0x15faa8 - 0x100000, 0x15faa8 - 0x100000 + 768)); v.dac.set(dacs);
    v.level = i32(0x152918); v.target = i32(0x15291c); v.speed = i32(0x18eba8); v.scale = f32at(0x152920); v.invert = i32(0x18ebb0);
    this.rand.seed = i32(0x1581c4) >>> 0;
    this.heap.mem.set(hi.subarray(0x10000, 0x10000 + 22 * 65536));
    this.back.set(lo.subarray(0x15fda8 - 0x100000, 0x15fda8 - 0x100000 + 64000)); this.work.set(lo.subarray(0x16f7a8 - 0x100000, 0x16f7a8 - 0x100000 + 64000));
    this.lift.a = f32at(0x19c628); this.lift.b = f32at(0x19c62c); this.clock6 = i32(0x152e88); this.lastPos = i32(0x152dbc);
    this.frameTicks = i32(0x15d69c); this.pos = i32(0x19b844); this.tickNo = info.ticks;
    this.b840 = i32(0x19b840);
    this.removeCallback(null); this.sceneTick = null;
    return info.k;
  }
  // yields {k, frame, dac} for frames k0, k0+1, ... of the given script (default: the whole demo from frame 0).
  // Frames before this.drawFrom are not drawn: the scenes then only do what later pictures depend on (this.skip: clocks, cameras, random
  // numbers, video decoding) and the picture yielded is meaningless. A seek uses this, and draws the last WARM_UP frames before
  // its target, in which the trails (pictures fed back into the next one) build up again.
  static WARM_UP = 90;
  *frames(script = this.script(), k0 = 0) {
    let k = k0;
    for (;;) {
      this.skip = k < this.drawFrom;
      const { done, value: buf } = script.next();
      if (done) return;
      if (!this.skip) this.vram.set(buf.subarray(0, 64000));
      yield { k, frame: this.vram, dac: this.vga.dac };
      for (let i = this.timeline.ticksAfter(k); i > 0; i--) this.tick();
      k++;
    }
  }
}
