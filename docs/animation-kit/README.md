# Animation kit: painted comic reels

The owner's saved animated style ("Nobody is coming", "January 1st", "The body you want").
Look and story rules: `docs/PROMO_FORMAT.md`, section "Painted look". Exercise comparisons use `docs/exercise-reel/`.

## Owner's rules (28 Dec 2026)
- Voice must flow naturally. Write long, connected sentences, record each as one take, never cut a sentence into pieces. No awkward full stops.
- New footage and new people every time. Never reuse a clip from an earlier reel.
- Always ends on the burning logo, warfarefitness.com and "Join us".

## Steps
1. **Script**: a JSON list of sentences (`voice/example_lines.json`).
2. **Voice**: `voice/voice.py` records takes, `voice/pick.py` keeps the take that matches the words best, `voice/join.py` joins them, times every shot and caption on the spoken words, and only shortens breaths over 0.3 s.
3. **Footage**: `footage/find5.py` searches Pexels (free for business use), `dl5.py` downloads, `cfg.py` lists each shot (clip, start, brightness, zoom, length, needs a cut-out), `ext4.py` extracts frames at half speed, `rvm3.py` makes the cut-outs that let words sit behind people.
4. **Paint**: `paint/paint.py` repaints key frames. The prompt is the `P=` line in `paint/q.sh`. It uses the free FLUX.2 klein space first and falls back to the same model locally (about 10 minutes a picture). `skin.py` keeps skin tones true to the footage.
5. **Move**: `paint/run3.py` spreads each painting over the real movement with ebsynth, `up.py` enlarges and sharpens.
6. **Build**: `build/build.sh` runs steps 5 and 6: `gen3.py` builds the timeline page from a shot list (`build/example_*.js`), `wsnd.py` makes the music and hits.

The scripts are working copies and use paths from the machine they ran on. Not stored here because of size: footage, the model files (FLUX.2 klein 4B, Qwen3-4B Q4_K_M, its VAE), ebsynth, the RVM cut-out model, the voice sample `ref_am_onyx.wav`, the app screens and the burning logo frames.
