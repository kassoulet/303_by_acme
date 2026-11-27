# nativecount.py : instruction count entry->return of every native (recompiled by hand) over 2 slices after tick 200 -> printed table
import sys,struct,collections
import tick as T, emucore as E
from unicorn import *
NAT=[0x13235e,0x132b72,0x132b68,0x132be2,0x132bf7,0x13423a,0x13423c,0x1341d0,0x1341ed,0x132c61,0x134cec,0x11bbec]
st={'on':False,'cnt':0,'stk':[]}; res=collections.defaultdict(set)
def hk(uc,a,s,u):
  try:
    hk2(uc,a,s,u)
  except BaseException as e:
    print('EXC',repr(e),flush=True); raise
def hk2(uc,a,s,u):
    st['cnt']+=1
    stk=st['stk']
    if stk and a==stk[-1][0] and E.ireg('ESP')>=stk[-1][1]:
        r=stk.pop(); res[r[2]].add(st['cnt']-r[3])
    if a in NAT: stk.append((struct.unpack('<I',bytes(uc.mem_read(E.ireg('ESP'),4)))[0],E.ireg('ESP')+4,a,st['cnt']))
def cb(vt,ticks):
    print('cb',ticks,st['cnt'],flush=True)
    if ticks==200: E.mu.hook_add(UC_HOOK_CODE,hk)
    if ticks>=203:
        print('end',dict(res),len(st['stk']),st['cnt'],flush=True)
        for k,v in res.items(): print(hex(k),sorted(v),flush=True)
        import os; os._exit(0)
T.go(300,log=100,cb=cb)
