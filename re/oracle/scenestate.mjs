// node re/oracle/scenestate.mjs K[,K2,...] [OUTDIR] : the oracle's state at the start of the scene whose first frame is K, i.e. at the
// "between scenes" block of the script (entry of 0x110bac(0), free every buffer) after frame K-1 and its timer ticks.
// Writes OUTDIR/K.bin (default ~/tmp/claude/acme303-agent/state): guest memory 0x100000..0x300000 (code+globals: palette 0x15faa8,
// back/work buffers 0x15fda8/0x16f7a8, grid, scene variables) then 0x4000000..0x4200000 (the 64 KB buffers, slot n at
// 0x4010000 + n*0x10000), then the 768-byte DAC as last written, then a JSON trailer line {k, ticks} (ticks = timer ticks run so far).
// MID=1: dump instead right after the last timer tick of frame K-1 (any frame, e.g. a sub-scene start inside 0x12e8e4; the
// state is then mid-function: the port's code must start at the matching point). Files are named K.bin / mK.bin.
// Used by web/tools/scenetest.mjs to start a ported scene from the original's state (Demo.restore).
import fs from 'fs';
import * as O from './oracle.mjs';
const Ks = process.argv[2].split(',').map(Number), last = Math.max(...Ks), out = process.argv[3] || process.env.HOME + '/tmp/claude/acme303-agent/state';
fs.mkdirSync(out, { recursive: true });
let k = 0, ticks = O.sched.ticks[0], dac = null; const done = new Set();
class Stop extends Error {}
O.hook(0x110bac, () => {
  const K = k + 1;
  if (!process.env.MID && Ks.includes(K) && !done.has(K) && O.regs().eax === 0) {
    done.add(K);
    const lo = O.m8.slice(0x100000, 0x300000), hi = O.m8.slice(0x4000000, 0x4200000);
    fs.writeFileSync(`${out}/${K}.bin`, Buffer.concat([lo, hi, Buffer.from(dac), Buffer.from(JSON.stringify({ k: K, ticks }) + '\n')]));
    console.log('wrote', `${out}/${K}.bin`, 'ticks', ticks);
    if (K === last) throw new Stop();
  }
  O.orig(0x110bac);
});
const MID = !!process.env.MID; let nt = 0;
const dump = K => {
  const lo = O.m8.slice(0x100000, 0x300000), hi = O.m8.slice(0x4000000, 0x4200000), name = `${out}/${MID ? 'm' : ''}${K}.bin`;
  fs.writeFileSync(name, Buffer.concat([lo, hi, Buffer.from(dac), Buffer.from(JSON.stringify({ k: K, ticks }) + '\n')]));
  console.log('wrote', name, 'ticks', ticks); done.add(K); if (K === last) throw new Stop();
};
try { O.run(O.sched.n, (kk, fr, pal) => { k = kk; dac = pal; nt = 0; if (kk > 0) ticks += O.sched.ticks[kk];
  if (MID && Ks.includes(kk + 1) && O.sched.ticks[kk] === 0) dump(kk + 1); },
  MID ? kk => { if (++nt === O.sched.ticks[kk] && Ks.includes(kk + 1)) dump(kk + 1); } : undefined); } catch (e) { if (!(e instanceof Stop)) throw e; }
for (const K of Ks) if (!done.has(K)) { console.error('no scene starts at frame', K); process.exitCode = 1; }
