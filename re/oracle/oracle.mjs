// re/oracle/oracle.mjs : the bit-exact static recompile (re/rc/js/acme.gen.mjs) as an *oracle* for the readable port.
// Runs frames 1..N from the flip-0 snapshot exactly like the former web player (web/recompile/core.mjs, removed at the cut-over) did, but every recompiled function can be hooked:
//   O.hook(addr, fn)  fn() replaces the call; inside, O.orig(addr) runs the original body (with its ret), O.ret() pops the return
//   address when the original is not run. Arguments/results: O.regs() / O.setRegs({...}). Memory: O.m8 (flat guest memory).
// Used to diff ported routines stage by stage (substitute a port and check the frames stay exact) and to dump intermediate state.
import fs from 'fs';
const HERE = new URL('./', import.meta.url).pathname, RC = new URL('../rc/js/', import.meta.url).pathname, GAME = new URL('../../', import.meta.url).pathname;
const gen = RC + 'acme.gen.mjs', hooked = RC + 'acme.hook.gen.mjs';
if (!fs.existsSync(hooked) || fs.statSync(hooked).mtimeMs < fs.statSync(gen).mtimeMs) {
  let s = fs.readFileSync(gen, 'utf8');
  s = s.replace(/export function f_([0-9a-f]+)\(pc0\)\{/g, (m, h) => `${m}if(!pc0&&HK[0x${h}]&&!IN[0x${h}]){IN[0x${h}]=1;try{HK[0x${h}]();}finally{IN[0x${h}]=0;}return;}`);
  s += '\nexport const HK={},IN={};export function ret(){esp=(esp+4)|0;}\n';
  fs.writeFileSync(hooked, s);
}
const R = await import(RC + 'x86rt.mjs'), G = await import(hooked), { makeDOS, makePorts } = await import(RC + 'dos.mjs');
class Done extends Error {}
export const m8 = R.m8, rd32 = R.rd32, rd16 = R.rd16, rdf32 = R.rdf32, rdf64 = R.rdf64, X = R;
export const regs = () => G.getRegs(), setRegs = o => G.setRegs({ ...G.getRegs(), ...o });
export const hook = (a, fn) => { G.HK[a] = fn; }, unhook = a => { delete G.HK[a]; }, orig = a => G.FN[a](), ret = () => G.ret();
export const snap = JSON.parse(fs.readFileSync(HERE + 'snap.json')), sched = JSON.parse(fs.readFileSync(HERE + 'sched.json'));
export const files = {}; for (const n of ['alex.lzw', 'harl.lzw', 'paranoid.lzw', 'vs.lzw', 'mustard.pak']) files[n] = fs.readFileSync(GAME + n.toUpperCase());
export const loadSnapshot = () => { const bin = fs.readFileSync(HERE + 'snap.bin'); R.m8.fill(0); snap.pages.forEach((p, i) => R.m8.set(bin.subarray(i * 4096, i * 4096 + 4096), p)); };
// run(n, onFrame(k, frame Uint8Array(64000) view, pal Uint8Array(768) 6-bit), onTick(k)) ; frames 1..n-1 (frame 0 = snapshot). onFrame may return true to stop.
export function run(n, onFrame, onTick) {
  loadSnapshot(); R.setPC53(true);
  const pal = new Uint8Array(768); let pi = 0;
  const ports = makePorts(snap.inctr | 0); R.H.inp = ports.inp; R.H.int = makeDOS(files, snap).int;
  R.H.out = (p, v) => { ports.out(p, v); if (p === 0x3c8) pi = (v & 255) * 3; else if (p === 0x3c9) { pal[pi % 768] = v & 63; pi++; } };
  R.H.ind = a => { const f = G.FN[a]; if (!f) throw new Error('ind to non-function 0x' + a.toString(16)); f(); };
  const isr = () => { const r = G.getRegs(); G.setRegs({ ...r, esp: (r.esp - 12) | 0 }); G.FN[0x136e68](); };
  let k = 1;
  R.H.flip = (src, dst, cnt) => {
    R.m8.copyWithin(dst, src, src + cnt);
    if (dst !== 0xa0000 || cnt !== 64000) return;
    if (onFrame(k, R.m8.subarray(0xa0000, 0xa0000 + 64000), pal) || k >= n - 1) throw new Done();
    for (let i = sched.ticks[k]; i > 0; i--) { isr(); if (onTick) onTick(k); }
    k++;
  };
  const r = snap.regs;
  G.setRegs({ eax: r.EAX | 0, ecx: r.ECX | 0, edx: r.EDX | 0, ebx: r.EBX | 0, esp: (r.ESP + 4) | 0, ebp: r.EBP | 0, esi: r.ESI | 0, edi: r.EDI | 0 });
  for (let i = sched.ticks[0]; i > 0; i--) { isr(); if (onTick) onTick(0); }
  try { G.FN[0x114f04](R.rd32(r.ESP)); G.FN[0x130aa4](R.rd32(G.getRegs().esp - 4)); }
  catch (e) { if (!(e instanceof Done)) throw e; }
  return k;
}
// golden frames (re/gold2.py output) and the recompile's palettes (re/oracle/mkpals.mjs)
const GOLD = process.env.GOLD || process.env.HOME + '/tmp/claude/acme303-agent/gold';
let gfd = null; const gbuf = Buffer.alloc(64000);
export const golden = k => { if (gfd === null) gfd = fs.openSync(GOLD + '/frames.bin', 'r'); fs.readSync(gfd, gbuf, 0, 64000, k * 64000); return gbuf; };
let pals = null; export const goldenPal = k => { if (!pals) pals = fs.readFileSync(process.env.PALS || process.env.HOME + '/tmp/claude/acme303-agent/pals.bin'); return pals.subarray(k * 768, k * 768 + 768); };
export const diff = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return d; };
