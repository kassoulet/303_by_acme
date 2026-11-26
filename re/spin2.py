import sys,collections
import emucore as E
from unicorn import *
skip=int(sys.argv[1]); win=int(sys.argv[2])
E.mu.emu_start(E.ENTRY,0,count=skip) if False else E.run(E.ENTRY,n=skip)
c=collections.Counter()
E.mu.hook_add(UC_HOOK_CODE,lambda uc,a,s,u:c.update([a>>6]),begin=0x10000,end=0x50000)
E.mu.emu_start(E.ireg('EIP'),0,count=win)
print([(hex(k<<6),v) for k,v in c.most_common(14)]); print(E.tr[-5:])
