"""
Real surface photos for Ho Life, from Poly Haven (CC0), each picked for a thing that is really there in Ho.

  python -P tools/fetch_textures.py [slug ...]

For each entry below: downloads the 1K colour and OpenGL normal maps into public/textures/<slug>/ as diff.jpg and
nor.jpg (resumable, checked against Poly Haven's md5), applies the entry's preparation, and rewrites
public/textures/CREDITS.md with every texture's author and real size. Run tools/build_walls.py after it. Already-present files that match are kept.
1K on purpose: the HD 520 has little memory, and these tile every few metres.
"""
import hashlib, io, json, os, sys, urllib.request

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'textures')
CACHE = os.path.join(ROOT, 'tools', '.cache', 'textures')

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
    # 2026-12-20, the user: "use actual building material ... walls, roofs, poles, cables, woods, sand, stones ... the
    # ground tone should not look like soup". 'arm' also fetches the ambient-occlusion/roughness/metal map.
    ('red_dirt_mud_01',
     'Bare earth: Ho\'s laterite, packed orange-red with its own fine gravel (the untarred roads, their shoulders, the '
     'lots). The user\'s photos of the Nogora road measure hue 26 degrees, as this does; its colour is used as it is.',
     'nature.ts ground (earth)', 'arm'),
    ('dry_ground_rocks',
     'Pale dust and pebbles lying in drifts over the laterite, where the harmattan and the traffic leave them.',
     'nature.ts ground (earth)', 'arm'),
    ('muddy_tracks', 'Darker packed tracks the tyres wear into the dirt roads.', 'nature.ts ground (earth)', 'diff'),
    ('weathered_planks',
     'Sun-darkened vertical timber boards: drinking spots and kiosks built of boards, like the Nogora Junction Pub.',
     'nature.ts PHOTOS.planks (nogora.ts)', None),
    ('rough_wood',
     'Split, weathered wood: the ECG electricity poles and the posts and rafters of sheds.',
     'nature.ts PHOTOS.wood (nogora.ts)', None),
    ('rusty_corrugated_iron', 'Zinc roofing gone wholly to rust on the oldest houses.', 'nature.ts SHEETS.rusty (nogora.ts)', None),
    ('gravel_floor_02',
     'Grey quarry chippings, heaped where a road or a house is being built (the corner of Nogora Junction).',
     'nature.ts PHOTOS.chippings (nogora.ts heaps)', None),
    # 'sheet': kept in tools/.cache/textures and packed with painted_plaster_wall and concrete_block_wall into
    # public/textures/walls by tools/build_walls.py; the game never loads them one by one.
    ('red_plaster_weathered', 'Painted walls a few rainy seasons old, faintly blotched.', 'wallKit.ts aged', 'sheet'),
    ('white_rough_plaster', 'Paint flaking off the cement in a patch or two.', 'wallKit.ts flaked', 'sheet'),
    ('peeling_painted_wall', 'Paint peeling off old rendered walls.', 'wallKit.ts peeling', 'sheet'),
    ('worn_mossy_plasterwall', 'Walls that stay damp, dark with algae.', 'wallKit.ts mossy', 'sheet'),
    ('rough_plaster_brick_04', 'Bare cement render: plinths, steps, copings, slabs.', 'wallKit.ts cement', 'sheet'),
    ('painted_metal_shutter', 'The roll-up steel shutters of the shops.', 'wallKit.ts shutter', 'sheet'),
    ('rusted_shutter', 'A shop shutter that has begun to rust.', 'wallKit.ts rusty', 'sheet'),
    ('long_white_tiles', 'Glazed tiles round the doors of phone shops and salons.', 'wallKit.ts tiles', 'sheet'),
    ('worn_corrugated_iron', "The roofing sheets of the shops' lean-tos.", 'wallKit.ts sheet', 'sheet'),
]


def md5(path):
    h = hashlib.md5()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 16), b''):
            h.update(chunk)
    return h.hexdigest()


def get_json(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'asset-tool/1.0'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def download(url, path, want_md5):
    """Fetches url to path unless an identical file is there; resumes a partial .part file."""
    if os.path.exists(path) and md5(path) == want_md5:
        return False
    part = path + '.part'
    have = os.path.getsize(part) if os.path.exists(part) else 0
    req = urllib.request.Request(url, headers={'User-Agent': 'asset-tool/1.0', 'Range': f'bytes={have}-'})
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


def credit_row(slug, info, why, used):
    size = f"{info['dimensions'][0] / 1000:g} m" if info.get('dimensions') else '?'
    authors = ', '.join(f'{a} ({r.lower()})' if r != 'All' else a for a, r in info['authors'].items())
    return f"| {slug} | [{info['name']}](https://polyhaven.com/a/{slug}) | {size} | {authors} | {why} | {used} |"


def main():
    rows = []
    only = set(sys.argv[1:])  # slugs named on the command line: fetch just those (the credits still list every one)
    for slug, why, used, prep in TEXTURES:
        info = get_json(f'https://api.polyhaven.com/info/{slug}')
        if only and slug not in only:
            rows.append(credit_row(slug, info, why, used))
            continue
        files = get_json(f'https://api.polyhaven.com/files/{slug}')
        folder = os.path.join(CACHE if prep == 'sheet' else OUT, slug)
        os.makedirs(folder, exist_ok=True)
        maps = (('Diffuse', 'diff.jpg'),) if prep == 'diff' else (('Diffuse', 'diff.jpg'), ('nor_gl', 'nor.jpg'))
        maps += (('arm', 'arm.jpg'),) if prep == 'arm' else ()  # 'diff': its colour only; 'arm': its occlusion map too
        for key, name in maps:
            f = files[key]['1k']['jpg']
            path = os.path.join(folder, name)
            # The untouched photo of a texture made grey stays out of public/ (the game never loads it).
            raw = path if not (prep == 'grey' and name == 'diff.jpg') else os.path.join(CACHE, slug, 'diff.source.jpg')
            os.makedirs(os.path.dirname(raw), exist_ok=True)
            got = download(f['url'], raw, f['md5'])
            if prep == 'grey' and name == 'diff.jpg' and (got or not os.path.exists(path)):
                Image.open(raw).save(path, quality=95)
                grey(path)
            print(f'{slug}/{name}: {"downloaded" if got else "up to date"}')
        rows.append(credit_row(slug, info, why, used))
    with open(os.path.join(OUT, 'CREDITS.md'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('# Textures\n\nFrom [Poly Haven](https://polyhaven.com), CC0 (public domain): 1K JPG, colour (`diff.jpg`) and OpenGL\n'
                'normal map (`nor.jpg`). Fetched and prepared by `tools/fetch_textures.py`, which also writes this file.\n'
                'Where `diff.jpg` was made neutral grey for tinting, the untouched photo is kept in tools/.cache/textures/.\n\n'
                'The photos used by `wallKit.ts` are packed into `walls/` by `tools/build_walls.py`; their folders are in\n'
                'tools/.cache/textures/, not here.\n\n'
                'The `gravelly_sand` and `asphalt_02` folders are the user\'s own 27–28 November downloads, local prototype use only;\n'
                'no redistribution claim. `tools/build_27_28_assets.py ground` measured their tile sizes from the source `.blend`\n'
                'files and baked their 2K/4K colour and OpenGL normal maps down to 1K JPEGs, like every other runtime texture here.\n\n'
                '| Folder | Texture | Real size | Authors | What it is in Ho | Used by |\n| --- | --- | --- | --- | --- | --- |\n')
        f.write('\n'.join(rows) + '\n')
    print('wrote', os.path.join(OUT, 'CREDITS.md'))


if __name__ == '__main__':
    main()
