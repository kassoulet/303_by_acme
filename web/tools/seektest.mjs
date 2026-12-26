// node web/tools/seektest.mjs [N] [SEED] : jumps, made by the player's own code (js/seeker.js). One demo plays from the start to the end
// (every picture drawn); a second one jumps to N pseudo-random pictures (default 60, spread over the whole demo) and to the first and
// last pictures of every scene. Checked: jumping to the same picture twice, from different places, gives the same picture (pixels and
// palette). Measured: how far a jump's picture is from the one played from the start, and how long a jump takes. WARM=n: other warm-up.
import { Demo, timeline, files, hash, SCENES, sceneAt } from './lib.mjs';
import { Seeker } from '../js/seeker.js';
if (process.env.WARM) Demo.WARM_UP = +process.env.WARM;
const N = +(process.argv[2] || 60); let seed = +(process.argv[3] || 1);
const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor(seed / 2 ** 32 * n); };
const b = new Seeker(new Demo(files, timeline())); let t = performance.now(); for (const _ of b.prepare()); console.log('undrawn run', (performance.now() - t).toFixed(0), 'ms');
const total = b.last + 1, set = new Set();
for (let i = 0; i < N; i++) set.add(Math.min(total - 1, Math.floor((i + rnd(1000) / 1000) * total / N)));
b.demo.scenes.forEach(([k]) => { set.add(k); if (k) set.add(k - 1); }); set.add(total - 1);
const targets = [...set].sort((x, y) => x - y), first = new Map(), stat = SCENES.map(() => ({ n: 0, same: 0, px: 0, max: 0, ms: 0, worst: 0 }));
const jump = k => { const t = performance.now(); b.jump(k); while (b.at < k && b.step()); return performance.now() - t; };
const a = new Demo(files, timeline()); let i = 0;
for (const { k, frame, dac } of a.frames()) {
  if (k !== targets[i]) continue; i++;
   const ms = jump(k), p = b.picture, s = stat[sceneAt(a, k)]; first.set(k, hash(p.frame) + ':' + hash(p.dac));
  let px = 0, max = 0;
  for (let j = 0; j < 64000; j++) { let e = 0; for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(dac[frame[j] * 3 + c] - p.dac[p.frame[j] * 3 + c])); if (e) { px++; max = Math.max(max, e); } }
  s.n++; if (!px) s.same++; s.px = Math.max(s.px, px); s.max = Math.max(s.max, max); s.ms += ms; s.worst = Math.max(s.worst, ms);
}
stat.forEach((s, i) => console.log(SCENES[i].padEnd(11), 'jumps', s.n, 'same as played', s.same, 'worst: pixels', s.px, 'level', s.max, 'of 63; ms mean', (s.ms / s.n).toFixed(0), 'worst', s.worst.toFixed(0)));
// again, in a mixed order
const order = targets.map(k => [rnd(1 << 20), k]).sort((x, y) => x[0] - y[0]).map(x => x[1]); let bad = 0;
for (const k of order) {  jump(k); if (first.get(k) !== hash(b.picture.frame) + ':' + hash(b.picture.dac)) { bad++; console.log('FAIL second jump to', k, 'differs'); } }
console.log(order.length, 'jumps repeated in another order,', bad, 'differ'); process.exitCode = bad ? 1 : 0;
