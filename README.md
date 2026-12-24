# 303 (Acme, 1997) - reverse engineering + bit-exact web port

DOS demo `303.EXE` (Watcom C 32-bit in a LE executable with a DOS/4GW-style stub, hand-written asm for the pixel work, MIDAS with statix'
PolyTracker loader and MPEG "vocal extensions"; VGA mode 13h, 320x200x8, **shown 4:3**). The originals (EXE, PAK, LZW, NFO) are untracked and untouched
at the top of the repo; `web/data/` ships copies of the five data files the port reads (`MUSTARD.PAK`, `HARL.LZW`, `VS.LZW`, `ALEX.LZW`, `PARANOID.LZW`, byte-identical).

**The player runs a readable JavaScript port** (`web/js/`): one module per scene (`scenes/`) and per effect (`fx/`), data readers in `data/`, the
scene script and tick loop in `demo.js`, written from the original code (addresses in the comments), no CPU emulation and no recompiled code in `web/`.
A static recompile of the whole program (`re/rc/`, `re/oracle/`), bit-exact against the emulator, is kept offline as the oracle the port was diffed
against. Long-form log: `re/NOTES.md`.

## What is exact / what is not
- **Frames 0..5207 (the whole captured run) are bit-exact, pixels and VGA palette, in one chained run from frame 0** against the flip-locked Unicorn
  golden. Check: `python3 re/gold2.py ~/tmp/claude/acme303-agent/gold` (Unicorn, minutes), `node re/oracle/mkpals.mjs` (the oracle's per-frame palettes,
  also checks the recompile against the golden), then `node web/tools/porttest.mjs 0 5207` -> `exact 5208 differing 0`
  (re-measured 2026-12-16 from a fresh capture: `gold2.py` `FRAMES 5208 nested []`, `mkpals.mjs` `frames exact 5207 differing 0`, port 2.0 ms/frame).
- **Frames 5208..5352 are not verifiable**: the capture stops at flip 5207 while the last scene's fade is still running (level 4364 falling 10/tick);
  the port finishes it with a synthetic 3 ticks per frame (`Timeline.SYNTHETIC_TICKS`), an assumption, so the last scene ends at frame 5352.
- **The golden is flip-locked, not real timing:** the timer ISR is delivered only right after each flip returns (`re/ticks.json` = ticks per frame,
  taken from an earlier free-running capture), each ISR run to completion. It is one valid run of the demo under that tick schedule, not necessarily
  what a real PC timer interrupt would interleave mid-frame; the port is exact against *this* reference. The ticks per frame are shipped in
  `web/assets/timeline.json` and drive the port.
- **Browser = node:** `node web/tools/fftest.mjs` (headless Firefox, serves `web/` itself) plays (the worker renders live: 28 frames in 1.5 s of play,
  3.4-6.3 ms/frame average in the worker over 3 runs), pauses, then seeks to 11 times and compares the canvas with the same port frame rendered in
  node: **22/22 checks pass** (2026-12-16), each of the 11 seeks (frames 0, 17, 600, 1650, 2200, 3000, 3650, 4170, 5000, 5076, 1355) **0 differing
  bytes**, each shown 0.4-2.9 s after the seek, 0 console errors.
- **Seek = straight run:** `node web/tools/seektest.mjs` runs the port once from frame 0 (hash of every frame, picture + DAC), then seeks like the
  worker (restore the scene-start snapshot, replay to the frame) to 17 frames in a mixed order, incl. scene first/last frames: **17/17 identical**;
  in node a seek costs 5 ms (a scene start) to 4.2 s (frame 3976, the end of the 1966-frame heaven scene), 10.3 s for the very first jump to the end.
- **Speed:** `node web/tools/perf.mjs` (node, one machine, not idle-controlled) - 5353 frames in 26.9 s; per scene 1.5 (finale) to 9.8 ms/frame
  (contours), worst single frames 98-101 ms at scene set-ups (frames 0 and 2011). In Firefox the earlier precomputing player computed the whole demo in 32 s (5.5 ms/frame),
  far ahead of the 40 ms a frame needs; a slower machine than this one was not tried.
- **Not exact / not verified:** the audio (see Known limits); timing on a real PC (see the flip-locked golden above); Chrome (`shot.mjs`
  needs `google-chrome`, not on this machine; never run against this player).

## The readable port, per scene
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
| 4283-5207 (5352) | 20, icon wall, TB-303 | `scenes/finale.js` |

## Player (`web/`)
`cd web && python3 -m http.server`. **Real time, nothing precomputed:** `web/js/worker.js` holds the live port (`Demo.frames()`); `web/js/player.js`
asks it for the frame its clock maps to and the worker runs the scene code up to that frame and sends it (320x200 indices + the 6-bit DAC). Seek:
going forward the worker keeps running; going back (or forward into a scene already passed) it restores the snapshot of the JS state taken when the
demo entered that scene (`Demo.snapshot()`/`restore()`: a deep copy of the demo object between two scenes, when no generator or timer callback is
alive) and replays from the scene start; the last frame stays on screen meanwhile and the line under the player says so. Pause, seek (slider, +-5/10 s keys, Home/End), fullscreen, mute, `?t=SECONDS`,
`?off=SECONDS` (picture vs music). Frame k is shown at module time `mt[k]` (`web/assets/mt.json`: the song position the demo itself read at that flip,
order/row + tick interpolation through libopenmpt); after the module ends (frame 5036 on) the picture clock runs on the demo's own ticks / 70 s.
- Music: `GARLIC.PAK` is a bare PolyTracker PTM (30 channels, 37 orders, 90 samples), played with libopenmpt (chiptune3 worklet, `web/vendor`), 244.87 s. **Its samples 48-90 (bleeps, heartbeat, beats and the sampled voice, 43 samples, 2,430,720 bytes, c4spd 22050) are not in that file**: their sample offsets are 0..2430720, i.e. a separate bank, `KETCHUP.PAK` = MPEG-1 Layer II mono 32 kHz 64 kbit (2110 frames x 1152 = exactly 2,430,720 samples). The demo ("Vocal extensions by statix") only unpacks it for a real sound card; under `-n` (nosound, what the emulator ran) it never opens ketchup.pak. The first web version played the bare PTM, so libopenmpt read those offsets out of the file head (header/pattern bytes played as **noise** for samples 48-64) or past EOF (silence for 65-90): 536 of 6914 note triggers were wrong. `web/tools/mkmusic.py` now decodes KETCHUP.PAK with ffmpeg, keeps the top 8 bits (the PTM sample type is 8-bit delta PCM) and appends it to GARLIC.PAK, re-pointing only those 43 sample offsets (everything else byte-identical) -> `web/assets/music.ptm` (3.1 MB).


## Site and write-ups (`web/`, published by `.github/workflows/pages.yml`)
- `web/index.html` player + scene gallery, `web/about.html` (the original), `web/porting.html` (how it was ported), `web/site.css`.
- `WRITEUP-asm.md` and `WRITEUP-effects.md`; HTML in `web/writeups/`, generated by `../tools/mkwriteups.sh . web`.
- Figures and gallery thumbnails: `node figures/dumpframes.mjs DIR` (frames of the readable port, ~30 s)
  then `~/venv/bin/python figures/make_figures.py DIR` -> `figures/*.png`, `web/assets/g*.webp`.

## Known limits
- **Audio, what was checked objectively (nobody has listened to it):** (1) the music file is the one the demo opens (`OPEN garlic.pak` in the emulator), unmodified apart from the vocal offsets above; (2) the browser's libopenmpt (wasm 0.8.9) renders sample-identical to desktop libopenmpt 0.8.4 (rms diff 2e-7; the worklet's amiga-resampler flag changes nothing for PTM); (3) tempo/timing: libopenmpt's module time equals the demo's own clock (ticks at 70 Hz, `re/ticks.json`) + 2.07 s within +-0.07 s over flips 0..5045 (fit slope 0.9975 over the whole run), so tempo/speed/row timing agree with MIDAS, and the demo never seeks, restarts or fades the module (it starts it once at order 0); after flip ~5046 the demo's order runs past the song end (module time clamped at 244.8 s); (4) offline render: 244.7 s, peak 1.48 (float) with the vocals, 0.06% of samples above 1.0, so the player gain is now 0.65. **Not verifiable without ears / a sound card:** the vocal level and exact decode (ffmpeg's MP2 decoder and top-8-bit truncation stand in for the demo's own decoder, vocal.ASM, whose output scaling was not compared), MIDAS' own mixer (volume/panning/interpolation) vs libopenmpt (the demo ran with the no-sound device, so there is no reference PCM), the 22050 Hz c4spd of the voice samples (the patterns trigger them at C-4 and F#-4; F#-4 gives ~31.2 kHz, close to the 32 kHz source), and the MIDAS-vs-sound-card latency (`?off=SECONDS`).
- **Sync is now tied to the music position the demo itself used** (order/row read from MIDAS state at each flip), accurate to about one row (~100 ms) plus tick interpolation. Not verified by ear; MIDAS' position may lead what a sound card would output by its buffer length, so `?off=SECONDS` is still there. 68 of 5208 flips had a position that stepped backwards (clamped).
- **Firefox: picture slightly early.** Reading the browser's `AudioContext.outputLatency` can freeze the page for good in Firefox (cause unknown), so since 2026-12-24 the player does not read it there and the picture runs ahead of the sound by the output delay, which is not measured. Headless Firefox, load + Play + seek: 0 of 12 loads froze with the read, 0 of 15 without it (other demos with the same code did freeze).
- Only the `-n` (no sound) run was captured; the vocal unpacker, the sound-card paths and the `-v`/`-p` options are not exercised.


## The static recompile (offline oracle, `re/`)
`re/rc/x86js.py` translates the code object instruction by instruction to JavaScript (`re/rc/js/acme.gen.mjs`); `re/oracle/oracle.mjs` runs it from the
flip-0 snapshot with hooks on every recompiled function, and it is bit-exact against the golden on frames 1..5207 (`node re/oracle/mkpals.mjs` prints
the count). Until 2026-12-16 the site player ran that recompile (with a lossy VP9 video of the capture as a fallback); both were removed from `web/` at
the cut-over and live in git history. Its caveats (x87 computed with 53-bit doubles instead of 64-bit extended, host `Math.sin/cos/atan/sqrt` for the
Watcom wrappers, one self-modifying immediate baked in) concern the oracle; the port reproduces the same frames.
