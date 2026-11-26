import sys
import emucore as E
from unicorn import *
E.extra_out.append(lambda p,v:print('OUT',hex(p),hex(v),'eip',hex(E.ireg('EIP'))))
E.hooks_int[0x21]=lambda:(E.ireg('EAX')>>8&0xff in(0x25,0x35)) and (print('INT21',hex(E.ireg('EAX')&0xffff),'edx',hex(E.ireg('EDX')),'ds',hex(E.ireg('DS')),'eip',hex(E.ireg('EIP'))) or False)
E.hooks_int[0x31]=lambda:(print('INT31',hex(E.ireg('EAX')&0xffff),'ebx',hex(E.ireg('EBX')),'edx',hex(E.ireg('EDX')),'eip',hex(E.ireg('EIP'))) or False)
E.run(E.ENTRY,n=int(sys.argv[1]))
