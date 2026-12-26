// node web/tools/fftest.mjs [URL] : headless Firefox over WebDriver BiDi (for machines without google-chrome; full.mjs/shot.mjs need Chrome's CDP).
// Without URL it serves web/ itself. Checks: the linked pages load, web/ ships no recompiled code, the player is 4:3, the worker
// (the readable port, js/demo.js) renders in real time while playing, play runs the clock, pause freezes clock and frame, and every seek shows
// exactly the picture the time maps to, with the canvas compared byte for byte with the same jump made here in node (js/seeker.js).
// Then every scene is played for a few seconds: pictures shown per second and ms per picture in the worker (PLAY=seconds, 0 = skip).
import { spawn } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path'; import http from 'http'; import net from 'net';
import { Demo, timeline, files, SCENES } from './lib.mjs';
import { Seeker } from '../js/seeker.js';
const WEB = new URL('../', import.meta.url).pathname;
let server = null, url = process.argv[2];
if (!url) {
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.wasm': 'application/wasm' };
  server = http.createServer((q, r) => { let f = path.join(WEB, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
    if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); url = `http://127.0.0.1:${server.address().port}/index.html`;
}
const port = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });   // a free one
const snapDir = path.join(os.homedir(), 'snap/firefox/common');   // snap Firefox cannot see the host /tmp: keep the profile where it can
const prof = fs.mkdtempSync(path.join(fs.existsSync(snapDir) ? snapDir : os.tmpdir(), 'ffprof-'));
fs.writeFileSync(path.join(prof, 'user.js'), 'user_pref("media.autoplay.default", 0);\nuser_pref("media.volume_scale", "0.0");\nuser_pref("media.autoplay.blocking_policy", 0);\nuser_pref("browser.shell.checkDefaultBrowser", false);\n');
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
// 2. the shipped files: no recompiled x86 code, no emulator
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const rc = walk(WEB).filter(f => !f.includes('/tools/') && (/\.m?js$/.test(f) ? /gen\.mjs|x86rt|recompile\//.test(fs.readFileSync(f, 'utf8'))
  : /\.html$/.test(f) && /(src|href)="[^"]*(gen\.mjs|x86rt|recompile\/)/.test(fs.readFileSync(f, 'utf8'))) || /gen\.mjs$|x86rt/.test(f));
check(rc.length === 0 && !fs.existsSync(WEB + 'recompile'), `web/ ships no recompile (files mentioning gen.mjs/x86rt/recompile/: ${rc.length ? rc.join(' ') : 'none'})`);
// 3. the player
await nav(url);
for (let i = 0; i < 120; i++) { await sleep(500); if (await ev('window.demoReady')) break; }
check(await ev('window.demoReady') === true, 'player ready');
for (let i = 0; i < 80 && !(await ev('window.prepared()')); i++) await sleep(250);
console.log('     the worker is ready after its undrawn run of', (await ev('window.prepared()')).toFixed(0), 'ms');
const r = JSON.parse(await ev("JSON.stringify(document.getElementById('c').getBoundingClientRect())"));
check(Math.abs(r.width / r.height - 4 / 3) < 0.01, `canvas ${r.width.toFixed(0)}x${r.height.toFixed(0)} aspect ${(r.width / r.height).toFixed(3)} (4:3)`);
await ev("document.getElementById('go').click()");
let a1; for (let i = 0; i < 40; i++) { await sleep(500); a1 = await ev("document.getElementById('tm').textContent"); if (!a1.startsWith('0:00') && !a1.startsWith('0:01')) break; }
const fa = await ev('window.shown()'); await sleep(1500); const fb = await ev('window.shown()');
check(!a1.startsWith('0:00') && fb > fa, `play: clock runs (${a1}), the worker renders in real time (frame ${fa} -> ${fb} in 1.5 s, ${(await ev('window.workerMs()')).toFixed(1)} ms per picture in the worker)`); await ev("document.getElementById('pp').click()");
await sleep(700);
const p1 = await ev("document.getElementById('tm').textContent"), f1 = await ev('window.shown()'); await sleep(2000);
const p2 = await ev("document.getElementById('tm').textContent"), f2 = await ev('window.shown()');
check(p1 === p2 && f1 === f2, `pause: paused ${p1} -> ${p2}, frame ${f1} -> ${f2}`);
check(typeof (await ev('window.apos')) === 'number', `audio worklet reports module position ${await ev('window.apos')}`);
// seeks: the frame each time maps to, against the port run here in node
const targets = [0.5, 3, 31.76, 77.34, 45, 114.73, 62, 160.72, 68, 196.87, 90.9, 217.7, 99, 152.7, 168, 180.6, 190.1, 206.8, 228, 243.28, 246.5, 60];
const wantK = []; for (const t of targets) wantK.push(await ev(`window.wantFrame(${t})`));
const ref = new Map(), node = new Seeker(new Demo(files, timeline())); for (const _ of node.prepare());
for (const k of wantK) { node.jump(k); while (node.at < k && node.step()); ref.set(k, { fr: node.picture.frame.slice(), pal: node.picture.dac.slice() }); }
for (let i = 0; i < targets.length; i++) {
  const t = targets[i], want = wantK[i];
  const ts = Date.now(); await ev(`window.seekTo(${t})`); let shown;
  for (let j = 0; j < 600; j++) { await sleep(25); shown = await ev('window.shown()'); if (shown === want) break; }   // the worker replays from the scene's snapshot
  const secs = ((Date.now() - ts) / 1000).toFixed(2); await sleep(100);
  const got = Buffer.from(await ev("(()=>{const d=document.getElementById('c').getContext('2d').getImageData(0,0,320,200).data;let s='';for(let i=0;i<d.length;i+=8192)s+=String.fromCharCode(...d.subarray(i,i+8192));return btoa(s);})()"), 'base64');
  const { fr, pal } = ref.get(want), exp = new Uint8ClampedArray(256000);
  for (let j = 0; j < 64000; j++) { const c = fr[j] * 3; exp[j * 4] = pal[c] * 255 / 63; exp[j * 4 + 1] = pal[c + 1] * 255 / 63; exp[j * 4 + 2] = pal[c + 2] * 255 / 63; exp[j * 4 + 3] = 255; }
  let diff = 0; for (let j = 0; j < 256000; j++) if (got[j] !== exp[j]) diff++;
  check(shown === want && diff === 0, `seek ${t} s: picture ${want} wanted, ${shown} shown, canvas vs the same jump in node: ${diff} differing bytes, ${secs} s (tm ${await ev("document.getElementById('tm').textContent")})`);
}
// 4. every scene played: starts 0.3 s into it, so the jump is over when the counting starts
const PLAY = +(process.env.PLAY ?? 3);
if (PLAY) {
  const starts = JSON.parse(await ev('JSON.stringify(window.sceneStarts)')), at = [];
  starts.forEach((k, i) => { for (const f of i === 7 ? [0.02, 0.17, 0.3, 0.42, 0.56, 0.64, 0.72, 0.86, 0.95] : [0.1, 0.6]) at.push([SCENES[i], Math.round(k + f * ((starts[i + 1] ?? timeline().frames) - k))]); });
  await ev("window.costs = []; window.onPicture = (k, ms) => window.costs.push([performance.now(), k]); document.getElementById('pp').click()");
  for (const [name, k] of at) {
    await ev(`window.seekTo(window.secondsOf(${k}))`); await sleep(1500); await ev('window.costs = []'); await sleep(PLAY * 1000);
    const c = JSON.parse(await ev('JSON.stringify(window.costs)')), n = c.length, secs = (c[n - 1][0] - c[0][0]) / 1000;
    let gap = 0; for (let i = 1; i < n; i++) gap = Math.max(gap, c[i][0] - c[i - 1][0]);
    console.log(`     play ${name.padEnd(10)} from picture ${String(k).padStart(5)}: ${((n - 1) / secs).toFixed(1)} pictures shown a second, the demo moves ${((c[n - 1][1] - c[0][1]) / secs).toFixed(1)}/s, longest gap ${gap.toFixed(0)} ms, ${(await ev('window.workerMs()')).toFixed(1)} ms per picture in the worker`);
  }
  await ev("document.getElementById('pp').click()"); console.log('     load average', os.loadavg().map(x => x.toFixed(1)).join(' '));
}
const errs = logs.filter(l => /^error/.test(l)); check(errs.length === 0, `console errors: ${errs.length}` + (errs.length ? '\n  ' + errs.slice(0, 10).join('\n  ') : ''));
console.log(fails ? `${fails} check(s) failed` : 'all checks passed');
await send('session.end'); ws.close(); ff.kill(); fs.rmSync(prof, { recursive: true, force: true }); server && server.close(); process.exit(fails ? 1 : 0);
