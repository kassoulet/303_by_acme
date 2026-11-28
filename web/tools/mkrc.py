#!/usr/bin/env python3
"""mkrc.py GOLDEN_DIR : writes web/recompile/{mt,sched,snap}.* for the live recompile from a gold2.py run (ev.json {ev,nested}, k0.json/bin, ../../re/ticks.json).
mt.json = module time of each flip (same order/row + sub-row tick rule as pack.py), sched.json = ticks injected after each flip."""
import sys,json,shutil,os
import numpy as np
from modtime import modtime
D=sys.argv[1]; R=os.path.join(os.path.dirname(__file__),'..','recompile')
ev=json.load(open(D+'/ev.json')); ev=ev.get('ev',ev); n=len(ev)
mt=[];start=None;rd=0
for tk,_,_,o,r,*_ in ev:
    if (o,r)!=start:
        start=(o,r);t0=tk;base=modtime(o,r);nxt=modtime(o,r+1)
        if nxt<=base: nxt=modtime(o+1,0)
        rd=max(nxt-base,0.01)
    mt.append(base+min((tk-t0)/70,rd))
mt=np.maximum.accumulate(np.array(mt))
json.dump([round(float(x),4) for x in mt],open(R+'/mt.json','w'))
json.dump({'n':n,'ticks':json.load(open(os.path.join(os.path.dirname(__file__),'..','..','re','ticks.json')))},open(R+'/sched.json','w'),separators=(',',':'))
shutil.copy(D+'/k0.json',R+'/snap.json'); shutil.copy(D+'/k0.bin',R+'/snap.bin')
print('frames',n,'module t %.2f..%.2f'%(mt[0],mt[-1]))
