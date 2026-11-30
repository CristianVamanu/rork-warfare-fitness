"""Builds the dashboard hero files from the two cut-out models.
python build_heroes.py <male_cut.png> <female_cut.png>   -> public/home/hero-{sex}-{theme}[-desktop].webp
The garment and the printed logo take the exact colours of the approved specification (SPEC),
keeping the fabric's folds and the logo's shading; skin, hair and the white lettering are untouched. Output is transparent, so the theme's background shows behind."""
import sys, pathlib, numpy as np
from PIL import Image
from scipy import ndimage as nd
OUT = pathlib.Path(__file__).resolve().parents[2] / 'public' / 'home'
# The approved specification: garment and logo colour per theme, per model.
SPEC = {
    'signature': {'male': ('#29231E', '#F59E0B'), 'female': ('#29231E', '#F59E0B')},
    'obsidian':  {'male': ('#202328', '#F59E0B'), 'female': ('#292D33', '#F59E0B')},
    'neon':      {'male': ('#102641', '#38BDF8'), 'female': ('#12365A', '#38BDF8')},
    'matrix':    {'male': ('#18271D', '#86EFAC'), 'female': ('#1C3426', '#86EFAC')},
    'cyber':     {'male': ('#251536', '#D8B4FE'), 'female': ('#38204F', '#D8B4FE')},
    'blush':     {'male': ('#35232B', '#DB527F'), 'female': ('#E98CA8', '#DB527F')},
    'lavender':  {'male': ('#352642', '#C4B5FD'), 'female': ('#B9A4E8', '#8B5CF6')},
    'mint':      {'male': ('#183B36', '#5EEAD4'), 'female': ('#78C9B7', '#0D9488')},
}
hexrgb = lambda h: np.array([int(h[k:k + 2], 16) for k in (1, 3, 5)], np.float32)
REG = {'female': (720, 1480, 300, 1300), 'male': (560, 1890, 60, 1440)}   # where the top is (y0, y1, x0, x1)
for sex, src in (('male', sys.argv[1]), ('female', sys.argv[2])):
    c = np.asarray(Image.open(src)).astype(np.float32); rgb, al = c[..., :3], c[..., 3]
    H, W = al.shape; yy, xx = np.mgrid[0:H, 0:W]; y0, y1, x0, x1 = REG[sex]
    mx = rgb.max(-1); mn = rgb.min(-1); sat = (mx - mn) / np.maximum(mx, 1)
    dark = (mx < 95) & (sat < .38) & (al > 200) & (yy > y0) & (yy < y1) & (xx > x0) & (xx < x1)
    lab, n = nd.label(dark); sz = nd.sum(dark, lab, range(1, n + 1))
    mask = np.isin(lab, [i + 1 for i, s in enumerate(sz) if s > 4000])
    garment = nd.binary_fill_holes(nd.binary_closing(mask, iterations=3))   # the whole top, logo included
    # the fabric's shaded edges (under the arm, at the seams) are dark but a little warm: take them in too
    garment |= nd.binary_dilation(garment, iterations=10) & (mx < 115) & (al > 60) & (yy > y0) & (yy < y1)
    mask = garment & ~(mx > 115)
    soft = nd.gaussian_filter(mask.astype(np.float32), 1.2)
    lum = rgb @ np.array([.299, .587, .114]) / 255.
    lo, hi = np.percentile(lum[mask], 2), np.percentile(lum[mask], 98); sh = np.clip((lum - lo) / max(hi - lo, 1e-3), 0, 1)
    sh_soft = nd.gaussian_filter(sh, 1.6)   # light fabrics show grain the black original hid
    # the printed logo: the saturated orange parts (the white lettering is left alone)
    hue = np.degrees(np.arctan2(np.sqrt(3) * (rgb[..., 1] - rgb[..., 2]), 2 * rgb[..., 0] - rgb[..., 1] - rgb[..., 2])) % 360
    logo = (sat > .45) & (mx > 90) & (hue > 10) & (hue < 60) & nd.binary_erosion(garment, iterations=3)
    logo = nd.binary_opening(logo, iterations=1)
    if logo.any():   # the print is the biggest cluster of orange pixels; stray warm skin at a seam is not part of it
        grp, k = nd.label(nd.binary_dilation(logo, iterations=25))
        sizes = nd.sum(logo, grp, range(1, k + 1))
        keep = np.isin(grp, [i + 1 for i, v in enumerate(sizes) if v >= .2 * sizes.max()])   # the mark and the lettering
        logo = (sat > .45) & (mx > 90) & (hue > 10) & (hue < 60) & keep
        ys, xs = np.nonzero(logo)   # the last letter sits on the shirt's edge: take the rest of its row
        row = (yy > ys.min() - 4) & (yy < ys.max() + 4) & (xx > xs.min() - 10) & (xx < xs.max() + 80)
        logo |= (sat > .45) & (mx > 90) & (hue > 10) & (hue < 60) & row & nd.binary_dilation(garment, iterations=20)
    lsoft = nd.gaussian_filter(logo.astype(np.float32), .8)
    llum = lum / max(np.percentile(lum[logo], 70), 1e-3) if logo.any() else lum
    for th, spec in SPEC.items():
        garment, logo_hex = spec[sex]
        out = c.copy()
        # fabric: the target colour, modulated by the original folds around it (mean shading = the target)
        g = hexrgb(garment_hex := garment)
        light = g.mean() > 120
        shd = sh_soft if light else sh
        f = ((.7 + .55 * shd) if light else (.55 + .9 * shd))[..., None]
        out[..., :3] = rgb * (1 - soft[..., None]) + np.clip(g * f + 18 * shd[..., None] ** 2, 0, 255) * soft[..., None]
        lc = np.clip(hexrgb(logo_hex) * np.clip(llum, .45, 1.35)[..., None], 0, 255)
        out[..., :3] = out[..., :3] * (1 - lsoft[..., None]) + lc * lsoft[..., None]
        o = Image.fromarray(out.astype(np.uint8), 'RGBA')
        # phone framing per model: her face sits lower in the photo, so she is drawn a little
        # smaller and higher, which brings her top and the logo into the visible strip
        hgt, top, dx = {'male': (1240, 30, 20), 'female': (1040, -40, 0)}[sex]
        m = o.resize((int(o.width * hgt / o.height), hgt), Image.LANCZOS)
        x = 1100 - m.width + dx
        if sex == 'female':
            # line her face up with his: her cut-out has empty space at the side, so the
            # picture's edge is no guide. Centre of her head (top 18% of her outline) -> HEAD_X.
            A = np.asarray(m.getchannel('A')) > 200; ys = np.where(A.sum(1) > 12)[0]  # rows with real content, not stray specks
            head = A[ys[0]:ys[0] + int((ys[-1] - ys[0]) * .18)]; xs = np.where(head.sum(0) > 6)[0]
            x = 636 - int((xs[0] + xs[-1]) / 2); top = 37 - 50 - int(ys[0])  # his head centre and top
        ph = Image.new('RGBA', (1100, 917), (0, 0, 0, 0)); ph.alpha_composite(m, (x, top))
        ph.save(OUT / f'hero-{sex}-{th}.webp', quality=86, method=6)
        m = o.resize((int(o.width * 1180 / o.height), 1180), Image.LANCZOS)
        dk = Image.new('RGBA', (1983, 794), (0, 0, 0, 0)); dk.alpha_composite(m, (1983 - m.width - 40, 24))
        dk.save(OUT / f'hero-{sex}-{th}-desktop.webp', quality=86, method=6)
