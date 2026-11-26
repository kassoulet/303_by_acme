import tick as T,emucore as E
from unicorn import *
n=[0]
def hk(uc,acc,addr,size,val,u):
    n[0]+=1
    if n[0]<=12: print('W51300 eip',hex(E.ireg('EIP')),'val',hex(val&0xffffffff),flush=True)
E.mu.hook_add(UC_HOOK_MEM_WRITE,hk,begin=0xa1300,end=0xa1303)
T.go(120,log=1000)
print('DONE',n[0])
