// worker.js: runs the readable port (demo.js) in real time. The player asks for the frame its clock maps to ({k}); the worker computes
// the demo up to that frame and sends it (320x200 palette indices + the 6-bit VGA DAC). Nothing is computed ahead or stored.
// Seek: forward = keep running the live demo; backward (or far ahead, to a scene already passed) = restore the JS-state snapshot taken
// when that scene started (Demo.snapshot, a deep copy of the demo's state between two scenes), then run from there to the frame.
// Snapshots are taken as the demo passes each scene start (10 scenes), so a seek to a scene the demo has not reached yet runs
// everything up to it. No emulation, no captured frames: Demo runs the scene modules.
import { Demo, Timeline } from './demo.js';
const NAMES = ['mustard.pak', 'harl.lzw', 'vs.lzw', 'alex.lzw', 'paranoid.lzw'];   // the demo's data files, unmodified
const [tl, ...bufs] = await Promise.all([fetch('../assets/timeline.json').then(r => r.json()), ...NAMES.map(n => fetch('../data/' + n).then(r => r.arrayBuffer()))]);
const files = {}; NAMES.forEach((n, i) => { files[n] = new Uint8Array(bufs[i]); });
const demo = new Demo(files, new Timeline(tl)), snaps = [];
demo.onScene = i => { if (!snaps[i]) snaps[i] = demo.snapshot(); };
const S = Demo.SCENES, sceneOf = k => { let s = S.length - 1; while (S[s][0] > k) s--; return s; };
let it = demo.frames(), cur = -1, last = null, end = Infinity, target = 0, running = false, sent = -2, ms = 0, made = 0;
const step = () => {
  const t = performance.now(), r = it.next();
  if (r.done) { end = cur; postMessage({ done: true, last: cur }); return false; }
  cur = r.value.k; last = r.value; ms += performance.now() - t; made++; return true;
};
const breath = () => new Promise(r => setTimeout(r, 0));   // lets a newer request in
async function run() {
  running = true;
  for (;;) {
    const k = Math.min(target, end), s = sceneOf(k);
    if (k === cur && sent === cur) break;
    if (k < cur || (snaps[s] && S[s][0] > cur + 1)) { demo.restore(snaps[s]); it = demo.frames(demo.script(s), S[s][0]); cur = S[s][0] - 1; }
    let t0 = performance.now(), moved = false;
    while (cur < k && step()) {
      if (performance.now() - t0 > 50) { postMessage({ busy: cur, goal: k }); await breath(); t0 = performance.now(); if (target !== k) { moved = true; break; } }
    }
    if (moved) continue;
    if (last) { const fr = last.frame.slice(), pal = last.dac.slice(); postMessage({ k: cur, fr, pal, ms: ms / made }, [fr.buffer, pal.buffer]); sent = cur; }
    await breath();
    if (Math.min(target, end) === cur) break;
  }
  running = false;
}
onmessage = e => { target = e.data.k; if (!running) run(); };
postMessage({ ready: true });
