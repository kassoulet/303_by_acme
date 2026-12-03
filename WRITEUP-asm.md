# 303 (Acme, 1997) - asm snippets worth reading

All addresses are linear addresses in the loaded image as the port uses it: `303.EXE`'s LE code object linked at 0x10000 and
data object at 0x50000, both shifted by +0x100000 (`re/emucore.py` `RELOC`, see the README), so code lives at 0x110000-0x147000 and data
from 0x150000. Listings are cut from `re/rc/code.dis` (`objdump -D -M intel --adjust-vma=0x110000` of the code object after fixups);
constants and table contents were read from the snapshot `web/recompile/snap.bin` or from a memory dump of the recompile at the frame
named. Watcom register convention for the C side: arguments in EAX, EDX, EBX, ECX, then the stack.

The program is Watcom C (the scenes, the 3D engine, the loaders) plus a block of **hand-written assembly** at 0x11b648-0x122bd0: every
function there starts at an odd address and with `pusha`, which Watcom never emits. That block is where the pixels are made, and it is
what this document is about. The demo draws in 8-bit colour into a 320x200 buffer and copies it to the VGA with `rep movsd` (0x11bbec).

How to read the claims: listings, addresses and table contents are checked against the binary. Which scene uses a routine comes from a
function-entry trace of the recompiled program over all 5207 frames (each generated function reports its entry; the frame ranges in the
[effects write-up](WRITEUP-effects.md) come from it). Purposes inferred from the picture rather than from code are marked *(from the
picture)*.

---

## 1. A home-made video codec: 4x4 transform blocks, ordered dither into a 16x16 palette (0x11b648, 0x11b819)

303 plays digitised video: the breakdancer (HARLEQUIN in the NFO; the file is presumably `HARL.LZW`) at 1:14-1:24, an office scene at 3:34-3:42, faces
elsewhere. The NFO's list of casualties includes "1 video capture card" and "1 mpeg compressor". The decoder is two asm routines, fed by
the streaming LZW decoder of section 9.

**Planes.** 0x11b819 builds one 320x192 frame from three planes: a **160x96 luminance plane** (`esi`, 160 bytes per row) and two
**80x48 colour planes** (`ebp` and `ebp+0xf00`; 0xf00 = 80 x 48). So luminance is at half resolution and colour at quarter resolution
in each direction, the same layout as the 4:2:0 YUV of MPEG and JPEG.

**Block transform.** 0x11b648 decodes a plane from 16-byte records, one per 4x4 block:

```
11b674: mov  al,[esi]             ; first byte: DC, coded as a difference
11b676: add  al,[0x1978b8]        ;   + previous block's DC
11b67c: mov  [0x1978b8],al
11b681: mov  bl,al
11b683: mov  al,[ebx]             ; ebx = [0x1978c4]: 256-byte dequantisation tables, one per 0x100
11b685: mov  [ebp+0x0],al         ; coefficient (0,0)
11b688: mov  bl,[esi+0x1]
11b68b: mov  al,[ebx+0x100]       ; table 1
11b691: mov  [ebp+0x1],al         ; coefficient (0,1)
11b694: mov  bl,[esi+0x2]
11b697: mov  al,[ebx+0x100]       ; table 1
11b69d: mov  [ebp+0x4],al         ; coefficient (1,0)
       ... bytes 3..15 -> offsets 8,5,2, 3,6,9,12, 13,10,7, 11,14, 15 with tables 2,2,2, 3,3,3,3, 4,4,4, 5,5, 6
```

The output offsets 0, 1, 4, 8, 5, 2, 3, 6, 9, 12, 13, 10, 7, 11, 14, 15 are the **zigzag scan** of a 4x4 block, and the table used for
each byte depends only on its anti-diagonal (row + column = 0..6): a frequency-dependent dequantisation, as in JPEG. The DC is
predicted from the previous block. Then a separable 2D transform, rows first:

```
11b749: xor  bh,bh                ; bh = output index n
11b74b: xor  eax,eax
11b74d: mov  bl,[ebp+0x0]         ; coefficient k=0 of this row
11b750: mov  al,[ebx]             ; T[0][n][c]          ebx = [0x1978c8] + n*256 + c
11b752: mov  ah,[ebx+0x1000]
11b758: mov  bl,[ebp+0x1]
11b75b: add  al,[ebx+0x400]       ; + T[1][n][c]
11b761: adc  ah,[ebx+0x1400]
11b767: mov  bl,[ebp+0x2]
11b76a: add  al,[ebx+0x800]       ; + T[2][n][c]
11b770: adc  ah,[ebx+0x1800]
11b776: mov  bl,[ebp+0x3]
11b779: add  al,[ebx+0xc00]       ; + T[3][n][c]
11b77f: adc  ah,[ebx+0x1c00]
11b785: mov  [edi],al
11b787: inc  edi
11b788: inc  bh                   ; next output: the table row moves with bh
11b78a: cmp  bh,0x4
11b78d: jne  0x11b74d
```

then the same on columns (0x11b7a7), whose sum goes through a final 256-byte table at 0x1978d0 before being stored in the plane. There is
**no multiplication**: each "coefficient x basis value" is one byte load from a table indexed by the coefficient byte, with the output
index `n` selecting the table row through `bh`, the second byte of the address register, so moving to the next output is `inc bh`.
A 4-point inverse transform is four loads and three adds; the whole 4x4 block is 32 of those sums. The `ah` sums with `adc` against a
second set of tables at +0x1000 are computed and never stored: apparently left over from a 16-bit version of the loop.

The tables say what the transform is. Dumped from the recompile's memory at frame 1650 (`[0x1978c8]` = 0x49f0000), the values for a
coefficient byte of 16 are, for k = 0..3 and outputs n = 0..3:

| k | T[k][n][16], n = 0..3 | 10.8 x cos((2n+1)k&pi;/8) (k = 0: x 0.707) |
|---|---|---|
| 0 | 8, 8, 8, 8 | 7.6, 7.6, 7.6, 7.6 |
| 1 | 10, 4, -4, -10 | 10.0, 4.1, -4.1, -10.0 |
| 2 | 8, -8, -8, 8 | 7.6, -7.6, -7.6, 7.6 |
| 3 | 4, -10, 10, -4 | 4.1, -10.0, 10.0, -4.1 |

So it is a **4-point inverse DCT**, rounded to integers and precomputed for every signed coefficient byte. The dequantisation tables
(`[0x1978c4]` = 0x49f2000) are linear with steps of about 3.4, 6.4, 9.4 ... 21.4 for anti-diagonals 0 to 6 (table 0: 1 -> 3, 2 -> 6,
3 -> 10; table 6: 1 -> 21, -6 -> -128). The final table at 0x1978d0 maps the signed 8-bit sum s to `clip(128 + 4s, 0, 255)`: level shift
and scale. All the arithmetic is signed bytes wrapping in `al`, with the range kept small by the quantiser. Each video frame is decoded by
0x112af4 as: LZW-decode the 160x96 luminance records (40x24 blocks), 0x11b648 into a plane; the same for the two 80x48 colour planes (the
DC predictor is reset to 0 before each plane); then 0x11b819 to the screen buffer, two lines down (`+0x280`). A second path (0x112c74)
decodes only the luminance and reuses the colour planes.

**Upscale with ordered dither.** 0x11b819 turns each luminance byte into a 2x2 group of pixels and each colour sample into a 4x4 block:

```
11b826: mov  al,[ebp+0x0]         ; colour plane A
11b829: shr  al,0x2
11b82c: mov  ebx,[eax*4+0x1979d0] ; 4 palette bases for row 0 of the block
11b833: shr  ebx,0x2
11b836: mov  al,[ebp+0xf00]       ; colour plane B
11b83c: shr  al,0x2
11b83f: or   ebx,[eax*4+0x1979d0]
11b846: mov  al,[esi+0x1]         ; luminance, right pixel pair
11b849: mov  ah,al
11b84b: add  al,0x2               ; + dither threshold 2
11b84d: jb   0x11ba07             ;   overflow -> al = 0x0f (out of line)
11b853: shr  al,0x4               ; 16 levels
11b856: add  al,bl                ; + palette base
11b858: add  ah,0xa               ; same luminance, threshold 10
11b85b: jb   0x11ba0e
11b861: shr  ah,0x4
11b864: add  ah,bh
11b866: rol  eax,0x10
11b869: rol  ebx,0x10
11b86c: mov  al,[esi]             ; left pair: thresholds 0 and 8
       ...
11b88b: mov  [edi],eax            ; 4 pixels of row 0
```

The four output rows use thresholds `0 8 2 10 / 12 4 14 6 / 3 11 1 9 / 15 7 13 5`: the **4x4 Bayer matrix**. Adding the threshold before
`shr 4` turns an 8-bit luminance into 16 levels with ordered dithering, at the cost of one `add` and one `shr` per pixel. The palette
during these scenes is 16 colour groups of 16 shades (checked on the palette of frame 1650: entry 16g+s is shade s of group g), so
"group base + 4-bit level" is a palette index. The base comes from 4 tables of 64 dwords (0x1979d0, 0x197ad0, 0x197bd0, 0x197cd0, one per
output row), indexed by the two 6-bit colour samples. Their bytes are 0x00, 0x40, 0x80 or 0xc0, and between two levels a dword alternates
them (`40004000` on rows 0 and 2, `00400040` on rows 1 and 3): the colour is **also ordered-dithered**, 2x2, between 4 levels per axis.
`shr ebx,2` turns plane A's levels into 0x00-0x30 and the `or` adds plane B's 0x00-0xc0, so the palette group is A + 4B: 4 x 4 colour
groups, 16 shades each. The rare overflow of `add al,2` is
handled out of line (0x11ba07: `mov al,0x0f; jmp back`), so the common path has no taken branch.

![video frame and zoom](figures/video.png)

*Frame 1650 and an 8x zoom: the Bayer pattern of the luminance and the 4x4 colour blocks are visible.*

## 2. Two texture coordinates in one register (0x11d0dd, 0x11cddc, 0x11d256)

The opening (0:02-0:43) and several later scenes draw a full-screen texture through a **41x26 grid of (u, v) coordinates**, interpolated
bilinearly over 8x8-pixel blocks ("grid expander", as in many demos of the time). The grid (12 bytes per point, rows of 41 x 12 = 0x1ec
bytes, at 0x198648) is computed in C with the FPU (0x1135dc: per point, a direction stepped across the screen by the columns of a rotation matrix is
normalised with one `sqrt`, and two scaled components become u and v; the exact projection was not worked out). The block filler is the clever part. Per block it computes the left-edge step and its change per line (`sar 3` = /8, `sar 6` =
/64), then fills 8 lines of 8 pixels with this inner loop:

```
11d1b3: push edx
11d1b4: push ebx
11d1b5: mov  bh,dh                ; u integer -> row of the 256x256 texture (bh)
11d1b7: add  edx,ebp              ; step both coordinates at once
11d1b9: mov  al,[ebx]             ; texel
11d1bb: mov  bh,dh
11d1bd: adc  bl,cl                ; v integer += step + carry out of the v fraction
11d1bf: add  edx,ebp
11d1c1: mov  ah,[ebx]
       ... 8 pixels, two dword stores
```

`edx` holds **u as 8.8 fixed point in its low 16 bits and the fraction of v in its top 8 bits**; `ebp` holds both steps in the same
layout, and `cl` the integer part of the v step. One `add edx,ebp` advances u (whose integer part is then read straight from `dh`) and the
fraction of v, whose carry falls out of the top of the register into the `adc bl,cl` that advances the integer part of v. And `bl`, `bh`
are the low bytes of the texel address, so the texture coordinates wrap at 256 for free (bits 16-23 of `edx` are a spacer
that absorbs u's carries before they could reach v) and the address needs no computation: the
texture is 64 KB-aligned and `ebx` *is* the coordinate pair. Two coordinates, three instructions per pixel, plus the load.

The same frame is computed with variants: 0x11cddc carries a third interpolated value (light) in `ch` and looks the texel up through the
64 KB shading table of section 3 (`mov cl,[ebx]; mov al,[ecx]`, `ecx` = table base + light*256 + texel), and 0x11d256 adds the texel to
the pixel already there with saturation (`add al,[ebx]; jae; mov al,0xff`).

![grid expander](figures/grid.png)

*Frame 600 of the opening and a 5x crop with the 8x8 blocks of the grid drawn over it. Inside a block the mapping is bilinear; in this
scene the blending of successive frames (section 3) hides most block edges.*

## 3. Four pixels per register through 64 KB tables (0x11c9da, 0x11c3f4, 0x11c445, 0x11c490)

With a palette, "mix pixel a with pixel b" or "darken pixel a by level l" cannot be computed, only looked up. 303 builds two 256x256 tables:

* `[0x15b67c]` (built by 0x110570): row l, column c = the palette entry closest to colour c scaled by l/32 (rows 0-31, fade to black)
  or moved toward white (rows 32-63). The nearest-colour search (0x110474) is a brute-force loop over the 256 entries with a table of squares.
* `[0x15b678]` (built by 0x110714): row a, column b = the palette entry closest to a weighted mix of colours a and b (a translucency table).

Both are 64 KB-aligned, so the index is formed by writing the two bytes into `bl` and `bh`. The routines handle four pixels per dword:

```
11c9ea: mov  bl,[esi+0x2]         ; 0x11c9da: blend buffer esi with buffer edi, in place
11c9ed: mov  bh,[edi+0x2]
11c9f0: mov  al,[ebx]             ; table[edi pixel][esi pixel]
11c9f2: mov  bl,[esi+0x3]
11c9f5: mov  bh,[edi+0x3]
11c9f8: mov  ah,[ebx]
11c9fa: shl  eax,0x10
11c9fd: mov  bl,[esi]
       ... pixels 0 and 1 into ax
11ca0b: mov  [esi],eax
```

The opening's motion trails are this: each frame, the newly texture-mapped picture is blended into the previous one through the mix
table (0x1152a1), and the result is both displayed and kept for the next frame.

The overlays use a nicer variant, where the level comes from a second picture (a text, a mask) and must be scaled to a table row first.
0x11c3f4 does that for four pixels with one rotate:

```
11c404: mov  edx,[esi]            ; 4 overlay pixels
11c406: and  edx,0xf8f8f8f8       ; keep the top 5 bits of each byte
11c40c: rol  edx,0xd              ; = ror 3 for the bytes 2,3 now in dl,dh
11c40f: add  edx,0x20202020       ; + 32 on all four lanes: rows 32..63 (toward white)
11c415: mov  eax,[edi]
11c417: rol  eax,0x10             ; destination bytes 2,3 in al,ah
11c41a: mov  bh,dl
11c41c: mov  bl,al
11c41e: mov  al,[ebx]
11c420: mov  bh,dh
11c422: mov  bl,ah
11c424: mov  ah,[ebx]
11c426: rol  eax,0x10
11c429: rol  edx,0x10             ; now 13+16 = 29 = ror 3: bytes 0,1 in dl,dh
       ...
```

Masking the low 3 bits of every byte first means the bits that a 32-bit rotate moves across byte borders are zeros, so one rotate shifts
four bytes right by 3 at once. Rotating by 13 rather than right by 3 leaves bytes 2 and 3 in `dl`/`dh`, matching the destination after
its own `rol eax,16`; the second `rol 16` of both registers then exposes bytes 0 and 1. The `+0x20202020` cannot carry between lanes
because each lane is at most 31. 0x11c445 is the 6-bit version (`and 0xfcfcfcfc; rol 14`, rows 0-63) and 0x11c490 / 0x11c503 double
the level and clamp it with a compare per byte.

## 4. A box blur whose cost does not depend on its width (0x11c91d, 0x11c9d4)

Several scenes call it (from the trace: the opening, the photo scenes at 1:07 and 2:38, and the icon scene from 3:42, where a moving
band of the picture is blurred *(from the picture)*). 0x11c91d
first builds a division table (`[ebp+i] = min(i*step, 0xffffff) >> 16`, i.e. `i * gain / width`, saturated), then keeps a running sum
of the window in `bx`:

```
11c963: xor  ebx,ebx
11c965: add  bl,[esi]             ; initial window sum, 16 bits in bh:bl
11c967: inc  esi
11c968: adc  bh,0x0
11c96b: dec  ecx
11c96c: jne  0x11c965
        ...
11c974: mov  al,[ebp+ebx*1+0x0]   ; output = table[sum]: the division is a lookup
11c978: add  bl,[edx+esi*1]       ; + pixel entering the window (edx = width)
11c97b: adc  bh,ch                ; ch = 0 here
11c97d: sub  bl,[esi]             ; - pixel leaving it
11c97f: sbb  bh,ch
11c981: mov  ah,[ebp+ebx*1+0x0]
        ... 4 pixels per dword store
11c9c4: add  edi,0x140            ; next destination row
```

Per pixel: one table load, one add and one subtract with carry, whatever the width. `ch` is zero because the setup loop just counted
`ecx` down to 0, so `adc bh,ch` is an "add carry" without spending a register, and the 16-bit sum is directly the table index.

The `add edi,0x140` is **patched at run time**: the four-byte routine at 0x11c9d4 is `mov [0x11c9c6],eax; ret`, which writes its argument
over the immediate of that instruction (0x11c9c4 + 2), setting the destination stride. Self-modifying code was free on a 486 for code
not yet in the prefetch queue. All three call sites (0x115152, 0x115984, 0x12a9b8) pass 320, the value already in the binary, which is
the only reason a static recompile that bakes the immediate in can be exact here.

## 5. Antialiased glow lines: three pixels per `add` (0x11bf7e, 0x11bfb7)

The wireframe and string-art scenes (0:43-0:56, 1:24-1:34, 2:31-2:38) draw thousands of lines per frame (6301 calls of the line
clipper 0x12acf0 per frame at 1:30) into a buffer of *counts*, not colours; the palette turns counts into light. The x-major line:

```
11bfb8: mov  esi,0x100
11bfbd: mov  ebp,0x10201
        ...
11bfce: shl  eax,0x10             ; slope dy/dx as a 0.16 fraction in the top half
11bfd1: xor  ebx,ebx
11bfd3: add  [edi-0x142],esi      ; row above:   +1 at x-1
11bfd9: add  [edi-0x2],ebp        ; this row:    +1, +2, +1 at x-2, x-1, x
11bfdc: add  [edi+0x13e],esi      ; row below:   +1 at x-1
11bfe2: inc  edi
11bfe3: add  ebx,eax              ; fraction accumulates in the top 16 bits
11bfe5: jae  0x11bfed             ; no carry: same row
11bfe7: add  edi,0x140            ; carry: one row down
11bfed: dec  ecx
11bfee: jne  0x11bfd3
```

Each step stamps a small cross-shaped brush (1 / 1 2 1 / 1) with **three unaligned dword adds** (the branch for negative slopes,
0x11bff2, stamps a slightly taller one with four): `0x10201` adds 1, 2, 1 to three
consecutive bytes, `0x100` adds 1 to the middle one. The fraction lives in the top half of `ebx` so the carry out of bit 31 *is* the
"step y" decision, with no compare. There is no saturation: the clipper (0x12acf0) keeps lines 3 pixels away from the borders so the
brush never leaves the buffer, and the palette ramps cover the counts that occur. The y-major routine 0x11bf7e stamps the same brush
with the roles swapped; 0x11bdff fills spans with `add [edi],0x10201` the same way.

![glow lines](figures/glow.png)

*Frame 2850 and an 8x zoom: every line is a soft 3-pixel-wide stroke, and crossings add up.*

## 6. Film grain with one branch for two saturations (0x11c789)

The photo scenes (vic, statix at 1:07 and 2:38) get animated grain:

```
11c790: call 0x134974             ; rand()
11c795: and  eax,0x3fff
11c79a: mov  si,ax                ; random start inside a 64 KB-aligned noise table: only the low 16 bits of esi change
11c79d: mov  ecx,0xfa0            ; 4000 dwords = a quarter of the screen
11c7a2: mov  edx,[esi]            ; 4 signed noise bytes
11c7a4: mov  eax,[edi]            ; 4 pixels, 0..127
11c7a6: add  al,dl
11c7a8: js   0x11c7d3             ; result outside 0..127 -> fix up out of line
11c7aa: add  ah,dh
11c7ac: js   0x11c7dd
       ... rol, bytes 2 and 3, store
11c7d3: jl   0x11c7d9             ; SF != OF: real underflow -> 0
11c7d5: mov  al,0x7f              ; otherwise overflow past 127 -> 127
11c7d7: jmp  0x11c7aa
11c7d9: xor  al,al
11c7db: jmp  0x11c7aa
```

The routine works on pixel values 0-127 (it saturates at 0x7f): in these scenes it runs on the blurred photo buffer (0x15fda8, call at
0x115a9e) and the finished frames also use entries above 127 (the object and text drawn over the photo). A signed byte add of signed noise then leaves
the result with bit 7 clear whenever it is in range: one `js` (not taken) is the whole fast path. When it is taken, the overflow flag tells the two cases apart: `jl` (SF != OF)
means the true sum went below 0, otherwise it went above 127. `mov si,ax` picks a random window of the noise table by replacing only the
low half of the pointer; the routine does this four times per frame, one quarter of the screen each.

![grain](figures/grain.png)

## 7. Affine texture spans: one load and one add per pixel (0x11ee85, span setup at 0x11f5c1)

The textured triangles of the 3D objects (the spiked blob, the copper bowl) use affine mapping, where du/dx and dv/dx are constant over
the triangle. 0x11ee85 exploits that: before the spans, it precomputes for each horizontal offset the **address increment** that moves to
the next texel, fractions and carries included, into a table at 0x156278:

```
11f5c1: mov  edi,0x156278
        ...                       ; al, ah = integer steps of u, v; dl, dh = their fractions
11f5e1: mov  [edi],eax            ; increment for this pixel: integer part
11f5e3: add  bl,dl                ; accumulate the u fraction
11f5e5: adc  byte [edi],0x0       ;   carry -> one more texel in u
        ...                       ; same for v in the second byte (with sign fix-ups)
11f5f9: add  edi,0x4
11f5fc: inc  ecx
11f5fd: jne  0x11f5e1
```

The span loop is then reduced to a load and an add, two pixels per word store after aligning `edi`:

```
11f66d: mov  al,[ebx]             ; texel
11f66f: add  ebx,[esi]            ; next texel address: precomputed step
11f671: mov  ah,[ebx]
11f673: add  ebx,[esi+0x4]
11f676: mov  [edi],ax
```

Every span of the triangle uses the same table because the fractional pattern of an affine mapping is identical on each line, *if* each
span starts on a whole texel. That is the approximation: the span start takes only the integer texel (`movzx ebx,byte [edx*4+0x157719]`,
`mov bh,[edx*4+0x15771b]`), the sub-texel fraction at the left edge is dropped.

## 8. `rep stosw`, then `adc ecx,ecx` (0x11ff20)

A span fill of 0x11f88b, for an even or odd length:

```
11ff20: shr  ecx,1                ; words to store; CF = odd length
11ff22: rep stos word [edi],ax
11ff25: adc  ecx,ecx              ; ecx is 0 after rep: becomes CF
11ff27: rep stos byte [edi],al    ; 0 or 1 byte
```

`rep stos` does not touch the flags, so the carry from `shr` survives the word loop and becomes the count of the trailing byte.

## 9. LZW that stops anywhere and resumes, and a one-bit loop counter (0x11ba78, 0x11bb5e)

Pictures and video are LZW-compressed (the `.LZW` files; the table loaders 0x1106a8 and 0x110824 also accept LZW data). The decoder 0x11ba78 can
be asked for exactly N output bytes: it keeps its whole state in memory (input pointer at 0x19753c, bit buffer at 0x197540, the pending
part of the current string at 0x197544) and returns in the middle of a string when the count is reached. The video scenes call it every
frame for the next frame's data, so decompression is spread over the playback (from the trace: 1120 code reads per frame at 1:17).
Codes are 9 bits at start; 0x100 ends the stream, 0x101 widens the codes by one bit, 0x102 resets the dictionary (8-byte entries
`{char, prefix}` at `[0x18ec44]`).

The code reader reads one bit per iteration, MSB first:

```
11bb5e: mov  bl,cl
11bb60: mov  cl,[0x197528]        ; code width
11bb66: xor  eax,eax
11bb68: mov  ebp,0x80000000
11bb6d: rol  ebp,cl               ; ebp = 1 << (width-1)
11bb6f: mov  cl,bl
11bb71: cmp  dh,0x80              ; dh = input bit mask
11bb74: jne  0x11bb79
11bb76: mov  dl,[esi]             ; mask back at the top: next input byte
11bb78: inc  esi
11bb79: test dh,dl
11bb7b: je   0x11bb7f
11bb7d: or   eax,ebp              ; set the output bit
11bb7f: ror  dh,1                 ; next input bit
11bb81: shr  ebp,1                ; next output bit; zero when done
11bb83: jne  0x11bb71
```

`ebp` is both the output bit to set and the loop counter: `shr ebp,1` sets ZF after the last bit. `rol` of 0x80000000 by the width
produces `1 << (width-1)` without a subtraction. Slow by design (one iteration per bit), but small.

## 10. Rejecting a triangle by adding outcodes (0x11e223, 0x11ee85, 0x11f88b, 0x1221cc)

Each triangle filler starts with the same test, for y and then for x:

```
11e23c: xor  cl,cl
11e23e: cmp  dword [esi+0x4],0x0  ; vertex 0: y < 0 -> -1, y >= 200 -> +1
11e242: jge  0x11e248
11e244: dec  cl
11e246: jmp  0x11e253
11e248: cmp  dword [esi+0x4],0xc8
11e24f: jl   0x11e253
11e251: inc  cl
        ... vertices 1 and 2
11e27d: cmp  cl,0x3               ; all three below
11e280: je   0x122bd0             ;   -> nothing to draw
11e286: cmp  cl,0xfd              ; all three above (-3)
11e289: je   0x122bd0
```

Instead of the usual outcode bitmasks and an AND, each vertex contributes -1, 0 or +1 and the sum is compared with +-3: only "all three
on the same side" gives +-3. The x test uses 0x1400000 (320 in 16.16 fixed point). 0x1221cc is the same filler for a 128-line buffer
(textures drawn off-screen).

## 11. The timer callback: C code at interrupt time (0x11bc01)

MIDAS calls the demo's callback 0x11bc01 from its 70 Hz timer interrupt:

```
11bc01: pusha
11bc02: pushf
        ... push ds/es/fs/gs, cld, reload ds (0x134cec)
11bc0f: fstenv [0x155d21]
11bc16: fsave  [0x155da1]         ; the FPU is free for the callbacks
11bc1d: inc    byte [0x155bdc]    ; re-entrancy counter
11bc23: cmp    byte [0x155bdc],0x1
11bc2a: jne    0x11bc6e           ; already inside: do nothing
11bc32: inc    dword [0x15d69c]   ; tick counters
11bc38: inc    dword [0x158120]
11bc3e: call   0x1133b0           ; song position -> order*64+row at 0x19b844
11bc43: call   0x110124           ; palette fade step
11bc48: mov    esi,0x18ec04       ; up to 8 registered callbacks
11bc4d: mov    ecx,0x8
11bc52: mov    ebx,[esi]
11bc54: or     ebx,ebx
11bc56: je     0x11bc5c
11bc58: pusha
11bc59: call   ebx
11bc5b: popa
        ...
11bc62: mov    ebx,[0x15d698]     ; plus the current scene's own tick callback
11bc68: or     ebx,ebx
11bc6a: je     0x11bc6e
11bc6c: call   ebx
11bc6e: dec    byte [0x155bdc]
11bc74: frstor [0x155da1]
```

Saving the whole FPU state (108 bytes) lets the scenes' tick callbacks animate in floating point inside the interrupt (the opening's
callback 0x11448c does `fld/fadd/fstp` on its parameters), and the byte counter makes a nested tick a no-op instead of a crash. The
design has a consequence for anyone reproducing the demo: animation state changes at tick time, i.e. at an arbitrary instruction of the
frame being drawn. That is why the port's reference capture delivers the ticks at frame boundaries (README, "flip-locked golden").

## What made the port hard, seen from the asm

* **Self-modifying code** (section 4): harmless here only because the patched value never changes.
* **The interrupt-time callbacks** (section 11) change scene state in the middle of a frame; reproducing a real PC's interleaving would
  need instruction-exact interrupt timing. The port fixes the schedule instead.
* **Out-of-line saturation paths** (sections 1 and 6) and jumps into the middle of loops made the linear disassembly desynchronise in
  places; `re/rc/mk_fix.py` re-disassembles from every call target.
* Everything else, the packed registers, carries between sub-registers, `adc`/`sbb` with partial registers, unaligned dword adds, is
  ordinary integer x86 and translates mechanically.
