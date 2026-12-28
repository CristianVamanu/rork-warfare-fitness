cd /tmp/claude-0/s/417933274276/scratchpad/fx
P="Redraw this photo as a hand-painted digital illustration in the style of a modern open-world crime video game loading screen. Clean confident black ink contour lines, smooth cel-shaded skin with crisp hard-edged shadow shapes, warm peach sunlight on one side and soft violet shadows on the other, detailed realistic face and hands, sharp fabric folds. Keep the same person, same face, exactly the same natural skin tone, same pose, same clothes and same framing. Keep the original background exactly: the same place, same objects and same layout, fully painted in the same inked illustration style with crisp detail. Highly detailed professional cover art, sharp, no added text, no logos."
for k in open ask fat rope walk win door face how who m1 m2 m3 bed dawn storm rain fin tired self mir bec n1 n2 n3 log arms; do
[ -s pw/$k.png ] && continue
i=$(printf %03d $(python3 -c "import json;print(json.load(open('pickW.json'))['$k'])"))
ffmpeg -nostdin -v error -y -i ../wh/f/W$k/$i.jpg -vf scale=432:768:flags=lanczos pw/in_$k.png
sd/build/bin/sd-cli --diffusion-model m.gguf --llm q.gguf --vae vae.safetensors -r pw/in_$k.png -p "$P" --cfg-scale 1 --steps 4 -W 432 -H 768 -t 4 --seed 7 -o pw/t_$k.png > pw/log.txt 2>&1 && mv pw/t_$k.png pw/$k.png && echo "$(date +%T) $k" >> pw/done.txt
done
