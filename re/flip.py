import tick as T,emucore as E,collections
from unicorn import *
c=collections.Counter()
def hk(uc,acc,addr,size,val,u): c[E.ireg('EIP')]+=1
E.mu.hook_add(UC_HOOK_MEM_WRITE,hk,begin=0xa0000,end=0xaf9ff)
T.go(30,log=100)
for e,n in c.most_common(10): print(hex(e),n)
