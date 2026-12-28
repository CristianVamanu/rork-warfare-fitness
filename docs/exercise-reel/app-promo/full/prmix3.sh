cd /tmp/claude-0/s/417933274276/scratchpad/ttf; ../pr/tts/v/bin/python rs.py promo3; O=../an/out/z8/WF_Full_App_Promo_v2; mkdir -p $O
ffmpeg -nostdin -v error -y -i rr/promo3.wav -i rr/promo3_vo.wav -filter_complex "[1]asplit[v][k];[0]volume=.55[m];[m][k]sidechaincompress=threshold=.03:ratio=5:attack=15:release=250[d];[d][v]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5[a];[1]volume=1[x]" -map "[a]" -ar 48000 -ac 2 rr/pm.wav -map "[x]" -ar 48000 rr/pn.wav 2>&1 | tail -2
ffmpeg -nostdin -v error -y -framerate 30 -i rr/promo3/%04d.jpg -i rr/pm.wav -c:v libx264 -crf 16 -preset medium -pix_fmt yuv420p -c:a aac -b:a 256k -shortest -movflags +faststart $O/With_Music.mp4
ffmpeg -nostdin -v error -y -i $O/With_Music.mp4 -i rr/pn.wav -map 0:v -map 1:a -c:v copy -af loudnorm=I=-14:TP=-1.5 -ar 48000 -c:a aac -b:a 256k -movflags +faststart $O/No_Music.mp4
for f in With_Music No_Music; do ffprobe -v error -show_entries format=duration,size -of csv=p=0 $O/$f.mp4; ffmpeg -nostdin -i $O/$f.mp4 -af ebur128 -f null - 2>&1 | grep "I:" | tail -1; done
ffmpeg -nostdin -v error -y -i $O/With_Music.mp4 -vf "fps=1.25,scale=200:-1,tile=12x4" -frames:v 1 ../ref9/prs.jpg
