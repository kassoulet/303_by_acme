import tick as T,emucore as E
from unicorn import *
n=[0]
def hk(uc,addr,size,u):
    n[0]+=1
    if n[0]<=6 or n[0]%200==0: print('BLIT',n[0],'eax',hex(E.ireg('EAX')),'ebx',hex(E.ireg('EBX')),'edx',hex(E.ireg('EDX')),flush=True)
    if E.ireg('EBX')<0x100000 and n[0]>3: print('BAD',n[0],hex(E.ireg('EBX')),hex(E.ireg('EDX')),flush=True)
E.mu.hook_add(UC_HOOK_CODE,hk,begin=0x1c3c4,end=0x1c3c4)
T.go(120,log=1000)
print('DONE',n[0])
