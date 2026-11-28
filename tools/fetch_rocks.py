"""
Rocks, stones and pebbles for Ho's hilly, stony ground, from Poly Haven (CC0). (The stony laterite ground photo,
red_laterite_soil_stones, is tools/fetch_textures.py's.)

  python -P tools/fetch_rocks.py

Ho sits at the foot of the Togo-Atakora hills: quartzite and ironstone outcrops on the slopes, and red laterite
roads and lots strewn with stones and pebbles that the rains wash out. Each model's 1K glTF (the .gltf, its .bin and
its colour map) goes into tools/.cache/polyhaven/<slug>/ (resumable, md5-checked, the same downloader as
tools/fetch_models.py); tools/blender/build_rocks.py then cuts them down into public/models/rocks.glb.
Writes public/models/ROCKS-CREDITS.md.
"""
import os, runpy

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_fm = runpy.run_path(os.path.join(ROOT, 'tools', 'fetch_models.py'))
get_json, download, CACHE = _fm['get_json'], _fm['download'], _fm['CACHE']

# slug, triangles to keep, what it is in Ho
ROCKS = [
    ('namaqualand_stones_01', 900, 'Loose stones and pebbles washed out of the laterite along road edges and on bare lots.'),
    ('stone_01', 300, 'Pale quartzite stone, the rock of the Ho hills, broken out of the slopes.'),
    ('rock_09', 300, 'Dark ironstone (ferricrete) lump, the hard crust laterite weathers into.'),
    ('rock_07', 300, 'Weathered rock, half buried, on lots and the hillside.'),
    ('boulder_01', 600, 'Brown boulder on open ground and the slopes below the hills.'),
]

# slug, what it is in Ho, used by
GROUND = [
    ('red_laterite_soil_stones', 'Red laterite with stones in it: Ho\'s untarred roads and their shoulders.', 'nature.ts ground (earth roads)'),
]


def main():
    rows = []
    for slug, tris, what in ROCKS:
        info = get_json(f'https://api.polyhaven.com/info/{slug}')
        g = get_json(f'https://api.polyhaven.com/files/{slug}')['gltf']['1k']['gltf']
        folder = os.path.join(CACHE, slug)
        got = download(g['url'], os.path.join(folder, f'{slug}.gltf'), g['md5'])
        for rel, f in g['include'].items():
            if rel.endswith('.bin') or '_diff_' in rel:
                got |= download(f['url'], os.path.join(folder, rel), f['md5'])
        print(f'{slug}: {"downloaded" if got else "up to date"} ({info.get("polycount", "?")} triangles in the original)', flush=True)
        rows.append(f"| [{info['name']}](https://polyhaven.com/a/{slug}) | {', '.join(info['authors'])} | {tris} | {what} |")
    with open(os.path.join(ROOT, 'public', 'models', 'ROCKS-CREDITS.md'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('# Rocks (`rocks.glb`)\n\nModels from [Poly Haven](https://polyhaven.com), CC0 (public domain), fetched by '
                '`tools/fetch_rocks.py`, cut down to the triangle counts below and given one shared colour atlas by '
                '`tools/blender/build_rocks.py`.\n\n| Model | Authors | Triangles kept | What it is in Ho |\n| --- | --- | --- | --- |\n')
        f.write('\n'.join(rows) + '\n')


if __name__ == '__main__':
    main()
