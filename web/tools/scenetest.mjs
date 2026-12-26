// node web/tools/scenetest.mjs MODULE EXPORT K0 [K1] : run one ported scene on its own, from the original's state at its start
// (re/oracle/scenestate.mjs K0 dump, made on demand in STATE=~/tmp/claude/acme303-agent/state), and compare frames K0..K1 (pixels + DAC)
// with the golden frames (GOLD) and the oracle's palettes (PALS). MODULE is relative to web/js (e.g. scenes/stripes.js); EXPORT is
// the scene's generator function. The scene must end with the frame before the next scene; a scene that ends early or late shows
// up as a frame count mismatch.
import fs from 'fs';
import { execFileSync } from 'child_process';
import { Demo, Timeline } from '../js/demo.js';
const ROOT = new URL('../../', import.meta.url).pathname, GOLD = process.env.GOLD || process.env.HOME + '/tmp/claude/acme303-agent/gold', PALS = process.env.PALS || process.env.HOME + '/tmp/claude/acme303-agent/pals.bin';
const STATE = process.env.STATE || process.env.HOME + '/tmp/claude/acme303-agent/state', MID = !!process.env.MID;   // MID=1: start from a mid-scene dump mK0.bin
const [mod, exp, K0s, K1s] = process.argv.slice(2), K0 = +K0s, K1 = K1s === undefined ? 1e9 : +K1s;
const DUMP = `${STATE}/${MID ? 'm' : ''}${K0}.bin`;
if (!fs.existsSync(DUMP)) execFileSync('node', [ROOT + 're/oracle/scenestate.mjs', String(K0), STATE], { stdio: 'inherit', env: { ...process.env } });
const files = { 'mustard.pak': fs.readFileSync(ROOT + 'MUSTARD.PAK') };
for (const n of ['harl.lzw', 'vs.lzw', 'alex.lzw', 'paranoid.lzw']) files[n] = fs.readFileSync(ROOT + n.toUpperCase());
const d = new Demo(files, new Timeline(JSON.parse(fs.readFileSync(ROOT + 're/oracle/timeline-capture.json'))), { original: true });
const dump = fs.readFileSync(DUMP); d.restoreDump(dump);
// optional per-scene extra state (globals a scene inherits from earlier ones, not yet in Demo.restore): web/tools/restore/EXPORT.mjs
// default-exports (d, rd) => {...}, rd(addr, n) = bytes of guest memory 0x100000..0x300000 / 0x4000000..0x4200000 at the scene start
const extra = new URL(`./restore/${exp}.mjs`, import.meta.url).pathname;
if (fs.existsSync(extra)) (await import(extra)).default(d, (a, n) => a >= 0x4000000 ? dump.subarray(0x200000 + a - 0x4000000, 0x200000 + a - 0x4000000 + n) : dump.subarray(a - 0x100000, a - 0x100000 + n));
const scene = (await import('../js/' + mod))[exp];
const gfd = fs.openSync(GOLD + '/frames.bin', 'r'), gb = Buffer.alloc(64000), pals = fs.readFileSync(PALS);
let ok = 0, bad = 0, shown = 0, last = K0 - 1; const t0 = Date.now(), firstBad = [];
for (const { k, frame, dac } of d.frames(scene(d), K0)) {
  if (k > K1) break; last = k;
  fs.readSync(gfd, gb, 0, 64000, k * 64000);
  let dp = 0; for (let i = 0; i < 64000; i++) if (frame[i] !== gb[i]) dp++;
  let dc = 0; for (let i = 0; i < 768; i++) if (dac[i] !== pals[k * 768 + i]) dc++;
  if (dp || dc) { bad++; if (shown++ < 8) console.log('frame', k, 'pixels differ', dp, 'palette entries differ', dc); } else ok++;
}
console.log('frames', K0, '..', last, 'exact', ok, 'differing', bad, ((Date.now() - t0) / Math.max(1, ok + bad)).toFixed(2), 'ms/frame');
