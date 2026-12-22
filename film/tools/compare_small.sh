#!/usr/bin/env bash
# Whole frames of the master (m-*) and of the small copy (c-*) at the same moments, plus the four moments where the copy is least like the master.   usage: compare_small.sh MASTER COPY OUTDIR "t1 t2 ..."
set -euo pipefail
M=$1; C=$2; D=$3; TS=$4; mkdir -p "$D"
pair() { for f in m c; do [ $f = m ] && I=$M || I=$C; ffmpeg -y -loglevel error -ss "$1" -i "$I" -frames:v 1 -pix_fmt yuvj444p -q:v 1 "$D/$f-$1.jpg"; done; }
for t in $TS; do pair "$t"; done
ffmpeg -loglevel error -i "$C" -i "$M" -filter_complex "[0:v]format=yuv420p,scale=1280:-2[a];[1:v]scale=1280:-2[b];[a][b]ssim=stats_file=$D/ssim.txt" -an -f null -
W=$(python3 - "$D/ssim.txt" <<'P'
import re, sys
v = [(float(re.search(r"All:([\d.]+)", l)[1]), int(re.search(r"n:(\d+)", l)[1]) - 1) for l in open(sys.argv[1])]
s = sorted(x for x, _ in v); print(f"likeness: middle {s[len(s)//2]:.4f}, lowest 1 percent {s[len(s)//100]:.4f}, lowest {s[0]:.4f}", file=sys.stderr)
pick = []
for x, n in sorted(v):
    if all(abs(n - m) > 90 for m in pick): pick.append(n); print(f"{x:.4f} at {n/30:.2f} s", file=sys.stderr)
    if len(pick) == 4: break
print(*[f"{n/30:.2f}" for n in pick])
P
)
for t in $W; do pair "$t"; done; ls "$D"
