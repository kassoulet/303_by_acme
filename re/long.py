import sys,time
import emucore as E
t=time.time(); done=0; step=int(sys.argv[1]); tot=int(sys.argv[2]); eip=E.ENTRY
while done<tot:
    E.run(eip,n=step) if done==0 else E.mu.emu_start(E.ireg('EIP'),0,count=step); done+=step
    v=bytes(E.mu.mem_read(0xa0000,64000)); print('%d M insns, %ds, eip %x, vram nz %d, ints %s, ports %s'%(done//10**6,time.time()-t,E.ireg('EIP'),sum(1 for b in v if b),{k:v for k,v in E.cnt.items() if k[0]!=33 or k[1] not in(44,11)},sorted(hex(k) for k in E.ports)),flush=True)
