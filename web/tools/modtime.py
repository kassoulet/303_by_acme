"""modtime(order,row)->seconds into music.ptm, via system libopenmpt (ctypes)."""
import ctypes,os
L=ctypes.CDLL('libopenmpt.so.0'); L.openmpt_module_create_from_memory2.restype=ctypes.c_void_p
L.openmpt_module_set_position_order_row.argtypes=[ctypes.c_void_p,ctypes.c_int32,ctypes.c_int32]
L.openmpt_module_get_position_seconds.restype=ctypes.c_double; L.openmpt_module_get_position_seconds.argtypes=[ctypes.c_void_p]
L.openmpt_module_get_duration_seconds.restype=ctypes.c_double; L.openmpt_module_get_duration_seconds.argtypes=[ctypes.c_void_p]
d=open(os.path.join(os.path.dirname(__file__),'..','assets','music.ptm'),'rb').read()
M=L.openmpt_module_create_from_memory2(d,len(d),None,None,None,None,None,None,None)
def modtime(o,r): L.openmpt_module_set_position_order_row(M,o,r); return L.openmpt_module_get_position_seconds(M)
duration=L.openmpt_module_get_duration_seconds(M)
if __name__=='__main__': print(duration,modtime(0,0),modtime(1,0),modtime(10,32))
