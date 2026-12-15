"""Pad the baked muscle map past the edges of the model's texture islands.

The viewer reads the map slightly blurred to carve relief into the muscles. At
the edge of an island a blurred read would pick up the empty texels outside
it and show as a thin bright line along the seam. This copies each island's
edge values outwards into the empty space, so a read near a seam only ever
finds the muscle's own values.

Run it on both the muscle map (.webp) and the region numbers (.png).

usage: pad.py <model.bin> <map> [<out>]
"""
import sys, struct
import numpy as np, cv2

bin_path, tex_path = sys.argv[1], sys.argv[2]
out_path = sys.argv[3] if len(sys.argv) > 3 else tex_path
buf = open(bin_path, 'rb').read()
nv, nt = struct.unpack('<II', buf[:8])
uv = np.frombuffer(buf, '<u2', nv * 2, 8 + nv * 12).reshape(-1, 2).astype(np.float64) / 65535.0
tri = np.frombuffer(buf, '<u2', nt * 3, 8 + nv * 16).reshape(-1, 3)
img = cv2.imread(tex_path, cv2.IMREAD_UNCHANGED)
size = img.shape[0]
inside = np.zeros((size, size), np.uint8)
pts = np.round(uv[tri] * (size - 1) * 16).astype(np.int32)   # 4 fractional bits
cv2.fillPoly(inside, list(pts), 255, shift=4)
inside = cv2.erode(inside, np.ones((5, 5), np.uint8))        # the outermost ring is already blended with empty space
# Every empty texel takes the value of the nearest texel inside an island.
_, labels = cv2.distanceTransformWithLabels(255 - inside, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
ys, xs = np.nonzero(inside)
lut = np.zeros((labels.max() + 1, 2), np.int32); lut[labels[ys, xs]] = np.stack([ys, xs], 1)
src = lut[labels]
out = img[src[..., 0], src[..., 1]]
cv2.imwrite(out_path, out, [cv2.IMWRITE_WEBP_QUALITY, 92] if out_path.endswith('.webp') else [])  # region numbers (.png) stay exact
print(f'{tex_path}: {int((inside == 0).sum())} empty texels filled from {len(ys)} island texels')
