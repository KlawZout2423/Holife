"""
Puts the sky in the windows of public/textures/openings/atlas.jpg.

  python -P tools/openings_glass.py <the atlas as Blender rendered it (tools/blender/build_openings.py)>

Blender rendered the glass with nothing in front of it to reflect, so by day every window read as a black hole. Real
glass seen from the street is mostly sky: pale at the top, darker towards the foot where the houses opposite stand.
It is
painted bright, because the game lights it like any wall and half the windows stand in shade. The bars and frames keep their own colour; only the panes (PANES, in atlas pixels) change.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'textures', 'openings', 'atlas.jpg')
TOP, FOOT = np.array([172, 194, 212.0]), np.array([88, 99, 108.0])
# x0, y0, x1, y1, how much of the pane is reflection (louvres are tilted, so they show less of it).
PANES = [
    (538, 43, 756, 469, 0.85), (779, 43, 997, 469, 0.85),  # sliding
    (32, 20, 236, 492, 0.55), (280, 20, 480, 492, 0.55),  # louvre
    (545, 536, 750, 1000, 0.55), (794, 536, 998, 1000, 0.55),  # campus
    (1568, 93, 1769, 539, 0.7), (1815, 93, 2016, 539, 0.7), (1568, 577, 1769, 884, 0.5), (1815, 577, 2016, 884, 0.5),  # double door
]

# The sliding window's burglar bars are nearly the colour of its old glass, so they are drawn again over the new: x of
# the uprights, y of the two rails, as rendered.
BARS = {'x': (558, 605, 651, 698, 745, 790, 837, 884, 930, 977), 'y': (168, 343), 'from': (524, 12), 'to': (1012, 500), 'color': (44, 46, 50)}

ORNAMENTS = ((582, 256), (675, 256), (768, 256), (861, 256), (954, 256))


def main(source):
    a = np.asarray(Image.open(source).convert('RGB'), np.float64)
    out = a.copy()
    rand = np.random.default_rng(7)
    for x0, y0, x1, y1, share in PANES:
        pane = a[y0:y1, x0:x1]
        glass = np.median(pane.reshape(-1, 3), 0)
        t = np.linspace(0, 1, y1 - y0)[:, None, None]
        sky = TOP * (1 - t) + FOOT * t
        # A soft cloud or two, so panes side by side don't look printed.
        n = Image.fromarray(np.uint8(rand.random((7, 5)) * 255)).resize((x1 - x0, y1 - y0), Image.BICUBIC).filter(ImageFilter.GaussianBlur(12))
        sky = sky * (0.86 + 0.28 * np.asarray(n, np.float64)[..., None] / 255)
        # Glass is whatever is near the pane's own colour; bars, blades' edges and fittings are not.
        off = np.abs(pane - glass).max(-1, keepdims=True)
        keep = np.clip(1 - (off - 6) / 22, 0, 1) * share
        out[y0:y1, x0:x1] = pane * (1 - keep) + sky * keep
    # The old bars' ornaments were cut to pieces by the new glass: patch each with the glass just above it.
    for cx, cy in ORNAMENTS:
        out[cy - 16:cy + 17, cx - 16:cx + 17] = out[cy - 52:cy - 19, cx - 16:cx + 17]
    (bx0, by0), (bx1, by1) = BARS['from'], BARS['to']
    for x in BARS['x']:
        out[by0:by1, x - 2:x + 3] = BARS['color']
        out[by0:by1, x + 3:x + 5] *= 0.8  # its shadow on the glass
    for y in BARS['y']:
        out[y - 2:y + 3, bx0:bx1] = BARS['color']
    Image.fromarray(np.uint8(np.clip(out, 0, 255) + 0.5)).save(OUT, quality=90)
    print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')


if __name__ == '__main__':
    main(sys.argv[1])
