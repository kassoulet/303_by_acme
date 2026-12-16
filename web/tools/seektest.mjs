// node web/tools/seektest.mjs : the player's seek path in node. One straight run of the port from frame 0 gives a hash of every frame
// (picture + DAC); a second Demo then seeks like the worker does: back to a scene-start snapshot (Demo.snapshot/restore, taken as the
// run passes each scene start) and replays to the target, and each target frame must hash the same as in the straight run.
import fs from 'fs';
import { Demo, Timeline } from '../js/demo.js';
const ROOT = new URL('../../', import.meta.url).pathname;
const files = { 'mustard.pak': fs.readFileSync(ROOT + 'MUSTARD.PAK') };
for (const n of ['harl.lzw', 'vs.lzw', 'alex.lzw', 'paranoid.lzw']) files[n] = fs.readFileSync(ROOT + n.toUpperCase());
const tl = JSON.parse(fs.readFileSync(ROOT + 'web/assets/timeline.json'));
const hash = (f, p) => { let h = 0x811c9dc5; for (let i = 0; i < f.length; i++) h = Math.imul(h ^ f[i], 0x1000193); for (let i = 0; i < p.length; i++) h = Math.imul(h ^ p[i], 0x1000193); return h >>> 0; };
const H = []; { const d = new Demo(files, new Timeline(tl)); for (const { k, frame, dac } of d.frames()) H[k] = hash(frame, dac); }
console.log('straight run:', H.length, 'frames');
// the seeker: one Demo, its live generator, snapshots per scene; seek(k) = continue forward, or restore the scene of k and replay
const d = new Demo(files, new Timeline(tl)), snaps = []; d.onScene = i => { if (!snaps[i]) snaps[i] = d.snapshot(); };
let it = d.frames(), cur = -1, last = null;
const step = () => { const r = it.next(); if (r.done) return false; cur = r.value.k; last = r.value; return true; };
const sceneOf = k => { let s = Demo.SCENES.length - 1; while (Demo.SCENES[s][0] > k) s--; return s; };
function seek(k) {
  const s = sceneOf(k);
  if (k < cur || (snaps[s] && Demo.SCENES[s][0] > cur)) {
    if (!snaps[s]) throw new Error('no snapshot for scene ' + s);
    d.restore(snaps[s]); it = d.frames(d.script(s), Demo.SCENES[s][0]); cur = Demo.SCENES[s][0] - 1;
  }
  while (cur < k && step());
  return hash(last.frame, last.dac);
}
const targets = [5352, 100, 978, 979, 2500, 1302, 4000, 3976, 4283, 2011, 0, 5000, 1449, 1450, 3000, 10, 5352];
let bad = 0;
for (const k of targets) { const t0 = performance.now(), h = seek(k), ok = h === H[k]; bad += !ok; console.log(`${ok ? 'ok  ' : 'FAIL'} seek to frame ${k} (scene ${sceneOf(k)}): ${ok ? 'same' : 'differs'} (${(performance.now() - t0).toFixed(0)} ms)`); }
console.log(bad ? bad + ' seeks differ' : 'all ' + targets.length + ' seeks exact'); process.exitCode = bad ? 1 : 0;
