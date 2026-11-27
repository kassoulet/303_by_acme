# snap.py K OUT.npz : run the emulator to the K-th flip (memcpy to 0xA0000, at its final ret 0x11bc00) and dump regs + non-zero 4K pages (flat guest memory, RELOC 0x100000)
import sys,os,struct,json
import tick as T, emucore as E
from unicorn import *
K=int(sys.argv[1]); out=sys.argv[2]; cur=[None]; n=[0]
def entry(uc,a,s,u):
    if E.ireg('EDX')==0xa0000 and E.ireg('EBX')==64000: cur[0]=1
def exit_(uc,a,s,u):
    if not cur[0]: return
    cur[0]=None
    if n[0]==K:
        regs={r:E.ireg(r) for r in 'EAX ECX EDX EBX ESP EBP ESI EDI EIP EFLAGS'.split()}
        regs['tick']=T.TK[0]; pages=[]; blob=bytearray()
        for base,end in ((0,0x10000000),(0x10000000,E.arena_ptr[0])):
            for p in range(base,end,4096):
                b=bytes(E.mu.mem_read(p,4096))
                if any(b): pages.append(p); blob+=b
        json.dump({'regs':regs,'pages':pages,'vec8':E.vectors.get(('pm',8)),'pit':T.pit[0]},open(out+'.json','w'))
        open(out+'.bin','wb').write(blob); print('SNAP',K,regs,len(pages),'maxpage %x arena_end %x'%(max(pages),E.arena_ptr[0]),flush=True); os._exit(0)
    n[0]+=1
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x11bbec,end=0x11bbec)
E.mu.hook_add(UC_HOOK_CODE,exit_,begin=0x11bc00,end=0x11bc00)
T.go(300,log=20)
