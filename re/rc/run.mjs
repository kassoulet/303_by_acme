// run.mjs SNAP_PREFIX GOLDDIR NFRAMES [K]  : load the emulator snapshot (re/snap.py K) into flat memory, run the recompiled code (acme.gen.mjs),
// inject the MIDAS timer ISR (f_136e68) as many times as the emulator saw ticks between flips, compare every flip against the golden frames.
import fs from 'fs';
import * as R from './js/x86rt.mjs';
import * as G from './js/acme.gen.mjs';
import { makeDOS, makePorts } from './js/dos.mjs';
const GAME = new URL('../../', import.meta.url).pathname, files = {}; for (const n of fs.readdirSync(GAME)) if (/\.(lzw|pak)$/i.test(n)) files[n.toLowerCase()] = fs.readFileSync(GAME + n);
const [,, SNAP, GOLD, N0, K0] = process.argv, N = +N0, K = +(K0||0);
const j = JSON.parse(fs.readFileSync(SNAP + '.json')), bin = fs.readFileSync(SNAP + '.bin');
const dos = makeDOS(files, j); R.H.int = dos.int;
const evj = JSON.parse(fs.readFileSync(GOLD + '/ev.json')), ev = evj.ev || evj;
j.pages.forEach((p, i) => { if (p < R.m8.length) R.m8.set(bin.subarray(i * 4096, i * 4096 + 4096), p); });
const gfd = fs.openSync(GOLD + '/frames.bin', 'r'), gb = Buffer.alloc(64000);
let k = K + 1, ok = 0, bad = 0, firstBad = -1, done = false, stats = {};
const isr = () => { R.S.sp = R.S.sp; const r = G.getRegs(); G.setRegs({ ...r, esp: (r.esp - 12) | 0 }); G.FN[0x136e68](); G.setRegs({ ...G.getRegs(), esp: (G.getRegs().esp) }); };
R.setPC53(true);   // acme runs the x87 at CW 0x37f (extended): no float32 rounding of arithmetic results
let carry = 0; const SCH = {}; (process.env.SCH || '').split(',').forEach(x => { if (x) { const [a, b] = x.split(':'); SCH[+a] = +b; } });
class Done extends Error {}
const CNT = process.env.CNT; const TL = CNT ? JSON.parse(fs.readFileSync(process.env.TL)) : null; let tkbad = 0, tkn = 0;
if (CNT) { (process.env.SLS||'').split(',').forEach((x,i)=>{if(x)G.SLS[i]=+x;}); R.H.isrx=+(process.env.ISRX||0); G.setCD(+process.env.CD0, +(process.env.SL || 714266)); R.H.tkpc = (pc, n) => { tkn = n; if(process.env.STOPT&&n>+process.env.STOPT)throw new Done(); const e = TL.log.find(x => x[0] === +(process.env.T1 || 167) + n - 1); if (!e) return; const r = G.getRegs(); const mine = [r.eax,r.ecx,r.edx,r.ebx,r.ebp,r.esi,r.edi].map(v=>v>>>0); const ok = e[1] === pc && e[4].every((v,i)=>i===0||v===mine[i]) && e[5]===(r.esp>>>0); if (!ok) { tkbad++; if (tkbad < 4 || process.env.ALL) console.log('tick', n, 'pc', pc.toString(16), 'emu', e[1].toString(16), 'regs', mine.map(v=>v.toString(16)).join(' '), 'esp', (r.esp>>>0).toString(16), '| emu', e[4].map(v=>v.toString(16)).join(' '), e[5].toString(16)); } }; }
const ports = makePorts(j.inctr | 0); R.H.inp = ports.inp; R.H.out = ports.out;
R.H.ind = a => { const f = G.FN[a]; if (!f) throw new Error('ind to non-function 0x' + a.toString(16)); f(); };
const ftl = [], ftx = []; R.H.flip = (src, dst, n) => {
  if (R.H.ft && dst === 0xa0000 && n === 64000) { fs.writeFileSync(process.env.FTR, ftl.join('\n')); throw new Done(); }
  if(process.env.DIAG)console.log("flip src",src.toString(16),dst.toString(16),n,"nz",R.m8.subarray(src,src+n).reduce((a,b)=>a+(b?1:0),0));
  R.m8.copyWithin(dst, src, src + n);
  if (dst !== 0xa0000 || n !== 64000) return;
  {   // the first flip after the snapshot (taken at the return of flip K) is frame K+1
    fs.readSync(gfd, gb, 0, 64000, k * 64000);
    if(process.env.DIAG&&k-K<=3){const g=Buffer.alloc(64000);const o=[];for(const kk of [k-1,k,k+1]){fs.readSync(gfd,g,0,64000,kk*64000);let dd=0;for(let i=0;i<64000;i++)if(R.m8[0xa0000+i]!==g[i])dd++;o.push(kk+':'+dd);}console.log('diag',o.join(' '));}
    let d = 0; for (let i = 0; i < 64000; i++) if (R.m8[0xa0000 + i] !== gb[i]) d++;
    if (d === 0) ok++; else { bad++; if (firstBad < 0) firstBad = k; if (bad < 4) console.log('frame', k, 'differs in', d, 'px (tick', ev[k][0], ')'); }
  }
  if (process.env.PROG && k % 100 === 0) console.log("prog", k, Date.now() - t0);
  if (process.env.CTR) console.log('ctr', k, R.rd32(0x15d69c));
  if (process.env.DUMPF && k === +process.env.DUMPF) fs.writeFileSync(process.env.DUMP+k+'.bin', R.m8.subarray(0xa0000,0xa0000+64000));
  if (process.env.DUMP && k-K<=2) fs.writeFileSync(process.env.DUMP+k+'.bin', R.m8.subarray(0xa0000,0xa0000+64000));
  if (process.env.DUMPMEM && k === +process.env.DUMPK) fs.writeFileSync(process.env.DUMPMEM, R.m8.subarray(0, 0x5000000));
  if (k >= K + N) throw new Done();
  let nt = (process.env.NOLAG ? ev[k + 1][0] - ev[k][0] : ev[k][0] - ev[k - 1][0]) + carry; k++; carry = 0; if (SCH[k] !== undefined) { carry = nt - SCH[k]; nt = SCH[k]; }   // ticks the emulator saw between this flip and the next
  if (process.env.FTR && k === +process.env.FTRK + 1) R.H.ft = a => { ftl.push(a); if (ftl.length > 4e6) { console.log("TAIL", ftl.slice(-60).map(x=>x.toString(16)).join(" ")); process.exit(1); } if (a === 0x12bc1c) { const g = G.getRegs(); ftx.push([R.S.sp, g.eax >>> 0, R.rd32(g.esp + 4) >>> 0, R.rd32(g.esp + 8) >>> 0, R.rd32(g.esp + 12) >>> 0]); } };
  if (!CNT) for (let i = 0; i < nt; i++) isr();
};
if(process.env.DIAG)console.log("pre nz",R.m8.subarray(0x16f7a8,0x16f7a8+64000).reduce((a,b)=>a+(b?1:0),0));
const regs = j.regs; G.setRegs({ eax: regs.EAX | 0, ecx: regs.ECX | 0, edx: regs.EDX | 0, ebx: regs.EBX | 0, esp: (regs.ESP + 4) | 0, ebp: regs.EBP | 0, esi: regs.ESI | 0, edi: regs.EDI | 0 });
// resume chain: scene fn (inside f_114f04 at the flip's return address), its caller f_130aa4, ...
for (let i = 0; i < (process.env.T0 ? +process.env.T0 : 0); i++) isr();   // ticks between flip K and K+1
const stackRet = fs.readFileSync; const t0 = Date.now();
try { G.FN[0x114f04](R.rd32(regs.ESP)); G.FN[0x130aa4](R.rd32(G.getRegs().esp - 4)); }
catch (e) { if (!(e instanceof Done)) { console.log('STOP:', e.message.split('\n')[0], 'at frame', k, JSON.stringify(Object.fromEntries(Object.entries(G.getRegs()).map(([a,b])=>[a,(b>>>0).toString(16)])))); console.log((e.stack || '').split('\n').slice(1, 5).join('\n')); } }
console.log('dos opens', [...new Set(dos.log)].join(','));
if (CNT) console.log('ticks', tkn, 'pc mismatches', tkbad);
console.log('bit-exact frames', ok, 'differing', bad, 'first bad', firstBad, 'reached frame', k, 'in', Date.now() - t0, 'ms');
if (process.env.FTR) fs.writeFileSync(process.env.FTR, ftl.join('\n'));
if (process.env.FTR) fs.writeFileSync(process.env.FTR + '.x.json', JSON.stringify(ftx));
