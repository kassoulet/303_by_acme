// node web/tools/perf.mjs : runs the whole port once (node, no comparison) and prints ms/frame per scene (frame ranges of demo.js's
// script), the worst frame of each scene, and the frame count (the last scene ends on its own fade with the synthetic ticks).
import fs from 'fs';
import { Demo, Timeline } from '../js/demo.js';
const ROOT = new URL('../../', import.meta.url).pathname;
const files = { 'mustard.pak': fs.readFileSync(ROOT + 'MUSTARD.PAK') };
for (const n of ['harl.lzw', 'vs.lzw', 'alex.lzw', 'paranoid.lzw']) files[n] = fs.readFileSync(ROOT + n.toUpperCase());
const S = [[0, 'tunnel'], [979, 'wipeout'], [1303, 'contours'], [1450, 'photo'], [1591, 'breakdance'], [1748, 'web'], [1879, 'rings'], [2011, 'heaven 2011-2820'], [2821, 'heaven2 2821-3202'], [3203, 'heaven3 3203-3547'], [3548, 'heaven4 3548-3976'], [3977, 'office'], [4283, 'finale']];
const d = new Demo(files, new Timeline(JSON.parse(fs.readFileSync(ROOT + 'web/assets/timeline.json'))));
const sum = new Float64Array(S.length), cnt = new Int32Array(S.length), worst = new Float64Array(S.length), wk = new Int32Array(S.length);
let t = performance.now(), n = 0;
for (const { k } of d.frames()) {          // the time from one yield to the next = computing frame k+1 (and the ticks after frame k)
  const now = performance.now(), dt = now - t; t = now; n++;
  let s = S.length - 1; while (S[s][0] > k) s--;
  sum[s] += dt; cnt[s]++; if (dt > worst[s]) { worst[s] = dt; wk[s] = k; }
}
for (let s = 0; s < S.length; s++) console.log(`${S[s][1].padEnd(20)} frames ${String(cnt[s]).padStart(4)}  ${(sum[s] / cnt[s]).toFixed(2).padStart(6)} ms/frame  worst ${worst[s].toFixed(1)} ms (frame ${wk[s]})`);
console.log('frames', n, 'last', n - 1, 'total', (sum.reduce((a, b) => a + b) / 1000).toFixed(1), 's');
