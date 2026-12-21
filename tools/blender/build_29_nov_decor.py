"""Bake the 19 unique tevy.dev GLBs of 29 November 2026 into one low-cost static GLB.

Usage:
  blender -b --factory-startup --python tools/blender/build_29_nov_decor.py -- [repo root]

Sources are the plain GLBs written by tools/decode_tevy_compressed_glbs.mjs in tools/.cache/nov29_decor. Nothing is
downloaded or installed. Each family is imported, joined in its own proportions, normalised to a real-world size,
decimated to its approved budget, its colours baked into one atlas (atlas_bake.py) and given one material. All
families export together as source-assets/models/29-nov-decor.glb with named meshes, one primitive/material per family and no
external URIs. The meshes are visual only: the game adds no collider, seat, ground height, route or gameplay item.
"""

import json
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atlas_bake import bake_atlas, finish_material, place_parts, preview, reduce, weld  # noqa: E402

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ROOT = os.path.abspath(ARGS[0]) if ARGS else os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CACHE = os.path.join(ROOT, 'tools', '.cache', 'nov29_decor')
OUT_DIR = os.path.join(ROOT, 'source-assets', 'models')  # npm run assets:build packs it into public/
OUT = os.path.join(OUT_DIR, '29-nov-decor.glb')
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)
PREVIEWS = os.environ.get('HOLIFE_BAKE_PREVIEWS')  # a folder: renders each download beside its baked copy

# family: (decoded source, target Blender size x/y/z in metres, triangle ceiling, atlas edge)
# Blender is z-up; the target sizes below are width / depth / height in that order.
FAMILIES = [
    ('apartmentBlock', 'apartmentBlock.glb', (30.240, 17.300, 22.320), 16000, 2048),
    ('billboardTower', 'billboardTower.glb', (13.448, 3.885, 14.270), 7000, 1024),
    ('movingBoxes', 'movingBoxes.glb', (0.714, 0.496, 1.143), 4500, 512),
    ('cornerSofa', 'cornerSofa.glb', (2.820, 1.918, 0.919), 20000, 1024),
    ('drainChannel', 'drainChannel.glb', (2.000, 0.420, 0.362), 300, 512),
    ('cubiclePod', 'cubiclePod.glb', (3.140, 2.935, 1.232), 18000, 1024),
    ('doubleBed', 'doubleBed.glb', (1.804, 2.100, 1.120), 8000, 512),
    ('footballGoal', 'footballGoal.glb', (7.560, 2.205, 2.580), 6000, 1024),
    ('footballPitch', 'footballPitch.glb', (111.000, 74.005, 0.020), 900, 1024),
    ('glassShelter', 'glassShelter.glb', (4.637, 1.663, 2.500), 8000, 1024),
    ('groceryShelves', 'groceryShelves.glb', (2.541, 1.034, 2.270), 14000, 1024),
    # trafficSignal (horizontal-traffic-signal-v1-lod1.glb) left out on 2026-12-21: Nogora Junction has no traffic light.
    ('newsstand', 'newsstand.glb', (3.282, 1.780, 2.520), 3000, 512),
    ('laserPrinter', 'laserPrinter.glb', (0.400, 0.360, 0.239), 4000, 512),
    ('produceDisplay', 'produceDisplay.glb', (2.450, 1.294, 2.150), 12000, 1024),
    ('rooftopCondensers', 'rooftopCondensers.glb', (2.800, 1.800, 1.200), 350, 512),
    ('rooftopDish', 'rooftopDish.glb', (1.880, 2.000, 2.367), 800, 512),
    ('storefront', 'storefront.glb', (12.000, 2.710, 6.000), 1400, 1024),
    ('wallClock', 'wallClock.glb', (0.300, 0.042, 0.300), 3200, 512),
]

REPORT = []


def log(*parts):
    print('DECOR29', *parts, flush=True)


def mesh_objects():
    return [o for o in bpy.data.objects if o.type == 'MESH']  # noqa: F821


def clear_scene(keep=()):
    keep = set(keep)
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    for c in list(bpy.data.collections):
        if c.name != 'EXPORT29' and not any(o.name in c.objects for o in keep):
            if c.users == 0:
                bpy.data.collections.remove(c)


def import_file(path):
    before = set(mesh_objects())
    bpy.ops.import_scene.gltf(filepath=path)  # noqa: F821
    return [o for o in mesh_objects() if o not in before]


def bounds(o):
    pts = [v.co for v in o.data.vertices]
    if not pts:
        raise RuntimeError(f'{o.name}: empty mesh')
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    return lo, hi


def normalize(o, size):
    lo, hi = bounds(o)
    d = hi - lo
    center = (lo + hi) / 2
    scale = Vector([size[i] / d[i] if d[i] > 1e-4 else 1 for i in range(3)])
    thick = [scale[i] for i in range(3) if d[i] > 0.05]
    if max(thick) / min(thick) > 1.05:  # a whole model keeps its proportions; parts in the wrong place don't
        raise RuntimeError(f'{o.name}: would be stretched {[round(v, 3) for v in scale]}; are its parts in place?')
    for v in o.data.vertices:
        v.co = Vector([(v.co[i] - center[i]) * scale[i] for i in range(3)])
    lo, _ = bounds(o)
    for v in o.data.vertices:
        v.co.z -= lo.z


def join(parts):
    main = parts[0]
    bpy.ops.object.select_all(action='DESELECT')  # noqa: F821
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = main  # noqa: F821
    bpy.ops.object.join()  # noqa: F821
    bpy.ops.object.select_all(action='DESELECT')  # noqa: F821
    return main


HOLLOW = {'apartmentBlock', 'storefront'}  # seen from the street only, with windows that aren't see-through
SEE_THROUGH = {'glassShelter'}


def build_one(name, filename, size, budget, atlas_size, keep):
    clear_scene(keep=keep)
    parts = import_file(os.path.join(CACHE, filename))
    if not parts:
        raise RuntimeError(f'{name}: no mesh imported from {filename}')
    place_parts(parts)
    main = join(parts)
    normalize(main, size)
    if PREVIEWS:
        preview(main, os.path.join(PREVIEWS, f'{name}-1-download.png'))
    log('WELD', name, *weld(main))
    tris, detail = reduce(main, budget, log, hollow=name in HOLLOW)
    atlas, bake_report = bake_atlas(main, atlas_size, name, source=detail, see_through=name in SEE_THROUGH)
    finish_material(main, atlas, name, CACHE, 'cut-outs' in bake_report['materials'])
    if PREVIEWS:
        preview(main, os.path.join(PREVIEWS, f'{name}-2-baked.png'))
    main.name = name
    main.data.name = name
    lo, hi = bounds(main)
    report = {
        'name': name, 'source': filename, 'tris': tris,
        'size': [round(hi[i] - lo[i], 4) for i in range(3)],
        'atlas': atlas_size, **bake_report,
    }
    REPORT.append(report)
    log('FAMILY_JSON', json.dumps(report))
    return main


bpy.ops.wm.read_factory_settings(use_empty=True)  # noqa: F821
export_collection = bpy.data.collections.new('EXPORT29')  # noqa: F821
bpy.context.scene.collection.children.link(export_collection)  # noqa: F821
finished = []
wanted = set(ARGS[1:])
for family_name, filename, size, budget, atlas_size in FAMILIES:
    if wanted and family_name not in wanted:
        continue
    obj = build_one(family_name, filename, size, budget, atlas_size, finished)
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    export_collection.objects.link(obj)
    finished.append(obj)

clear_scene(keep=finished)
if wanted:
    OUT = os.path.join(CACHE, '29-nov-decor-partial.glb')
bpy.ops.object.select_all(action='DESELECT')  # noqa: F821
for obj in finished:
    obj.select_set(True)
bpy.context.view_layer.objects.active = finished[0]  # noqa: F821
bpy.ops.export_scene.gltf(  # noqa: F821
    filepath=OUT, export_format='GLB', use_selection=True, export_animations=False,
    export_materials='EXPORT', export_image_format='AUTO', export_yup=True,
    export_apply=False, export_cameras=False, export_lights=False, export_skins=False, export_morph=False,
)
log('OUTPUT', OUT, os.path.getsize(OUT))
log('REPORT_JSON', json.dumps(REPORT))
