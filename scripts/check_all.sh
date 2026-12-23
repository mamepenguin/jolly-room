#!/bin/sh
# Every check on every instance, two at a time.
#   sh scripts/check_all.sh [URL]          URL = where app/ is served; http://127.0.0.1:8795
# What each check said is in logs/check/<check>.txt.
cd "$(dirname "$0")/.." || exit 1
U=${1:-http://127.0.0.1:8795}
rm -rf logs/check; mkdir -p logs/check
names() { for f in "$1"/*"$2"; do basename "$f" "$2"; done; }
{
  for i in $(names app/instances .json); do echo "check_$i node scripts/check_instance.mjs $U $i"; done
  for i in $(names app/instances .json); do echo "ways_$i node tests/studio_ui.mjs $U/index.html $i"; done
  for r in $(names app/packs/rooms ''); do echo "room_$r node tests/studio_pack.mjs $r"; done
  for m in $(names app/packs/memories ''); do echo "memory_$m node scripts/verify_memory.mjs app/packs/memories/$m/pack.json"; done
  echo "recover node tests/studio_recover.mjs $U/index.html"
  echo "behavior node tests/behavior_pack.mjs $U/index.html"
  echo "space node tests/export_space.mjs"
  echo "starter node tests/start_instance.mjs"
} | xargs -P 2 -L 1 sh -c 'n=$0; if "$@" > "logs/check/$n.txt" 2>&1; then echo "PASS $n"; else echo "FAIL $n  (logs/check/$n.txt)"; fi' | tee logs/check/all.txt
! grep -q ^FAIL logs/check/all.txt
