// node re/oracle/bounds.mjs : the scene boundaries of the script. Logs every "between scenes" block (0x110bac(0) = free every
// buffer, called by the script before each scene) with the frame number it falls after, and the first init call that follows
// (a call with eax = 0x17). Output: lines "frame K: free-all, next init 0xADDR".
import * as O from './oracle.mjs';
let k = 0, pending = null; const out = [];
const inits = new Set([0x12b110, 0x12d458, 0x129d1c, 0x12bdb4, 0x12a34c, 0x1182e4, 0x12c5c0, 0x12d038]);
O.hook(0x110bac, () => { if (O.regs().eax === 0) { pending = { k, init: [] }; out.push(pending); } O.orig(0x110bac); });
const watch = a => O.hook(a, () => { if (pending && O.regs().eax === 0x17 && pending.init.length < 3) pending.init.push(a.toString(16)); O.orig(a); });
for (const a of inits) watch(a);
O.run(O.sched.n, kk => { k = kk; if (kk % 1000 === 0) console.error(kk); });
for (const p of out) console.log('after frame', p.k, 'free-all; first inits', p.init.join(' '));
