#!/bin/sh
# Turns filmed frames into the start page's loops: sh tools/loops.sh frames-dir name poster-frame
f=$1/$2; n=$(ls $f | wc -l); end=$(echo "$n/30-0.35" | bc -l)
ffmpeg -v error -y -framerate 30 -i $f/%04d.jpg -vf "scale=640:-2:flags=lanczos,fade=in:0:9:color=0x0d1a4a,fade=out:st=$end:d=0.35:color=0x0d1a4a,format=yuv420p" -c:v libx264 -preset slow -crf ${CRF:-25} -movflags +faststart -an public/start/$2.mp4
ffmpeg -v error -y -i $f/$3.jpg -vf scale=640:-2 -c:v libwebp -quality 80 public/start/$2.webp
ls -la public/start/$2.*
