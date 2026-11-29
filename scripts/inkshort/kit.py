"""Hand-inked cartoon kit: every line is a filled, variable-width polygon (never an SVG stroke).

ink()      a dip-pen stroke: Catmull-Rom smoothed, pressure-swelled, tapered to points, slightly wobbly
shape()    a flat fill with a hand-cut jittered edge plus its ink outline
ticks(), dots(), dashrow(), cracks(), courses() ... textures built from short marks
Each call takes a `seed`, so a part redraws identically on every frame.
SVG strings are rasterised with rsvg-convert by raster()."""
import numpy as np, subprocess, io, zlib
from PIL import Image

INK = '#170b08'      # warm sepia-black
FINE = '#4d140a'     # finest strokes, dark red, slightly see-through

def rng(seed):
    return np.random.default_rng(zlib.crc32(str(seed).encode()))

def catmull(pts, n=10, closed=False):
    p = np.asarray(pts, float)
    if len(p) < 3:
        return np.linspace(p[0], p[-1], n * 2)
    if closed:
        p = np.vstack([p[-1], p, p[0], p[1]])
    else:
        p = np.vstack([p[0] * 2 - p[1], p, p[-1] * 2 - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        p0, p1, p2, p3 = p[i - 1], p[i], p[i + 1], p[i + 2]
        for t in np.linspace(0, 1, n, endpoint=False):
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    if not closed:
        out.append(p[-2])
    return np.array(out)

def _smooth_noise(r, n, k=6):
    x = r.standard_normal(n + k * 2)
    return np.convolve(x, np.ones(k) / k, 'same')[k:-k] if n > 0 else x[:0]

def ink(pts, w=4.0, seed=0, color=INK, alpha=1.0, taper=0.3, press=0.35, wob=0.7, closed=False, n=10):
    """One pen stroke as a filled polygon. w is the peak width in px."""
    r = rng(seed)
    d = catmull(pts, n, closed)
    if closed:
        d = np.vstack([d, d[:1]])
    seg = np.diff(d, axis=0)
    L = np.concatenate([[0], np.cumsum(np.hypot(seg[:, 0], seg[:, 1]))])
    if L[-1] < 1e-6:
        return ''
    u = L / L[-1]
    tan = np.gradient(d, axis=0)
    nrm = np.stack([-tan[:, 1], tan[:, 0]], 1)
    nrm /= np.maximum(np.linalg.norm(nrm, axis=1, keepdims=True), 1e-9)
    if closed:
        prof = np.ones_like(u)
    else:
        a = np.clip(u / max(taper, 1e-3), 0, 1); b = np.clip((1 - u) / max(taper, 1e-3), 0, 1)
        prof = np.sin(a * np.pi / 2) ** 1.2 * np.sin(b * np.pi / 2) ** 1.2
    pr = 1 + press * _smooth_noise(r, len(u), 8)
    width = np.maximum(w * prof * pr, 0.15) / 2
    wobble = wob * _smooth_noise(r, len(u), 5)
    c = d + nrm * wobble[:, None]
    left = c + nrm * width[:, None]; right = c - nrm * width[:, None]
    poly = np.vstack([left, right[::-1]])
    path = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in poly) + 'Z'
    return f'<path d="{path}" fill="{color}" fill-opacity="{alpha}"/>'

def jitter(pts, amt, seed):
    r = rng(seed)
    p = np.asarray(pts, float)
    return p + r.normal(0, amt, p.shape)

def shape(pts, fill, seed=0, w=4.0, jit=1.2, outline=True, n=8, color=INK, sharp=False):
    """A flat, hand-cut fill: a closed Catmull-Rom blob with jittered points, plus an ink outline."""
    p = jitter(pts, jit, f'{seed}j')
    if sharp:   # hard corners: straight, slightly wobbly edges between the points
        q = np.vstack([p, p[:1]]); d = np.vstack([np.linspace(q[i], q[i + 1], 6, endpoint=False) for i in range(len(p))])
        d = d + rng(f'{seed}w').normal(0, jit * .35, d.shape)
    else:
        d = catmull(p, n, closed=True)
    path = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in d) + 'Z'
    s = f'<path d="{path}" fill="{fill}"/>'
    if outline:
        s += ink(list(d) + [d[0]], w, f'{seed}o', color=color, taper=0.04, press=0.45, wob=0.5, n=2 if sharp else 3)
    return s

def poly(pts, fill, opacity=1.0):
    p = np.asarray(pts, float)
    return f'<path d="M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in p) + f'Z" fill="{fill}" fill-opacity="{opacity}"/>'

def clip(cid, inner_svg, pts):
    d = catmull(np.asarray(pts, float), 8, closed=True)
    path = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in d) + 'Z'
    return f'<clipPath id="{cid}"><path d="{path}"/></clipPath><g clip-path="url(#{cid})">{inner_svg}</g>'

def ticks(region_pts, count, length, seed, color=INK, alpha=0.8, w=2.2, angle=None, spread=0.4):
    """Short tick marks scattered inside a polygon (pores, grain, stubble, fur)."""
    from matplotlib.path import Path as MPath
    r = rng(seed); P = MPath(np.asarray(region_pts, float))
    xs, ys = np.asarray(region_pts)[:, 0], np.asarray(region_pts)[:, 1]
    out = []; tries = 0
    while len(out) < count and tries < count * 40:
        tries += 1
        x, y = r.uniform(xs.min(), xs.max()), r.uniform(ys.min(), ys.max())
        if not P.contains_point((x, y)):
            continue
        a = (angle if angle is not None else r.uniform(0, np.pi)) + r.normal(0, spread)
        L = length * r.uniform(.6, 1.2)
        out.append(ink([(x, y), (x + np.cos(a) * L, y + np.sin(a) * L)], w, f'{seed}t{len(out)}', color, alpha, taper=.5, press=.2, wob=.2, n=3))
    return ''.join(out)

def dots(region_pts, count, rad, seed, color=INK, alpha=0.7):
    from matplotlib.path import Path as MPath
    r = rng(seed); P = MPath(np.asarray(region_pts, float))
    xs, ys = np.asarray(region_pts)[:, 0], np.asarray(region_pts)[:, 1]
    out = []; tries = 0
    while len(out) < count and tries < count * 40:
        tries += 1
        x, y = r.uniform(xs.min(), xs.max()), r.uniform(ys.min(), ys.max())
        if P.contains_point((x, y)):
            out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rad * r.uniform(.6, 1.3):.1f}" fill="{color}" fill-opacity="{alpha}"/>')
    return ''.join(out)

def dashrow(x0, x1, y, seed, step=14, ln=8, color=INK, alpha=.75, w=2.4, slant=0.0):
    """A row of small dashes: knit ribbing, wool, a fur edge."""
    out = []; r = rng(seed); x = x0
    i = 0
    while x < x1:
        dx = slant * ln
        out.append(ink([(x, y - ln / 2), (x + dx, y + ln / 2)], w, f'{seed}d{i}', color, alpha, taper=.5, press=.2, wob=.2, n=3))
        x += step * r.uniform(.85, 1.15); i += 1
    return ''.join(out)

def cracks(x, y, seed, size=60, depth=3, color=INK, w=2.6):
    r = rng(seed); out = []
    def branch(px, py, a, L, d, k):
        if d == 0 or L < 6:
            return
        pts = [(px, py)]
        for _ in range(3):
            a += r.normal(0, .35); px += np.cos(a) * L / 3; py += np.sin(a) * L / 3; pts.append((px, py))
        out.append(ink(pts, w * d / depth + .6, f'{seed}c{k}{d}{len(out)}', color, .85, taper=.6))
        branch(px, py, a + r.uniform(.3, .8), L * .6, d - 1, k + 1)
        if r.random() < .6:
            branch(px, py, a - r.uniform(.3, .8), L * .55, d - 1, k + 2)
    branch(x, y, r.uniform(0, 2 * np.pi), size, depth, 0)
    return ''.join(out)

def svg(w, h, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{body}</svg>'

def raster(svg_text, zoom=2.0):
    """rsvg-convert the SVG at `zoom`x; returns an RGBA PIL image."""
    out = subprocess.run(['rsvg-convert', '-z', str(zoom), '-f', 'png'], input=svg_text.encode(), capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(out)).convert('RGBA')
