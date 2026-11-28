// core.mjs : runs the static recompile of 303.EXE (acme.gen.mjs) from the flip-0 snapshot and hands every frame (320x200 indices + 6-bit VGA palette) to onFrame.
// Same driver as re/rc/run.mjs: the MIDAS timer ISR is injected sched.ticks[k] times right after flip k returns. Used by worker.js (browser) and tools/rctest.mjs (node).
import * as R from './x86rt.mjs';
import * as G from './acme.gen.mjs';
import { makePorts, makeDOS } from './dos.mjs';
class Done extends Error {}
export function runFrames(snap, bin, sched, n, onFrame, files = {}) {   // files = {lowercase name: Uint8Array} of the *.lzw / *.pak the demo opens
  snap.pages.forEach((p, i) => { if (p < R.m8.length) R.m8.set(bin.subarray(i * 4096, i * 4096 + 4096), p); });
  R.setPC53(true);
  const pal = new Uint8Array(768); let pi = 0;
  const ports = makePorts(snap.inctr | 0); R.H.inp = ports.inp; R.H.int = makeDOS(files, snap).int;
  R.H.out = (p, v) => { ports.out(p, v); if (p === 0x3c8) pi = (v & 255) * 3; else if (p === 0x3c9) { pal[pi % 768] = v & 63; pi++; } };
  R.H.ind = a => { const f = G.FN[a]; if (!f) throw new Error('ind to non-function 0x' + a.toString(16)); f(); };
  const isr = () => { const r = G.getRegs(); G.setRegs({ ...r, esp: (r.esp - 12) | 0 }); G.FN[0x136e68](); };
  let k = 1;
  R.H.flip = (src, dst, cnt) => {
    R.m8.copyWithin(dst, src, src + cnt);
    if (dst !== 0xa0000 || cnt !== 64000) return;
    onFrame(k, R.m8.slice(0xa0000, 0xa0000 + 64000), pal.slice());
    if (k >= n - 1) throw new Done();
    for (let i = sched.ticks[k]; i > 0; i--) isr();
    k++;
  };
  const r = snap.regs;
  G.setRegs({ eax: r.EAX | 0, ecx: r.ECX | 0, edx: r.EDX | 0, ebx: r.EBX | 0, esp: (r.ESP + 4) | 0, ebp: r.EBP | 0, esi: r.ESI | 0, edi: r.EDI | 0 });
  for (let i = sched.ticks[0]; i > 0; i--) isr();
  try { G.FN[0x114f04](R.rd32(r.ESP)); G.FN[0x130aa4](R.rd32(G.getRegs().esp - 4)); }
  catch (e) { if (!(e instanceof Done)) throw e; }
}
