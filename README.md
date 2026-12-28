# 303 (Acme, 1997) - reverse engineering + web port

<!-- screenshots -->
<p align="center">
<a href="https://kassoulet.github.io/303_by_acme/"><img src="figures/screenshots/1.webp" width="24%" alt="Screenshot 1 of the web port"></a>
<a href="https://kassoulet.github.io/303_by_acme/"><img src="figures/screenshots/2.webp" width="24%" alt="Screenshot 2 of the web port"></a>
<a href="https://kassoulet.github.io/303_by_acme/"><img src="figures/screenshots/3.webp" width="24%" alt="Screenshot 3 of the web port"></a>
<a href="https://kassoulet.github.io/303_by_acme/"><img src="figures/screenshots/4.webp" width="24%" alt="Screenshot 4 of the web port"></a>
</p>

Pictures of the web port. [Play it in the browser](https://kassoulet.github.io/303_by_acme/).
<!-- /screenshots -->

DOS demo `303.EXE` (Watcom C 32-bit in a LE executable with a DOS/4GW-style stub, hand-written asm for the pixel work, MIDAS with statix'
PolyTracker loader and MPEG "vocal extensions"; VGA mode 13h, 320x200x8, **shown 4:3**). The originals (EXE, PAK, LZW, NFO) are untracked and untouched
at the top of the repo; `web/data/` ships copies of the five data files the port reads (`MUSTARD.PAK`, `HARL.LZW`, `VS.LZW`, `ALEX.LZW`, `PARANOID.LZW`, byte-identical).

**The player runs a readable JavaScript port** (`web/js/`): one module per scene (`scenes/`) and per effect (`fx/`), data readers in `data/`, the
scene script and tick loop in `demo.js`, written from the original code (addresses in the comments), no CPU emulation and no recompiled code in `web/`.
A static recompile of the whole program (`re/rc/`, `re/oracle/`), bit-exact against the emulator, is kept offline as the oracle the port was diffed
against. Long-form log: `re/NOTES.md`.

## Picture rate: 70 a second
The original has **no frame limit**. It never waits for the screen or for a timer tick between two pictures (`node re/oracle/waits.mjs`: 0 reads of the
retrace port 0x3da over the capture's 5207 pictures, and a wait for a tick would never end in that run),
so its picture rate is the speed of the PC. The emulator capture this port was made from ran at 13 to 34 pictures a second, which is the emulator's
speed. Since 2026-12-26 the player shows one picture per tick of the demo's 70 Hz timer, the refresh rate of mode 13h: what a PC fast
enough for every tick shows. It is the only rate; there is no option.

| scene | pictures/s before | now | goes on per picture in the original | in the player |
|---|---|---|---|---|
| 1 tunnel | 24 | 70 | trails (new picture mixed into the last one) | as the original |
| 2 wipeout | 24 | 70 | zooming trails of the line fans; noise between the colour rings | as the original |
| 3 contours | 14 | 70 | trails of the words | as the original |
| 4 photo of alex, 12 photo of vic | 21 | 70 | film grain | as the original |
| 5 breakdancer | 16 | 70 | trails of the words (the video changes every 6 ticks by the timer) | as the original |
| 6 web | 13 | 70 | trails of the flying words | as the original |
| 7 rings | 13 | 70 | trails of the words; **the ring of 64 star pictures and the count that starts the full tube and its acceleration** | trails as the original; **ring and count held** at 1 step per 5.4 ticks |
| 8-18 3D block | 11 to 27 | 70 | trails of the line fans; **the spiral's rotation** (scenes 11 and 13) | trails as the original; **spiral held** at 1 turn per 3.85 ticks |
| 19 office | 34 | 70 | trails of the words (videos change every 8 ticks by the timer) | as the original |
| 20 finale | 31 | 70 | trails of the wall (feedback) | as the original |

Everything else moves by the timer or by the song position, so its speed does not depend on the picture rate; that includes the photo's focus spring, the
warp of the 3D block and the web's camera.

**Our choice, not the original's behaviour:** at 70 pictures a second the original's ring of stars would fill and start to speed up 5.4 times
sooner, and the spiral would turn 3.85 times faster, than in the capture. The player keeps the capture's speed (`web/js/fx/pace.js`): the ring keeps one
star picture per tick and looks further back in it, and the spiral turns by 1/3.85 of the angle per picture. `new Demo(files, timeline,
{ original: true })` gives the original's behaviour; only the node comparisons use it. Which speed the authors saw on their PC is not known.

**The trails are shorter in time** than they were at the capture's rate (the same number of pictures, three to five times faster), as on a fast PC.

**The end comes 3.4 s earlier than in the capture.** The original rounds the song position to the nearest half pattern at the start of some scenes. At 70 pictures
a second the face video starts 6 positions (3 rows) sooner than in the capture and rounds down instead of up, so scenes 17 to 20 start
half a pattern (32 rows) earlier. The reference run does the same. All scenes before it start within 7 ticks of the capture, the face video 22 ticks earlier.

## What is exact / what is not
- **At 70 pictures a second, pictures 0..17503 are bit-exact, pixels and VGA palette, in one run from picture 0**, against the static recompile of the
  original on the same schedule (one tick after every flip) and with the original's behaviour for the two held effects: `node re/oracle/run70.mjs`
  (the reference, 11 minutes), then `node web/tools/port70.mjs` -> `exact 17504 of 17504`; all 17503 song positions equal (2026-12-26; hashes of pixels and DAC are
  compared). The Unicorn emulator was not run on this schedule; the recompile equals it on the capture's.
- **What the player shows differs from that reference by the two held effects only**; `HELD=1 node web/tools/port70.mjs` compares it: pixels differ in 653
  of the 722 pictures of scene 7 and in 880 pictures of the 3D block (the two spiral scenes), 0 in all others; the palette never differs.
- **Pictures 17504..17703 are not verified:** the end of the last fade, after the song has ended. The reference stops there (its song position runs past
  the end of the song and the recompile then reads outside its memory). The port holds the last position and finishes the fade.
- **Jumps:** a jump restores the state at a scene start, runs without drawing up to 90 pictures before the target and draws those 90. `node web/tools/seektest.mjs 150 7`:
  170 jumps, each made twice in a different order, gave the same picture both times. Against playing from the start, 143 of the 170 are identical;
  the others differ in the trails, 22 of 26 jumps in scene 1 (at most 421 pixels by at most 10 of 63 levels, over all runs) and 5 of 24 in the finale (926 pixels, 3 levels).
  In node a jump took 0.10-0.51 s on average per scene, 0.64 s at worst (load average 2-3).
- **Speed:** `node web/tools/perf.mjs`: 0.8 (finale) to 5.4 ms per picture (web) on average per scene, slowest second 7.5 ms per picture (web), slowest single
  picture 53 ms (a scene's set-up), at load average 5; 70 a second allows 14.3 ms. A slower machine was not tried.
- **In Firefox:** `node web/tools/fftest.mjs` (headless, muted; serves `web/` itself): all checks passed; 22 jumps with 0 differing canvas bytes against the same
  jump in node, 0.05-0.60 s each; the worker's undrawn run at the start took 0.8 s. Every scene played for 3 s, 27 places in all: 58.7-60.1 pictures shown a second,
  0.4-5.6 ms per picture in the worker, longest gap 77 ms (rings); load average 2-5.
- **The capture (13 to 34 pictures a second), frames 0..5207, is still bit-exact, pixels and VGA palette, in one chained run from frame 0** against the flip-locked Unicorn
  golden. Check: `python3 re/gold2.py ~/tmp/claude/acme303-agent/gold` (Unicorn, minutes), `node re/oracle/mkpals.mjs` (the oracle's per-frame palettes,
  also checks the recompile against the golden), then `node web/tools/porttest.mjs 0 5207` -> `exact 5208 differing 0`
  (re-measured 2026-12-16 from a fresh capture: `gold2.py` `FRAMES 5208 nested []`, `mkpals.mjs` `frames exact 5207 differing 0`; port re-run 2026-12-26). It runs on
  the capture's schedule, `re/oracle/timeline-capture.json`, with the original's behaviour for the two held effects.
- **The golden is flip-locked, not real timing:** the timer ISR is delivered only right after each flip returns (`re/ticks.json` = ticks per frame,
  taken from an earlier free-running capture), each ISR run to completion. It is one valid run of the demo under that tick schedule, not necessarily
  what a real PC timer interrupt would interleave mid-frame; the port is exact against *this* reference. The 70-a-second reference
  is flip-locked too.
- **Not exact / not verified:** the audio (see Known limits); timing on a real PC (see the flip-locked golden above); Chrome (`shot.mjs`
  needs `google-chrome`, not on this machine; never run against this player).

## The readable port, per scene
Frame numbers are those of the capture; `scenes` in `web/assets/timeline.json` has the player's.
All chained from frame 0 (`porttest.mjs`, pixels + DAC). Standalone checks of single scenes from the original's state at their first frame:
`node web/tools/scenetest.mjs` with `re/oracle/scenestate.mjs` dumps (see NOTES).

| frames | scene | module |
|---|---|---|
| 0-978 | 1, opening tunnel | `scenes/tunnel.js` |
| 979-1302 | 2, line fans, rings, string art, inset | `scenes/wipeout.js` |
| 1303-1449 | 3, spiked blob, sung words | `scenes/contours.js` |
| 1450-1590 | 4, photo + blob | `scenes/photo.js` |
| 1591-1747 | 5, breakdancer video | `scenes/breakdance.js` |
| 1748-1878 | 6, line web + flying words | `scenes/web.js` |
| 1879-2010 | 7, blob pictures as sprites down a tube | `scenes/rings.js` |
| 2011-2820 | 8-12 (0x12e8e4 + 3D engine): string art, chrome face, wire mesh, gold metaballs | `scenes/heaven.js` |
| 2821-3202 | 13-14: icosahedron spirals, photo of vic | `scenes/heaven2.js` |
| 3203-3547 | 15-16: metaballs + plasma ball, flare, phong sheet | `scenes/heaven3.js` |
| 3548-3976 | 17-18: face video with inset, tunnel, falling squares | `scenes/heaven4.js` |
| 3977-4282 | 19, office video | `scenes/office.js` |
| 4283-5207 | 20, icon wall, TB-303 | `scenes/finale.js` |

## Player (`web/`)
`cd web && python3 -m http.server`. **Real time, nothing drawn ahead or stored:** `web/js/worker.js` holds the live port; `web/js/player.js`
asks it for the picture its clock maps to, and the worker draws every picture up to that one (the trails need them) and sends the last. On a 60 Hz
screen about 60 of the 70 are seen. Jumps (`web/js/seeker.js`): at the start the worker runs the demo once without drawing (`Demo.drawFrom`, `skip`: clocks, cameras,
random numbers, video decoding) and keeps a snapshot of the state at each scene start (`Demo.snapshot()`/`restore()`: a deep copy of the demo object between two
scenes, when no generator or timer callback is alive); see "Jumps" above. The last picture stays on screen meanwhile and the line under the player says so. Pause, seek (slider, +-5/10 s
keys, Home/End), fullscreen, mute, `?t=SECONDS`, `?off=SECONDS` (picture vs music). `web/assets/timeline.json` (`re/oracle/mktimeline.mjs`) holds the song position at every
tick and the music second of every 35th picture (order/row through libopenmpt, averaged over +-1 s, which moves a picture by at most 0.059 s); after the module ends (picture 16998) the clock runs at
70 pictures a second.
- Music: `GARLIC.PAK` is a bare PolyTracker PTM (30 channels, 37 orders, 90 samples), played with libopenmpt (chiptune3 worklet, `web/vendor`), 244.87 s. **Its samples 48-90 (bleeps, heartbeat, beats and the sampled voice, 43 samples, 2,430,720 bytes, c4spd 22050) are not in that file**: their sample offsets are 0..2430720, i.e. a separate bank, `KETCHUP.PAK` = MPEG-1 Layer II mono 32 kHz 64 kbit (2110 frames x 1152 = exactly 2,430,720 samples). The demo ("Vocal extensions by statix") only unpacks it for a real sound card; under `-n` (nosound, what the emulator ran) it never opens ketchup.pak. The first web version played the bare PTM, so libopenmpt read those offsets out of the file head (header/pattern bytes played as **noise** for samples 48-64) or past EOF (silence for 65-90): 536 of 6914 note triggers were wrong. `web/tools/mkmusic.py` now decodes KETCHUP.PAK with ffmpeg, keeps the top 8 bits (the PTM sample type is 8-bit delta PCM) and appends it to GARLIC.PAK, re-pointing only those 43 sample offsets (everything else byte-identical) -> `web/assets/music.ptm` (3.1 MB).


## Site and write-ups (`web/`, published by `.github/workflows/pages.yml`)
- `web/index.html` player + scene gallery, `web/about.html` (the original), `web/porting.html` (how it was ported), `web/site.css`.
- `WRITEUP-asm.md` and `WRITEUP-effects.md`; HTML in `web/writeups/`, generated by `../tools/mkwriteups.sh . web`.
- Figures and gallery thumbnails: `node figures/dumpframes.mjs DIR` (the readable port on the capture's schedule)
  then `~/venv/bin/python figures/make_figures.py DIR` -> `figures/*.png`, `web/assets/g*.webp`.

## Known limits
- **Audio, what was checked objectively (nobody has listened to it):** (1) the music file is the one the demo opens (`OPEN garlic.pak` in the emulator), unmodified apart from the vocal offsets above; (2) the browser's libopenmpt (wasm 0.8.9) renders sample-identical to desktop libopenmpt 0.8.4 (rms diff 2e-7; the worklet's amiga-resampler flag changes nothing for PTM); (3) tempo/timing: libopenmpt's module time equals the demo's own clock (ticks at 70 Hz, `re/ticks.json`) + 2.07 s within +-0.07 s over flips 0..5045 (fit slope 0.9975 over the whole run), so tempo/speed/row timing agree with MIDAS, and the demo never seeks, restarts or fades the module (it starts it once at order 0); after flip ~5046 the demo's order runs past the song end (module time clamped at 244.8 s); (4) offline render: 244.7 s, peak 1.48 (float) with the vocals, 0.06% of samples above 1.0, so the player gain is now 0.65. **Not verifiable without ears / a sound card:** the vocal level and exact decode (ffmpeg's MP2 decoder and top-8-bit truncation stand in for the demo's own decoder, vocal.ASM, whose output scaling was not compared), MIDAS' own mixer (volume/panning/interpolation) vs libopenmpt (the demo ran with the no-sound device, so there is no reference PCM), the 22050 Hz c4spd of the voice samples (the patterns trigger them at C-4 and F#-4; F#-4 gives ~31.2 kHz, close to the 32 kHz source), and the MIDAS-vs-sound-card latency (`?off=SECONDS`).
- **Sync is now tied to the music position the demo itself used** (order/row read from MIDAS state at each flip), accurate to about one row (~100 ms) plus tick interpolation. Not verified by ear; MIDAS' position may lead what a sound card would output by its buffer length, so `?off=SECONDS` is still there. 68 of 5208 flips had a position that stepped backwards (clamped).
- **48 kHz sound.** The timeline holds libopenmpt's times at 48 kHz, and its ticks are whole numbers of samples: at 44.1 kHz the module's end would be 0.27 s off (rendered at both rates, not heard in a browser). Since 2026-12-27 the player makes its AudioContext with 48 kHz. `PLAY=0 node web/tools/fftest.mjs` passes, 22 seeks with 0 differing bytes; how far the music is from the picture was not measured.
- **Firefox: picture slightly early.** Reading the browser's `AudioContext.outputLatency` can freeze the page for good in Firefox (cause unknown), so since 2026-12-24 the player does not read it there and the picture runs ahead of the sound by the output delay, which is not measured. Headless Firefox, load + Play + seek: 0 of 12 loads froze with the read, 0 of 15 without it (other demos with the same code did freeze).
- Only the `-n` (no sound) run was captured; the vocal unpacker, the sound-card paths and the `-v`/`-p` options are not exercised.


## The static recompile (offline oracle, `re/`)
`re/rc/x86js.py` translates the code object instruction by instruction to JavaScript (`re/rc/js/acme.gen.mjs`); `re/oracle/oracle.mjs` runs it from the
flip-0 snapshot with hooks on every recompiled function, and it is bit-exact against the golden on frames 1..5207 (`node re/oracle/mkpals.mjs` prints
the count). Until 2026-12-16 the site player ran that recompile (with a lossy VP9 video of the capture as a fallback); both were removed from `web/` at
the cut-over and live in git history. Its caveats (x87 computed with 53-bit doubles, the precision the program sets at start-up, host `Math.sin/cos/atan/sqrt` for the
Watcom wrappers, one self-modifying immediate baked in) concern the oracle; the port reproduces the same frames.
