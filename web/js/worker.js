// worker.js : runs the readable port (demo.js) from frame 0 and posts every frame (320x200 palette indices + the 6-bit VGA DAC) to
// the player, which keeps them compressed and shows the one the music time maps to. No emulation: Demo runs the scene modules.
import { Demo, Timeline } from './demo.js';
const NAMES = ['mustard.pak', 'harl.lzw', 'vs.lzw', 'alex.lzw', 'paranoid.lzw'];   // the demo's data files, unmodified
const [tl, ...bufs] = await Promise.all([fetch('../assets/timeline.json').then(r => r.json()), ...NAMES.map(n => fetch('../data/' + n).then(r => r.arrayBuffer()))]);
const files = {}; NAMES.forEach((n, i) => { files[n] = new Uint8Array(bufs[i]); });
const demo = new Demo(files, new Timeline(tl));
postMessage({ ready: true });
const t0 = performance.now(); let n = 0;
for (const { k, frame, dac } of demo.frames()) {
  const fr = frame.slice(), pal = dac.slice();
  postMessage({ k, fr, pal }, [fr.buffer, pal.buffer]);
  n++;
}
postMessage({ done: true, n, ms: performance.now() - t0 });
