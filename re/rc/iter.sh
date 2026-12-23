#!/bin/sh
# iter.sh N : regenerate + run N frames, adding indirect-call targets that run.mjs reports ("ind to non-function"/"pc X") to entries.txt until none is missing
cd "$(dirname "$0")" || exit 1
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
  ./gen.sh >/dev/null 2>&1; o=$(T0=4 NOLAG=1 node run.mjs ${SNAP:-$HOME/tmp/claude/c303n/k0} ${GOLD:-$HOME/tmp/claude/c303n} "$1" 2>&1)
  t=$(echo "$o" | grep -o "non-function 0x[0-9a-f]*\|STOP: pc [0-9a-f]*" | sed 's/.* //;s/.*0x//'); [ -z "$t" ] && break
  echo "$(cat entries.txt) $t" > entries.txt
done; echo "$o" | tail -5
