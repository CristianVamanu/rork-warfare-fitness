# The figure on Progress

`reference.jpg` is the owner's picture: him and her, front, side and back. The app shows those pictures as they are.

    pip install numpy scipy opencv-python numba
    cd <an empty folder>
    python <repo>/scripts/progress-figure/build.py male && python <repo>/scripts/progress-figure/build.py female
    python <repo>/scripts/progress-figure/cut.py

- `build.py` lines the old body scan (in git history at 80dd34d) up with the pictures, only to learn where each muscle is.
- `cut.py` cuts the six pictures out and writes them (`cut-<who>-<0 front, 1 side, 2 back>.webp`) with their muscle numbers (`-m.png`).
  Copy them to `public/progress/figure-<who>-<view>.webp` and `-muscles.png`.
