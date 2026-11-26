import sys,tick as T,emucore as E
from unicorn import *
n=[0]
def hk(uc,acc,addr,size,val,u):
    n[0]+=1
    if n[0]==1: import struct; print('RET',[hex(struct.unpack('<I',bytes(E.mu.mem_read(E.ireg('ESP')+4*i,4)))[0]) for i in range(8,14)],'EDX',hex(E.ireg('EDX')),'EBP',hex(E.ireg('EBP')),'EBX',hex(E.ireg('EBX')));print('W code',hex(addr),'eip',hex(E.ireg('EIP')),'esi',hex(E.ireg('ESI')),'edi',hex(E.ireg('EDI')),'ecx',hex(E.ireg('ECX')),'esp',hex(E.ireg('ESP')),flush=True)
E.mu.hook_add(UC_HOOK_MEM_WRITE,hk,begin=0x14700,end=0x14800)
T.go(120,log=1000)
print('DONE',n[0])
