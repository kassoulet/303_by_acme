#!/usr/bin/env python3
"""re/oracle/peek.py TYPE ADDR [COUNT] : values from the flip-0 snapshot (re/oracle/snap.*). TYPE: f (float32), d (float64), i (int32), u8, s (string)."""
import struct, json, sys, os
H = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(H + '/snap.json')); b = open(H + '/snap.bin', 'rb').read(); pg = {p: i for i, p in enumerate(d['pages'])}
def rd(a, n): return bytes((b[pg[(x & ~4095)] * 4096 + (x & 4095)] if (x & ~4095) in pg else 0) for x in range(a, a + n))
t, a = sys.argv[1], int(sys.argv[2], 16); n = int(sys.argv[3]) if len(sys.argv) > 3 else 1
if t == 's': print(rd(a, 64).split(b'\0')[0]); sys.exit()
sz, fmt = {'f': (4, '<f'), 'd': (8, '<d'), 'i': (4, '<i'), 'u8': (1, '<B')}[t]
for i in range(n): print(hex(a + i * sz), struct.unpack(fmt, rd(a + i * sz, sz))[0])
