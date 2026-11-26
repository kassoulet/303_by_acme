# 303 (Acme & People, x97) - reverse-engineering notes

## Format
- `303.EXE`: DOS MZ stub (Watcom "stub exec", needs DOS/4GW) + **LE** at file offset 0x2c80 (11392). 2 objects: code 0x36c85 B @0x10000, data/bss 0x19b480 B @0x50000, 67 pages of 4 KB, pages stored uncompressed (page data at file offset `datapg`=0x17a00 + (n-1)*4096), 10425 fixups (32-bit offset / 32-bit self-relative / 3 16-bit selector fixups, all internal targets). EIP = obj1+0x24a20 (Watcom cstart), ESP = obj2+0x19b480.
- Watcom C 32 + **MIDAS 0.6.x** (sound `-n` option, "PolyTracker loader hacked together by statix!" = custom module loader), data in `GARLIC/KETCHUP/MUSTARD.PAK` ("packed library file") and `*.LZW`. Mode 13h (320x200x8), page flipping done by plain copies to 0xA0000.
- `re/le.py` = LE parser/loader/fixup applier (run it for the object table). `re/emucore.py` = Unicorn harness (flat segments base 0, DOS/DPMI/VGA stubs; adapted from `../kkowboyf/re/emucore.py`).

## Emulation facts (hard-won)
- DOS/4GW API used by the runtime: `int 21h ax=2502h` (get PM vector, vector in CL) and `ax=2504h` (set PM vector, CL = vector, DS:EDX = handler), `int 31h 0500h/0300h`; PSP selector 0x24 and environment selector 0x28 live in the **GDT** (selector index 4/5, no TI bit), not the LDT. The DS limit must be 64 MB (`lsl` seeds Watcom's sbrk), otherwise "Not enough memory to allocate file structures".
- Timer: MIDAS installs its ISR on vector 8 (0x36e68) and programs the PIT (divisor 17045 = 70 Hz). It chains to the old handler with `pushf; call far [old]`: the default old handler must be a stub `iretd` placed where no DOS-memory allocation lands (0x3fe00000; at 0x7f000 it was overwritten by MIDAS' DOS buffers and execution ran into data).
- `emucore.py` does not fire interrupts. `re/tick.py` injects the vector-8 ISR every 1/70 s of **virtual** time (1 tick = IPS/Hz instructions, `IPS` env, default 50e6), only when EFLAGS.IF is set. Without ticks the main loop spins forever (`[0x4b844]`-style position never advances).
- The load phase (LZW + module load) is ~1.2 G instructions (~60 s under Unicorn) before mode 13h; first frames at about vt = 2 s.

## Tools
- `re/probe.py`, `re/spin.py/spin2.py` (hot spots), `re/wtrace.py ICOUNT ADDR N` (who writes ADDR), `re/tm.py` (int/port trace), `re/crash*.py` (ring-buffer crash locator), `re/long.py`.
- `re/cap.py SECONDS OUTDIR EVERY` -> PNG per EVERY virtual seconds with the VGA DAC palette (`/tmp/c303` style montage). First run (0-30 s): feedback/warp effects, "statix / vic" credit text around 12 s.

## Open
- Virtual time is instruction-count based, not music-locked; the demo's own timing comes from the MIDAS tick, so scene boundaries should be deterministic in ticks, not in my IPS. Next: find the demo's order/row source (the `[0x4b844]` = order*64+row computation at 0x133b0), the scene script, hook the frame flip, capture golden frames per tick, then decide recompile (like pls_sqrf) vs hand port.
- Music: MIDAS modules are in the PAK files ("PolyTracker" format loader by statix; vic's sampled voice). Needs a PAK extractor + module converter for libopenmpt/own player.

## Session fix: object relocation (the "crash at ~110 s")
The LE objects (code 0x10000, data 0x50000, data > 0x50000 bytes) overlapped the VGA window 0xA0000: variables at 0xA1300 were overwritten by screen blits (blit 0x1c3c4 then got garbage pointers and wrote into code). Fix: `emucore.RELOC=0x100000` shifts all object bases. Addresses read in /tmp/303.asm are raw: real = raw + 0x50000 (data) + RELOC. Order*64+row is at 0x19b844.
Result: full run to vt~255 s (song end, ~17.5k ticks at 70 Hz), then a fault at 0x1385ed (exit path, ignorable). 50 frames in /tmp/c303r (cap.py 260 out 5). Scenes: plasma, "303" counter, spiky blob, text wipes, fractal, hex tunnel + gold eyes, faces.
Next: frame flip hook for golden frames per tick, PAK/LZW extraction, recompile vs hand port decision.
