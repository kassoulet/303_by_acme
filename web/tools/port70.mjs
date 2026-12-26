// node web/tools/port70.mjs [REF] : the readable port at one picture per timer tick, with the original's one step per picture everywhere,
// against the recompile of the original on the same schedule (re/oracle/run70.mjs; REF = its output name, default
// ~/tmp/claude/acme303-70/ref70): the hash of the pixels and the hash of the DAC of every picture, and the song position at every tick.
// HELD=1 runs the player's version instead (fx/pace.js) and shows where it leaves the original.
import fs from 'fs';
import { Demo, timeline, files, hash, SCENES, sceneAt } from './lib.mjs';
const REF = process.argv[2] || process.env.HOME + '/tmp/claude/acme303-70/ref70';
const ref = JSON.parse(fs.readFileSync(REF + '.json')), H = new Uint32Array(fs.readFileSync(REF + '.hash').buffer.slice(0));
const tl = timeline(); let badPos = 0;
for (let n = 0; n < ref.pos.length; n++) if (tl.posAt(n) !== ref.pos[n]) badPos++;
console.log('song position:', ref.pos.length, 'ticks,', badPos, 'differ');
const d = new Demo(files, tl, { original: !process.env.HELD }), per = SCENES.map(() => [0, 0, 0, 0]); let last = -1, shown = 0;
for (const { k, frame, dac } of d.frames()) {
  if (k >= ref.frames) break;
  const s = sceneAt(d, k), p = per[s]; last = k;
  const px = hash(frame) !== H[2 * k], pal = k > 0 && hash(dac) !== H[2 * k + 1];
  p[0]++; if (px) p[1]++; if (pal) p[2]++; if (px || pal) { p[3]++; if (shown++ < 10) console.log('picture', k, SCENES[s], px ? 'pixels' : '', pal ? 'palette' : ''); }
}
per.forEach(([n, a, b, c], i) => console.log(SCENES[i].padEnd(11), 'pictures', n, 'exact', n - c, 'pixels differ', a, 'palette differs', b));
const sum = i => per.reduce((x, p) => x + p[i], 0);
console.log('pictures 0 ..', last, 'exact', sum(0) - sum(3), 'of', sum(0), last + 1 === ref.frames ? '(all of the reference)' : `(the reference has ${ref.frames})`);
process.exitCode = sum(3) || badPos ? 1 : 0;
