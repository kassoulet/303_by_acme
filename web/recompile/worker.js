// worker.js : computes frames 1..n-1 with the recompile and posts them (frame 0 is not produced by the recompile: the snapshot is taken at its flip, the player uses the video for it).
import { runFrames } from './core.mjs';
const NAMES = ['alex.lzw', 'harl.lzw', 'paranoid.lzw', 'vs.lzw', 'mustard.pak'];   // the demo's data files (loaded through DOS int 21h, see dos.mjs)
const [snap, bin, sched, ...fl] = await Promise.all([fetch('snap.json').then(r => r.json()), fetch('snap.bin').then(r => r.arrayBuffer()), fetch('sched.json').then(r => r.json()), ...NAMES.map(n => fetch('data/' + n).then(r => r.arrayBuffer()))]);
const files = {}; NAMES.forEach((n, i) => { files[n] = new Uint8Array(fl[i]); });
postMessage({ ready: true, n: sched.n });
runFrames(snap, new Uint8Array(bin), sched, sched.n, (k, fr, pal) => postMessage({ k, fr, pal }, [fr.buffer, pal.buffer]), files);
postMessage({ done: true });
