"""
Finishes the leaf pictures rendered by build_leaves.py for the game: the colour under every see-through pixel
becomes the leaves' average, so mipmapping blends leaf edges with leaf colour, not black (distant trees would get
dark fringes), and the alpha is kept as rendered (the game cuts at 0.5).

  python -P tools/blender/finish_leaves.py

Reads tools/blender/out/leaves_<kind>.png, writes public/textures/leaves/<kind>.png.
"""
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
for kind in ('broad', 'fine', 'frond'):
    src = os.path.join(ROOT, 'tools', 'blender', 'out', f'leaves_{kind}.png')
    im = np.asarray(Image.open(src).convert('RGBA')).astype(np.float64)
    a = im[..., 3]
    solid = a > 200
    avg = im[solid][:, :3].mean(axis=0)
    # Straight alpha: edge pixels keep their colour; fully clear ones take the average.
    clear = a < 8
    im[clear, :3] = avg
    out = os.path.join(ROOT, 'public', 'textures', 'leaves', f'{kind}.png')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    Image.fromarray(np.clip(im + 0.5, 0, 255).astype(np.uint8), 'RGBA').save(out, optimize=True)
    print(f'{kind}: {solid.mean() * 100:.0f}% leaf, average {avg.round()}, wrote {out}')
