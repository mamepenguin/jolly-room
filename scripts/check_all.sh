#!/bin/sh
# Every check on every instance, two at a time: once, before a release. While one works, only the check of what was changed.
#   sh scripts/check_all.sh [URL]          URL = where app/ is served; http://127.0.0.1:8795
# What each check said is in logs/check/<check>.txt. A room not drawn by app/js/studio/room.js has nothing these checks can ask: SKIP.
cd "$(dirname "$0")/.." || exit 1
U=${1:-http://127.0.0.1:8795}
rm -rf logs/check; mkdir -p logs/check
names() { for f in "$1"/*"$2"; do basename "$f" "$2"; done; }
# "room NAME", "instance NAME" or "skip NAME", a line each; a pack that cannot be read is left to its check to name
KINDS=$(node --input-type=module -e '
import fs from "node:fs";
import path from "node:path";
import { readPack } from "./scripts/packs.mjs";
const drawn = (file) => { try { return path.resolve(path.dirname(file), readPack(file).module) === path.resolve("app/js/studio/room.js"); } catch { return true; } };
const roomOf = (f) => { try { return path.resolve("app/instances", JSON.parse(fs.readFileSync(`app/instances/${f}`, "utf8")).packs.room); } catch { return null; } };
for (const r of fs.readdirSync("app/packs/rooms").filter((n) => !n.startsWith("."))) console.log(drawn(path.resolve("app/packs/rooms", r, "pack.json")) ? "room" : "skip room", r);
for (const f of fs.readdirSync("app/instances").filter((n) => n.endsWith(".json"))) { const room = roomOf(f); console.log(!room || drawn(room) ? "instance" : "skip instance", f.slice(0, -5)); }
') || exit 1
of() { echo "$KINDS" | sed -n "s/^$1 //p"; }
of skip | sed 's/^/SKIP /'
INSTANCES=$(of instance)
{
  for i in $(names app/instances .json); do echo "packs_$i node scripts/check_behavior.mjs $i"; done
  echo "overlay node tests/overlay.mjs"
  echo "stall node tests/stall.mjs"
  echo "slips node tests/check_behavior.mjs"
  for i in $INSTANCES; do echo "check_$i node scripts/check_instance.mjs $U $i"; done
  for i in $INSTANCES; do echo "ways_$i node tests/studio_ui.mjs $U/index.html $i"; done
  for r in $(of room); do echo "room_$r node tests/studio_pack.mjs $r"; done
  for m in $(names app/packs/memories ''); do echo "memory_$m node scripts/verify_memory.mjs app/packs/memories/$m/pack.json"; done
  echo "recover node tests/studio_recover.mjs $U/index.html"
  echo "behavior node tests/behavior_pack.mjs $U/index.html"
  echo "space node tests/export_space.mjs"
  echo "starter node tests/start_instance.mjs"
} | xargs -P 2 -L 1 sh -c 'n=$0; if "$@" > "logs/check/$n.txt" 2>&1; then echo "PASS $n"; else echo "FAIL $n  (logs/check/$n.txt)"; fi' | tee logs/check/all.txt
! grep -q ^FAIL logs/check/all.txt
