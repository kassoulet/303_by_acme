// node tools/full.mjs URL [MAXSEC] : headless Chrome (CDP). Phase 1: wait until the worker has computed all frames (reports speed + heap). Phase 2: pause/seek/4:3 over the whole range. Phase 3: audio sync (module position vs picture clock).
import { spawn } from 'child_process'; import fs from 'fs';
const url = process.argv[2], MAX = +(process.argv[3] || 600), port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--window-size=1100,900', `--remote-debugging-port=${port}`, '--user-data-dir=/tmp/chrome-prof-' + port, 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let tabs; for (let i = 0; i < 50; i++) { try { tabs = await (await fetch(`http://localhost:${port}/json`)).json(); if (tabs.length) break; } catch {} await sleep(200); }
const ws = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl); await new Promise(r => (ws.onopen = r));
let id = 0; const pend = new Map(), logs = [];
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else if (d.method === 'Runtime.consoleAPICalled') logs.push(d.params.type + ': ' + d.params.args.map(a => a.value ?? a.description).join(' ')); else if (d.method === 'Runtime.exceptionThrown') logs.push('EXC: ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text)); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async e => (await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send('Runtime.enable'); await send('Page.enable'); await send('Performance.enable'); await send('Page.navigate', { url });
for (let i = 0; i < 80; i++) { await sleep(500); if (await ev('window.demoReady')) break; }
const N = await ev('RC.mt.length-1'), t0 = Date.now(); let last = 0;
console.log('phase 1: compute', N, 'frames');
while ((await ev('RC.n')) < N && (Date.now() - t0) / 1000 < MAX) { await sleep(10000); const n = await ev('RC.n'), mb = await ev('RC.bytes/1048576'), heap = (await send('Performance.getMetrics')).result.metrics.find(m => m.name === 'JSHeapUsedSize').value / 1048576; console.log(((Date.now() - t0) / 1000).toFixed(0) + 's frames', n, 'speed', ((n - last) / 10).toFixed(1), 'fps', 'compressed MB', mb.toFixed(0), 'main heap MB', heap.toFixed(0)); last = n; }
const n = await ev('RC.n'); console.log('computed', n, 'in', ((Date.now() - t0) / 1000).toFixed(0), 's');
console.log('phase 2: seek/pause/4:3');
const r = JSON.parse(await ev("JSON.stringify(document.getElementById('c').getBoundingClientRect())")); console.log('canvas', r.width.toFixed(0), 'x', r.height.toFixed(0), 'aspect', (r.width / r.height).toFixed(3), '(want 1.333)');
let okc = 0, bad = 0; const hs = new Set();
for (const t of [3, 20, 41.9, 60, 90, 120, 150, 180, 210, 240, 244, 100, 5, 230, 1]) {
  await ev(`window.seekTo(${t})`); await sleep(1200);
  const want = await ev(`window.wantFrame(${t})`), shown = await ev('window.shown()'), h = await ev("(()=>{const c=document.getElementById('c'),d=c.getContext('2d').getImageData(0,0,320,200).data;let h=0,nz=0;for(let i=0;i<d.length;i+=4){h=(h*31+d[i]+d[i+1]*7+d[i+2]*13)|0;nz+=d[i]+d[i+1]+d[i+2]>0;}return h+':'+nz;})()");
  const good = want < 0 ? shown === -1 : shown === want; good ? okc++ : bad++; console.log(' seek', t, 'expect frame', want, 'shown', shown, good ? 'ok' : 'BAD', 'canvas', h, 'tm', await ev("document.getElementById('tm').textContent")); hs.add(h);
  if (t === 120) { await ev("document.getElementById('go')&&document.getElementById('go').click()"); await sleep(1500); await ev("document.getElementById('pp').click()"); const a = await ev("document.getElementById('tm').textContent"), s1 = await ev('window.shown()'); await sleep(1500); console.log('  pause check (clock+frame frozen):', a, '->', await ev("document.getElementById('tm').textContent"), 'frame', s1, '->', await ev('window.shown()')); }
}
console.log('seek ok', okc, 'bad', bad);
console.log('phase 3: audio sync');
await ev('window.seekTo(150)'); await ev("document.getElementById('pp').textContent==='Play'&&document.getElementById('pp').click()"); await sleep(1000);
for (let i = 0; i < 5; i++) { await sleep(2000); console.log(' picture clock', await ev("document.getElementById('tm').textContent"), 'frame', await ev('window.shown()'), 'module pos', await ev('window.apos'), 'AudioContext.outputLatency', await ev('window.apos===undefined?null:1')); }
console.log(logs.slice(0, 20).join('\n')); ws.close(); chrome.kill(); process.exit(0);
