# gold2.py OUTDIR [NFRAMES] : "flip-locked tick" golden. Until the first flip the timer ISR is injected every IPS/70 instructions (as tick.py);
import faulthandler; faulthandler.dump_traceback_later(400,exit=True)
# after that the ISR is injected only right after each outermost flip returns (0x11bc00), d[k] times (d from the older mid-frame golden /tmp/c303g/ev.json),
# each run to completion. This schedule is reproducible by the static recompile (no instruction counting). A flip made from inside an ISR callback is
# recorded as a frame too but is followed by no injection (the recompile does the same). Writes frames.bin, ev.json, snapshot k0.{json,bin} at flip 0.
import sys,os,struct,json
import tick as T, emucore as E
from unicorn import *
out=sys.argv[1]; NF=int(sys.argv[2]) if len(sys.argv)>2 else 10**9
os.makedirs(out,exist_ok=True)
old=json.load(open('/tmp/c303g/ev.json')); d=[old[k+1][0]-old[k][0] for k in range(len(old)-1)]
pal=[0]*768; idx=[0]; ev=[]; cur=[0]; stop=[0]; nested=[]; NC=[0]
def pout(p,v):
    if p==0x3c8: idx[0]=v*3
    elif p==0x3c9: pal[idx[0]%768]=v&63; idx[0]+=1
E.extra_out.append(pout)
fb=open(out+'/frames.bin','wb'); lastpal=[None]
def snap():
    regs={r:E.ireg(r) for r in 'EAX ECX EDX EBX ESP EBP ESI EDI EIP EFLAGS'.split()}
    regs['tick']=T.TK[0]; pages=[]; blob=bytearray()
    for base,end in ((0,0x10000000),(0x10000000,E.arena_ptr[0])):
        for p in range(base,end,4096):
            b=bytes(E.mu.mem_read(p,4096))
            if any(b): pages.append(p); blob+=b
    json.dump({'regs':regs,'pages':pages,'vec8':E.vectors.get(('pm',8)),'pit':T.pit[0],'inctr':E._inctr[0]},open(out+'/k0.json','w')); open(out+'/k0.bin','wb').write(blob)
def entry(uc,a,s,u):
    if E.ireg('EDX')==0xa0000 and E.ireg('EBX')==64000: cur[0]=1
def record(in_isr=False):
    cur[0]=0; stop[0]=1
    if in_isr: nested.append(len(ev))
    fb.write(bytes(E.mu.mem_read(0xa0000,64000)))
    p=bytes(pal); ev.append((T.TK[0],E.u32(0x19b844),p.hex() if p!=lastpal[0] else '',E.u32(0x19b84c),E.u32(0x19b850),E.u32(0x15d69c),int(in_isr))); lastpal[0]=p
E.mu.hook_add(UC_HOOK_CODE,entry,begin=0x11bbec,end=0x11bbec)
def step1(): E.mu.emu_start(0x11bc00,0,count=1)   # execute the ret at 0x11bc00
DBG=[0,None]
def dbg(uc,a,sz,u):
    DBG[0]+=1
    if DBG[0]>3000000:
        print('SPIN',hex(a),hex(E.ireg('ESP')),hex(E.ireg('EAX')),hex(E.ireg('ECX')),hex(E.ireg('ESI')),hex(E.ireg('EDI')),len(ev),T.TK[0],flush=True)
        print(' stack code addrs',[hex(x) for x in struct.unpack('<256I',bytes(E.mu.mem_read(E.ireg('ESP'),1024))) if 0x110000<=x<0x140000][:30],flush=True)
        os._exit(4)
def isr_run(h):
    if len(ev)>=900 and DBG[1] is None: DBG[1]=E.mu.hook_add(UC_HOOK_CODE,dbg); E.mu.ctl_flush_tb()
    DBG[0]=0
    T.inject(h); esp0=E.ireg('ESP')+12
    while True:
        for _ in range(40):
            E.mu.emu_start(E.ireg('EIP'),0x11bc00,count=5*10**6)
            if E.ireg('EIP')==0x11bc00: break
        if E.ireg('EIP')!=0x11bc00: print('ISRHANG',hex(E.ireg('EIP')),hex(E.ireg('ESP')),hex(esp0),len(ev),T.TK[0],[hex(x) for x in struct.unpack('<12I',bytes(E.mu.mem_read(E.ireg('ESP'),48)))],flush=True); os._exit(3)
        assert E.ireg('EIP')==0x11bc00,hex(E.ireg('EIP'))
        if E.ireg('ESP')==esp0: break          # the ISR's iretd came back to the interrupted flip
        if cur[0]: record(True)                # nested flip inside an ISR callback
        step1()
    T.TK[0]+=1
# phase 1: as tick.go until the first flip
first=True
while True:
    hz=1193182/T.pit[0]; step=int(T.IPS/hz)
    E.mu.emu_start(E.ENTRY if first else E.ireg('EIP'),0x11bc00,count=step); first=False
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
        E.mu.emu_start(E.ireg('EIP'),0x11bc00)
        if E.ireg('EIP')==0x11bc00:
            if cur[0]: record()
            else:
                step1(); NC[0]+=1
                if NC[0]%20000==0: print('noncur',NC[0],hex(E.ireg('EDX')),hex(E.ireg('EBX')),hex(E.ireg('EAX')),len(ev),T.TK[0],flush=True)
    if len(ev)%200==0: print('flip',len(ev),'tick',T.TK[0],flush=True)
json.dump({'ev':ev,'nested':nested},open(out+'/ev.json','w')); print('FRAMES',len(ev),'nested',nested[:20])
