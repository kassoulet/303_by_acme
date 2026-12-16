// The demo: shared state + the scene script (0x130aa4), frame by frame.
// The original is a straight C function: each scene runs its own frame loop until the song position reaches its end, a 70 Hz timer
// interrupt advances the song clock, the palette fade and the scene's timer callback. Here each scene is a generator that yields the
// buffer to show at every page flip; Demo.frames() runs the script and, after each flip, the timer ticks that the captured run saw
// between that flip and the next (timeline.ticks[k], so every frame k is the same as the original's frame k).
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

const SKIP = new Set(['timeline', 'files', 'pak', 'onScene']);   // read-only data and the player's hook: not part of a snapshot

export class Timeline {   // web/assets/timeline.json: ticks per frame and the song position per tick, as captured (re/oracle/mkpos.mjs)
  constructor(j) {
    this.ticks = j.ticks; this.pos0 = j.pos0; this.n = j.ticks.length;
    const pos = []; for (const [v, c] of j.pos) for (let i = 0; i < c; i++) pos.push(v);
    this.pos = Int32Array.from(pos);
  }
  // timer ticks after flip k. The capture ends at flip 5207 while the last scene is still fading out (it runs until the fade level
  // reaches 0): past the capture the port uses a synthetic 3 ticks per frame (the mean over flips 5000-5206 is 2.98). Not verifiable.
  static SYNTHETIC_TICKS = 3;
  ticksAfter(k) { return k < this.n ? this.ticks[k] : Timeline.SYNTHETIC_TICKS; }
  posAt(n) { return n < 0 ? this.pos0 : this.pos[Math.min(n, this.pos.length - 1)]; }   // song position (2 * (order * 64 + row) - 2) at tick n
}

export class Demo {
  constructor(files, timeline) {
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
  // The scenes with the frame each one starts at (in the captured run). script(i) runs the demo from scene i on; onScene(i, k) is
  // called as scene i begins, after the ticks that follow the previous scene's last frame: the player takes its seek snapshots there.
  static SCENES = [[0, tunnel], [979, wipeout], [1303, contours], [1450, photo], [1591, breakdance], [1748, web], [1879, rings],
    [2011, heaven], [3977, office], [4283, finale]];   // office: the script runs a second between block first (no effect)
  *script(from = 0) {
    const S = Demo.SCENES;
    for (let i = from; i < S.length; i++) {
      if (this.onScene) this.onScene(i, S[i][0]);
      yield* S[i][1](this);                       // the finale's last frame is 5207 in the capture; with synthetic ticks it ends at 5352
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
  // Start from the original's state  // Start from the original's state at a scene boundary (re/oracle/scenestate.mjs dump, taken at the between-scenes block after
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
  // yields {k, frame, dac} for frames k0, k0+1, ... of the given script (default: the whole demo from frame 0)
  *frames(script = this.script(), k0 = 0) {
    let k = k0;
    for (const buf of script) {
      this.vram.set(buf.subarray(0, 64000));
      yield { k, frame: this.vram, dac: this.vga.dac };
      for (let i = this.timeline.ticksAfter(k); i > 0; i--) this.tick();
      k++;
    }
  }
}
