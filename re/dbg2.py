import sys,collections,tick as T,emucore as E
from unicorn import *
ring=collections.deque(maxlen=25); on=[0]
def cb(vt,t):
    if vt>104 and not on[0]:
        on[0]=1; E.mu.hook_add(UC_HOOK_CODE,lambda uc,a,s,u:ring.append((hex(a),s)),begin=0,end=0x60000)
T.go(120,log=1000,cb=cb)
print('RING',list(ring)); print(bytes(E.mu.mem_read(0x147a0,40)).hex(' '))
