// node tools/rctest.mjs GOLDEN_DIR [N] : run web/recompile/core.mjs and compare every frame with the emulator golden frames.bin (64000 B per flip).
import fs from 'fs';
import { runFrames } from '../recompile/core.mjs';
const D = '../recompile/', [, , G, N0] = process.argv;
const snap = JSON.parse(fs.readFileSync(new URL(D + 'snap.json', import.meta.url))), bin = fs.readFileSync(new URL(D + 'snap.bin', import.meta.url)), sched = JSON.parse(fs.readFileSync(new URL(D + 'sched.json', import.meta.url)));
const fd = fs.openSync(G + '/frames.bin', 'r'), gb = Buffer.alloc(64000); let ok = 0, bad = 0, first = -1;
const files = {}; for (const n of ['alex.lzw', 'harl.lzw', 'paranoid.lzw', 'vs.lzw', 'mustard.pak']) files[n] = process.env.NOMUST && n === 'mustard.pak' ? new Uint8Array(1040260) : fs.readFileSync(new URL('../../' + n.toUpperCase(), import.meta.url));
runFrames(snap, bin, sched, +N0 || sched.n, (k, fr) => { fs.readSync(fd, gb, 0, 64000, k * 64000); if (Buffer.compare(Buffer.from(fr), gb) === 0) ok++; else { bad++; if (first < 0) first = k; } }, files);
console.log('exact', ok, 'differing', bad, 'first bad', first);
