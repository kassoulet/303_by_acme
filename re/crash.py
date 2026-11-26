import collections,sys
import tick as T, emucore as E
from unicorn import *
ring=collections.deque(maxlen=60)
E.mu.hook_add(UC_HOOK_CODE,lambda uc,a,s,u:ring.append(a),begin=0,end=0x1000000)
inj=[]
orig=T.inject
def inj2(h): inj.append((len(ring) and ring[-1],E.ireg('ESP'))); orig(h)
T.inject=inj2
E.hooks_int[0x0d]=lambda:(print('GP fault ring',[hex(x) for x in ring][-40:],'injections',len(inj),inj[-2:],'esp',hex(E.ireg('ESP')),'ds',hex(E.ireg('DS')),'es',hex(E.ireg('ES')),'ss',hex(E.ireg('SS')),'cs',hex(E.ireg('CS'))),sys.exit())
T.go(1)
