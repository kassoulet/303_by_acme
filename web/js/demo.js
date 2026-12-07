// The demo: shared state + the scene script (0x130aa4), frame by frame.
// The original is a straight C function: each scene runs its own frame loop until the song position reaches its end, a 70 Hz timer
// interrupt advances the song clock, the palette fade and the scene's timer callback. Here each scene is a generator that yields the
// buffer to show at every page flip; Demo.frames() runs the script and, after each flip, the timer ticks that the captured run saw
// between that flip and the next (timeline.ticks[k], so every frame k is the same as the original's frame k).
import { Pak } from './data/pak.js';
import { Rand, Vga } from './core.js';
import { makeGrid } from './fx/grid.js';
import { tunnel } from './scenes/tunnel.js';

// The 64 KB buffers the demo works in (heap from 0x4010000): 0 shading table, 1 mixing table, 2-6 the scene buffers
// (0x15b680..0x15b690), 8-21 a pool handed out by 0x110b2c. They are one contiguous array because some loops run past the end of a
// buffer into the next one, exactly as in the original.
class Heap {
  constructor() { this.mem = new Uint8Array(22 * 65536); this.used = new Array(22).fill(false); }
  slot(n) { return this.mem.subarray(n * 65536, n * 65536 + 65536); }
  view(n, off = 0) { return this.mem.subarray(n * 65536 + off); }   // from a buffer to the end of the heap
  alloc() { for (let n = 8; n < 22; n++) if (!this.used[n]) { this.used[n] = true; const s = this.slot(n); s.fill(0); return s; } throw new Error('out of buffers'); }
  free(buf) { if (!buf) { this.used.fill(false); return; } this.used[(buf.byteOffset - this.mem.byteOffset) / 65536] = false; }
}

export class Timeline {   // web/assets/timeline.json: ticks per frame and the song position per tick, as captured (re/oracle/mkpos.mjs)
  constructor(j) {
    this.ticks = j.ticks; this.pos0 = j.pos0; this.n = j.ticks.length;
    const pos = []; for (const [v, c] of j.pos) for (let i = 0; i < c; i++) pos.push(v);
    this.pos = Int32Array.from(pos);
  }
  posAt(n) { return n < 0 ? this.pos0 : this.pos[Math.min(n, this.pos.length - 1)]; }   // song position (2 * (order * 64 + row) - 2) at tick n
}

export class Demo {
  constructor(files, timeline) {
    this.timeline = timeline;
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
  alloc() { return this.heap.alloc(); }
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
  *script() {
    yield* tunnel(this);
  }
  // yields {k, frame, dac} for frames 0, 1, 2, ...
  *frames() {
    let k = 0;
    for (const buf of this.script()) {
      this.vram.set(buf.subarray(0, 64000));
      yield { k, frame: this.vram, dac: this.vga.dac };
      for (let i = this.timeline.ticks[k] || 0; i > 0; i--) this.tick();
      k++;
    }
  }
}
