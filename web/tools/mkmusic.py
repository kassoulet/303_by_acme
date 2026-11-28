#!/usr/bin/env python3
"""mkmusic.py - writes assets/music.ptm = GARLIC.PAK (unmodified PTM) + the demo's 'vocal' samples.
GARLIC.PAK holds the PTM header/patterns and samples 1-47; samples 48-90 (blp*, hrtbt, beats, t*/c* voice, 8-bit, 22050 Hz c4spd) have
smpofs 0..2430720 pointing into a separate bank: KETCHUP.PAK = MPEG-1 Layer II mono 32 kHz 64 kbit (2110 frames x 1152 = 2430720 samples, exactly the sum of
the sample lengths). The demo unpacks it only when a real sound card is used (-n/nosound skips it, which is why the emulator never opened ketchup.pak).
We decode it with ffmpeg, keep the top 8 bits (PTM type 1 = delta-coded 8-bit PCM, so delta-encode per sample) and append it; smpofs += len(GARLIC.PAK)."""
import struct,subprocess,os,sys
H=os.path.dirname(os.path.abspath(__file__)); R=os.path.join(H,'..','..')
g=bytearray(open(R+'/GARLIC.PAK','rb').read()); n0=len(g)
pcm=subprocess.run(['ffmpeg','-v','error','-f','mp3','-i',R+'/KETCHUP.PAK','-f','s16le','-ac','1','-ar','32000','-'],capture_output=True).stdout
import numpy as np
x=(np.frombuffer(pcm,'<i2').astype(np.int32)>>8).astype(np.int8)
assert len(x)==2430720,len(x)
out=bytearray()
for i in range(47,90):
    o=0x260+i*80; ofs,ln=struct.unpack_from('<II',g,o+18)[0],struct.unpack_from('<I',g,o+22)[0]
    assert g[o]==1 and ofs+ln<=len(x)
    s=x[ofs:ofs+ln].astype(np.int16); out+=((s-np.concatenate(([0],s[:-1])))&0xff).astype(np.uint8).tobytes()
    struct.pack_into('<I',g,o+18,n0+ofs)
open(os.path.join(H,'..','assets','music.ptm'),'wb').write(bytes(g)+bytes(out)); print('music.ptm',n0+len(out))
