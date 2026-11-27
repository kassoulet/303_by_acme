// worker.js : computes frames 1..n-1 with the recompile and posts them (frame 0 is not produced by the recompile: the snapshot is taken at its flip, the player uses the video for it).
import { runFrames } from './core.mjs';
const [snap, bin, sched] = await Promise.all([fetch('snap.json').then(r => r.json()), fetch('snap.bin').then(r => r.arrayBuffer()), fetch('sched.json').then(r => r.json())]);
postMessage({ ready: true, n: sched.n });
runFrames(snap, new Uint8Array(bin), sched, sched.n, (k, fr, pal) => postMessage({ k, fr, pal }, [fr.buffer, pal.buffer]));
postMessage({ done: true });
