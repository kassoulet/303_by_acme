// player.js - the 303 player: the readable port (js/demo.js) runs in real time in a worker (js/worker.js), which computes the frame the
// clock maps to when the player asks for it; the music is GARLIC.PAK (+ the KETCHUP.PAK vocals) played by libopenmpt.
//
// Timeline: frame k is shown at module time T[k]. T[k] is the song position the demo itself read at that flip (assets/mt.json,
// order/row + tick interpolation, see the README). From frame 5036 on the song position is stuck at the end of the module (the
// demo keeps drawing for a while after the music has ended), so there T advances by the demo's own clock: ticks / 70 s.
// Past the captured run (flip 5207) the port uses a synthetic 3 ticks per frame (Timeline.SYNTHETIC_TICKS, not verifiable).
// Seek: the worker restores the snapshot of the scene the time falls in and runs the port up to the frame (see worker.js); until it
// is there the last frame stays on screen and the line under the player says so.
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
let shown = -1, asked = -1, busy = null, ms = 0; const img = ctx.createImageData(320, 200);
const frameAt = t => { if (t < frameTime(0)) return 0; let lo = 0, hi = lastFrame; frameTime(hi); while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T[m] <= t) lo = m; else hi = m - 1; } return lo; };
const w = new Worker('js/worker.js', { type: 'module' });
const paint = (k, f, p) => {
  const im = img.data;
  for (let i = 0; i < 64000; i++) { const c = f[i] * 3, o = i * 4; im[o] = p[c] * 255 / 63; im[o + 1] = p[c + 1] * 255 / 63; im[o + 2] = p[c + 2] * 255 / 63; im[o + 3] = 255; }
  ctx.putImageData(img, 0, 0); shown = k;
};
w.onmessage = e => { const m = e.data; if (m.fr) { paint(m.k, m.fr, m.pal); ms = m.ms; busy = null; } else if (m.busy !== undefined) busy = m; else if (m.done) { lastFrame = m.last; dur = frameTime(lastFrame) + 0.04; $('seek').max = Math.round(dur * 10); } };
w.onerror = e => console.error('port worker', e);
const draw = sec => { const k = frameAt(Math.max(0, sec + OFF)); if (k !== asked) { asked = k; w.postMessage({ k }); } };
let playing = false, tBase = 0, wall0 = 0, cp = null, ac = null, buf = null, seekAt = -1, started = false, muted = false;
const now = () => performance.now() / 1000, cur = () => playing ? Math.min(dur, tBase + (now() - wall0)) : tBase;
const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
// reading outputLatency can freeze the page for good in Firefox, so it is not read there; the picture is then early by that (unmeasured) delay
const FIREFOX = /firefox/i.test(navigator.userAgent), latency = () => (!FIREFOX && ac.outputLatency || 0) + (ac.baseLatency || 0);
async function initAudio() {
  const { ChiptuneJsPlayer } = await import('../vendor/chiptune3.js');
  ac = new AudioContext(); cp = new ChiptuneJsPlayer({ context: ac, repeatCount: 0, interpolationFilter: 8 });
  cp.gain.gain.value = 0.65; cp.gain.connect(ac.destination);   // libopenmpt peaks at 1.48 with the vocals: -3.7 dB avoids clipping
  await new Promise(r => cp.onInitialized(r));
  buf = await (await fetch('assets/music.ptm')).arrayBuffer();
  // while the music plays, the picture clock follows the module position; after the module ends (244.87 s) it runs on the wall clock
  cp.onProgress(m => { window.apos = m.pos; if (!playing || now() - seekAt < 0.15 || cur() > MUSIC_END - 0.2) return; const p = m.pos - latency(); if (Math.abs(p - cur()) > 0.05) { tBase = Math.max(0, p); wall0 = now(); } });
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
  $('rc').textContent = `real-time port: frame ${shown}` + (ms ? `, ${ms.toFixed(1)} ms/frame in the worker` : '')
    + (busy ? ` - seeking: computing frame ${busy.busy} of ${busy.goal}` : shown !== asked && asked >= 0 ? ' (computing)' : '');
  draw(t); requestAnimationFrame(loop);
}
$('go').textContent = 'Click or press Space to start (sound on)';
Object.assign(window, { demoReady: true, seekTo: seek, shown: () => shown, workerMs: () => ms, wantFrame: t => frameAt(Math.max(0, t + OFF)), frameTime, lastFrame: () => lastFrame });
const q0 = new URLSearchParams(location.search).get('t'); tBase = +(q0 || 0); if (q0 !== null) $('go').style.display = 'none'; loop();
