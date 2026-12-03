// node tools/fftest.mjs URL [COMPUTE_SECONDS] : headless Firefox over WebDriver BiDi (for machines without google-chrome; full.mjs/shot.mjs need Chrome's CDP).
// Checks: page loads without errors, the worker computes frames (speed reported), the canvas is 4:3, pause freezes clock and frame,
// seeks show exactly the frame the time maps to (or the video before the first computed frame), the linked pages load. Screenshots of the canvas -> /tmp/fftest_*.png.
import { spawn } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path';
const url = process.argv[2], SECS = +(process.argv[3] || 60), port = 9900 + Math.floor(Math.random() * 90);
const snapDir = path.join(os.homedir(), 'snap/firefox/common');   // snap Firefox cannot see the host /tmp: keep the profile where it can
const prof = fs.mkdtempSync(path.join(fs.existsSync(snapDir) ? snapDir : os.tmpdir(), 'ffprof-'));
fs.writeFileSync(path.join(prof, 'user.js'), 'user_pref("media.autoplay.default", 0);\nuser_pref("media.autoplay.blocking_policy", 0);\nuser_pref("browser.shell.checkDefaultBrowser", false);\n');
const ff = spawn('firefox', ['--headless', '--no-remote', '--profile', prof, `--remote-debugging-port=${port}`, '--width=1100', '--height=900'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws; for (let i = 0; i < 100 && !ws; i++) { await sleep(300); try { const w = new WebSocket(`ws://127.0.0.1:${port}/session`); await new Promise((ok, ko) => { w.onopen = ok; w.onerror = ko; }); ws = w; } catch {} }
if (!ws) { console.log('could not connect to firefox'); ff.kill(); process.exit(1); }
let id = 0; const pend = new Map(), logs = [];
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else if (d.method === 'log.entryAdded') logs.push(d.params.level + ': ' + d.params.text); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('session.new', { capabilities: {} }); await send('session.subscribe', { events: ['log.entryAdded'] });
const ctx = (await send('browsingContext.getTree', {})).result.contexts[0].context;
const ev = async e => { const r = await send('script.evaluate', { expression: e, target: { context: ctx }, awaitPromise: true, resultOwnership: 'none' }); if (r.error || r.result?.type === 'exception') return { err: r.message || r.result?.exceptionDetails?.text }; const v = r.result.result; return v.type === 'undefined' || v.type === 'null' ? null : v.value; };
const nav = async u => send('browsingContext.navigate', { context: ctx, url: u, wait: 'complete' });
let fails = 0; const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails++; };

// 1. the other pages
const base = url.replace(/[^/]*$/, '');
for (const p of ['about.html', 'porting.html', 'writeups/WRITEUP-effects.html', 'writeups/WRITEUP-asm.html']) {
  await nav(base + p); const r = await ev("JSON.stringify({t:document.title,imgs:[...document.images].length,broken:[...document.images].filter(i=>!i.complete||!i.naturalWidth).map(i=>i.src),links:[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')).filter(h=>!/^(https?:|#|\\?)/.test(h))})");
  const o = JSON.parse(r); const bad = []; for (const h of o.links) { const u = new URL(h, base + p).href; const s = await fetch(u).then(x => x.status).catch(() => 0); if (s !== 200) bad.push(h + ':' + s); }
  check(o.broken.length === 0 && bad.length === 0, `${p}: "${o.t}", ${o.imgs} images, ${o.links.length} local links` + (o.broken.length ? ' broken images ' + o.broken.join(' ') : '') + (bad.length ? ' broken links ' + bad.join(' ') : ''));
}
// 2. the player
await nav(url);
for (let i = 0; i < 120; i++) { await sleep(500); if (await ev('window.demoReady')) break; }
check(await ev('window.demoReady') === true, 'player ready');
const r = JSON.parse(await ev("JSON.stringify(document.getElementById('c').getBoundingClientRect())"));
check(Math.abs(r.width / r.height - 4 / 3) < 0.01, `canvas ${r.width.toFixed(0)}x${r.height.toFixed(0)} aspect ${(r.width / r.height).toFixed(3)} (4:3)`);
const t0 = Date.now(); let n0 = await ev('RC.n');
while ((Date.now() - t0) / 1000 < SECS) { await sleep(10000); const n = await ev('RC.n'); console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s: ${n} frames computed (${((n - n0) / 10).toFixed(1)} fps), ${(await ev('RC.bytes/1048576')).toFixed(1)} MB compressed`); n0 = n; }
const N = await ev('RC.n'); check(N > 0, `worker computed ${N} frames in ${SECS} s`);
await ev("document.getElementById('go').click()");
let a1; for (let i = 0; i < 40; i++) { await sleep(500); a1 = await ev("document.getElementById('tm').textContent"); if (!a1.startsWith('0:00') && !a1.startsWith('0:01')) break; }   // audio init (module fetch + worklet) takes a moment
check(!a1.startsWith('0:00'), `play: clock runs (${a1})`); await ev("document.getElementById('pp').click()");
await sleep(700);   // let an in-flight frame inflate (frames are stored compressed): the frame for the paused time may appear just after the pause
const p1 = await ev("document.getElementById('tm').textContent"), f1 = await ev('window.shown()'); await sleep(2000);
const p2 = await ev("document.getElementById('tm').textContent"), f2 = await ev('window.shown()');
check(p1 === p2 && f1 === f2, `pause: paused ${p1} -> ${p2}, frame ${f1} -> ${f2}`);
check(await ev('window.apos') !== null, `audio worklet reports module position ${await ev('window.apos')}`);
const mt = await ev('JSON.stringify(RC.mt)').then(JSON.parse), last = mt.findLastIndex((t, k) => k <= N && k > 0);
const targets = [1, 5, mt[Math.max(1, Math.floor(last / 2))] + 0.001, mt[last] - 0.01, 150, 240, 3];
for (const t of targets) {
  await ev(`window.seekTo(${t})`); await sleep(1500);
  const want = await ev(`window.wantFrame(${t})`), shown = await ev('window.shown()'), computed = want > 0 && want <= N;
  const ok = computed ? shown === want : shown === -1;
  let px = '';
  if (process.env.FRAMES && computed && shown === want) {   // FRAMES=DIR from figures/dumpframes.mjs (node run of the same recompile): compare the canvas pixel by pixel
    const got = Buffer.from(await ev("(()=>{const d=document.getElementById('c').getContext('2d').getImageData(0,0,320,200).data;let s='';for(let i=0;i<d.length;i+=8192)s+=String.fromCharCode(...d.subarray(i,i+8192));return btoa(s);})()"), 'base64');
    const fd = fs.openSync(process.env.FRAMES + '/frames.bin', 'r'), fr = Buffer.alloc(64000), pl = Buffer.alloc(768); fs.readSync(fd, fr, 0, 64000, want * 64000); fs.closeSync(fd);
    const pd = fs.openSync(process.env.FRAMES + '/pals.bin', 'r'); fs.readSync(pd, pl, 0, 768, want * 768); fs.closeSync(pd);
    const exp = new Uint8ClampedArray(256000); for (let i = 0; i < 64000; i++) { const c = fr[i] * 3; exp[i * 4] = pl[c] * 255 / 63; exp[i * 4 + 1] = pl[c + 1] * 255 / 63; exp[i * 4 + 2] = pl[c + 2] * 255 / 63; exp[i * 4 + 3] = 255; }
    let diff = 0; for (let i = 0; i < 256000; i++) if (got[i] !== exp[i]) diff++;
    px = `, canvas vs node frame: ${diff} differing bytes`; if (diff) fails++;
  }
  check(ok, `seek ${t.toFixed(2)} s: expect ${computed ? 'recompiled frame ' + want : 'video (frame ' + want + ' not computed yet)'}, shown ${shown === -1 ? 'video' : 'frame ' + shown}, tm ${await ev("document.getElementById('tm').textContent")}${px}`);
  const png = await send('browsingContext.captureScreenshot', { context: ctx, clip: { type: 'element', element: { sharedId: (await send('script.evaluate', { expression: "document.getElementById('c')", target: { context: ctx }, awaitPromise: false, resultOwnership: 'root' })).result.result.sharedId } } });
  if (png.result) fs.writeFileSync(`/tmp/fftest_${t.toFixed(0)}.png`, Buffer.from(png.result.data, 'base64'));
}
const errs = logs.filter(l => /^error/.test(l)); check(errs.length === 0, `console errors: ${errs.length}` + (errs.length ? '\n  ' + errs.slice(0, 10).join('\n  ') : ''));
console.log(fails ? `${fails} check(s) failed` : 'all checks passed');
await send('session.end'); ws.close(); ff.kill(); fs.rmSync(prof, { recursive: true, force: true }); process.exit(fails ? 1 : 0);
