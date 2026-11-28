# 303 (Acme) - web player, stage 1

**Honest status: this plays frames recorded from the original `303.EXE` running under a Unicorn x86 emulator. It is not yet a re-implementation.** Nothing in `web/` renders an effect; it replays 5208 captured 320x200 8-bit frames (and their VGA palettes) over the music.

- Music: `GARLIC.PAK` is a bare PolyTracker PTM (copied to `web/assets/music.ptm`), played with libopenmpt (chiptune3 worklet, `web/vendor`). 244.87 s.
- Frames: `re/gold.py` hooks the demo's flip (memcpy of 64000 bytes to 0xA0000) under the 70 Hz virtual-clock emulator (`re/emucore.py`, `re/tick.py`) and records frame + palette + tick + MIDAS play position (order `[0x19b84c]`, row `[0x19b850]`, as filled by the ISR callback at 0x133af). `web/tools/pack.py` converts each flip's (order,row) to module seconds with libopenmpt (`web/tools/modtime.py`, ctypes), adds sub-row time from the 70 Hz ticks, resamples to 25 fps **on the module timeline** and encodes `web/assets/video.webm` (VP9, crf 38, **lossy**, ~18 MB; the raw frames are 5208 x 64000 B and dithered noise does not compress losslessly below ~150 MB).
- Display: the video is drawn on a 320x200 canvas shown at 4:3. Pause, seek (slider, +-5/10 s keys, Home/End), fullscreen, mute.
- Seek: the video's `currentTime` equals the music position; seek sets both. The video is fetched as a blob so seeking works on servers without Range (python http.server).

## Known limits
- **Sync is now tied to the music position the demo itself used** (order/row read from MIDAS state at each flip), accurate to about one row (~100 ms) plus tick interpolation. Not verified by ear; MIDAS' position may lead what a sound card would output by its buffer length, so `?off=SECONDS` is still there. 68 of 5208 flips had a position that stepped backwards (clamped).
- The picture is lossy VP9, not the exact emulator pixels (`re/gold.py` output is exact; `pack.py` takes a CRF argument).
- Checked with headless Chrome (`web/tools/shot.mjs`): play, pause (clock stops) and seeks to 0:40 and 2:30 show the right scenes. Audio output itself was not listened to.
- Next stages: identify the scenes in the x86 (static recompile as done for pls_sqrf, or hand port), then replace the recorded frames.


## Status of the static recompile
**All 5207 frames after the flip-0 snapshot (the whole demo, ~2 s to 245 s of module time) of the recompile are bit-exact (0 differing pixels) against a Unicorn golden** (`re/gold2.py`; regenerate with `python3 re/gold2.py OUTDIR`, ~5 min; check with `T0=4 NOLAG=1 node re/rc/run.mjs OUTDIR/k0 OUTDIR 5207`).
**The golden is flip-locked:** the timer ISR is delivered only right after each flip returns (`re/ticks.json` ticks per frame, taken from an earlier mid-frame run), each ISR run to completion. It is a valid run of the demo under that tick schedule, not necessarily what a real PC timer interrupt would interleave, and the recompile is exact against *this* reference only; the 70 Hz tick count per frame fixes animation speed, so the video timing is as faithful as that schedule. Frame 0 is the snapshot (not produced by the recompile).
The web player runs frames 1..5207 live in a worker (`web/recompile/`, test: `node web/tools/rctest.mjs GOLDEN_DIR` -> `exact 5207 differing 0`); the 5207 frames are cached as computed (~333 MB of 320x200 indices in the tab, ~35 frames/s in node, so the first minutes of playback are computed on demand and the lossy video is shown until a frame exists). `web/recompile/data/` holds the demo's `.lzw` files and MUSTARD.PAK, read through the emulated DOS int 21h. Pause/seek work over both. Checked headless only up to the first minutes (the worker is slow under headless Chrome on a loaded machine); not tested in a regular browser tab for the whole 4 minutes, nor listened to.

Remaining caveats: x87 runs with the extended-precision control word in the original; `R.setPC53(true)` in the runtime models that, exactness is verified on every frame here but any host difference in `Math.sin/cos/atan/sqrt` (natives for fsin/fcos/fpatan) would show up as drift. Unhandled CRT instructions (retf, repz cmps, loop, ...) are never reached in this run. The earlier claim that the golden breaks down at frame 968 because of ISR-callback flips was a Unicorn artifact (see re/NOTES.md).
