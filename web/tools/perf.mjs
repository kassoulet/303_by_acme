// node web/tools/perf.mjs : runs the player's version of the port once (every picture drawn, no comparison) and prints ms per picture for
// each scene (the 3D block "heaven" in its parts), the slowest second (70 pictures in a row) and the slowest single picture.
import os from 'os';
import { Demo, timeline, files, SCENES } from './lib.mjs';
const d = new Demo(files, timeline()), cost = [];
let t = performance.now();
for (const { k } of d.frames()) { const now = performance.now(); cost[k] = now - t; t = performance.now(); }
const parts = []; d.scenes.forEach(([k], i) => parts.push([k, SCENES[i]]));
// (cut every 1400 pictures)
const h = parts.findIndex(p => p[1] === 'heaven'), end = parts[h + 1][0];
for (let k = parts[h][0]; k < end; k += 1400) if (k > parts[h][0]) parts.push([k, 'heaven +' + (k - parts[h][0])]);
parts.sort((a, b) => a[0] - b[0]);
parts.forEach(([a, name], i) => {
  const b = parts[i + 1]?.[0] ?? cost.length, c = cost.slice(a, b), sum = c.reduce((x, y) => x + y, 0);
  let sec = 0; for (let j = 0, s = 0; j < c.length; j++) { s += c[j]; if (j >= 70) s -= c[j - 70]; if (j >= 69) sec = Math.max(sec, s / 70); }
  console.log(name.padEnd(13), 'pictures', String(a).padStart(5), '-', String(b - 1).padStart(5), ' mean', (sum / c.length).toFixed(1).padStart(5), ' slowest second', sec.toFixed(1).padStart(5), ' slowest picture', Math.max(...c).toFixed(0), 'ms');
});
console.log('load average', os.loadavg().map(x => x.toFixed(1)).join(' '), ' total', (cost.reduce((a, b) => a + b, 0) / 1000).toFixed(1), 's');
