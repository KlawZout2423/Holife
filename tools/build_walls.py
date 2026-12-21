"""
Packs the wall photos (tools/fetch_textures.py downloads them) into the one sheet src/scene/wallKit.ts reads.

  python -P tools/build_walls.py

Walls in Ho are painted every colour, so a photo's own colour is no use: what is kept is what the paint does not decide.
Each photo becomes one square layer, and the layers stand under each other in two pictures:

  public/textures/walls/photos.jpg   red: light and dark, as the square root of (light / its mean / 4), so 128 is "as painted";
                                     green, blue: which way the surface leans, along the wall and up it (128 is flat)
  public/textures/walls/paint.jpg    white where there is paint, black where it has gone and what is under it shows

The order of LAYERS is the order of WALL_KINDS in wallKit.ts (tests/wallKit.test.ts checks).
"""
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'tools', '.cache', 'textures')
PUBLIC = os.path.join(ROOT, 'public', 'textures')
OUT = os.path.join(PUBLIC, 'walls')
SIZE = 768

smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
redness = lambda p: (p[..., 0] - p[..., 1]) / (p.sum(-1) + 1e-4)
blueness = lambda p: (p[..., 2] - p[..., 0]) / (p.sum(-1) + 1e-4)
light = lambda p: p @ np.array([0.2126, 0.7152, 0.0722])

# kind, Poly Haven slug, how much of its light and dark to keep, how strongly it leans, where the paint still is (None: everywhere).
LAYERS = [
    ('paint', 'painted_plaster_wall', 1.3, 1.0, None),
    ('aged', 'red_plaster_weathered', 0.9, 0.9, None),
    ('flaked', 'white_rough_plaster', 0.8, 1.0, lambda p: smooth(0.26, 0.42, light(p))),
    ('peeling', 'peeling_painted_wall', 0.9, 1.2, lambda p: smooth(0.06, 0.13, redness(p))),
    ('mossy', 'worn_mossy_plasterwall', 0.8, 1.0, lambda p: smooth(0.07, 0.17, light(p))),
    ('cement', 'rough_plaster_brick_04', 0.8, 1.0, None),
    ('block', 'concrete_block_wall', 0.9, 1.2, None),
    ('shutter', 'painted_metal_shutter', 1.4, 1.3, None),
    ('rusty', 'rusted_shutter', 0.7, 1.1, lambda p: smooth(0.02, 0.12, blueness(p))),
    ('tiles', 'long_white_tiles', 1.0, 1.0, None),
    ('sheet', 'worn_corrugated_iron', 1.0, 1.0, lambda p: 1 - smooth(0.05, 0.14, redness(p))),
]


def photo(slug, name):
    for folder in (os.path.join(RAW, slug), os.path.join(PUBLIC, slug)):
        path = os.path.join(folder, name)
        if os.path.exists(path):
            return np.asarray(Image.open(path).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS), np.float64) / 255
    raise SystemExit(f'{slug}/{name} is missing: run tools/fetch_textures.py first')


def layer(slug, contrast, lean, paint):
    c = photo(slug, 'diff.jpg')
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    painted = np.ones(c.shape[:2]) if paint is None else paint(c)
    y = light(c)
    # Paint and what is under it each measured against their own mean, so neither comes out dark for being the darker one.
    under = 1 - painted
    mean = (y * painted).sum() / painted.sum()
    below = (y * under).sum() / under.sum() if under.mean() > 0.005 else mean
    rel = (y / (mean * painted + below * under)) ** contrast
    rel /= rel.mean()
    n = photo(slug, 'nor.jpg')[..., :2] * 2 - 1
    n = np.clip(n * lean, -1, 1)
    out = np.stack([np.sqrt(np.clip(rel, 0, 4) / 4), n[..., 0] / 2 + 0.5, n[..., 1] / 2 + 0.5], -1)
    return np.uint8(out * 255 + 0.5), np.uint8(painted * 255 + 0.5)


def pack():
    os.makedirs(OUT, exist_ok=True)
    made = [layer(slug, contrast, lean, paint) for _, slug, contrast, lean, paint in LAYERS]
    Image.fromarray(np.concatenate([a for a, _ in made])).save(os.path.join(OUT, 'photos.jpg'), quality=88, subsampling=0)
    Image.fromarray(np.concatenate([b for _, b in made])).save(os.path.join(OUT, 'paint.jpg'), quality=80)
    for (kind, slug, *_), (_, b) in zip(LAYERS, made):
        print(f'{kind:8} {slug:24} painted {b.mean() / 2.55:.0f}%')
    print('wrote', ', '.join(f'{f} {os.path.getsize(os.path.join(OUT, f)) / 1e6:.1f} MB' for f in ('photos.jpg', 'paint.jpg')))


if __name__ == '__main__':
    pack()
