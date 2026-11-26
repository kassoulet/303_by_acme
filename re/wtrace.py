import sys
import emucore as E
from unicorn import *
A=int(sys.argv[2],16); seen=[]
def hk(uc,acc,addr,size,val,u):
    seen.append((hex(E.ireg('EIP')),val))
    if len(seen)<=int(sys.argv[3]): print('W',hex(addr),'eip',hex(E.ireg('EIP')),'val',hex(val&0xffffffff),flush=True)
E.mu.hook_add(UC_HOOK_MEM_WRITE,hk,begin=A,end=A+3)
E.run(E.ENTRY,n=int(sys.argv[1]))
print(len(seen),'writes')
