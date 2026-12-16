// player.js - the 303 player: the readable port (js/demo.js) runs in a worker (js/worker.js) from frame 0 and sends every frame
// (320x200 palette indices + the 6-bit VGA DAC); the music is GARLIC.PAK (+ the KETCHUP.PAK vocals) played by libopenmpt.
//
// Timeline: frame k is shown at module time T[k]. T[k] is the song position the demo itself read at that flip (assets/mt.json,
// order/row + tick interpolation, see the README). From frame 5036 on the song position is stuck at the end of the module (the
// demo keeps drawing for a while after the music has ended), so there T advances by the demo's own clock: ticks / 70 s.
// Past the captured run (flip 5207) the port uses a synthetic 3 ticks per frame (Timeline.SYNTHETIC_TICKS, not verifiable).
// Seek: frames are kept deflate-compressed in memory as the worker makes them (about 0.5x of 64000 B), a window around the
// playhead is inflated; seeking back is exact and instant, seeking ahead of the worker shows the last computed frame until the
// worker gets there (it runs much faster than real time).
import { Timeline } from './demo.js';
const $ = id => document.getElementById(id), cvs = $('c'), ctx = cvs.getContext('2d');
const OFF = +(new URLSearchParams(location.search).get('off') || 0);   // picture vs music offset in s
const MUSIC_END = 244.87, TICK = 1 / 70;
const [mt, tlj] = await Promise.all([fetch('assets/mt.json').then(r => r.json()), fetch('assets/timeline.json').then(r => r.json())]);
const timeline = new Timeline(tlj);
let FLAT = mt.length - 1; while (FLAT > 0 && mt[FLAT - 1] === mt[FLAT]) FLAT--;
const T = [];                                                        // frame -> seconds
const frameTime = k => { while (T.length <= k) { const j = T.length; T.push(j <= FLAT ? mt[j] : T[j - 1] + timeline.ticksAfter(j - 1) * TICK); } return T[k]; };
let lastFrame = 5352;                                                // where the port's last scene ends (measured in node; updated by the worker)
let dur = frameTime(lastFrame) + 0.04;
const F = { fr: [], pal: [], n: -1, bytes: 0, done: false, ms: 0 }, DEC = new Map(), busy = new Set();
let shown = -1, lastPal = null; const img = ctx.createImageData(320, 200);
const zip = async (b, mode) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new (mode ? CompressionStream : DecompressionStream)('deflate-raw'))).arrayBuffer());
const store = async (k, fr, pal) => { if (lastPal && lastPal.every((v, i) => v === pal[i])) pal = lastPal; else lastPal = pal; F.pal[k] = pal; const z = await zip(fr, true); F.fr[k] = z; F.bytes += z.length; F.n = Math.max(F.n, k); };
const want = k => { if (k < 0 || !F.fr[k] || DEC.has(k) || busy.has(k)) return; busy.add(k); zip(F.fr[k], false).then(f => { DEC.set(k, f); busy.delete(k); }); };
const frameAt = t => { if (t < frameTime(0)) return 0; let lo = 0, hi = lastFrame; frameTime(hi); while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T[m] <= t) lo = m; else hi = m - 1; } return lo; };
const w = new Worker('js/worker.js', { type: 'module' });
w.onmessage = e => { const m = e.data; if (m.fr) store(m.k, m.fr, m.pal); else if (m.done) { F.done = true; F.ms = m.ms; lastFrame = m.n - 1; dur = frameTime(lastFrame) + 0.04; $('seek').max = Math.round(dur * 10); } };
w.onerror = e => console.error('port worker', e);
const draw = sec => {
  const k = frameAt(Math.max(0, sec + OFF));
  for (let j = k; j < k + 40; j++) want(j); for (const j of DEC.keys()) if (j < k - 8 || j > k + 80) DEC.delete(j);
  if (k === shown || !DEC.has(k)) return;                             // not computed / not inflated yet: keep the frame on screen
  const s = k, f = DEC.get(s), p = F.pal[s], im = img.data;
  for (let i = 0; i < 64000; i++) { const c = f[i] * 3, o = i * 4; im[o] = p[c] * 255 / 63; im[o + 1] = p[c + 1] * 255 / 63; im[o + 2] = p[c + 2] * 255 / 63; im[o + 3] = 255; }
  ctx.putImageData(img, 0, 0); shown = s;
};
let playing = false, tBase = 0, wall0 = 0, cp = null, ac = null, buf = null, seekAt = -1, started = false, muted = false;
const now = () => performance.now() / 1000, cur = () => playing ? Math.min(dur, tBase + (now() - wall0)) : tBase;
const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
async function initAudio() {
  const { ChiptuneJsPlayer } = await import('../vendor/chiptune3.js');
  ac = new AudioContext(); cp = new ChiptuneJsPlayer({ context: ac, repeatCount: 0, interpolationFilter: 8 });
  cp.gain.gain.value = 0.65; cp.gain.connect(ac.destination);   // libopenmpt peaks at 1.48 with the vocals: -3.7 dB avoids clipping
  await new Promise(r => cp.onInitialized(r));
  buf = await (await fetch('assets/music.ptm')).arrayBuffer();
  // while the music plays, the picture clock follows the module position; after the module ends (244.87 s) it runs on the wall clock
  cp.onProgress(m => { window.apos = m.pos; if (!playing || now() - seekAt < 0.15 || cur() > MUSIC_END - 0.2) return; const p = m.pos - ((ac.outputLatency || 0) + (ac.baseLatency || 0)); if (Math.abs(p - cur()) > 0.05) { tBase = Math.max(0, p); wall0 = now(); } });
  cp.onEnded(() => {}); cp.play(buf);
}
const sync = () => { $('pp').textContent = playing ? 'Pause' : 'Play'; };
const musicTo = t => { if (!cp) return; if (t < MUSIC_END) { if (cp.ended) cp.play(buf); cp.setPos(t); } };
async function play() {
  if (!started) { started = true; $('go').remove(); const t0 = tBase; await initAudio().catch(e => console.error(e)); tBase = t0; if (cp) { seekAt = now(); cp.setPos(t0); } }
  else if (cp) { if (tBase >= dur - 0.05) tBase = 0; seekAt = now(); cp.play(buf); cp.setPos(tBase); }
  if (tBase >= dur - 0.05) seek(0); playing = true; wall0 = now(); ac && ac.resume(); sync();
}
function pause() { if (!playing) return; tBase = cur(); playing = false; cp && cp.pause(); sync(); }
function seek(t) { t = Math.max(0, Math.min(dur - 0.01, t)); tBase = t; wall0 = now(); seekAt = now(); musicTo(t); draw(t); }
const toggle = () => playing ? pause() : play();
$('pp').onclick = toggle; $('go').onclick = () => play(); $('b10').onclick = () => seek(cur() - 10); $('f10').onclick = () => seek(cur() + 10);
$('fs').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('stage').requestFullscreen();
const sk = $('seek'); sk.max = Math.round(dur * 10); let drag = false; sk.oninput = () => seek(sk.value / 10); sk.onpointerdown = () => { drag = true; }; addEventListener('pointerup', () => { drag = false; });
cvs.ondblclick = () => $('fs').click();
addEventListener('keydown', e => {
  const k = e.key, big = e.shiftKey ? 10 : 5;
  if (e.target === sk && (k === 'ArrowLeft' || k === 'ArrowRight')) e.preventDefault();
  if (k === ' ') { e.preventDefault(); toggle(); } else if (k === 'ArrowLeft') seek(cur() - big); else if (k === 'ArrowRight') seek(cur() + big);
  else if (k === 'Home') seek(0); else if (k === 'End') seek(dur - 1); else if (k === 'f' || k === 'F') $('fs').click();
  else if (k === 'm' || k === 'M') { muted = !muted; cp && cp.setVol(muted ? 0 : 1); }
});
function loop() {
  const t = cur(); if (playing && t >= dur - 0.01) { tBase = dur; playing = false; sync(); }
  if (!drag) sk.value = Math.round(t * 10); $('tm').textContent = fmt(t) + ' / ' + fmt(dur);
  $('rc').textContent = `frames computed: ${F.n + 1}${F.done ? ' (all, ' + (F.ms / (F.n + 1)).toFixed(1) + ' ms/frame)' : ''}, ${(F.bytes / 1048576).toFixed(0)} MB compressed`
    + ` - frame ${shown}` + (shown !== frameAt(Math.max(0, t + OFF)) ? ' (waiting for the worker)' : '');
  draw(t); requestAnimationFrame(loop);
}
$('go').textContent = 'Click or press Space to start (sound on)';
Object.assign(window, { demoReady: true, seekTo: seek, F, shown: () => shown, wantFrame: t => frameAt(Math.max(0, t + OFF)), frameTime, lastFrame: () => lastFrame });
const q0 = new URLSearchParams(location.search).get('t'); tBase = +(q0 || 0); if (q0 !== null) $('go').style.display = 'none'; loop();
