# ticklog.py K0 NFLIPS OUT.json : emulator tick log. For each timer slice: (tick#, EIP at slice end, IF, flips so far); phase = instructions executed in the current slice when flip K0 returns
import os,sys,json
import tick as T, emucore as E
from unicorn import *
K0=int(sys.argv[1]); NF=int(sys.argv[2]); ev=json.load(open(os.path.expanduser('~/tmp/claude/c303g/ev.json')))
log=[]; st={'n':0,'cnt':0,'armed':False,'phase':None}; ARM=ev[K0][0]
def hk(uc,a,s,u): st['cnt']+=1
def flipx(uc,a,s,u):
    if E.ireg('EDX')==0xa0000 and E.ireg('EBX')==64000: st['f']=1
def exit_(uc,a,s,u):
    if not st.get('f'): return
    st['f']=0
    if st['n']==K0: st['phase']=st['cnt']
    st['n']+=1
    if st['n']>K0+NF:
        json.dump({'phase':st['phase'],'log':log,'ev':[ev[K0][0]],'cs':st['cs']},open(sys.argv[3],'w')); print('done',st['phase'],len(log)); import os; os._exit(0)
E.mu.hook_add(UC_HOOK_CODE,flipx,begin=0x11bbec,end=0x11bbec)
E.mu.hook_add(UC_HOOK_CODE,exit_,begin=0x11bc00,end=0x11bc00)
def cb(vt,ticks):
    if not st['armed'] and ticks>=ARM: st['armed']=True; st['h']=E.mu.hook_add(UC_HOOK_CODE,hk); E.mu.ctl_flush_tb()
    import struct
    e=E.ireg('EIP')
    if e==0x136e68:
        pe,pc,pf=struct.unpack('<III',bytes(E.mu.mem_read(E.ireg('ESP'),12))); log.append((ticks,pe,(pf>>9)&1,st['n'],[E.ireg(r)&0xffffffff for r in ('EAX','ECX','EDX','EBX','EBP','ESI','EDI')],E.ireg('ESP')+12,pf))
    else: log.append((ticks,e,-1,st['n']))   # slice end with IF clear: no injection
    st.setdefault('cs',[]).append(st['cnt']); st['cnt']=0
T.go(300,log=100,cb=cb)
