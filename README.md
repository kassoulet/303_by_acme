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
Bit-exact against the Unicorn golden frames: frames 1..246 of 400 with instruction-count tick scheduling (first diff at 229 is 4 px; later frames drift through feedback effects). The web player still plays recorded frames (VP9), not the recompile. See re/NOTES.md.
