// worker.js: runs the readable port (demo.js) in real time. The player asks for the picture its clock maps to ({k}); the worker computes
// the demo up to that picture and sends it (320x200 palette indices + the 6-bit VGA DAC). While playing, every picture up to the asked one
// is drawn, because each scene's trails are made of the pictures before. Jumps: see seeker.js. No emulation, no stored pictures.
import { Demo, Timeline } from './demo.js';
import { Seeker } from './seeker.js';
const NAMES = ['mustard.pak', 'harl.lzw', 'vs.lzw', 'alex.lzw', 'paranoid.lzw'];   // the demo's data files, unmodified
const [tl, ...bufs] = await Promise.all([fetch('../assets/timeline.json').then(r => r.json()), ...NAMES.map(n => fetch('../data/' + n).then(r => r.arrayBuffer()))]);
const files = {}; NAMES.forEach((n, i) => { files[n] = new Uint8Array(bufs[i]); });
const seeker = new Seeker(new Demo(files, new Timeline(tl)));
let target = 0, running = false, sent = -1, cost = 0;   // cost: ms per drawn picture, averaged over the last ones
// lets a newer request in (a message to itself: setTimeout would wait at least 4 ms)
const bell = new MessageChannel(); let wake = null; bell.port1.onmessage = () => wake();
const breath = () => new Promise(r => { wake = r; bell.port2.postMessage(0); });
async function run() {
  running = true;
  while (sent !== target) {
    const k = target; seeker.aim(k);
    let t0 = performance.now(), changed = false;
    while (seeker.at < k) {
      const t = performance.now(); seeker.step();
      if (!seeker.demo.skip) cost += (performance.now() - t - cost) * (cost ? 0.05 : 1);
      if (performance.now() - t0 > 30) { postMessage({ busy: seeker.at, goal: k }); await breath(); t0 = performance.now(); if (target !== k) { changed = true; break; } }
    }
    if (changed) continue;
    const { frame, dac } = seeker.picture, fr = frame.slice(), pal = dac.slice();
    sent = k; postMessage({ k, fr, pal, ms: cost }, [fr.buffer, pal.buffer]);
    await breath();
  }
  running = false;
}
const t0 = performance.now(); for (const _ of seeker.prepare());   // about a second; requests wait in the queue
postMessage({ ready: true, ms: performance.now() - t0 });
onmessage = e => { target = Math.min(e.data.k, seeker.last); if (!running) run(); };
