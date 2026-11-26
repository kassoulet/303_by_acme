# golden capture: every flip (memcpy to 0xa0000) -> frames.bin (64000 B each), palette snapshots, tick, order/row
import sys,os,struct,json
import tick as T, emucore as E
from unicorn import *
out=sys.argv[2]; os.makedirs(out,exist_ok=True)
pal=[0]*768; idx=[0]; pals=[]; ev=[]; cur=[None]
def pout(p,v):
    if p==0x3c8: idx[0]=v*3
    elif p==0x3c9: pal[idx[0]%768]=v&63; idx[0]+=1
E.extra_out.append(pout)
fb=open(out+'/frames.bin','wb'); tk=[0]
def entry(uc,a,s,u):
    if E.ireg('EDX')==0xa0000 and E.ireg('EBX')==64000: cur[0]=1
def exit_(uc,a,s,u):
    if cur[0]:
        cur[0]=None
        fb.write(bytes(E.mu.mem_read(0xa0000,64000)))
        ev.append((T.TK[0],E.u32(0x19b844),bytes(pal).hex() if (not pals or pals[-1]!=bytes(pal)) else '',E.u32(0x19b84c),E.u32(0x19b850)))
        if not pals or pals[-1]!=bytes(pal): pals.append(bytes(pal))
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x11bbec,end=0x11bbec)
E.mu.hook_add(UC_HOOK_CODE,exit_,begin=0x11bbff,end=0x11bbff)
T.go(float(sys.argv[1]),log=20)
json.dump(ev,open(out+'/ev.json','w')); print('FRAMES',len(ev))
