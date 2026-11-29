"""Sound for the 10 s gym-bro test: a plucky walking bass and brushes at 100 bpm under one
effect per event (whoosh on each whip, sting on the shock, chime on 3:00, hit on the finger snap,
a ding on the wink), soft-limited so it never clips. python gymbro_sound.py out.wav"""
import sys, wave, numpy as np
SR = 48000; DUR = 10.0; N = int(SR * DUR); rng = np.random.default_rng(5)
L = np.zeros(N); R = np.zeros(N)
def add(x, at, g=1., pan=0.):
    i = int(at * SR); n = min(len(x), N - i)
    if n > 0: L[i:i+n] += x[:n] * g * (1 - max(pan, 0)); R[i:i+n] += x[:n] * g * (1 + min(pan, 0))
def tone(f, d, dec):
    t = np.arange(int(d * SR)) / SR; return np.sin(2 * np.pi * f * t) * np.exp(-t * dec)
NOTE = lambda m: 440 * 2 ** ((m - 69) / 12)
beat = 60 / 100
bass = [45, 48, 50, 52, 53, 52, 50, 48]
for i in range(int(DUR / beat)):
    at = i * beat; m = bass[i % 8]
    add(tone(NOTE(m), .5, 7), at, .28); add(tone(NOTE(m + 12), .3, 12), at, .08)
    n = int(.08 * SR); x = rng.standard_normal(n); x -= np.convolve(x, np.ones(6) / 6, 'same')
    add(x * np.exp(-np.arange(n) / SR * 40), at + beat / 2, .05, .3)
    if i % 2 == 1:
        n = int(.18 * SR); x = rng.standard_normal(n) * np.exp(-np.arange(n) / SR * 18); add(x, at, .05, -.2)
def whoosh(at, g=.14, d=.4):
    n = int(d * SR); x = rng.standard_normal(n); t = np.arange(n) / SR
    y = np.convolve(x, np.ones(9) / 9, 'same') * np.sin(np.pi * t / d) ** 2; add(y, at - d * .6, g)
for c in (2.4, 4.8, 7.4): whoosh(c)
for k, m in enumerate([79, 82, 86]): add(tone(NOTE(m), 1.2, 3), 1.0 + k * .03, .14)                 # shock sting
add(np.sin(2*np.pi*np.cumsum(np.linspace(300, 120, int(.5*SR)))/SR) * np.exp(-np.arange(int(.5*SR))/SR*5), 1.0, .2)
for m in (84, 88, 91): add(tone(NOTE(m), 1.5, 2.5), 4.25, .1)                                           # chime on 3:00
t = np.arange(int(.3 * SR)) / SR; add(np.sin(2*np.pi*(60 + 120*np.exp(-t*30))*t) * np.exp(-t*12), 5.0, .4)   # hit, finger up
add(tone(NOTE(93), .8, 5), 8.7, .14); add(tone(NOTE(100), .6, 6), 8.76, .08)                            # wink ding
for k in range(3): add(tone(NOTE(72 + k * 4), .25, 14), 6.5 + k * .09, .07)                              # chuckle blips
mix = np.stack([L, R], 1); mix *= np.clip((DUR - np.arange(N) / SR) / .5, 0, 1)[:, None]
mix = np.tanh(mix * 1.3); mix /= np.max(np.abs(mix)) / .89
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype('<i2').tobytes())
