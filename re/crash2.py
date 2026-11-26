import collections,sys
import tick as T, emucore as E
from unicorn import *
ring=collections.deque(maxlen=400)
E.mu.hook_add(UC_HOOK_CODE,lambda uc,a,s,u:ring.append((a,E.ireg('ESP'))),begin=0,end=0x1000000)
def rep():
    r=list(ring); k=0
    for i,(a,e) in enumerate(r):
        if a>=0x46c85+0x10000: k=i;break
    print('LEAVE', [(hex(a),hex(e)) for a,e in r[max(0,k-14):k+2]],'regs',{x:hex(E.ireg(x)) for x in('EAX','EBX','ECX','EDX','ESI','EDI','EBP')}); sys.exit()
E.hooks_int[0x0d]=rep
T.go(1)
