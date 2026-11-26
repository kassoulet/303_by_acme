import sys,collections
import emucore as E
from unicorn import *
c=collections.Counter()
E.mu.hook_add(UC_HOOK_CODE,lambda uc,a,s,u:c.update([a>>4]),begin=0x10000,end=0x50000)
E.run(E.ENTRY,n=int(sys.argv[1]))
print([(hex(k<<4),v) for k,v in c.most_common(25)]); print(E.tr[-6:]); print(dict(E.cnt))
