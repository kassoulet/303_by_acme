import sys,os,struct,time
import emucore as E
n=int(sys.argv[1]) if len(sys.argv)>1 else 50000000
t=time.time(); E.run(E.ENTRY,n=n); print('eip',hex(E.ireg('EIP')),'time',time.time()-t)
pal=[0]*768
vram=bytes(E.mu.mem_read(0xa0000,64000)); print('nonzero vram',sum(1 for b in vram if b))
try:
    from PIL import Image
    p=[(E.ports.get(0x3c9,0))]
    Image.frombytes('L',(320,200),vram).save(os.path.expanduser('~/tmp/claude/probe_vram.png'))
except Exception as e: print(e)
print({hex(k):v for k,v in E.ports.items()})
