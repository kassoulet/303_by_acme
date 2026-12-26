// node re/oracle/waits.mjs : does the original wait for anything between two pictures? Runs the recompile over the capture's schedule and counts
// the reads of the VGA status port 0x3da (retrace polls). A wait for a timer tick or a song position inside a picture would
// never end here (ticks are delivered at the flips only), so a run that reaches the end has none.
import * as O from './oracle.mjs';
let reads = 0, wrapped = false, last = 0;
O.run(O.sched.n, k => {
  if (!wrapped) { wrapped = true; const inp = O.X.H.inp; O.X.H.inp = p => { if ((p & 0xffff) === 0x3da) reads++; return inp(p); }; }
  last = k;
});
console.log('pictures 1 ..', last, 'reads of port 0x3da after picture 1:', reads);
