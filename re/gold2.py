# gold2.py OUTDIR [NFRAMES] : "flip-locked tick" golden. Until the first flip the timer ISR is injected every IPS/70 instructions (as tick.py);
import faulthandler; faulthandler.dump_traceback_later(1500,exit=True)
# after that the ISR is injected only right after each outermost flip returns (0x11bc00), d[k] times (d = re/ticks.json, from the older mid-frame golden),
# each run to completion. This schedule is reproducible by the static recompile (no instruction counting). A flip made from inside an ISR callback is
# recorded as a frame too but is followed by no injection (the recompile does the same). Writes frames.bin, ev.json, snapshot k0.{json,bin} at flip 0.
import sys,os,struct,json,re
import tick as T, emucore as E
from unicorn import *
from unicorn.x86_const import *
out=sys.argv[1]; NF=int(sys.argv[2]) if len(sys.argv)>2 else 10**9
os.makedirs(out,exist_ok=True)
d=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'ticks.json')))   # ticks per frame of the old mid-frame golden
VERB=os.environ.get('VERB'); cur_nested=[0]
pal=[0]*768; idx=[0]; ev=[]; cur=[0]; stop=[0]; nested=[]; NC=[0]
def pout(p,v):
    if p==0x3c8: idx[0]=v*3
    elif p==0x3c9: pal[idx[0]%768]=v&63; idx[0]+=1
E.extra_out.append(pout)
fb=open(out+'/frames.bin','wb'); lastpal=[None]
def DSLIM():
    b=bytes(E.mu.mem_read(E.GDT+0x10,8)); return (((b[6]&15)<<16|b[0]|b[1]<<8)+1<<12)-1
def snap():
    regs={r:E.ireg(r) for r in 'EAX ECX EDX EBX ESP EBP ESI EDI EIP EFLAGS'.split()}
    regs['tick']=T.TK[0]; pages=[]; blob=bytearray()
    for base,end in ((0,0x10000000),(0x10000000,E.arena_ptr[0])):
        for p in range(base,end,4096):
            b=bytes(E.mu.mem_read(p,4096))
            if any(b): pages.append(p); blob+=b
    json.dump({'regs':regs,'pages':pages,'vec8':E.vectors.get(('pm',8)),'pit':T.pit[0],'inctr':E._inctr[0],'dosfiles':{str(k):[len(v[0]),v[1]] for k,v in E.files.items()},'nextfd':E.nextfd[0],'dslim':DSLIM()},open(out+'/k0.json','w')); open(out+'/k0.bin','wb').write(blob)
def entry(uc,a,s,u):
    if E.ireg('EDX')==0xa0000 and E.ireg('EBX')==64000:
        cur[0]=1
FTRK=int(os.environ.get('FTRK','-1')); FTL=[]; FTX=[]; FTH=[None]
if FTRK>=0:
    FNS=set(int(x,16) for x in re.findall(r'0x([0-9a-f]+):f_',open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'rc/js/acme.gen.mjs')).read().split('export const FN=')[1]))
    def fth(uc,a,sz,u):
        if a in FNS: FTL.append(a)
        if a==0x12bc1c: sp=E.ireg('ESP'); FTX.append((E.ireg('EAX'),E.u32(sp+4),E.u32(sp+8),E.u32(sp+12)))
def record(in_isr=False):
    if FTRK>=0:
        if len(ev)==FTRK+1:
            open(out+'/ft.txt','w').write('\n'.join(map(str,FTL))); json.dump(FTX,open(out+'/ftx.json','w')); os._exit(0)
        if len(ev)==FTRK: FTH[0]=E.mu.hook_add(UC_HOOK_CODE,fth,begin=0x110000,end=0x147000); E.mu.ctl_flush_tb()
    cur[0]=0; stop[0]=1
    if in_isr: nested.append(len(ev)); cur_nested[0]=1
    fb.write(bytes(E.mu.mem_read(0xa0000,64000)))
    if os.environ.get('MEMK') and len(ev)==int(os.environ['MEMK']): open(out+'/mem.bin','wb').write(bytes(E.mu.mem_read(0,0x5000000)))
    p=bytes(pal); ev.append((T.TK[0],E.u32(0x19b844),p.hex() if p!=lastpal[0] else '',E.u32(0x19b84c),E.u32(0x19b850),E.u32(0x15d69c),int(in_isr))); lastpal[0]=p
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x11bbec,end=0x11bbec)
SKIP=[0]
def stophook(uc,a,sz,u):                   # Unicorn's `until` is skipped when a cached TB at the address was built without it (iret targets): stop with a permanent hook instead
    if SKIP[0]: SKIP[0]=0
    else: uc.emu_stop()
E.mu.hook_add(UC_HOOK_CODE,stophook,begin=0x11bc00,end=0x11bc00)
def step1(): SKIP[0]=1; E.mu.emu_start(0x11bc00,0,count=1)   # execute the ret at 0x11bc00
def isr_run(h):
    T.inject(h); esp0=E.ireg('ESP')+12
    while True:
        for _ in range(8):
            E.mu.emu_start(E.ireg('EIP'),0,count=5*10**6)
            if E.ireg('EIP')==0x11bc00: break
        if E.ireg('EIP')!=0x11bc00: print('ISRHANG',hex(E.ireg('EIP')),hex(E.ireg('ESP')),hex(esp0),len(ev),T.TK[0],[hex(x) for x in struct.unpack('<12I',bytes(E.mu.mem_read(E.ireg('ESP'),48)))],flush=True); os._exit(3)
        done=E.ireg('ESP')==esp0                # the ISR's iretd came back to the interrupted flip
        if cur[0]:
            record(True)                         # a flip made inside the ISR callback = a frame
            if VERB: print('nested flip',len(ev)-1,'esp',hex(E.ireg('ESP')),hex(esp0),'tk',T.TK[0],flush=True)
        if done: cur_nested[0]=0; break
        step1()
        if cur_nested[0]:                         # a nested flip: owe it the ticks of its frame, delivered inside the ISR (IF is set there)
            cur_nested[0]=0
            for i in range(d[len(ev)-1] if len(ev)-1<len(d) else 0): isr_run(h)
    T.TK[0]+=1
# phase 1: as tick.go until the first flip
first=True
while True:
    hz=1193182/T.pit[0]; step=int(T.IPS/hz)
    E.mu.emu_start(E.ENTRY if first else E.ireg('EIP'),0,count=step); first=False
    if E.ireg('EIP')==0x11bc00:
        if cur[0]: record(); break
        step1()
    T.TK[0]+=1
    h=E.vectors.get(('pm',8))
    if h and E.ireg('EFLAGS')&0x200: T.inject(h)
snap(); print('snap at flip 0, tick',T.TK[0],flush=True)
while len(ev)<NF and len(ev)-1<len(d):
    assert E.ireg('EIP')==0x11bc00
    # ticks owed after this flip: d of the last outermost frame
    k=len(ev)-1
    for i in range(d[k]): isr_run(E.vectors.get(('pm',8)))
    step1(); stop[0]=0
    while not stop[0]:
        E.mu.emu_start(E.ireg('EIP'),0)
        if E.ireg('EIP')==0x11bc00:
            if cur[0]: record()
            else:
                step1(); NC[0]+=1
                if NC[0]%20000==0: print('noncur',NC[0],hex(E.ireg('EDX')),hex(E.ireg('EBX')),hex(E.ireg('EAX')),len(ev),T.TK[0],flush=True)
    if len(ev)%200==0: print('flip',len(ev),'tick',T.TK[0],flush=True)
json.dump({'ev':ev,'nested':nested},open(out+'/ev.json','w')); print('FRAMES',len(ev),'nested',nested[:20])
