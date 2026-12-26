// node figures/dumpframes.mjs OUTDIR : run the readable port (web/js/demo.js) over the whole demo on the
// emulator capture's schedule (5208 pictures; the figures and write-ups use its picture numbers) and write
// OUTDIR/frames.bin (64000 B of palette indices per frame, frame k at k*64000) and OUTDIR/pals.bin (768 B 6-bit VGA palette per frame).
// The port is bit-exact against the flip-locked golden on frames 0..5207 (README, web/tools/porttest.mjs), so these are the figures' source.
// Frames 5208.. (the finale's fade past the capture, synthetic ticks) are written too. About 30 s.
import fs from 'fs';
import { Demo, Timeline } from '../web/js/demo.js';
const W = new URL('../web/', import.meta.url).pathname, out = process.argv[2];
const files = {}; for (const n of ['alex.lzw', 'harl.lzw', 'paranoid.lzw', 'vs.lzw', 'mustard.pak']) files[n] = fs.readFileSync(W + 'data/' + n);
fs.mkdirSync(out, { recursive: true });
const ff = fs.openSync(out + '/frames.bin', 'w'), pf = fs.openSync(out + '/pals.bin', 'w');
let n = 0;
for (const { k, frame, dac } of new Demo(files, new Timeline(JSON.parse(fs.readFileSync(W + '../re/oracle/timeline-capture.json'))), { original: true }).frames()) {
  fs.writeSync(ff, frame, 0, 64000, k * 64000); fs.writeSync(pf, dac, 0, 768, k * 768); n++;
  if (k % 500 === 0) console.error(k);
}
console.log('ok', n, 'frames');
