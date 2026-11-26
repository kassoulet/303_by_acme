#!/usr/bin/env python3
"""pack.py FRAMES_DIR [crf] - emulator golden capture (frames.bin 64000 B/flip, ev.json [tick70,pos,palhex|'',order,row]) -> assets/video.webm.
Each flip gets its MIDAS module time (order,row -> libopenmpt seconds, + sub-row ticks); the video is resampled to 25 fps on the MODULE timeline,
so video.currentTime == music position and seek is just setting both."""
import sys,json,subprocess,os
import numpy as np
from modtime import modtime,duration
D=sys.argv[1]; CRF=sys.argv[2] if len(sys.argv)>2 else '38'; FPS=25
A=os.path.join(os.path.dirname(__file__),'..','assets')
ev=json.load(open(D+'/ev.json')); n=len(ev)
fr=np.fromfile(D+'/frames.bin',dtype=np.uint8).reshape(n,64000)
pal=[];cur=bytes(768)
for e in ev:
    if e[2]: cur=bytes.fromhex(e[2])
    pal.append((np.frombuffer(cur,dtype=np.uint8).reshape(256,3).astype(np.uint16)*255//63).astype(np.uint8))
mt=[];start=None;rd=0
for i,(tk,_,_,o,r) in enumerate(ev):
    if (o,r)!=start:
        start=(o,r);t0=tk;base=modtime(o,r);nxt=modtime(o,r+1)
        if nxt<=base: nxt=modtime(o+1,0)
        rd=max(nxt-base,0.01)
    mt.append(base+min((tk-t0)/70,rd))
mt=np.array(mt); print('non-monotonic steps',int((np.diff(mt)<-1e-6).sum())); mt=np.maximum.accumulate(mt)
k=np.arange(n); tk=np.array([e[0] for e in ev])/70
c=np.polyfit(tk,mt,1); print('frames',n,'module t %.2f..%.2f'%(mt[0],mt[-1]),'fit mt=%.5f*t%+.3f'%tuple(c),'max resid %.3fs'%np.abs(np.polyval(c,tk)-mt).max())
ts=np.arange(0,duration,1/FPS); src=np.clip(np.searchsorted(mt,ts,side='right')-1,0,n-1)
p=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s','320x200','-r',str(FPS),'-i','-',
  '-c:v','libvpx-vp9','-crf',CRF,'-b:v','0','-g','50','-pix_fmt','yuv420p','-an',A+'/video.webm'],stdin=subprocess.PIPE)
for i in src: p.stdin.write(pal[i][fr[i]].tobytes())
p.stdin.close(); p.wait(); print('video',os.path.getsize(A+'/video.webm')//1024,'KiB')
json.dump({'first':float(mt[0]),'n':n},open(A+'/index.json','w'))
