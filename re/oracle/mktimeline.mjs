// node re/oracle/mktimeline.mjs [REF.json] : the player's timeline (web/assets/timeline.json) from the reference run of run70.mjs, one
// timer tick per picture:
//   ticks    1
//   pos0, pos   the song position before the first tick and after every tick, run-length coded ([value, count] pairs)
//   scenes   the picture each scene starts at (from a run of the port that draws nothing)
//   frames   how many pictures the demo has
//   knots    [picture, music second] pairs, 35 pictures apart: when to show each picture. The song position goes in rows of about
//            0.1 s; the second of a row comes from libopenmpt (web/tools/modtime.py), the ticks in between count 1/70 s, and the
//            result is averaged over +-70 ticks so that pictures follow each other evenly. After the last knot: 1/70 s per picture.
import fs from 'fs'; import { execFileSync } from 'child_process';
import { Demo, Timeline } from '../../web/js/demo.js';
const ROOT = new URL('../../', import.meta.url).pathname;
const ref = JSON.parse(fs.readFileSync(process.argv[2] || process.env.HOME + '/tmp/claude/acme303-70/ref70.json')), pos = ref.pos;
const rle = []; for (const p of pos) { const l = rle[rle.length - 1]; if (l && l[0] === p) l[1]++; else rle.push([p, 1]); }
// raw music time of every picture: picture k follows tick k - 1
const rows = [...new Set([ref.pos0, ...pos])].map(p => (p + 2) >> 1), END = 244.87;
const py = `import sys,json;sys.path.insert(0,${JSON.stringify(ROOT + 'web/tools')});from modtime import modtime;print(json.dumps([modtime(q>>6,q&63) for q in json.loads(sys.stdin.read())]))`;
const secs = JSON.parse(execFileSync(process.env.PYTHON || process.env.HOME + '/venv/bin/python3', ['-B', '-c', py], { input: JSON.stringify(rows) }));
const at = new Map(rows.map((q, i) => [q, secs[i]])), raw = [];
let first = 0, row = null, end = pos.length;
for (let k = 0; k <= pos.length; k++) {
  const q = ((k ? pos[k - 1] : ref.pos0) + 2) >> 1;
  if (q !== row) { if (row !== null && at.get(q) <= at.get(row)) { end = k; break; } row = q; first = k; }   // the song has ended
  raw.push(at.get(q) + (k - first) / 70);
}
while (raw.length > 1 && raw[raw.length - 1] - at.get(row) > 0.15) raw.pop();   // the position stands still at the end of the song
const smooth = k => { const w = Math.min(70, k, raw.length - 1 - k); let s = 0; for (let i = k - w; i <= k + w; i++) s += raw[i]; return s / (2 * w + 1); };
const knots = []; for (let k = 0; k < raw.length; k += 35) knots.push([k, +smooth(k).toFixed(4)]);
let off = 0; for (let k = 0; k <= knots[knots.length - 1][0]; k++) { const i = Math.min((k / 35) | 0, knots.length - 2), [a, ta] = knots[i], [b, tb] = knots[i + 1]; off = Math.max(off, Math.abs(ta + (tb - ta) * (k - a) / (b - a) - raw[k])); }
const slopes = knots.slice(1).map((n, i) => (n[1] - knots[i][1]) / 35 * 70);
console.log('pictures in the song', raw.length, 'of', ref.frames, 'last at', raw[raw.length - 1].toFixed(2), 's; smoothing moves a picture by at most', off.toFixed(3), 's; tick length / (1/70 s)', Math.min(...slopes).toFixed(3), '..', Math.max(...slopes).toFixed(3));
// scene starts
const files = { 'mustard.pak': fs.readFileSync(ROOT + 'MUSTARD.PAK') };
for (const n of ['harl.lzw', 'vs.lzw', 'alex.lzw', 'paranoid.lzw']) files[n] = fs.readFileSync(ROOT + n.toUpperCase());
const tl = { note: '303, one picture per 70 Hz timer tick; written by re/oracle/mktimeline.mjs', ticks: 1, pos0: ref.pos0, frames: 0, scenes: new Array(10).fill(0), knots, pos: rle };
const d = new Demo(files, new Timeline(tl)); let k = -1; d.drawFrom = Infinity; d.onScene = i => { tl.scenes[i] = k + 1; };
const t0 = Date.now(); for (const f of d.frames()) k = f.k; tl.frames = k + 1;
console.log('scenes', tl.scenes.join(' '), 'pictures', tl.frames, 'reference', ref.frames, 'undrawn run', Date.now() - t0, 'ms');
fs.writeFileSync(ROOT + 'web/assets/timeline.json', JSON.stringify(tl)); console.log(fs.statSync(ROOT + 'web/assets/timeline.json').size, 'bytes');
