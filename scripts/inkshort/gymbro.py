"""Cast and set for the gym-bro study Shorts: 'Brick', a huge gym bro, and his gym.
Locked palette: cobalt, salmon skin (+ one shade, one light), cream, gold, red. Ink is warm sepia-black.
Every part is an SVG string in its own local units; gymbro_test.py rasterises and rigs them."""
import numpy as np
from kit import ink, shape, poly, clip, ticks, dots, dashrow, cracks, svg, INK, FINE

BLUE = '#3550b8'; BLUE_SH = '#26398a'          # cobalt and its shade (sets)
SKIN = '#f07a5e'; SKIN_SH = '#c9533e'; SKIN_LT = '#ffa688'
CREAM = '#f3e5c4'; GOLD = '#e0a92a'; RED = '#c4372c'
LILAC = '#d9cfee'; MOUTH = '#3a0d0a'; GUM = '#e0807a'

# ── head ─────────────────────────────────────────────────────────────────
HEAD_W, HEAD_H = 760, 900          # neck pivot at (380, 860)
BASE = [(250, 150), (380, 122), (510, 150), (560, 230), (578, 330), (604, 420), (646, 520), (656, 612), (618, 702),
        (526, 774), (380, 806), (234, 774), (142, 702), (104, 612), (114, 520), (156, 420), (182, 330), (200, 230)]

def jaw_drop(pts, drop):
    """Jaw-drop warp: points below the mouth line move down, more the lower they are."""
    out = []
    for x, y in pts:
        k = np.clip((y - 560) / 240, 0, 1)
        out.append((x + (x - 380) * .04 * k * drop / 70, y + drop * k))
    return out

def eye(cx, cy, seed, kind='open', look=0, lid=.38, side=1):
    s = ''
    if kind == 'closed':
        s += ink([(cx - 30, cy + 2), (cx, cy + 10), (cx + 30, cy + 2)], 6, f'{seed}c', taper=.3)
        for i in range(3):
            s += ink([(cx - 18 + i * 18, cy + 9), (cx - 22 + i * 20, cy + 20)], 2.4, f'{seed}l{i}', FINE, .8, taper=.6)
        return s
    if kind == 'wink':
        s += ink([(cx - 30, cy + 6), (cx, cy - 6), (cx + 30, cy + 6)], 7, f'{seed}w', taper=.3)
        for i in range(3):
            s += ink([(cx + side * (34 + i * 3), cy - 8 + i * 12), (cx + side * (48 + i * 4), cy - 12 + i * 14)], 2.4, f'{seed}cr{i}', FINE, .8, taper=.6)
        return s
    if kind == 'shock':
        s += f'<ellipse cx="{cx}" cy="{cy - 4}" rx="38" ry="36" fill="{LILAC}"/>'
        s += ink([(cx + 38 * np.cos(a), cy - 4 + 36 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 16)], 5, f'{seed}o', closed=True, taper=.05)
        s += f'<circle cx="{cx + look * 4}" cy="{cy - 2}" r="3.6" fill="{INK}"/>'
        return s
    # open, hooded
    s += f'<ellipse cx="{cx}" cy="{cy}" rx="27" ry="16" fill="{LILAC}"/>'
    s += f'<circle cx="{cx + look * 9}" cy="{cy + 2}" r="9" fill="{INK}"/><circle cx="{cx + look * 9 - 3}" cy="{cy - 2}" r="2.6" fill="{CREAM}"/>'
    ly = cy - 16 + 32 * lid
    s += poly([(cx - 32, cy - 24), (cx + 32, cy - 24), (cx + 32, ly), (cx - 32, ly + 3 * side)], SKIN_SH)
    s += ink([(cx - 30, ly + 2), (cx, ly - 3), (cx + 30, ly + 1)], 6.5, f'{seed}lash', taper=.2)   # thick lash line
    s += ink([(cx - 26, cy + 13), (cx, cy + 17), (cx + 24, cy + 12)], 2.4, f'{seed}lo', FINE, .75, taper=.4)
    for i in range(2):   # stacked bags
        s += ink([(cx - 22 + i * 3, cy + 26 + i * 10), (cx, cy + 31 + i * 11), (cx + 20 - i * 3, cy + 25 + i * 10)], 2.2, f'{seed}bag{i}', FINE, .6, taper=.5)
    return s

def brow(x0, y0, x1, y1, seed):
    """Solid black brow with a barbed edge."""
    r = np.random.default_rng(abs(int.from_bytes(str(seed).encode(), 'little')) % 2 ** 32)
    top = [(x0, y0 - 12), ((x0 + x1) / 2, (y0 + y1) / 2 - 18), (x1, y1 - 10)]
    bot = []
    for i, t in enumerate(np.linspace(1, 0, 9)):
        x = x0 + (x1 - x0) * t; y = y0 + (y1 - y0) * t
        bot.append((x, y + (6 if i % 2 else -2) + r.normal(0, 1.2)))
    return shape(top + bot, INK, seed, w=2.5, jit=.8)

def mouth(expr, drop, seed):
    cx, cy = 384, 586
    s = ''
    if expr in ('neutral', 'blink'):
        s += ink([(cx - 52, cy + 4), (cx - 20, cy - 2), (cx + 20, cy - 1), (cx + 50, cy + 6)], 5.5, f'{seed}m', taper=.25)
        s += ink([(cx - 26, cy + 20), (cx, cy + 25), (cx + 26, cy + 19)], 3, f'{seed}lip', FINE, .8, taper=.4)
    elif expr == 'shock':
        top, bot = cy - 26, cy + 34 + drop
        rim = [(cx - 50, cy + 4), (cx - 30, top), (cx + 30, top), (cx + 50, cy + 4), (cx + 34, bot), (cx - 34, bot)]
        s += shape(rim, MOUTH, f'{seed}rim', w=5, jit=.6)
        s += shape([(cx - 26, bot - 30), (cx + 26, bot - 30), (cx + 22, bot - 6), (cx - 22, bot - 6)], RED, f'{seed}tng', w=2.5, jit=.5)
        for i in range(6):   # upper teeth, one by one
            x = cx - 33 + i * 11.5
            s += shape([(x, top + 4), (x + 10.5, top + 4), (x + 10, top + 20), (x + 1, top + 21)], CREAM, f'{seed}ut{i}', w=1.8, jit=.3)
        for i in range(5):
            x = cx - 26 + i * 11
            s += shape([(x, bot - 20), (x + 10, bot - 20), (x + 10, bot - 4), (x, bot - 4)], CREAM, f'{seed}lt{i}', w=1.8, jit=.3)
    else:   # smug grin, lopsided, gums and teeth
        rim = [(cx - 70, cy - 10), (cx - 20, cy - 2), (cx + 40, cy - 14), (cx + 86, cy - 34), (cx + 60, cy + 24), (cx - 10, cy + 34), (cx - 60, cy + 10)]
        s += shape(rim, MOUTH, f'{seed}rim', w=5, jit=.6)
        s += poly([(cx - 58, cy - 6), (cx + 76, cy - 30), (cx + 72, cy - 16), (cx - 56, cy + 4)], GUM)
        for i in range(9):
            x = cx - 54 + i * 14; y = cy - 4 - i * 2.6
            s += shape([(x, y), (x + 13, y - 2.5), (x + 12.5, y + 18), (x + 1, y + 20)], CREAM, f'{seed}t{i}', w=1.8, jit=.3)
        for side, (x, y) in ((-1, (cx - 70, cy - 10)), (1, (cx + 86, cy - 34))):   # cheek bunching
            s += ink([(x + side * 6, y - 26), (x + side * 18, y - 6), (x + side * 10, y + 14)], 3, f'{seed}bunch{side}', FINE, .85, taper=.4)
    return s

def head(expr, seed='head'):
    """expr: neutral | blink | shock | smug | wink."""
    drop = 70 if expr == 'shock' else 0
    pts = jaw_drop(BASE, drop)
    s = ''
    # ears
    for x, sd in ((112, -1), (648, 1)):
        s += shape([(x, 380), (x + sd * 46, 400), (x + sd * 54, 460), (x + sd * 30, 500), (x, 488)], SKIN if sd < 0 else SKIN_SH, f'{seed}ear{sd}', w=4)
        s += ink([(x + sd * 14, 412), (x + sd * 34, 440), (x + sd * 18, 474)], 2.6, f'{seed}earin{sd}', FINE, .8)
    s += shape(pts, SKIN, f'{seed}skull', w=4.5, jit=.9)
    shade = [(470, 100), (760, 100), (760, 900), (420, 900), (520, 640), (560, 420)]
    light = [(220, 190), (330, 170), (300, 300), (210, 360)]
    chin_lt = [(330, 700 + drop), (420, 696 + drop), (400, 760 + drop), (320, 750 + drop)]
    inner = poly(shade, SKIN_SH) + poly(light, SKIN_LT) + f'<ellipse cx="350" cy="{735 + drop}" rx="38" ry="16" fill="{SKIN_LT}" fill-opacity=".7"/>'
    inner += dots([(170, 610 + drop * .7), (590, 610 + drop * .7), (560, 740 + drop), (380, 790 + drop), (200, 740 + drop)], 170, 1.7, f'{seed}stub', FINE, .55)   # stubble
    inner += ticks([(150, 470), (260, 470), (260, 560), (150, 560)], 14, 6, f'{seed}poreL', FINE, .5, 1.6)
    inner += ticks([(510, 470), (620, 470), (620, 560), (510, 560)], 14, 6, f'{seed}poreR', FINE, .5, 1.6)
    s += clip(f'{seed}clip', inner, pts)
    s += ink(list(pts) + [pts[0]], 4.5, f'{seed}skullO', taper=.03, press=.5, wob=.6)
    # flat-top hair, barbed bottom edge, bristles on top
    r = np.random.default_rng(7)
    hair = [(196, 236), (204, 60), (380, 40), (556, 60), (566, 236)]
    edge = [(566, 236)] + [(560 - i * 23, 220 + (14 if i % 2 else 0) + r.normal(0, 2)) for i in range(16)] + [(196, 236)]
    s += shape(hair + edge[1:-1], INK, f'{seed}hair', w=3, jit=.6)
    for i in range(22):
        x = 214 + i * 15.5
        s += ink([(x, 64 + (i % 3) * 2), (x + 2, 44 + (i % 2) * 4)], 3, f'{seed}br{i}', INK, 1, taper=.5)
    s += ticks([(230, 80), (540, 80), (540, 140), (230, 140)], 18, 10, f'{seed}sheen', BLUE, .55, 2.2, angle=-1.2, spread=.15)
    # brows and eyes per expression
    if expr == 'shock':
        s += brow(250, 300, 340, 286, f'{seed}bL') + brow(424, 284, 514, 300, f'{seed}bR')
        s += eye(304, 372, f'{seed}eL', 'shock') + eye(462, 372, f'{seed}eR', 'shock')
    elif expr in ('smug', 'wink'):
        s += brow(248, 326, 338, 300, f'{seed}bL') + brow(426, 340, 516, 344, f'{seed}bR')
        s += eye(304, 386, f'{seed}eL', 'open', look=.5, lid=.56)
        s += eye(462, 388, f'{seed}eR', 'wink' if expr == 'wink' else 'open', look=.5, lid=.56, side=1)
    else:
        s += brow(250, 334, 340, 328, f'{seed}bL') + brow(424, 328, 514, 334, f'{seed}bR')
        k = 'closed' if expr == 'blink' else 'open'
        s += eye(304, 392, f'{seed}eL', k) + eye(462, 392, f'{seed}eR', k)
    # nose: bulbous, nostrils, wings
    s += shape([(352, 420), (402, 418), (424, 474), (444, 508), (404, 528), (364, 528), (326, 510), (348, 470)], SKIN, f'{seed}nose', w=4)
    s += poly([(404, 430), (440, 506), (404, 524)], SKIN_SH, .9)
    s += f'<ellipse cx="363" cy="514" rx="9" ry="5" fill="{INK}"/><ellipse cx="408" cy="514" rx="9" ry="5" fill="{INK}"/>'
    s += f'<ellipse cx="372" cy="470" rx="9" ry="16" fill="{SKIN_LT}" fill-opacity=".8"/>'
    # nose-to-jowl folds, chin cleft
    s += ink([(322, 506), (300, 560), (310, 616 + drop * .6)], 3.4, f'{seed}nlL', FINE, .85, taper=.4)
    s += ink([(446, 506), (472, 560), (462, 616 + drop * .6)], 3.4, f'{seed}nlR', FINE, .85, taper=.4)
    s += ink([(380, 724 + drop), (384, 772 + drop)], 3.6, f'{seed}cleft', INK, .9, taper=.5)
    s += mouth(expr, drop, f'{seed}mouth')
    return svg(HEAD_W, HEAD_H, s)

# ── body (neck at (650,120)) ─────────────────────────────────────────────
BODY_W, BODY_H = 1300, 1100

def body(seed='body'):
    s = ''
    neck = [(520, 30), (780, 30), (820, 200), (480, 200)]
    s += shape(neck, SKIN, f'{seed}neck', w=4)
    s += poly([(650, 30), (780, 30), (820, 200), (660, 200)], SKIN_SH)
    s += ink([(560, 80), (590, 190)], 3, f'{seed}tendL', FINE, .8) + ink([(740, 80), (712, 190)], 3, f'{seed}tendR', FINE, .8)
    torso = [(470, 160), (830, 160), (1110, 260), (1180, 360), (1150, 640), (1020, 1100), (280, 1100), (150, 640), (120, 360), (190, 260)]
    s += shape(torso, SKIN, f'{seed}torso', w=4.5)
    # tank top: deep scoop neck, straps on the traps, deep armholes
    tank = [(440, 210), (540, 200), (560, 330), (650, 420), (740, 330), (760, 200), (860, 210), (900, 420), (1010, 560), (1000, 1100), (300, 1100), (290, 560), (400, 420)]
    inner = poly([(650, 160), (1200, 160), (1200, 1100), (760, 1100), (880, 640)], SKIN_SH)
    s += clip(f'{seed}tc', inner, torso)
    s += shape(tank, BLUE, f'{seed}tank', w=4.5)
    s += clip(f'{seed}tsc', poly([(700, 200), (1100, 200), (1100, 1100), (780, 1100), (900, 640)], BLUE_SH), tank)
    for i in range(3):   # knit ribbing along the scoop and armholes
        s += dashrow(300 + i * 4, 400, 560 + i * 14, f'{seed}rib{i}', 13, 9, CREAM, .5, 2, slant=.3)
    s += ink([(560, 330), (600, 380), (650, 410), (700, 380), (740, 330)], 3, f'{seed}scoop', CREAM, .55, taper=.3)
    s += ticks([(320, 640), (980, 640), (980, 1080), (320, 1080)], 60, 7, f'{seed}knit', BLUE_SH, .5, 2, angle=1.4, spread=.1)
    # pec line peeking through the scoop
    s += ink([(560, 350), (650, 412), (740, 350)], 3, f'{seed}pec', FINE, .7)
    # gold chain, link by link, with one glint
    for i, t in enumerate(np.linspace(0, 1, 15)):
        a = np.pi * (0.12 + 0.76 * t)
        x = 650 - np.cos(a) * 150; y = 200 + np.sin(a) * 160
        s += f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="11" ry="7" transform="rotate({np.degrees(a) - 90:.0f} {x:.1f} {y:.1f})" fill="{GOLD}" stroke="none"/>'
        s += ink([(x - 9, y), (x, y - 5), (x + 9, y)], 2.2, f'{seed}lk{i}', INK, .9, taper=.3, n=4)
    s += sparkle(560, 312, 16)
    return svg(BODY_W, BODY_H, s)

def sparkle(x, y, r):
    pts = []
    for i in range(8):
        a = i * np.pi / 4; rr = r if i % 2 == 0 else r * .25
        pts.append((x + np.cos(a) * rr, y + np.sin(a) * rr))
    return poly(pts, CREAM)

# ── hands ────────────────────────────────────────────────────────────────
def finger(x, y, ang, length, w, lit, seed, nail=True, segs=3):
    """A padded finger: rounded segments, crease ticks at the joints, a short nail at the tip."""
    s = ''; col = SKIN if lit else SKIN_SH
    dx, dy = np.cos(ang), np.sin(ang); nx, ny = -dy, dx
    seg = length / segs
    for k in range(segs):
        x0, y0 = x + dx * seg * k, y + dy * seg * k
        x1, y1 = x0 + dx * seg, y0 + dy * seg
        ww = w * (1 - .1 * k)
        pts = [(x0 + nx * ww, y0 + ny * ww), (x1 + nx * ww * .92, y1 + ny * ww * .92), (x1 + dx * ww * .5, y1 + dy * ww * .5) if k == segs - 1 else (x1, y1),
               (x1 - nx * ww * .92, y1 - ny * ww * .92), (x0 - nx * ww, y0 - ny * ww)]
        s += shape(pts, col, f'{seed}s{k}', w=3, jit=.4)
        if k < segs - 1:
            for j in (-1, 1):
                s += ink([(x1 + nx * ww * .5 * j - dx * 3, y1 + ny * ww * .5 * j - dy * 3), (x1 + nx * ww * .1 * j + dx * 3, y1 + ny * ww * .1 * j + dy * 3)], 2, f'{seed}cr{k}{j}', FINE, .8, taper=.5)
    if nail:
        tx, ty = x + dx * (length - w * .55), y + dy * (length - w * .55)
        s += f'<ellipse cx="{tx:.1f}" cy="{ty:.1f}" rx="{w * .55:.1f}" ry="{w * .4:.1f}" transform="rotate({np.degrees(ang):.0f} {tx:.1f} {ty:.1f})" fill="{SKIN_LT if lit else SKIN}"/>'
        s += ink([(tx - nx * w * .5, ty - ny * w * .5), (tx + dx * w * .4, ty + dy * w * .4), (tx + nx * w * .5, ty + ny * w * .5)], 2.2, f'{seed}nail', INK, .9, taper=.3, n=4)
    return s

def fist(cx, cy, lit, seed, ring=False):
    col = SKIN if lit else SKIN_SH
    s = shape([(cx - 70, cy - 60), (cx + 70, cy - 64), (cx + 84, cy + 10), (cx + 60, cy + 70), (cx - 60, cy + 72), (cx - 84, cy + 8)], col, f'{seed}palm', w=4)
    for i in range(4):   # curled fingers: four padded rolls, knuckle bumps
        x = cx - 60 + i * 40
        s += shape([(x, cy - 6), (x + 38, cy - 8), (x + 40, cy + 40), (x + 20, cy + 58), (x + 2, cy + 40)], col, f'{seed}f{i}', w=3)
        s += ink([(x + 10, cy + 2), (x + 28, cy + 2)], 2.2, f'{seed}kn{i}', FINE, .8, taper=.5)
        s += f'<ellipse cx="{x + 20}" cy="{cy + 46}" rx="9" ry="6" fill="{SKIN_LT if lit else SKIN}"/>'
    if ring:
        s += shape([(cx - 22, cy - 2), (cx + 18, cy - 4), (cx + 18, cy + 12), (cx - 22, cy + 14)], GOLD, f'{seed}ring', w=2.5) + sparkle(cx + 8, cy + 2, 8)
    s += finger(cx - 70, cy - 10, -2.2, 70, 20, lit, f'{seed}thumb', segs=2)
    return s

def open_hand(cx, cy, lit, seed, ring=False):
    col = SKIN if lit else SKIN_SH
    s = shape([(cx - 60, cy - 40), (cx + 60, cy - 44), (cx + 70, cy + 50), (cx, cy + 90), (cx - 70, cy + 50)], col, f'{seed}palm', w=4)
    for i, a in enumerate([-2.0, -1.75, -1.5, -1.25]):
        s += finger(cx - 48 + i * 32, cy - 40, a, 90 - abs(i - 1.5) * 10, 15, lit, f'{seed}f{i}')
    s += finger(cx - 64, cy + 20, -2.7, 70, 17, lit, f'{seed}th', segs=2)
    s += ink([(cx - 40, cy + 10), (cx, cy + 36), (cx + 40, cy + 6)], 2.4, f'{seed}crease', FINE, .8)
    if ring:
        s += shape([(cx - 10, cy - 46), (cx + 18, cy - 48), (cx + 18, cy - 34), (cx - 10, cy - 32)], GOLD, f'{seed}ring', w=2.5)
    return s

def point_hand(cx, cy, lit, seed, ring=False):
    s = fist(cx, cy, lit, seed, ring)
    s += finger(cx - 40, cy - 52, -1.62, 110, 17, lit, f'{seed}idx')
    return s

# ── arms (shoulder pivot noted per kind) ──────────────────────────────────
ARM_W, ARM_H = 700, 1100
def arm(kind, lit, seed):
    """kind: down (pivot 300,140) | up (open hand by the head, pivot 300,900) | point (finger up, pivot 300,620)."""
    col = SKIN if lit else SKIN_SH; dk = SKIN_SH if lit else '#a8412f'
    s = ''
    if kind == 'down':
        s += shape([(180, 80), (420, 70), (470, 300), (420, 560), (250, 560), (170, 300)], col, f'{seed}up', w=4.5)
        s += poly([(330, 90), (470, 300), (420, 560), (340, 560)], dk, .9)
        s += shape([(240, 520), (430, 520), (440, 760), (400, 900), (270, 900), (230, 760)], col, f'{seed}fa', w=4.5)
        s += ink([(270, 600), (300, 700)], 3, f'{seed}vein', FINE, .7)
        s += fist(335, 950, lit, f'{seed}fist', ring=lit)
    elif kind == 'up':
        s += shape([(180, 800), (420, 790), (520, 640), (520, 520), (380, 480), (250, 620)], col, f'{seed}up', w=4.5)
        s += shape([(400, 520), (540, 520), (520, 330), (480, 220), (360, 230), (380, 360)], col, f'{seed}fa', w=4.5)
        s += poly([(470, 520), (540, 520), (520, 330), (490, 240)], dk, .85)
        s += open_hand(440, 160, lit, f'{seed}hand', ring=lit)
    else:   # point: elbow out low, forearm up, index finger up
        s += shape([(180, 560), (420, 560), (520, 760), (470, 860), (330, 860), (240, 720)], col, f'{seed}up', w=4.5)
        s += ellipse_bulge(330, 700, 110, 70, col, f'{seed}bi')
        s += shape([(380, 820), (520, 800), (520, 560), (480, 420), (380, 420), (380, 600)], col, f'{seed}fa', w=4.5)
        s += poly([(470, 800), (520, 800), (520, 560), (490, 440)], dk, .85)
        s += point_hand(450, 360, lit, f'{seed}hand', ring=lit)
    return svg(ARM_W, ARM_H, s)

def ellipse_bulge(cx, cy, rx, ry, col, seed):
    pts = [(cx + rx * np.cos(a), cy + ry * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 10, endpoint=False)]
    return shape(pts, col, seed, w=4)

# ── the gym set, in depth layers (world units, 1600 x 2400) ─────────────
SET_W, SET_H = 1600, 2400
def set_back(seed='back'):
    s = f'<rect width="{SET_W}" height="{SET_H}" fill="{BLUE_SH}"/>'
    # brick courses, broken, with cracks
    for row in range(40):
        y = 60 + row * 52
        if y > 1700: break
        off = 60 if row % 2 else 0
        for i in range(14):
            x = off + i * 120
            if (row * 7 + i * 3) % 5 == 0: continue
            s += ink([(x + 6, y), (x + 108, y + 1)], 2.2, f'{seed}c{row}_{i}', INK, .35, taper=.2, press=.3)
            s += ink([(x + 112, y + 4), (x + 113, y + 46)], 2, f'{seed}v{row}_{i}', INK, .3, taper=.3)
    s += cracks(1250, 900, f'{seed}cr1', 80) + cracks(240, 1400, f'{seed}cr2', 60)
    # the window, high left, and its warm shaft falling right across the wall and floor
    s += shape([(160, 260), (560, 260), (560, 760), (160, 760)], CREAM, f'{seed}win', w=6, sharp=True)
    s += ink([(360, 262), (360, 758)], 7, f'{seed}mull', taper=.05) + ink([(162, 510), (558, 510)], 7, f'{seed}trans', taper=.05)
    s += sparkle(250, 330, 20)
    s += poly([(560, 260), (560, 760), (1600, 2050), (1600, 900)], CREAM, .22)
    s += poly([(560, 330), (560, 700), (1600, 1900), (1600, 1150)], GOLD, .16)
    # a big wall clock: the rest timer
    s += shape([(1180 + 120 * np.cos(a), 420 + 120 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 14, endpoint=False)], CREAM, f'{seed}clock', w=6)
    for i in range(12):
        a = i * np.pi / 6
        s += ink([(1180 + 96 * np.cos(a), 420 + 96 * np.sin(a)), (1180 + 110 * np.cos(a), 420 + 110 * np.sin(a))], 4, f'{seed}tk{i}', taper=.2)
    # floor: rubber tiles with ticks, the warm light patch
    s += poly([(0, 1720), (1600, 1720), (1600, 2400), (0, 2400)], BLUE)
    for i in range(9):
        s += ink([(i * 200, 1722), (i * 200 - 80, 2400)], 2.5, f'{seed}fl{i}', INK, .4, taper=.1)
    s += poly([(700, 1720), (1300, 1720), (1600, 2050), (1600, 2400), (900, 2400)], CREAM, .3)
    s += ticks([(0, 1740), (1600, 1740), (1600, 2400), (0, 2400)], 160, 6, f'{seed}rub', INK, .35, 2)
    return svg(SET_W, SET_H, s)

def set_mid(seed='mid'):
    """The dumbbell rack: wood, grain ticks, plank seams, chrome glints."""
    s = ''
    for x0 in (60, 1080):
        s += shape([(x0, 1300), (x0 + 460, 1300), (x0 + 460, 1340), (x0, 1340)], GOLD, f'{seed}sh{x0}', w=4, sharp=True)
        s += shape([(x0, 1520), (x0 + 460, 1520), (x0 + 460, 1560), (x0, 1560)], GOLD, f'{seed}sl{x0}', w=4, sharp=True)
        for lx in (x0 + 10, x0 + 430):
            s += shape([(lx, 1290), (lx + 22, 1290), (lx + 22, 1760), (lx, 1760)], GOLD, f'{seed}leg{lx}', w=4, sharp=True)
        s += ticks([(x0, 1302), (x0 + 460, 1302), (x0 + 460, 1338), (x0, 1338)], 22, 9, f'{seed}gr{x0}', INK, .45, 1.8, angle=0, spread=.08)
        s += ticks([(x0, 1522), (x0 + 460, 1522), (x0 + 460, 1558), (x0, 1558)], 22, 9, f'{seed}gr2{x0}', INK, .45, 1.8, angle=0, spread=.08)
        for i in range(4):
            for row, y in enumerate((1270, 1490)):
                cx = x0 + 60 + i * 110
                s += shape([(cx - 46, y - 20), (cx - 26, y - 20), (cx - 26, y + 20), (cx - 46, y + 20)], INK, f'{seed}db{x0}{i}{row}a', w=2, sharp=True)
                s += shape([(cx + 26, y - 20), (cx + 46, y - 20), (cx + 46, y + 20), (cx + 26, y + 20)], INK, f'{seed}db{x0}{i}{row}b', w=2, sharp=True)
                s += shape([(cx - 26, y - 6), (cx + 26, y - 6), (cx + 26, y + 6), (cx - 26, y + 6)], CREAM, f'{seed}db{x0}{i}{row}h', w=2, sharp=True)
                s += poly([(cx - 44, y - 16), (cx - 30, y - 16), (cx - 30, y - 10), (cx - 44, y - 10)], RED if (i + row) % 2 else GOLD)
        s += sparkle(x0 + 170, 1266, 12)
    return svg(SET_W, SET_H, s)

def set_front(seed='front'):
    """A bench pad, close to camera (wide shot only)."""
    s = shape([(-40, 2060), (1640, 2010), (1660, 2400), (-60, 2400)], RED, f'{seed}pad', w=6)
    s += dashrow(0, 1600, 2050, f'{seed}stitch', 22, 10, CREAM, .6, 2.6)
    s += ticks([(0, 2080), (1600, 2040), (1600, 2400), (0, 2400)], 90, 7, f'{seed}vinyl', INK, .3, 2)
    return svg(SET_W, SET_H, s)

def stopwatch(seed='watch'):
    """Prop insert: a big chrome stopwatch (face only; hands and readout are drawn per frame)."""
    s = shape([(400 + 300 * np.cos(a), 520 + 300 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 18, endpoint=False)], GOLD, f'{seed}case', w=7)
    s += shape([(370, 160), (430, 160), (440, 230), (360, 230)], GOLD, f'{seed}stem', w=5, sharp=True)
    s += shape([(330, 110), (470, 110), (470, 160), (330, 160)], RED, f'{seed}btn', w=5, sharp=True)
    s += shape([(400 + 250 * np.cos(a), 520 + 250 * np.sin(a)) for a in np.linspace(0, 2 * np.pi, 18, endpoint=False)], CREAM, f'{seed}face', w=5)
    for i in range(60):
        a = i * np.pi / 30 - np.pi / 2; L = 26 if i % 5 == 0 else 12
        s += ink([(400 + (236 - L) * np.cos(a), 520 + (236 - L) * np.sin(a)), (400 + 236 * np.cos(a), 520 + 236 * np.sin(a))], 4 if i % 5 == 0 else 2.2, f'{seed}m{i}', INK, .9, taper=.2, n=3)
    s += sparkle(250, 330, 26)
    return svg(800, 900, s)
