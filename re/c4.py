import sys
import tick as T, emucore as E
from unicorn import *
E.hooks_int[0x21]=lambda:(E.ireg('EAX')&0xffff==0x2502 and print('2502 ecx',hex(E.ireg('ECX')),'ebx',hex(E.ireg('EBX')),'eax',hex(E.ireg('EAX'))) and False) 
T.go(0.3)
print(hex(E.u32(0xfb324)),hex(E.u32(0xfb328)))
