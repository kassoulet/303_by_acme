import collections,sys
import tick as T, emucore as E
from unicorn import *
ring=collections.deque(maxlen=30); st={'hit':0}
E.mu.hook_add(UC_HOOK_CODE,lambda uc,a,s,u:ring.append((a,E.ireg('ESP'))),begin=0x10000,end=0x46d00)
def first(uc,a,s,u):
    if st['hit']: return
    st['hit']=1; print('LEAVE',hex(a),[(hex(x),hex(e)) for x,e in ring][-14:],{x:hex(E.ireg(x)) for x in('EAX','EBX','ECX','EDX','ESI','EDI','EBP')}, 'stk',[hex(E.u32(E.ireg('ESP')+4*i)) for i in range(6)]); sys.exit()
E.mu.hook_add(UC_HOOK_CODE,first,begin=0x80000,end=0x300000)
T.go(1)
