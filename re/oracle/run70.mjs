// node re/oracle/run70.mjs [OUT] [TICKS] : the recompile on a constant schedule, TICKS timer ticks after every flip (default 1 = what a PC
// fast enough to draw a picture per tick shows), from the flip-0 snapshot to the end of the demo. The song position goes on from the
// demo's own player, so this run also covers what the emulator capture (ticks.json, 5208 flips) cut off: the end of the last fade.
// Writes OUT.hash (per frame two uint32: hash of the 64000 pixels, hash of the 768 DAC bytes; web/tools/port70.mjs compares) and
// OUT.json {ticks per frame, frames, pos0, pos: song position after each tick, row: order * 256 + row after each tick}.
// KEEP=a,b,c also stores those frames whole (OUT.keep, 64768 bytes each, in order).
import fs from 'fs';
import * as O from './oracle.mjs';
const out = process.argv[2] || process.env.HOME + '/tmp/claude/acme303-70/ref70', per = +(process.argv[3] || 1), LIMIT = 40000;
export const hash = (a, n) => { let h = 0x811c9dc5; for (let i = 0; i < n; i++) h = Math.imul(h ^ a[i], 0x1000193); return h >>> 0; };
O.sched.ticks = new Int32Array(LIMIT).fill(per);
O.loadSnapshot(); const pos0 = O.rd32(0x19b844);
const H = [], pos = [], row = [], keep = (process.env.KEEP || '').split(',').filter(Boolean).map(Number), kept = [];
H.push(hash(O.m8.subarray(0xa0000, 0xafa00), 64000), 0);
const t0 = Date.now(); let err = null, last = 0;
const save = () => {
  fs.writeFileSync(out + '.hash', Buffer.from(Uint32Array.from(H).buffer));
  fs.writeFileSync(out + '.json', JSON.stringify({ per, frames: last + 1, pos0, pos, row }));
};
try {
  O.run(LIMIT, (k, fr, pal) => {
    last = k; H.push(hash(fr, 64000), hash(pal, 768));
    if (keep.includes(k)) kept.push(Buffer.from(fr), Buffer.from(pal));
    if (k % 1000 === 0) save(), console.log(k, ((Date.now() - t0) / k).toFixed(2), 'ms/frame');
  }, () => { pos.push(O.rd32(0x19b844)); row.push(O.rd32(0x19b84c) * 256 + O.rd32(0x19b850)); });
} catch (e) { err = e; }
save();
if (kept.length) fs.writeFileSync(out + '.keep', Buffer.concat(kept));
console.log('frames 0 ..', last, 'ticks', pos.length, err ? 'stopped: ' + err.message : 'the script returned', (Date.now() - t0) / 1000, 's');
