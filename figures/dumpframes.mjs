// node figures/dumpframes.mjs OUTDIR : run the recompile (web/recompile/core.mjs) over the whole demo and write
// OUTDIR/frames.bin (64000 B of palette indices per frame, frame k at k*64000; frame 0 left zero) and OUTDIR/pals.bin (768 B 6-bit VGA palette per frame).
// The recompile is bit-exact against the flip-locked golden (README), so these are the figures' source. ~3 min on an idle machine.
import fs from 'fs';
import { runFrames } from '../web/recompile/core.mjs';
const D = new URL('../web/recompile/', import.meta.url), out = process.argv[2];
const snap = JSON.parse(fs.readFileSync(new URL('snap.json', D))), bin = fs.readFileSync(new URL('snap.bin', D)), sched = JSON.parse(fs.readFileSync(new URL('sched.json', D)));
const files = {}; for (const n of ['alex.lzw', 'harl.lzw', 'paranoid.lzw', 'vs.lzw', 'mustard.pak']) files[n] = fs.readFileSync(new URL('data/' + n, D));
fs.mkdirSync(out, { recursive: true });
const ff = fs.openSync(out + '/frames.bin', 'w'), pf = fs.openSync(out + '/pals.bin', 'w');
runFrames(snap, bin, sched, sched.n, (k, fr, pal) => { fs.writeSync(ff, fr, 0, 64000, k * 64000); fs.writeSync(pf, pal, 0, 768, k * 768); if (k % 500 === 0) console.error(k); }, files);
console.log('ok', sched.n - 1, 'frames');
