"""Soundtrack for the Marcus cartoon reel (marcus.html), 49.5 s. python score_marcus.py out.wav
All synthesised here with numpy, timed to the film's scenes:
  0-14.5   soft sad pad, Am-F-Dm-E
  16.6-    hopeful C-G-Am-F once the app opens (2 s a chord, 120 bpm)
  19-      kick on every beat; hats and claps from the montage (24 s)
  28.5-30  riser into the ranks; a ding per badge, rising
  dings for the achievement toast and the phone taps, a whoosh on every cut,
  a big final chord on the end card. Soft-limited and normalised so it never clips."""
import sys, wave, numpy as np
SR = 48000; DUR = 49.5; N = int(SR * DUR); t = np.arange(N) / SR
rng = np.random.default_rng(11)
L = np.zeros(N); R = np.zeros(N)

def add(sig, at=0.0, pan=0.0, g=1.0):
    i = int(at * SR); n = min(len(sig), N - i)
    if n <= 0: return
    L[i:i + n] += sig[:n] * g * (1 - max(pan, 0)); R[i:i + n] += sig[:n] * g * (1 + min(pan, 0))

def env_ar(n, a, r):
    e = np.ones(n); ai = int(a * SR); ri = int(r * SR)
    if ai: e[:ai] = np.linspace(0, 1, ai)
    if ri: e[-ri:] *= np.linspace(1, 0, ri)
    return e

def lp(x, k): return np.convolve(x, np.ones(k) / k, mode='same')
NOTE = lambda m: 440 * 2 ** ((m - 69) / 12)

def pad(midis, dur, at, g, bright=0.3):
    n = int(dur * SR); tt = np.arange(n) / SR; s = np.zeros(n)
    for m in midis:
        f = NOTE(m)
        for det in (-0.12, 0.12):
            ph = 2 * np.pi * f * (1 + det / 100) * tt
            s += np.sin(ph) + bright * np.sin(2 * ph) * 0.5
    s /= len(midis) * 2
    add(s * env_ar(n, 0.8, 0.9), at, 0, g)

# ── sad pad, Am F Dm E ──
sad = [[57, 60, 64, 69], [53, 57, 60, 65], [50, 53, 57, 62], [52, 56, 59, 64]]
for i, ch in enumerate(sad):
    pad(ch, 4.4, i * 3.65, 0.16, 0.15)
    add(np.sin(2 * np.pi * NOTE(ch[0] - 12) * np.arange(int(4 * SR)) / SR) * env_ar(int(4 * SR), 0.5, 1.5), i * 3.65, 0, 0.08)
# a quiet bridge under the download
pad([60, 64, 67], 2.6, 14.4, 0.07, 0.1)

# ── hopeful C G Am F from the app opening ──
hope = [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]]
start = 16.6; bar = 2.0
k = 0
while start + k * bar < 44.5:
    ch = hope[k % 4]; at = start + k * bar
    pad(ch, bar + 0.6, at, 0.13, 0.35)
    # bass on the beat once the drums are in
    n = int(bar * SR); tt = np.arange(n) / SR
    bass = np.sin(2 * np.pi * NOTE(ch[0] - 24) * tt) * (0.6 + 0.4 * np.exp(-((tt % 0.5) * 6)))
    add(bass * env_ar(n, 0.02, 0.1), at, 0, 0.16 if at >= 19 else 0.07)
    # a plucked arpeggio
    if at >= 24:
        for j, m in enumerate([ch[0], ch[1], ch[2], ch[3], ch[2], ch[1], ch[2], ch[3]]):
            n2 = int(0.24 * SR); tt2 = np.arange(n2) / SR
            add(np.sin(2 * np.pi * NOTE(m + 12) * tt2) * np.exp(-tt2 * 14), at + j * 0.25, 0.25 if j % 2 else -0.25, 0.05)
    k += 1

# ── drums at 120 bpm ──
def kick(at, g=1.0):
    n = int(0.35 * SR); tt = np.arange(n) / SR
    add(np.sin(2 * np.pi * (48 + 110 * np.exp(-tt * 30)) * tt) * np.exp(-tt * 9), at, 0, 0.42 * g)
def hat(at, g=1.0):
    n = int(0.06 * SR); x = rng.standard_normal(n); x = x - lp(x, 4)
    add(x * np.exp(-np.arange(n) / SR * 70), at, 0.3, 0.05 * g)
def clap(at, g=1.0):
    n = int(0.22 * SR); x = rng.standard_normal(n); x = x - lp(x, 18)
    e = np.exp(-np.arange(n) / SR * 22)
    for d in (0, 0.012, 0.024): add(x * e, at + d, -0.1, 0.07 * g)
b = 19.0
while b < 44.45:
    kick(b)
    if b >= 24:
        hat(b + 0.25); hat(b + 0.5, 0.6); hat(b + 0.75)
        if int(round((b - 19) * 2)) % 4 == 2: clap(b)
    b += 0.5

# ── effects ──
def ding(at, f, g=0.22, pan=0.0, dec=3.0):
    n = int(1.4 * SR); tt = np.arange(n) / SR
    s = (np.sin(2 * np.pi * f * tt) + 0.5 * np.sin(2 * np.pi * f * 2.01 * tt) + 0.25 * np.sin(2 * np.pi * f * 3 * tt)) * np.exp(-tt * dec)
    add(s * env_ar(n, 0.003, 0.05), at, pan, g)
def click(at):
    n = int(0.03 * SR); x = rng.standard_normal(n) * np.exp(-np.arange(n) / SR * 200)
    add(x, at, 0, 0.12); ding(at + 0.005, 1760, 0.07, 0.2, 9)
def whoosh(at, g=0.1, dur=0.45):
    n = int(dur * SR); x = rng.standard_normal(n); tt = np.arange(n) / SR
    e = np.sin(np.pi * tt / dur) ** 2
    out = np.zeros(n); kk = np.clip((tt / dur * 30).astype(int) + 3, 3, 40)
    for kv in np.unique(kk):
        m = kk == kv; out[m] = lp(x, int(kv))[m]
    add(out * e, at - dur * 0.6, 0, g)
def riser(a, b, g):
    n = int((b - a) * SR); tt = np.arange(n) / SR; d = tt / (b - a)
    s = (rng.standard_normal(n) * 0.4 + np.sin(2 * np.pi * np.cumsum(200 + 1600 * d ** 2) / SR) * 0.6) * d ** 2
    add(lp(s, 5), a, -0.2, g); add(lp(np.roll(s, 300), 5), a, 0.2, g)
def boom(at, g=1.0):
    n = int(1.6 * SR); tt = np.arange(n) / SR
    add(np.sin(2 * np.pi * (42 + 60 * np.exp(-tt * 14)) * tt) * np.exp(-tt * 2.4), at, 0, 0.5 * g)

for c in [5, 9.5, 14.5, 19, 24, 25.5, 27, 28.5, 30, 35, 40, 44.5]: whoosh(c, 0.12 if c != 30 else 0.18)
boom(12.7, 0.8); ding(12.7, 220, 0.1, 0, 2)                  # "Enough."
for tap in [15.5, 16.6, 18.6]: click(tap)                      # phone taps
ding(21.5, 1318.5, 0.2); ding(21.62, 1975.5, 0.14)             # achievement toast
riser(28.4, 30.0, 0.2)
for i, at in enumerate([30.66, 31.66, 32.66, 33.66]):          # badges, rising
    f = NOTE(72 + [0, 4, 7, 12][i]); ding(at, f, 0.22 + 0.03 * i); boom(at, 0.5 + 0.15 * i)
whoosh(35.1, 0.15, 0.6)
# final chord on the end card
for m, pan in [(48, 0), (55, -0.2), (60, 0.2), (64, -0.3), (67, 0.3), (72, 0)]:
    n = int(5.0 * SR); tt = np.arange(n) / SR
    s = (np.sin(2 * np.pi * NOTE(m) * tt) + 0.3 * np.sin(4 * np.pi * NOTE(m) * tt)) * np.exp(-tt * 0.55)
    add(s * env_ar(n, 0.01, 0.4), 44.7, pan, 0.09)
boom(44.7, 1.1); ding(44.7, NOTE(84), 0.12, 0, 1.2)

mix = np.stack([L, R], 1)
fade = np.clip((DUR - t) / 1.2, 0, 1) * np.clip(t / 0.1, 0, 1)
mix *= fade[:, None]
mix = np.tanh(mix * 1.4); mix /= np.max(np.abs(mix)) / 0.89
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype('<i2').tobytes())
print('wrote', sys.argv[1], 'peak', round(float(np.max(np.abs(mix))), 3))
