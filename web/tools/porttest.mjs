// node web/tools/porttest.mjs [FROM] [TO] : run the readable port (web/js) on the
// capture's own schedule (re/oracle/timeline-capture.json), with the original's one step per picture everywhere, and compare every frame (pixels + VGA palette) with the
// golden frames of the original (GOLD=dir of re/gold2.py output, default ~/tmp/claude/acme303-agent/gold) and the oracle's palettes
// (PALS=file from re/oracle/mkpals.mjs). Prints the first differing frames and a summary.
import fs from 'fs';
import { Demo, Timeline } from '../js/demo.js';
const ROOT = new URL('../../', import.meta.url).pathname, GOLD = process.env.GOLD || process.env.HOME + '/tmp/claude/acme303-agent/gold', PALS = process.env.PALS || process.env.HOME + '/tmp/claude/acme303-agent/pals.bin';
const files = { 'mustard.pak': fs.readFileSync(ROOT + 'MUSTARD.PAK') };
for (const n of ['harl.lzw', 'vs.lzw', 'alex.lzw', 'paranoid.lzw']) files[n] = fs.readFileSync(ROOT + n.toUpperCase());
const tl = new Timeline(JSON.parse(fs.readFileSync(ROOT + 're/oracle/timeline-capture.json')));
const from = +(process.argv[2] || 0), to = +(process.argv[3] || 1e9);
const gfd = fs.openSync(GOLD + '/frames.bin', 'r'), gb = Buffer.alloc(64000), pals = fs.readFileSync(PALS);
let ok = 0, bad = 0, shown = 0; const t0 = Date.now(); let last = -1;
let err = null;
try { for (const { k, frame, dac } of new Demo(files, tl, { original: true }).frames()) {
  last = k; if (k > to) break; if (k < from) continue;
  fs.readSync(gfd, gb, 0, 64000, k * 64000);
  let dp = 0; for (let i = 0; i < 64000; i++) if (frame[i] !== gb[i]) dp++;
  let dc = 0; if (k > 0) for (let i = 0; i < 768; i++) if (dac[i] !== pals[k * 768 + i]) dc++;
  if (dp || dc) { bad++; if (shown++ < 8) console.log('frame', k, 'pixels differ', dp, 'palette entries differ', dc); } else ok++;
} } catch (e) { err = e; }   // a scene not ported yet throws: report what ran before it
if (err) console.log('stopped after frame', last, ':', err.message);
console.log('frames', from, '..', last, 'exact', ok, 'differing', bad, (Date.now() - t0) / Math.max(1, ok + bad), 'ms/frame');
