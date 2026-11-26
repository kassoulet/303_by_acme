import sys,os
import tick as T, emucore as E
from PIL import Image
out=sys.argv[2]; os.makedirs(out,exist_ok=True); every=float(sys.argv[3]) if len(sys.argv)>3 else 1.0
pal=[0]*768; idx=[0,0]
def pout(p,v):
    if p==0x3c8: idx[0]=v*3
    elif p==0x3c9: pal[idx[0]%768]=(v&63)<<2|(v&63)>>4; idx[0]+=1
E.extra_out.append(pout)
last=[-1]
def cb(vt,ticks):
    k=int(vt/every)
    if k!=last[0]:
        last[0]=k
        v=bytes(E.mu.mem_read(0xa0000,64000)); im=Image.frombytes('P',(320,200),v); im.putpalette(pal); im=im.resize((320,240)); im.save('%s/%04d.png'%(out,k))
T.go(float(sys.argv[1]),log=10,cb=cb)
