// node re/oracle/mkpos.mjs [OUT] : song position [0x19b844] (= 2*(order*64+row) - 2) as the demo's timer callback sees it after every tick, frame by frame.
// Output JSON: {pos0: position before the first tick, ticks: [[pos after each tick of frame k]...]}.
import fs from 'fs';
import * as O from './oracle.mjs';
const out = process.argv[2] || process.env.HOME + "/tmp/claude/acme303-agent/pos.json", T = [[]];
O.loadSnapshot(); const pos0 = O.rd32(0x19b844);
O.run(O.sched.n, k => { T[k] = []; }, k => { T[k].push(O.rd32(0x19b844)); });
fs.writeFileSync(out, JSON.stringify({ pos0, ticks: T }));
