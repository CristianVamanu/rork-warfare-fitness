"""10-second test Short: a gym bro on rest times (Schoenfeld et al., 2016).
python gymbro_test.py <workdir>   -> <workdir>/frames/*.png, test.wav, gymbro_test.mp4
Parts are SVG (gymbro.py), rasterised once by rsvg-convert at 2x, rigged and moved per frame with
one affine transform each, then the whole frame gets the old-cartoon finish and the captions go on last."""
import sys, os, subprocess, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy.ndimage import gaussian_filter, shift as ndshift
sys.path.insert(0, os.path.dirname(__file__))
from kit import raster, INK
import gymbro as G

OUT = sys.argv[1]; os.makedirs(f'{OUT}/frames', exist_ok=True)
W, H, FPS, DUR = 1080, 1920, 30, 10.0
NF = int(DUR * FPS)
FONT = ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-Black.otf', 92)
FONT_RD = ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-Black.otf', 120)

# ── assets, rasterised once ──
print('rasterising parts…')
HEADS = {e: raster(G.head(e), 2) for e in ['neutral', 'blink', 'shock', 'smug', 'wink']}
BODY = raster(G.body(), 2)
ARMS = {('down', True): raster(G.arm('down', True, 'aDL'), 2), ('down', False): raster(G.arm('down', False, 'aDR'), 2),
        ('up', True): raster(G.arm('up', True, 'aUL'), 2), ('up', False): raster(G.arm('up', False, 'aUR'), 2),
        ('point', True): raster(G.arm('point', True, 'aPL'), 2)}
PIVOT = {'down': (300, 140), 'up': (300, 800), 'point': (300, 600)}
SZ = 1.5
BACK = raster(G.set_back(), SZ); MID = raster(G.set_mid(), SZ); FRONT = raster(G.set_front(), SZ)
SETBLUR = BACK.copy(); SETBLUR.alpha_composite(MID); SETBLUR = SETBLUR.filter(ImageFilter.GaussianBlur(14))
WATCH = raster(G.stopwatch(), 2)

# ── matrices ──
def T(x, y): return np.array([[1, 0, x], [0, 1, y], [0, 0, 1.]])
def S(s, sy=None): return np.array([[s, 0, 0], [0, s if sy is None else sy, 0], [0, 0, 1.]])
def R(deg):
    a = np.radians(deg); c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.]])
def cam(cx, cy, z, rot=0): return T(W / 2, H / 2) @ R(rot) @ S(z) @ T(-cx, -cy)
def put(frame, img, M):
    inv = np.linalg.inv(M)
    lay = img.transform((W, H), Image.AFFINE, (inv[0, 0], inv[0, 1], inv[0, 2], inv[1, 0], inv[1, 1], inv[1, 2]), resample=Image.BICUBIC)
    frame.alpha_composite(lay)

def spring(dt, k=1.0):
    """0 -> 1 with an overshoot, for pose snaps."""
    if dt < 0: return 0.0
    return 1 - np.exp(-9 * dt) * np.cos(20 * dt) * k

def brick(frame, C, x, y, s, t, head='neutral', head_rot=0, head_dy=0, armL='down', armR='down', armL_k=1.0, armR_k=1.0, bob=0):
    """Draw Brick. (x, y) is the neck point in world units; s is his scale."""
    breath = np.sin(t * 2 * np.pi / 2.8)
    M = C @ T(x, y + bob) @ S(s)
    def arm(kind, lit, sx, k):
        img = ARMS[(kind, lit)] if (kind, lit) in ARMS else ARMS[(kind, True)]
        px, py = PIVOT[kind]
        if not lit: img = img.transpose(Image.FLIP_LEFT_RIGHT); px = G.ARM_W - px
        rot = (1 - k) * (-35 if lit else 35)
        put(frame, img, M @ T(sx, 160 + breath * 4) @ R(rot) @ T(-px, -py) @ S(.5))
    put(frame, BODY, M @ S(1, 1 + .012 * breath) @ T(-650, -120) @ S(.5))
    arm(armL, True, -470, armL_k); arm(armR, False, 470, armR_k)
    put(frame, HEADS[head], M @ T(0, 30 + head_dy - breath * 5) @ R(head_rot) @ T(-380, -860) @ S(.5))

def set_layers(frame, cx, cy, z, rot=0, front=False):
    A = np.array([800, 1200])
    for img, d in ((BACK, .85), (MID, 1.0)):
        c = A + (np.array([cx, cy]) - A) * d
        put(frame, img, cam(c[0], c[1], z, rot) @ S(1 / SZ))
    return cam(cx, cy, z, rot)

def motes(frame, C, t, n=26, seed=3):
    r = np.random.default_rng(seed); d = ImageDraw.Draw(frame)
    for i in range(n):
        wx = 600 + r.uniform(0, 900) + np.sin(t * .6 + i) * 30; wy = 500 + r.uniform(0, 1300) - (t * 22 + i * 40) % 1300 + 650
        p = C @ np.array([wx, wy, 1.]); rr = r.uniform(2, 5)
        d.ellipse([p[0] - rr, p[1] - rr, p[0] + rr, p[1] + rr], fill=(243, 229, 196, int(r.uniform(90, 170))))

# ── shots ──
CUTS = [0, 2.4, 4.8, 7.4, 10.0]
def shot(t):
    f = Image.new('RGBA', (W, H), (0, 0, 0, 255))
    if t < CUTS[1]:   # close-up: resting ONE minute? -> shock
        u = t
        C = cam(800, 1210, 1.0 + .09 * u / 2.4, -1.5 + 1.2 * u / 2.4)
        put(f, SETBLUR, C @ S(1 / SZ)); motes(f, C, t)
        expr = 'shock' if u >= 1.0 else ('blink' if .42 < u < .52 else 'neutral')
        k = spring(u - 1.0)
        brick(f, C, 800, 1300, 1.0, t, expr, head_rot=-6 * k + (np.sin(u * 30) * 2 if u > 1.7 else 0), head_dy=-34 * k,
              armL='up' if u >= 1.0 else 'down', armR='up' if u >= 1.0 else 'down', armL_k=k if u >= 1 else 1, armR_k=k if u >= 1 else 1)
    elif t < CUTS[2]:   # prop insert: the stopwatch, 1:00 -> 3:00
        u = t - CUTS[1]
        C = cam(800, 1150, 1.15 + .06 * u / 2.4, 3 * np.sin(u * 1.1))
        put(f, SETBLUR, C @ S(1 / SZ)); motes(f, C, t)
        Mw = T(W / 2, H / 2 - 40) @ R(4 * np.sin(u * 1.4) - 3) @ S(1.05 + .04 * u) @ T(-400, -520) @ S(.5)
        put(f, WATCH, Mw)
        secs = 60 + 120 * np.clip((u - .5) / 1.3, 0, 1) ** 1.5
        d = ImageDraw.Draw(f)
        a = np.radians(secs * 6 - 90); c = Mw @ np.array([800, 1040, 1.])
        tip = (c[0] + np.cos(a) * 225, c[1] + np.sin(a) * 225); tail = (c[0] - np.cos(a) * 40, c[1] - np.sin(a) * 40)
        d.line([tail, tip], fill=(196, 55, 44), width=9); d.ellipse([c[0] - 16, c[1] - 16, c[0] + 16, c[1] + 16], fill=(23, 11, 8))
        txt = f'{int(secs // 60)}:{int(secs % 60):02d}'
        d.text((c[0], c[1] + 120), txt, font=FONT_RD, fill=(23, 11, 8), anchor='mm')
        # his hand holding it from below
        hand = getattr(shot, 'hand', None)
        if hand is None:
            shot.hand = raster(G.svg(400, 400, G.fist(200, 200, True, 'holdfist', ring=True)), 2)
        put(f, shot.hand, T(W / 2 + 40, H / 2 + 420) @ R(-8) @ S(1.1) @ T(-200, -200) @ S(.5))
    elif t < CUTS[3]:   # wide: 3-minute rests built more muscle (smug, finger up)
        u = t - CUTS[2]
        cx = 720 + 160 * u / 2.6
        C = set_layers(f, cx, 1260, 1.0 + .04 * u / 2.6)
        d = ImageDraw.Draw(f)   # clock second hand, ticking
        sec = int(t) % 60; a = np.radians(sec * 6 - 90); c = C @ np.array([1180, 420, 1.]); z = 1.0 + .04 * u / 2.6
        d.line([tuple(c[:2]), (c[0] + np.cos(a) * 90 * z, c[1] + np.sin(a) * 90 * z)], fill=(196, 55, 44), width=5)
        seq = [(0, 'smug'), (.55, 'blink'), (.65, 'smug'), (1.25, 'neutral'), (1.6, 'smug'), (2.1, 'wink'), (2.4, 'smug')]
        expr = [e for a2, e in seq if u >= a2][-1]
        k = spring(u - .2)
        chuckle = np.sin(u * 22) * 6 if 1.6 < u < 2.1 else 0
        brick(f, C, 800, 1500, .55, t, expr, head_rot=4 + chuckle * .4, head_dy=chuckle, armL='point' if u >= .2 else 'down', armL_k=k)
        motes(f, C, t, 34)
        A = np.array([800, 1200]); c2 = A + (np.array([cx, 1260]) - A) * 1.18
        put(f, FRONT, cam(c2[0], c2[1], 1.0 + .04 * u / 2.6) @ S(1 / SZ))
    else:   # close: rest longer, bro (smug -> wink)
        u = t - CUTS[3]
        C = cam(800, 1000, 1.0 + .16 * u / 2.6, 1.5 - 2.5 * u / 2.6)
        put(f, SETBLUR, C @ S(1 / SZ)); motes(f, C, t)
        seq = [(0, 'smug'), (.6, 'neutral'), (.9, 'smug'), (1.3, 'wink'), (2.0, 'smug')]
        expr = [e for a2, e in seq if u >= a2][-1]
        k = spring(u - 1.3)
        brick(f, C, 800, 1180, 1.25, t, expr, head_rot=-4 + 7 * k, head_dy=-12 * k)
    return f

# ── old-cartoon finish ──
_mott = [gaussian_filter(np.random.default_rng(100 + i).standard_normal((H // 8, W // 8)), 6) for i in range(4)]
_mott = [np.kron(m / (np.abs(m).max() + 1e-6), np.ones((8, 8))) for m in _mott]
yy, xx = np.mgrid[0:H, 0:W]; VIG = 1 - .28 * (((xx - W / 2) / (W * .75)) ** 2 + ((yy - H / 2) / (H * .7)) ** 2)
BROWN = np.array([42, 22, 14]) / 255.
def finish(img, fi):
    a = np.asarray(img.convert('RGB'), np.float32) / 255.
    a = gaussian_filter(a, (0.8, 0.8, 0))                                      # soften the ink ~1 px
    a = np.clip(a + .6 * (a - gaussian_filter(a, (5, 5, 0))), 0, 1)             # unsharp r5 60%: pale rim on strokes
    k = (fi / 30.) * .25; i0 = int(k) % 4; fr = k - int(k)
    m = _mott[i0] * (1 - fr) + _mott[(i0 + 1) % 4] * fr
    a = a * (1 + .03 * m[..., None])                                            # slow mottling on flat fills
    Y = a @ np.array([.299, .587, .114]); Cc = a - Y[..., None]
    Cc = gaussian_filter(Cc, (2.2, 2.2, 0))                                     # colour blurred more than brightness
    Cc[..., 0] = ndshift(Cc[..., 0], (0, 2), order=1, mode='nearest')           # 2 px off-register
    Cc[..., 2] = ndshift(Cc[..., 2], (0, -2), order=1, mode='nearest')
    a = Y[..., None] + Cc
    bright = np.clip(Y - .7, 0, 1)[..., None]
    a = a + .35 * gaussian_filter(bright * a, (18, 18, 0))                      # gentle bloom
    a = a * np.array([1.03, 1.0, .93])                                          # warm tone
    a = BROWN + a * (1 - BROWN)                                                 # blacks lifted to deep brown
    a = a * VIG[..., None]
    g = np.random.default_rng(fi).normal(0, .016, (H, W))                       # grain, brightness only
    a = a + g[..., None]
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))

def whip(frame_fn, t):
    """Zoom-whip of 5 frames across each cut: the frame blurs along a zoom and a slide."""
    for c in CUTS[1:-1]:
        d = (t - c) * FPS
        if -2.5 <= d <= 2.5:
            amt = 1 - abs(d) / 2.5
            base = frame_fn(t); acc = np.zeros((H, W, 3), np.float32)
            n = 7
            for i in range(n):
                z = 1 + amt * .18 * i / n; dx = amt * 60 * (i / n) * (1 if d < 0 else -1)
                im = base.transform((W, H), Image.AFFINE, (1 / z, 0, W / 2 - W / 2 / z - dx, 0, 1 / z, H / 2 - H / 2 / z), resample=Image.BILINEAR)
                acc += np.asarray(im.convert('RGB'), np.float32)
            return Image.fromarray((acc / n).astype(np.uint8)).convert('RGBA')
    return frame_fn(t)

# ── captions: 1-3 words, yellow with a dark outline, dim for 3 frames then full ──
CAPS = [(0.15, 1.0, 'RESTING'), (1.0, 2.3, 'ONE MINUTE?'), (2.5, 3.6, 'A 2016 STUDY'), (3.6, 4.7, 'TESTED IT.'),
        (4.9, 6.1, '3-MINUTE RESTS'), (6.1, 7.3, 'BUILT MORE MUSCLE.'), (7.5, 8.6, 'REST LONGER,'), (8.6, 9.9, 'BRO.')]
def caption(img, t):
    for a, b, s in CAPS:
        if a <= t < b:
            dim = (t - a) * FPS < 3
            d = ImageDraw.Draw(img); col = (255, 226, 26) if not dim else (140, 125, 30)
            font = FONT if len(s) < 15 else ImageFont.truetype('/usr/share/fonts/opentype/inter/Inter-Black.otf', 76)
            d.text((W / 2, 1480), s, font=font, fill=col, anchor='mm', stroke_width=11, stroke_fill=(23, 11, 8))
    return img

def render():
    for fi in range(NF):
        t = fi / FPS
        img = whip(shot, t)
        img = finish(img, fi)
        caption(img, t).save(f'{OUT}/frames/f_{fi:04d}.png')
        if fi % 30 == 0: print('frame', fi, flush=True)

if __name__ == '__main__':
    only = os.environ.get('ONLY')
    if only:   # stills for a contact sheet: ONLY=0.3,1.5,...
        for t in [float(x) for x in only.split(',')]:
            caption(finish(whip(shot, t), int(t * FPS)), t).save(f'{OUT}/still_{t:.2f}.png')
    else:
        render()
