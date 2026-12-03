#!/usr/bin/env bash
# Render the full 3D Dhaagu set. Needs Blender 4.2 LTS (free): set BLENDER=/path/to/blender.
#   stills: out/stills/<look>.png   1024 px, transparent, 128 samples (about 1.5 min each on 4 CPU cores)
#   loops:  out/loops/<pose>/####.png  320 px, 48 frames at 24 fps (seamless), then pack.py makes WebP
set -euo pipefail
B=${BLENDER:-blender}
HERE=$(cd "$(dirname "$0")" && pwd)
OUT=${OUT:-$HERE/out}
mkdir -p "$OUT/stills" "$OUT/loops"
if [ "${SKIP_STILLS:-0}" != 1 ]; then
  for look in hello happy point think panic smug cool celebrate love sleepy facepalm ca-mode done sad; do
    "$B" -b -P "$HERE/dhaagu3d.py" -- --look "$look" --out "$OUT/stills/$look.png" --size "${SIZE:-1024}" --samples "${SAMPLES:-128}" >/dev/null
    echo "still $look"
  done
fi
# app pose -> look and motion
for spec in idle:happy:base wave:hello:wave point:point:point think:think:think cheer:celebrate:cheer sleep:sleepy:sleep; do
  IFS=: read -r pose look move <<<"$spec"
  mkdir -p "$OUT/loops/$pose"
  "$B" -b -P "$HERE/dhaagu3d.py" -- --look "$look" --anim "$move" --frames 48 --out "$OUT/loops/$pose/" --size "${LOOP_SIZE:-320}" --samples "${LOOP_SAMPLES:-24}" >/dev/null
  echo "loop $pose"
done
