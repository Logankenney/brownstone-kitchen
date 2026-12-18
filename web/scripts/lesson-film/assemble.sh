#!/bin/bash
# Put the pilot together: title card, four rendered shots with day chips, end card, voiceover; then a captioned review copy.
set -e; cd /tmp/film; mkdir -p seg
ff="ffmpeg -hide_banner -loglevel error -y"
enc="-c:v libx264 -preset slow -crf 19 -pix_fmt yuv420p -r 24"
fade() { echo "fade=t=in:st=0:d=0.35,fade=t=out:st=$(python3 -c "print($1-0.35)"):d=0.35"; }
$ff -loop 1 -t 4 -i title.png -vf "$(fade 4)" $enc seg/0.mp4
$ff -loop 1 -t 3.5 -i end.png -vf "$(fade 3.5)" $enc seg/5.mp4
# a: 12 fps, smoothed to 24
$ff -framerate 12 -i frames/a_%04d.png -i chip-d1.png -filter_complex "[0]minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:vsbmc=1[v];[v][1]overlay=36:28,$(fade 14)" -t 14 $enc seg/1.mp4
# b, c, d: 8 fps time-lapse, held to 24
$ff -framerate 8 -i frames/b_%04d.png -i chip-d2.png -i chip-d3.png -filter_complex "[0]fps=24[v];[v][1]overlay=36:28:enable='lt(t,4.6)'[w];[w][2]overlay=36:28:enable='gte(t,4.6)',$(fade 17)" -t 17 $enc seg/2.mp4
$ff -framerate 8 -i frames/c_%04d.png -i chip-d45.png -filter_complex "[0]fps=24[v];[v][1]overlay=36:28,$(fade 8)" -t 8 $enc seg/3.mp4
$ff -framerate 8 -i frames/d_%04d.png -i chip-d6.png -filter_complex "[0]fps=24[v];[v][1]overlay=36:28,$(fade 10.5)" -t 10.5 $enc seg/4.mp4
printf "file 'seg/%s.mp4'\n" 0 1 2 3 4 5 > list.txt
$ff -f concat -safe 0 -i list.txt -c copy seg/video.mp4
$ff -i seg/video.mp4 -i voiceover.wav -c:v copy -c:a aac -b:a 160k -ar 48000 -shortest -movflags +faststart first-grow.mp4
# review copy with the captions burned in
mkdir -p fonts && cp /tmp/fonts/archivo-600.ttf fonts/
$ff -i first-grow.mp4 -vf "subtitles=first-grow.vtt:fontsdir=fonts:force_style='FontName=Archivo SemiBold,FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H80000000,BorderStyle=3,Outline=6,Shadow=0,MarginV=34'" -c:v libx264 -preset slow -crf 20 -pix_fmt yuv420p -c:a copy -movflags +faststart first-grow-captioned.mp4
$ff -ss 30 -i first-grow.mp4 -frames:v 1 -q:v 3 first-grow.jpg
ls -la first-grow*
