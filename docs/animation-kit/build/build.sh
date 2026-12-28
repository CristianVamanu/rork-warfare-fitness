# build.sh R name : moving paintings -> finished reel
set -u; S=/tmp/claude-0/s/417933274276/scratchpad; R=$1; N=$2; export NODE_PATH=$(npm root -g); PY=$S/an/ve/bin/python; cd $S/eb
for i in $(seq 100); do [ -e go_$R ] && break; sleep 15; done
$PY -c "import json;print('\n'.join(json.load(open('plan_$R.json'))))" | xargs -P4 -I{} $PY run3.py $R {}
for k in $($PY -c "import json;print(' '.join(json.load(open('plan_$R.json'))))"); do rm -rf ../wh/c/$R$k ../wh/cut/$R$k; mkdir -p ../wh/c/$R$k; done
for w in 0 1 2 3; do $PY up.py $R $w/4 & done; wait; echo "moving done $(date +%T)"
cd $S/wh; $PY cut3.py $R; $PY cj.py
if [ $R = A ]; then $PY genA.py; else G='stop done plan'; [ $R = N ] && G='good m1 again'; [ $R = V ] && G="$(cat ../eb/bgV)"; for i in 1 2 3; do k=$(echo $G | cut -d' ' -f$i); $PY -c "import cv2;cv2.imwrite('bg/${R}g$i.jpg',cv2.GaussianBlur(cv2.imread('c/$R$k/005.jpg'),(0,0),5),[1,92])"; done; $PY gen3.py $R; fi
cd $S/pr; rm -rf h/Q$R/raw h/Q$R/post h/Q$R/cap; mkdir -p h/Q$R/raw h/Q$R/post h/Q$R/cap
node w${R}shot.cjs cap; tts/v/bin/python wsnd.py $R
for w in 0 1 2 3; do node w${R}shot.cjs all $w/4 & done; wait
for w in 0 1 2 3; do $PY w${R}post.py $w/4 & done; wait; $PY w${R}post.py 0/1
echo "raw $(ls h/Q$R/raw/*.jpg|wc -l) post $(ls h/Q$R/post|wc -l) small $(find h/Q$R/post -size -6k|wc -l)"
O=$S/an/out/z8/WF_$N; mkdir -p $O
ffmpeg -nostdin -y -v error -framerate 30 -i h/Q$R/post/%04d.jpg -c:v libx264 -preset medium -crf 17 -maxrate 16M -bufsize 32M -vf "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p" -colorspace bt709 -color_primaries bt709 -color_trc bt709 h/Q$R/v.mp4
for a in mix:With_Music nm:No_Music; do f=$O/${a#*:}.mp4; ffmpeg -nostdin -y -v error -i h/Q$R/v.mp4 -i h/Q$R/${a%:*}.wav -map 0:v -map 1:a -c:v copy -af "loudnorm=I=-14:TP=-2:LRA=9,alimiter=limit=0.8:level=0,apad" -ar 48000 -c:a aac -b:a 256k -shortest -movflags +faststart $f; ffprobe -v error -show_entries format=duration,size -of csv=p=0 $f; ffmpeg -nostdin -hide_banner -i $f -af ebur128=peak=true -f null - 2>&1 | grep -E "I:|Peak:"|tail -2; done
ffmpeg -nostdin -v error -y -i $O/With_Music.mp4 -vf "fps=2,scale=150:-1,tile=14x9" -frames:v 1 $S/wh/fin$R.jpg; vv/a/bin/python ../ref/w.py $O/With_Music.mp4
echo "BUILT $R $(date +%T)"
