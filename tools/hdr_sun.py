"""Where the sun is in a Radiance .hdr sky, and the sky's mean colours by elevation (sky.ts takes its numbers from this).

  python -P tools/hdr_sun.py public/sky/<name>.hdr
"""
import sys, math
import numpy as np


def read_hdr(path):
    data = open(path, 'rb').read()
    i = 0
    while True:  # header lines up to a blank line
        j = data.index(b'\n', i)
        line = data[i:j]
        i = j + 1
        if line == b'':
            break
    j = data.index(b'\n', i)
    dims = data[i:j].split()
    i = j + 1
    h, w = int(dims[1]), int(dims[3])
    img = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        assert data[i] == 2 and data[i + 1] == 2, 'only new-style RLE'
        i += 4
        for c in range(4):
            x = 0
            row = img[y, :, c]
            while x < w:
                n = data[i]
                i += 1
                if n > 128:
                    n -= 128
                    row[x:x + n] = data[i]
                    i += 1
                else:
                    row[x:x + n] = np.frombuffer(data, np.uint8, n, i)
                    i += n
                x += n
    e = img[..., 3].astype(np.int32)
    scale = np.where(e > 0, np.ldexp(1.0, e - 136), 0.0)
    return img[..., :3].astype(np.float64) * scale[..., None]


rgb = read_hdr(sys.argv[1])
h, w, _ = rgb.shape
lum = rgb @ np.array([0.2126, 0.7152, 0.0722])
y, x = np.unravel_index(np.argmax(lum), lum.shape)
# three.js equirect: u = atan(dir.z, dir.x) / 2pi + 0.5, v = asin(dir.y) / pi + 0.5 (v up). Row 0 is the top.
el = 90 - (y + 0.5) / h * 180
u = (x + 0.5) / w
print(f'size {w}x{h}; sun at pixel ({x},{y}) u={u:.4f} elevation {el:.1f} deg, peak lum {lum[y, x]:.1f}')
# Sun blob: pixels above 50% of peak
m = lum > lum[y, x] * 0.5
print('sun blob pixels', int(m.sum()))
rows = np.arange(h)
elev = 90 - (rows + 0.5) / h * 180
wts = np.cos(np.radians(elev))
def band(lo, hi, exclude_sun=True):
    sel = (elev >= lo) & (elev < hi)
    sub = rgb[sel]
    lw = wts[sel][:, None, None]
    if exclude_sun:
        mask = ~(lum[sel] > lum.max() * 0.02)
        sub = sub * mask[..., None]
        lw = lw * mask[..., None]
    return (sub * lw).sum(axis=(0, 1)) / lw.sum(axis=(0, 1))
for lo, hi in [(0, 3), (3, 10), (10, 30), (30, 60), (60, 90), (-10, 0)]:
    c = band(lo, hi)
    print(f'elev {lo:>3}..{hi:<3} mean linear {c[0]:.3f} {c[1]:.3f} {c[2]:.3f}')
up = band(0, 90)
print('upper hemisphere mean (no sun)', up.round(3))
# Irradiance on a horizontal surface from the sun disc alone vs the sky
cosz = np.sin(np.radians(elev))[:, None]
solid = (2 * math.pi / w) * (math.pi / h) * np.cos(np.radians(elev))[:, None]
sunmask = lum > lum.max() * 0.02
E_sun = (rgb * (solid * np.clip(cosz, 0, None) * sunmask)[..., None]).sum(axis=(0, 1))
E_sky = (rgb * (solid * np.clip(cosz, 0, None) * (~sunmask))[..., None]).sum(axis=(0, 1))
print('horizontal irradiance sun', E_sun.round(2), 'sky', E_sky.round(2))
