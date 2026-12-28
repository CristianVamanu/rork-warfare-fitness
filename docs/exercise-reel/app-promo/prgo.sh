cd /tmp/claude-0/s/417933274276/scratchpad/ttf; export NODE_PATH=$(npm root -g); rm -rf rr/promo
for w in 0 1 2; do node reel.cjs promo $w 3 & done; wait; echo RENDERED $(ls rr/promo | wc -l)
