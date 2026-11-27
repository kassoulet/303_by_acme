#!/bin/sh
# re/rc/gen.sh : recompile the code object of 303.EXE -> js/acme.gen.mjs (needs code.dis/code.bin from the emulator image, /tmp/c303s/flat.bin from snap.py -> see NOTES)
cd "$(dirname "$0")" || exit 1
FLAT=${FLAT:-/tmp/c303s/flat.bin} RANGE=110000-147000 NATIVES="$(cat natives.env)" python3 x86js.py js/acme.gen.mjs code.dis code.fix -- 130aa4 136e68 ${ENTRIES} | grep -v '^called'
