#!/usr/bin/env bash
# Puts redrawn frames into the finished film: frames from..to-1 come from parts/part-patch.mp4, the rest and the sound from before/film.mp4.
set -euo pipefail
g() { python3 -c "import json,sys;print(json.loads(sys.argv[1])['patch'][sys.argv[2]])" "$CFGJ" "$1"; }
CFGJ="$1"; A=$(g from); B=$(g to); mkdir -p out; O=before/film.mp4; P=parts/part-patch.mp4
n() { ffprobe -v error -count_packets -select_streams v -show_entries stream=nb_read_packets -of csv=p=0 "$1"; }
WAS=$(n $O); [ "$(n $P)" -ge $((B-A)) ] || { echo "the patch has $(n $P) frames, not $((B-A))"; exit 1; }
ffmpeg -y -loglevel error -i $O -i $P -filter_complex "[0:v]split[x][y];[x]trim=end_frame=$A,setpts=PTS-STARTPTS[a];[1:v]trim=end_frame=$((B-A)),setpts=PTS-STARTPTS[b];[y]trim=start_frame=$B,setpts=PTS-STARTPTS[c];[a][b][c]concat=n=3:v=1:a=0[v]" \
  -map "[v]" -map 0:a -c:a copy -r 30 -c:v libx264 -preset slow -crf 14 -pix_fmt yuv420p -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart out/film.mp4
[ "$(n out/film.mp4)" = "$WAS" ] || { echo "$(n out/film.mp4) frames now, $WAS before"; exit 1; }
# every frame outside the patch must still be the old one: list the worst likeness inside and outside
ffmpeg -loglevel error -i out/film.mp4 -i $O -filter_complex "[0:v]scale=640:-2[p];[1:v]scale=640:-2[q];[p][q]ssim=stats_file=ssim.txt" -f null -
python3 - "$A" "$B" <<'P' | tee -a "$GITHUB_STEP_SUMMARY"
import re, sys
a, b = map(int, sys.argv[1:]); v = [(float(re.search(r"All:([\d.]+)", l)[1]), int(re.search(r"n:(\d+)", l)[1]) - 1) for l in open("ssim.txt")]
out = [x for x in v if not a <= x[1] < b]; ins = [x for x in v if a <= x[1] < b]
print("lowest likeness outside the patch (value, frame):", min(out), "| inside:", min(ins))
if min(out)[0] < 0.97: print("LOOK AGAIN: a frame outside the patch changed")
P
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,nb_frames -show_entries format=duration,size -of default=nw=1 out/film.mp4 | tee -a "$GITHUB_STEP_SUMMARY"
ffmpeg -y -loglevel error -i out/film.mp4 -vf "select='between(n,$A-10,$B+9)*not(mod(n-$A+10,8))',scale=960:-1,tile=3x4:padding=6:color=white" -vsync 0 -frames:v 1 -q:v 3 out/patch-sheet.jpg
ffmpeg -y -loglevel error -i out/film.mp4 -vf scale=1280:-2 -c:v libx264 -preset veryfast -crf 25 -c:a aac -b:a 128k -movflags +faststart out/film-preview.mp4
