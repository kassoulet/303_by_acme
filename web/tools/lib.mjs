// Shared by the node tests: the demo's data files, the player's timeline, the frame hash, and the player's way of seeking.
import fs from 'fs';
import { Demo, Timeline } from '../js/demo.js';
export const WEB = new URL('../', import.meta.url).pathname;
export const files = {}; for (const n of ['mustard.pak', 'harl.lzw', 'vs.lzw', 'alex.lzw', 'paranoid.lzw']) files[n] = fs.readFileSync(WEB + 'data/' + n);
export const timeline = () => new Timeline(JSON.parse(fs.readFileSync(WEB + 'assets/timeline.json')));
export const hash = (a, n = a.length) => { let h = 0x811c9dc5; for (let i = 0; i < n; i++) h = Math.imul(h ^ a[i], 0x1000193); return h >>> 0; };
export const SCENES = ['tunnel', 'wipeout', 'contours', 'photo', 'breakdance', 'web', 'rings', 'heaven', 'office', 'finale'];
export const sceneAt = (demo, k) => { let s = demo.scenes.length - 1; while (demo.scenes[s][0] > k) s--; return s; };
export { Demo };
