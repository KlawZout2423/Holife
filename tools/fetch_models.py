"""
Real props for Ho Life's streets and rooms, from Poly Haven (CC0), each picked for a thing really there in Ho.

  python -P tools/fetch_models.py

Downloads each model's 1K glTF (the .gltf, its .bin and its colour maps only: at prop size normal and roughness
maps don't show) into tools/.cache/polyhaven/<slug>/, resumable and checked against Poly Haven's md5. Then
tools/blender/build_props.py decimates them, packs their colours into one atlas and writes public/models/props.glb;
it reads the list below (PROPS) so the two never disagree. Writes public/models/PROPS-CREDITS.md.
"""
import hashlib, json, os, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, 'tools', '.cache', 'polyhaven')

# slug, triangles to keep, what it is in Ho and where the game puts it
PROPS = [
    ('plastic_monobloc_chair_01', 700, 'The white (or red, blue, green) plastic chair at every drinking spot, chop bar and funeral.',
     'drinking spots (market.ts), sitting rooms (interiors.ts)'),
    ('plastic_jerrycan', 400, 'The yellow plastic gallon ("Kufuor gallon") for carrying and storing water.',
     'beside compound gates, vendors (compounds.ts, market.ts)'),
    ('pot_enamel_01', 400, 'Enamel cooking pot: food sellers keep waakye, rice and stew in these.', 'food sellers (market.ts)'),
    ('small_lpg_tank', 300, 'LPG cylinder: chop bars and food sellers cook on gas.', 'chop bars, food sellers (market.ts)'),
    ('plastic_crate_01', 300, 'Plastic crates of minerals and beer at a drinking spot.', 'drinking spots (market.ts)'),
    ('wooden_stool_01', 300, 'The low wooden stool a seller sits on.', 'table-top sellers, grills (market.ts)'),
    ('wicker_basket_01', 400, 'Woven basket of produce on a seller\'s table.', 'table-top sellers (market.ts)'),
    ('yellow_onion', 60, 'Onions, sold in heaps.', 'table-top sellers (market.ts)'),
    ('sweet_potato', 60, 'Sweet potatoes, sold beside yam.', 'table-top sellers (market.ts)'),
    ('lemon', 60, 'Citrus: limes and the green-yellow oranges sold peeled by the road.', 'table-top sellers (market.ts)'),
    ('food_avocado_01', 60, 'Avocado ("pear"), in season through much of the year.', 'table-top sellers (market.ts)'),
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
    if os.path.exists(path) and md5(path) == want_md5:
        return False
    os.makedirs(os.path.dirname(path), exist_ok=True)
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


def main():
    rows = []
    for slug, tris, what, where in PROPS:
        info = get_json(f'https://api.polyhaven.com/info/{slug}')
        g = get_json(f'https://api.polyhaven.com/files/{slug}')['gltf']['1k']['gltf']
        folder = os.path.join(CACHE, slug)
        got = download(g['url'], os.path.join(folder, f'{slug}.gltf'), g['md5'])
        for rel, f in g['include'].items():
            if rel.endswith('.bin') or '_diff_' in rel or '_Color_' in rel or '_col_' in rel:
                got |= download(f['url'], os.path.join(folder, rel), f['md5'])
        print(f'{slug}: {"downloaded" if got else "up to date"} ({info.get("polycount", "?")} triangles in the original)')
        authors = ', '.join(info['authors'])
        rows.append(f"| [{info['name']}](https://polyhaven.com/a/{slug}) | {authors} | {tris} | {what} | {where} |")
    with open(os.path.join(ROOT, 'public', 'models', 'PROPS-CREDITS.md'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('# Props (`props.glb`)\n\nModels from [Poly Haven](https://polyhaven.com), CC0 (public domain), fetched by '
                '`tools/fetch_models.py`, cut down to the triangle counts below and given one shared colour atlas by '
                '`tools/blender/build_props.py`.\n\n| Model | Authors | Triangles kept | What it is in Ho | Where |\n'
                '| --- | --- | --- | --- | --- |\n')
        f.write('\n'.join(rows) + '\n')


if __name__ == '__main__':
    main()
