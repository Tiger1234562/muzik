#!/usr/bin/env bash
# Generates the small audio files the tests import (needs ffmpeg).
set -euo pipefail
out="${1:-$(dirname "$0")/.out/media}";mkdir -p "$out";cd "$out"
ff(){ ffmpeg -hide_banner -loglevel error -y "$@"; }
ff -f lavfi -i "color=c=0xd0304a:s=300x300" -frames:v 1 red.png
ff -f lavfi -i "color=c=0x2060d0:s=300x300" -frames:v 1 blue.png
song(){ # file seconds freq cover title artist album track
  local f=$1 s=$2 hz=$3 cov=$4;shift 4
  if [ "$cov" = - ]; then
    ff -f lavfi -i "sine=frequency=$hz:duration=$s" -ac 2 -b:a 96k -metadata title="$1" -metadata artist="$2" -metadata album="$3" -metadata track="$4" "$f"
  else
    ff -f lavfi -i "sine=frequency=$hz:duration=$s" -i "$cov" -map 0:a -map 1:v -c:v mjpeg -disposition:v attached_pic -id3v2_version 3 -ac 2 -b:a 96k \
      -metadata title="$1" -metadata artist="$2" -metadata album="$3" -metadata track="$4" "$f"
  fi
}
song a.mp3 12 330 red.png "Song A" "Band X" "Album One" 1
song b.mp3 12 392 red.png "Song B" "Band X" "Album One" 2
song c.mp3 12 440 red.png "Song C" "Band X" "Album One" 3
song d.mp3 10 523 blue.png "Song D" "Solo Y" "Album Two" 1
song e.mp3 10 587 blue.png "Song E" "Solo Y" "Album Two" 2
song short.mp3 1.2 700 - "Tiny Jingle" "Band X" "Shorts" 1
song topic.mp3 8 250 - "Topic Song" "Cool Artist - Topic" "Uploads" 1
song xss.mp3 8 280 - '<img src=x onerror="window.__xss=1">' '<b onmouseover=alert(1)>Evil</b>' 'X"><svg onload=window.__xss=2>' 1
# no tags at all: title and artist have to come from the file name
for n in "01 - Quiet Song" "50 Men - Loud Song" "03. Duo Z - Third Song"; do
  ff -f lavfi -i "sine=frequency=300:duration=6" -ac 2 -b:a 96k -map_metadata -1 "$n.mp3"
done
printf '[00:00.50]first line\n[00:03.00]second line\n[00:06.00]third line\n' > a.lrc
rm -f red.png blue.png
ls
