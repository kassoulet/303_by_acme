# 303 (Acme, 1997) - the demo, its scenes and how they are drawn

*303* is a four-minute DOS demo by **Acme** "and people", released at the x97 demo competition on 6 April 1997 (from `303.NFO`). The demo's own
credits read "statix code" (frame 1550) and "vic music" (frame 3050); the NFO adds "that was vic's voice you heard. Is this the first
original song-demo? :)", design and graphics by AAP, and Harlequin as "the breakdancer in the demo". A string in the executable names the code base `MUSTARD - demo by Alex statix Evans
(c) Copyright 1997`, and the data files are named after condiments: `GARLIC.PAK` (the music), `KETCHUP.PAK` (the vocals), `MUSTARD.PAK`
(pictures and tables).

This document is about *what the demo draws and how*. The asm-level details are in [WRITEUP-asm.md](WRITEUP-asm.md); how exact the port
is, in the README. Addresses are linear addresses in the loaded image (code at 0x110000, data at 0x150000, see the asm write-up). Facts
read from the code are given with their address; descriptions that come only from looking at the frames are marked *(from the picture)*.

## 0. At a glance

![one frame per scene](figures/parts.png)

*Figure: one frame of each scene, rendered by the port (bit-exact against the emulated original). Times are music time.*

## 1. Display, timing, script

* **Mode 13h, 320x200, 256 colours.** Every scene draws into a 64 000-byte buffer in memory and the frame is copied to 0xA0000 with
  `rep movsd` (0x11bbec). The palette is written through the DAC ports by 0x11019c, which also applies a global brightness (palette
  fades to black or white are a level moving toward a target once per timer tick, 0x110124). The pixels are not square: the port shows
  the 320x200 picture at 4:3, as a VGA monitor did.
* **The clock is the music.** MIDAS reprograms the PC timer to 70 Hz. At each tick the demo's callback (0x11bc01, asm write-up section
  11) reads the song position into `order*64 + row` at 0x19b844, advances tick counters, steps the palette fade and calls the current
  scene's own tick function. Scenes run their frame loops until that position reaches a given value, and the main function 0x130aa4 is
  a straight list of scene calls separated by waits on positions (`cmp [0x19b844],0x60`, `0x480`, `0x540`, `0x680`, `0x740`, ...). A
  slow PC draws fewer frames but stays on the music.
* **The vocals.** `KETCHUP.PAK` holds 43 samples (beeps, beats, vic's voice) as MPEG-1 Layer II, which "Vocal extensions by statix" to
  MIDAS decode at start-up ("Unpacking vocals: [%3d%%]"; option `-p n` sets how many seconds are allowed, the rest being unpacked during
  the demo). The routine called several times per frame in every scene loop (0x11259c) is probably that incremental unpacker: its first
  test is a flag (0x152930) that makes it return at once with `-n`, the no-sound option the port's capture used.
* **Load time.** Before the first frame the demo decompresses its pictures, loads the module, builds its colour tables (section 3.1)
  and, per its own messages, "generating noise... smoothing noise. tracing contours... done. %d points, %d triangles". The port starts
  after all that, from a memory snapshot.

## 2. The scenes

Frame numbers here and in the asm write-up are those of the emulator capture (5208 frames at 13 to 34 a second); the player shows 70
pictures a second and numbers them differently. Frame ranges come from a function-entry trace of the recompiled program (which routines each frame calls); times are the music position
of the frames (`re/oracle/mt.json`). "Calls/frame" are averages over the scene.

| # | time | frames | on screen *(from the picture)* | main routines (calls/frame) |
|---|---|---|---|---|
| 1 | 0:02 - 0:29 | 1 - 496 | swirling tunnel of light trails; "statix", "vic", "acme" | grid expander 0x11cddc / 0x11d0dd, mix table 0x11c9da, overlay 0x11c445 |
| 1b | 0:29 - 0:43 | 497 - 978 | same tunnel, a blurred band with a rolling "0 3 0 303" counter | 0x113c80, 0x11c74e, box blur 0x11c91d |
| 2 | 0:43 - 0:56 | 979 - 1303 | colour stripes and circles (its setup 0x12d458 opens `wipeout.raw`), string art, the tunnel in a framed inset | glow lines 0x12acf0 (644), spans 0x11bdff, inset 0x11c0d6 + 0x11c117 |
| 3 | 0:56 - 1:07 | 1304 - 1450 | black and white zebra contours, "IT MINGS" | textured triangles 0x11ee85 (1794) |
| 4 | 1:07 - 1:14 | 1451 - 1591 | sepia photo, a spiked metal blob, "statix code" | 0x11ee85 (1781), blur 0x11c91d, grain 0x11c789 |
| 5 | 1:14 - 1:24 | 1592 - 1748 | the breakdancer video, lyrics ("on your joints", "screw the") | video 0x11b648 + 0x11b819, LZW 0x11ba78 |
| 6 | 1:24 - 1:34 | 1749 - 1879 | grey line web on white, flying words ("success", "valhalla", ...) | glow lines 0x12acf0 (6301) through a chase camera 0x127444, words through the saturating grid expander 0x11d256 |
| 7 | 1:34 - 1:45 | 1880 - 2011 | pink rings around a star, "noise" | 0x1221cc (1780), shaded grid 0x11cddc, scaled sprites 0x11c5e3 |
| 8 | 1:45 - 1:50 | 2012 - 2129 | kaleidoscope of colour fans | glow lines (491), table remap 0x11bf0f |
| 9 | 1:50 - 2:11 | 2130 - 2424 | a chrome mask over the fans, then a hexagon-tiled tunnel | 3D engine 0x122be0..0x12902c, triangles 0x11e223 (1142) |
| 10 | 2:11 - 2:31 | 2425 - 2821 | gold spheres in the hexagon tunnel | 3D engine (0x1236c4: 966), 0x11ee85, 0x11f88b |
| 11 | 2:31 - 2:38 | 2822 - 2932 | spiral of glowing lines, floating squares | glow lines (3429), 0x11f88b (1798) |
| 12 | 2:38 - 2:45 | 2933 - 3077 | photo of vic, a copper bowl, "vic music" | as scene 4 |
| 13 | 2:45 - 2:51 | 3078 - 3203 | spiral again, with the bowl | 0x11ee85, glow lines |
| 14 | 2:51 - 3:02 | 3204 - 3311 | a plasma ball in the hexagon tunnel | 3D engine, 0x11c302 |
| 15 | 3:02 - 3:13 | 3312 - 3548 | a flare in the tunnel | 0x11c1bf, 0x11c302 |
| 16 | 3:13 - 3:21 | 3549 - 3720 | a face close-up with a framed inset | LZW + 0x11b648, inset 0x11c0d6 + 0x11c117 |
| 17 | 3:21 - 3:28 | 3722 - 3845 | the face mapped on a spinning quad in the tunnel | 0x11e223 (1280), 3D engine |
| 18 | 3:28 - 3:34 | 3846 - 3977 | the tunnel fading through grey | 0x11e223 (1761) |
| 19 | 3:34 - 3:42 | 3978 - 4283 | office video, "BY YOU" | video 0x11b819, LZW |
| 20 | 3:42 - 4:05 | 4284 - 5207 | a wall of icons with a blurred band, then a photo of a Roland TB-303, vignetted | 0x11c01e, 0x12a6d8, blur 0x11c91d |

The title is the Roland TB-303 bass synthesizer, which closes the demo (scene 20). From frame ~5046 (4:04) the song position the demo
reads runs past the end of the module (README).

## 3. Techniques

### 3.1 Colour arithmetic by table

In 8-bit colour, "half of this pixel plus half of that one" has no formula, so 303 precomputes two 64 KB tables at start-up (or loads
them, LZW-packed): a shading table (row = level 0-63, column = colour; rows 0-31 fade toward black, 32-63 toward white, built by
0x110570) and a mixing table (row a, column b = the palette colour closest to a weighted mix of colours a and b, built by 0x110714).
Both entries are found by a brute-force nearest-colour search over the palette (0x110474). Every overlay, fade, glow and transparency
effect then becomes one load per pixel with the two bytes as the address: asm write-up section 3.

### 3.2 The opening tunnel (scene 1)

Per frame (loop at 0x1151e9):

1. the frame counter gives two angles; 0x11cd4b builds a 3x3 rotation matrix from a 1024-entry sine table (0x15d6a4, 16.16 fixed point);
2. 0x1135dc computes 41x26 texture coordinates, one per 8x8 block corner, with the FPU (one square root per point);
3. 0x11d0dd maps a 256x256 texture through that grid into a scratch buffer (asm write-up section 2);
4. 0x11c9da mixes the scratch buffer into the screen buffer through the mixing table, *in place*, so the previous frames fade out
   slowly: that is where the light trails come from;
5. during the first half, the "statix / vic / acme" letters are added from a second buffer through rows of the shading table (0x11c445);
6. the frame is copied to the screen.

The scene's tick callback (0x11448c, installed in 0x15d698) moves the animation parameters 70 times a second with x87 code inside the
timer interrupt; it reads the song position to switch between movement phases (`cmp [0x19b844],0x260`, `0x140`, `0x160`, ...).
In the second half (frames 497-978) a band of the picture is blurred with the running-sum box blur (asm section 4) and a "0 3 0 303"
counter rolls through it.

![grid expander](figures/grid.png)

### 3.3 Picture in picture (scenes 2 and 16)

0x11c0d6 shrinks a 320x200 picture by 3 in both directions by taking every third pixel of every third line (4 pixels per dword store,
27 dwords per row = 108 pixels, 67 rows), and 0x11c117 copies the result to a position computed in floating point (0x129e16), drawing a
frame of colour 255 around it with `rep stosd`. In scene 2 the inset shows the tunnel of scene 1, still running: its grid expander is
called every frame *(the content, from the picture)*.

### 3.4 Glow lines (scenes 2, 6, 8, 11, 13)

Lines are drawn into a buffer of counts with a 1 / 1 2 1 / 1 brush stamped by three dword adds per step (asm section 5), after a clipper
(0x12acf0) that keeps them 3 pixels inside the screen. Thousands per frame build soft string art; the palette maps counts to light. The
lines themselves come from C code that moves points in 3D (scene 11's spiral) or rotates a wire net (scene 6) *(from the picture)*.

### 3.5 Video (scenes 5, 16, 19)

Captured video, compressed with the demo's own codec: 4x4 blocks, zigzag scan, frequency-dependent quantisation, a 4-point integer DCT
done with lookup tables, half-resolution luminance and quarter-resolution colour, then LZW over the coefficients. Playback dithers the
luminance to 16 levels with a 4x4 Bayer matrix and the colour to 4x4 groups with a 2x2 pattern, into a palette of 16 groups of 16 shades.
LZW decoding is streamed: each frame asks the decoder for exactly the bytes of the next frame. All of it is in asm write-up sections 1 and
9. `HARL.LZW`, `VS.LZW` and `ALEX.LZW` are opened by the code around the video scenes (0x112a99, 0x131a31, 0x131d08); which file holds
which sequence was not traced.

![video](figures/video.png)

### 3.6 Photos with grain and blur (scenes 4 and 12)

A digitised photograph (vic's portrait in scene 12) is the background. Each frame, 0x11c91d blurs it into a buffer (0x15fda8) with a
window width computed per frame (`|x| + 1`, 0x115a74), so the focus changes; 0x11c789 adds animated film grain to that buffer with a
single-branch saturating add, four random windows of a noise table per frame (asm section 6); a 3D object turns in front of it
*(from the picture)*. The grain keeps the photo in palette entries 0-127, which is what makes its one-branch test possible.

![grain](figures/grain.png)

### 3.7 3D (scenes 3, 4, 9-18)

The 3D engine is C (about 0x122be0-0x12902c; its busiest routine, 0x1236c4, is called up to 1417 times per frame; the C side was not
analysed further), with asm triangle fillers:

* 0x11ee85: affine texture mapping from a 256x256 texture, with a per-triangle table of address increments so the span loop is one load
  and one add per pixel (asm section 7);
* 0x11e223, 0x11f88b: other fillers of the same family, with the same "sum of outcodes" rejection test (asm section 10); 0x11f88b
  also clears spans to colour 0 with `rep stosw` (asm section 8);
* 0x1221cc: the same filler for a 128-line target: scene 7 draws the spiked blob into 128x128 pictures (0x11438c), shown as scaled sprites 0x11c5e3 along a tube
  (the readable port, scenes/rings.js; the tube itself is the shaded grid expander 0x11cddc).

The hexagon tunnel that runs through the second half (scenes 9-18) is drawn with the shaded grid expander (0x11cddc, a light value per
grid point) under the 3D objects *(from the picture and the call pattern: 0x11cddc is called once per frame in those scenes)*.

### 3.8 The end (scene 20)

A wall of icons (guns, globes, telephones, question marks) with a horizontal band that is blurred and moves, then the TB-303 photograph
with a dark vignette. 0x11c01e copies a picture with every byte divided by 8 (`shr eax,3; and eax,0x1f1f1f1f`, four pixels at a time),
which darkens it into the low entries of the palette.

## 4. Assets

| file | size | what it is |
|---|---|---|
| `303.EXE` | 414 153 | Watcom C 32-bit program in a LE executable with a DOS/4GW-style stub |
| `GARLIC.PAK` | 716 444 | the music: a bare PolyTracker module (PTM, empty title), 37 orders, 90 samples, 37 patterns, 30 channels; samples 48-90 point outside it |
| `KETCHUP.PAK` | 607 681 | samples 48-90 of the module (beeps, beats, vic's voice): MPEG-1 Layer II, mono, 32 kHz, 2,430,720 samples |
| `MUSTARD.PAK` | 1 040 260 | "packed library file" (starts with `ALEX`): the pictures and textures the code opens by name (`opening1.raw`, `303b.raw`, `wipeout.raw`, `phong.raw`, `sphere.raw`, `fontblur.raw`, `credits.raw`, `final.raw`, ...) |
| `HARL.LZW`, `VS.LZW`, `ALEX.LZW` | 482 K, 314 K, 97 K | video sequences (LZW-compressed coefficient streams) |
| `PARANOID.LZW` | 141 K | the face video of scenes 16-18 (`web/js/fx/rippleVideo.js`, 0x114920/0x116970/0x116b34; the port uses its luma only) |
| `303.NFO`, `FILE_ID.DIZ` | | credits, the story of the party |

The files are dated April 1996 while the NFO says 6 April 97: one of the two clocks was wrong.

## 5. How this was found

The scene table and call counts come from a traced build of the recompile (`re/rc` output with a hook on every function entry), run over
all 5207 frames; the asm was read in `re/rc/code.dis`; table contents come from the snapshot or from a memory dump of the recompile at a
chosen frame. The figures were rendered from the recompile's frames by `figures/make_figures.py`; `node figures/dumpframes.mjs DIR` now
dumps the readable port's frames, which are the same on frames 0..5207. How the port itself was made: `re/NOTES.md` and the README.

## 6. Where each scene lives in the port

The player runs a readable JavaScript port (`web/js/`), one module per scene and per effect, each checked frame by frame against the
original; the whole run 0..5207 is exact chained from frame 0 (README). The scene numbers below are this document's (section 2); the long
C function 0x12e8e4 that draws scenes 8-18 is split in four modules at its own set-up/clean-up calls.

| scenes (section 2) | frames | module (`web/js/scenes/`) | main effect modules (`web/js/fx/`) |
|---|---|---|---|
| 1, 1b | 0 - 978 | `tunnel.js` | `grid.js`, `tables.js`, `blur.js` |
| 2 | 979 - 1302 | `wipeout.js` | `glow.js`, `inset.js` |
| 3 | 1303 - 1449 | `contours.js` | `triangles.js`, `palette.js`, `lyrics.js`, `inset.js` |
| 4 | 1450 - 1590 | `photo.js` (also scene 12, variant 1) | `triangles.js`, `grain.js`, `blur.js` |
| 5 | 1591 - 1747 | `breakdance.js` | `../data/video.js` (the 4x4 DCT codec), `lyrics.js` |
| 6 | 1748 - 1878 | `web.js` | `glow.js`, `camera.js`, `flyingWords.js` |
| 7 | 1879 - 2010 | `rings.js` | `spikeBlob.js`, `sprites.js`, `grid.js` |
| 8 - 10 | 2011 - 2820 | `heaven.js` | `engine3d.js`, `fillers.js`, `metaballs.js`, `glow.js`, `camera.js` |
| 11 - 13 | 2821 - 3202 | `heaven2.js` | `spiralMesh.js`, `squares.js` |
| 14 - 15 | 3203 - 3547 | `heaven3.js` | `plasmaBall.js`, `flare.js`, `ballInside.js`, `wireTriangle.js` |
| 16 - 18 | 3548 - 3976 | `heaven4.js` | `rippleVideo.js` (the `PARANOID.LZW` face video, luma only), `fallingSquares.js`, `tunnelPlane.js` |
| 19 | 3977 - 4282 | `office.js` | `../data/video.js`, `lyrics.js`, `lyricsOrder.js` |
| 20 | 4283 - 5207 | `finale.js` | `blur.js`, `lyrics.js` |

