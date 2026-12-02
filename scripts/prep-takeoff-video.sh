#!/usr/bin/env bash
# Transcode any source clip to the take-off spec in public/video/README.md:
#   ≤ 8 s · 1280×720 · H.264 Baseline yuv420p · no audio · faststart · ≤ 2.5 MB, plus a poster frame.
# Usage: scripts/prep-takeoff-video.sh <input> [start-seconds] [length-seconds ≤ 8]
# Only use footage you have the right to publish (see the licence section of that README).
set -euo pipefail

in="${1:-}"; start="${2:-0}"; len="${3:-8}"
if [ -z "$in" ] || [ ! -f "$in" ]; then
  echo "usage: $0 <input video> [start-seconds] [length-seconds, at most 8]" >&2; exit 2
fi
command -v ffmpeg >/dev/null || { echo "ffmpeg is not installed" >&2; exit 2; }
if awk "BEGIN { exit !($len > 8 || $len <= 0) }"; then echo "length must be between 0 and 8 seconds" >&2; exit 2; fi

root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/public/video"; mkdir -p "$out"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
max=$((2500 * 1000))   # 2.5 MB
# a portrait clip (phone footage) is not cropped: it is centred on a blurred, darkened copy of itself for the
# 16:9 projector, and also written as takeoff-portrait.mp4 (720×1280) for phones held upright
w=$(ffprobe -v error -select_streams v:0 -show_entries stream=width -of csv=p=0 "$in"); h=$(ffprobe -v error -select_streams v:0 -show_entries stream=height -of csv=p=0 "$in")
portrait=0; [ "$h" -gt "$w" ] && portrait=1
if [ "$portrait" = 1 ]; then
  vf="split[a][b];[a]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,boxblur=24:2,eq=brightness=-0.12:saturation=0.85[bg];[b]scale=-2:720[fg];[bg][fg]overlay=(W-w)/2:0,fps=30,format=yuv420p"
else
  vf="scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=30,format=yuv420p"
fi

for crf in 23 25 27 29 31 33 35; do
  ffmpeg -hide_banner -loglevel error -y -ss "$start" -i "$in" -t "$len" -an -sn -dn -map_metadata -1 -map 0:v:0 \
    -vf "$vf" -c:v libx264 -profile:v baseline -level 3.1 -preset slow -crf "$crf" -g 30 \
    -movflags +faststart "$tmp/takeoff.mp4"
  size=$(wc -c < "$tmp/takeoff.mp4")
  [ "$size" -le "$max" ] && break
done
if [ "$size" -gt "$max" ]; then echo "could not get under 2.5 MB (got $size bytes) — use a shorter or calmer clip" >&2; exit 1; fi

ffmpeg -hide_banner -loglevel error -y -i "$tmp/takeoff.mp4" -frames:v 1 -q:v 4 -update 1 "$tmp/takeoff.jpg"
mv "$tmp/takeoff.mp4" "$out/takeoff.mp4"; mv "$tmp/takeoff.jpg" "$out/takeoff.jpg"
if [ "$portrait" = 1 ]; then
  for crf in 24 27 30 33; do
    ffmpeg -hide_banner -loglevel error -y -ss "$start" -i "$in" -t "$len" -an -sn -dn -map_metadata -1 -map 0:v:0 \
      -vf "scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,fps=30,format=yuv420p" -c:v libx264 -profile:v baseline -level 3.1 -preset slow -crf "$crf" -g 30 \
      -movflags +faststart "$tmp/takeoff-portrait.mp4"
    [ "$(wc -c < "$tmp/takeoff-portrait.mp4")" -le "$max" ] && break
  done
  mv "$tmp/takeoff-portrait.mp4" "$out/takeoff-portrait.mp4"
  echo "also wrote $out/takeoff-portrait.mp4 for phones held upright"
else
  rm -f "$out/takeoff-portrait.mp4"
fi

dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out/takeoff.mp4" 2>/dev/null || echo "?")
echo "wrote $out/takeoff.mp4  (${dur}s, $size bytes, crf $crf) and takeoff.jpg"
echo "Remember to fill in the credit block in public/video/README.md."
