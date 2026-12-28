cd /tmp/claude-0/s/417933274276/scratchpad/ttf; export NODE_PATH=$(npm root -g); rm -rf rr/promo3
for w in 0 1 2; do node reel.cjs promo3 $w 3 & done; wait; echo RENDERED $(ls rr/promo3 | wc -l)
