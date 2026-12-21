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
    ('wicker_basket_01', 174, 'Woven basket of produce on a seller\'s table.', 'table-top sellers (market.ts)'),
    ('yellow_onion', 60, 'Onions, sold in heaps.', 'table-top sellers (market.ts)'),
    ('sweet_potato', 60, 'Sweet potatoes, sold beside yam.', 'table-top sellers (market.ts)'),
    ('lemon', 60, 'Citrus: limes and the green-yellow oranges sold peeled by the road.', 'table-top sellers (market.ts)'),
    ('food_avocado_01', 60, 'Avocado ("pear"), in season through much of the year.', 'table-top sellers (market.ts)'),
    # 2026-12-19: the plain coloured boxes that stood in for tables, benches, counters, goods and furniture
    ('cardboard_box_01', 260, 'Worn carton, as stock comes in and stands about every shop.', 'shops (shops.ts), kiosks (market.ts)'),
    ('wooden_table_02', 196, 'Plain wooden table.', 'sellers\' tables, chop bars (market.ts), homes, offices and classrooms (interiors.ts)'),
    ('WoodenTable_01', 300, 'Long low plank table: at sitting height, the chop bar\'s backless bench.', 'chop bars (market.ts), classrooms (interiors.ts)'),
    ('WoodenTable_03', 700, 'Worn wooden sideboard: the chop bar\'s serving counter.', 'chop bars (market.ts), under the television at home (interiors.ts)'),
    ('long_life_food', 420, 'Tinned tomatoes, beans, sardines and a milk carton: provisions.', 'kiosk counters (market.ts)'),
    ('all_purpose_cleaner', 260, 'Washing liquid, sold beside the provisions.', 'kiosk counters (market.ts)'),
    ('barrel_stove', 900, 'Oil drum cut into a charcoal stove, as khebab is grilled over.', 'khebab grills (market.ts)'),
    ('sofa_02', 700, 'Buttoned leather two-seater.', 'sitting rooms (interiors.ts)'),
    ('television_02', 320, 'The old tube television still in many sitting rooms.', 'sitting rooms (interiors.ts)'),
    ('painted_wooden_cabinet', 520, 'Painted cupboard.', 'kitchens and bedrooms (interiors.ts)'),
    ('exterior_aircon_unit', 600, 'Split air conditioner\'s outside unit, on the wall of nearly every shop and office.', 'shop fronts (shops.ts)'),
    ('metal_tool_chest', 500, "The red steel tool chest on a mechanic's floor.", 'the Automobile Department\'s workshop (automobile.ts)'),
    ('old_tyre', 500, 'Worn tyres piled beside a stripped car.', 'the Automobile Department\'s workshop (automobile.ts)'),
    ('barrel_03', 500, 'Steel oil drums, blue or painted black.', 'the Automobile Department\'s workshop (automobile.ts)'),
    ('potted_plant_04', 900, 'An aloe in a pot, stood on the floor of a smart office.', 'the Ho Living showroom (showroom.ts)'),
    ('security_light', 600, 'The security light over a shop front or a gate.', 'shop fronts (shops.ts)'),
    ('power_box_01', 420, 'Electricity meter box by the door.', 'shop fronts (shops.ts)'),
]


# Found on Sketchfab on 19 December 2026 (tools/.cache/found_2026-12-19, its SOURCE.json has the page and the checksum), CC BY
# 4.0: the credit below must ship with them. Folder, size in metres per unit, triangles to keep, name, author, page, what, where
FOUND = [
    ('flat_tv', 0.07385, 360, 'Led Tv', 'Daniyal Malik', 'https://sketchfab.com/3d-models/none-014e75456b4e465b9cecd1b136a0312b',
     'A flat television.', 'the Ho Living showroom (showroom.ts)'),
    ('satellite_dish', 0.07753, 700, 'P05c Eng C Satellite Dish', 'Arcine', 'https://sketchfab.com/3d-models/none-6156ef9147984441b186c08752499344',
     'The television dish on a house.', 'houses'),
    ('woven_sack', 0.2305, 536, 'textile sack', 'swjeta', 'https://sketchfab.com/3d-models/none-4908fe73a4964fe4a74cff6569520fc5',
     'A woven sack of maize, rice or gari.', 'table-top sellers (market.ts)'),
    ('bread_loaf', 0.07098, 600, 'Banana bread', 'alban', 'https://sketchfab.com/3d-models/none-3a6cda16adee41ebbe3cbb8c6cdbf464',
     'Loaves on a kiosk\'s counter.', 'kiosks (market.ts)'),
]


def md5(path):
    h = hashlib.md5()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 16), b''):
            h.update(chunk)
    return h.hexdigest()


def get_json(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def download(url, path, want_md5):
    if os.path.exists(path) and md5(path) == want_md5:
        return False
    os.makedirs(os.path.dirname(path), exist_ok=True)
    part = path + '.part'
    have = os.path.getsize(part) if os.path.exists(part) else 0
    req = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0', 'Range': f'bytes={have}-'})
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
        f.write('\nFrom [Sketchfab](https://sketchfab.com), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), cut down and '
                'given the same atlas:\n\n| Model | Author | Triangles kept | What it is in Ho | Where |\n| --- | --- | --- | --- | --- |\n')
        f.write('\n'.join(f'| [{name}]({page}) | {author} | {tris} | {what} | {where} |' for _, _, tris, name, author, page, what, where in FOUND) + '\n')


if __name__ == '__main__':
    main()
