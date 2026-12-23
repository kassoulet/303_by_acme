// node re/oracle/mkpals.mjs [OUT] : run the recompile over the whole demo, write the VGA palette (768 B, 6-bit) of every frame k (k*768) and check the frames against the golden.
import fs from 'fs';
import * as O from './oracle.mjs';
const out = process.argv[2] || process.env.HOME + '/tmp/claude/acme303-agent/pals.bin', N = O.sched.n, P = new Uint8Array(N * 768); let ok = 0, bad = 0;
O.run(N, (k, fr, pal) => { P.set(pal, k * 768); if (O.diff(fr, O.golden(k))) bad++; else ok++; if (k % 500 === 0) console.log(k); });
fs.writeFileSync(out, P); console.log('frames exact', ok, 'differing', bad);
