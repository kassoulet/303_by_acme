import sys,tick as T,emucore as E
T.go(float(sys.argv[1]),log=1000)
print({r:hex(E.ireg(r)) for r in('EIP','ESP','EBP','EAX','EBX','ECX','EDX','ESI','EDI','DS','ES','SS','EFLAGS')})
