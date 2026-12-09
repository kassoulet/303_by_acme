#!/usr/bin/env python3
"""re/oracle/dis.py [-j] ADDR [ADDR..] : compact listing (-j: with the recompile's JS for each instruction, e.g. to see how an x87 op was read) of a recompiled function (address + asm, from the comments of re/rc/js/acme.gen.mjs; big functions are split in chunks f_ADDR_n)."""
import re, sys, os
src = open(os.path.join(os.path.dirname(__file__), '../rc/js/acme.gen.mjs')).read()
JS = '-j' in sys.argv
def body(a):
    out = []
    for m in re.finditer(r'function f_%s(?:_\d+)?\(pc0?\)\{(.*?)default:throw' % a, src, re.S):
        for x in re.finditer(r'case 0x([0-9a-f]+):/\*(.*?)\*/([^\n]*)' if JS else r'case 0x([0-9a-f]+):/\*(.*?)\*/', m.group(1)):
            out.append((int(x.group(1), 16), (('%-40s ' % x.group(2)) + x.group(3) if JS else '') or re.sub(r'(?:[dbwq] )?ds:(0x[0-9a-f]+)', lambda m: '['+m.group(1)+']', x.group(2)).replace('DWORD PTR ', 'd ').replace('BYTE PTR ', 'b ').replace('WORD PTR ', 'w ').replace('QWORD PTR ', 'q ').strip()))
    return sorted(set(out))
for a in [a for a in sys.argv[1:] if a != '-j']:
    out = body(a.lower().replace('0x', ''))
    if not out: print('no function', a)
    for ad, t in out: print('%x %s' % (ad, t))
