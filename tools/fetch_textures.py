"""
Real surface photos for Ho Life, from Poly Haven (CC0), each picked for a thing that is really there in Ho.

  python -P tools/fetch_textures.py

For each entry below: downloads the 1K colour and OpenGL normal maps into public/textures/<slug>/ as diff.jpg and
nor.jpg (resumable, checked against Poly Haven's md5), applies the entry's preparation, and rewrites
public/textures/CREDITS.md with every texture's author and real size. Already-present files that match are kept.
1K on purpose: the HD 520 has little memory, and these tile every few metres.
"""
import hashlib, io, json, os, sys, urllib.request

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'textures')

# slug, what it is in Ho and why, used by, preparation
TEXTURES = [
    ('asphalt_01', 'Tarmac on Poly Road and the campus roads.', 'nature.ts PHOTOS.asphalt', None),
    ('concrete_floor_02', 'Concrete walkways, gutters and slabs.', 'nature.ts PHOTOS.concrete', None),
    ('bark_brown_02', 'Bark of the shade trees (mango, neem).', 'nature.ts TREE_KINDS', None),
    ('palm_tree_bark', 'Coconut palm trunks.', 'nature.ts TREE_KINDS', None),
    ('painted_plaster_wall',
     'Walls: Ho houses and HTU blocks are sandcrete block rendered in cement and painted; a near-white painted '
     'plaster photo takes each building\'s paint colour.', 'nature.ts PHOTOS.plaster', None),
    ('corrugated_iron',
     'Older roofs in town: corrugated galvanised "zinc" sheets.', 'footprints.ts roofs (town)', None),
    ('box_profile_metal_sheet',
     'Newer roofs and the campus blocks: long-span aluminium roofing in its box profile. The photo is red; it is '
     'made neutral grey here so each roof takes its own colour.', 'footprints.ts roofs (campus, newer)', 'grey'),
    ('red_laterite_soil_stones',
     'Bare earth: Ho\'s red laterite, strewn with the gravel and stones the rains wash out of it (the untarred roads, '
     'their shoulders, the lots).', 'nature.ts ground (earth)', None),
    ('concrete_block_wall',
     'Compound walls of bare sandcrete blocks.', 'compounds.ts walls', None),
    ('container_side',
     'Converted shipping-container kiosks and shops along Poly Road.', 'market.ts container kiosks', 'grey'),
    ('patterned_concrete_pavers',
     'HTU\'s walkways, drives and forecourts: grey zig-zag interlocking concrete pavers between white-painted kerbs, '
     'the paving laid all over Ghana (the user\'s drone photo of the auditorium\'s forecourt; the user: "not red but '
     'kind of greyish").', 'nature.ts PHOTOS.pavers (campus.ts, grounds.ts)', None),
]


def md5(path):
    h = hashlib.md5()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 16), b''):
            h.update(chunk)
    return h.hexdigest()


def get_json(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'HoLife-asset-tool/1.0'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def download(url, path, want_md5):
    """Fetches url to path unless an identical file is there; resumes a partial .part file."""
    if os.path.exists(path) and md5(path) == want_md5:
        return False
    part = path + '.part'
    have = os.path.getsize(part) if os.path.exists(part) else 0
    req = urllib.request.Request(url, headers={'User-Agent': 'HoLife-asset-tool/1.0', 'Range': f'bytes={have}-'})
    with urllib.request.urlopen(req, timeout=120) as r, open(part, 'ab' if r.status == 206 else 'wb') as f:
        while chunk := r.read(1 << 16):
            f.write(chunk)
    if md5(part) != want_md5:
        os.remove(part)
        raise RuntimeError(f'{url}: md5 mismatch, removed the partial file; run again')
    os.replace(part, path)
    return True


def grey(path):
    """Neutral grey with the photo's light and dark, its mean brought to about 0.72 so a tint reads true."""
    im = np.asarray(Image.open(path).convert('RGB'), np.float64) / 255
    lin = np.where(im <= 0.04045, im / 12.92, ((im + 0.055) / 1.055) ** 2.4)
    y = lin @ np.array([0.2126, 0.7152, 0.0722])
    y *= 0.48 / max(y.mean(), 1e-4)  # linear 0.48 is sRGB ~0.72
    s = np.where(y <= 0.0031308, y * 12.92, 1.055 * np.clip(y, 0, 1) ** (1 / 2.4) - 0.055)
    Image.fromarray(np.clip(s * 255 + 0.5, 0, 255).astype(np.uint8)).convert('RGB').save(path, quality=90)


def main():
    rows = []
    for slug, why, used, prep in TEXTURES:
        info = get_json(f'https://api.polyhaven.com/info/{slug}')
        files = get_json(f'https://api.polyhaven.com/files/{slug}')
        folder = os.path.join(OUT, slug)
        os.makedirs(folder, exist_ok=True)
        for key, name in (('Diffuse', 'diff.jpg'), ('nor_gl', 'nor.jpg')):
            f = files[key]['1k']['jpg']
            path = os.path.join(folder, name)
            # The untouched photo of a texture made grey stays out of public/ (the game never loads it).
            raw = path if not (prep and name == 'diff.jpg') else os.path.join(ROOT, 'tools', '.cache', 'textures', slug, 'diff.source.jpg')
            os.makedirs(os.path.dirname(raw), exist_ok=True)
            got = download(f['url'], raw, f['md5'])
            if prep == 'grey' and name == 'diff.jpg' and (got or not os.path.exists(path)):
                Image.open(raw).save(path, quality=95)
                grey(path)
            print(f'{slug}/{name}: {"downloaded" if got else "up to date"}')
        size = f"{info['dimensions'][0] / 1000:g} m" if info.get('dimensions') else '?'
        authors = ', '.join(f'{a} ({r.lower()})' if r != 'All' else a for a, r in info['authors'].items())
        rows.append(f"| {slug} | [{info['name']}](https://polyhaven.com/a/{slug}) | {size} | {authors} | {why} | {used} |")
    with open(os.path.join(OUT, 'CREDITS.md'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('# Textures\n\nFrom [Poly Haven](https://polyhaven.com), CC0 (public domain): 1K JPG, colour (`diff.jpg`) and OpenGL\n'
                'normal map (`nor.jpg`). Fetched and prepared by `tools/fetch_textures.py`, which also writes this file.\n'
                'Where `diff.jpg` was made neutral grey for tinting, the untouched photo is kept in tools/.cache/textures/.\n\n'
                '| Folder | Texture | Real size | Authors | What it is in Ho | Used by |\n| --- | --- | --- | --- | --- | --- |\n')
        f.write('\n'.join(rows) + '\n')
    print('wrote', os.path.join(OUT, 'CREDITS.md'))


if __name__ == '__main__':
    main()
