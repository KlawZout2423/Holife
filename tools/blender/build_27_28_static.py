"""Bake the readable 27 Nov vehicle/interior downloads into one low-cost static GLB.

Usage:
  blender -b --factory-startup --python tools/blender/build_27_28_static.py -- [repo root]

Sources are the user's downloads; nothing is downloaded or installed. Each family is imported, cropped/normalised to
real metres, reduced to its budget, its colours baked to one atlas (atlas_bake.py) and given one material.
All families are exported together as source-assets/models/27-28-static.glb with named meshes, one material per family and no
external URIs. What's solid and where people sit is in src/scene/downloadedDetails.ts.
"""

import bmesh
import bpy
import json
import math
import os
import sys
import zipfile
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atlas_bake import bake_atlas, finish_material, place_parts, preview, reduce, weld  # noqa: E402

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ROOT = os.path.abspath(ARGS[0]) if ARGS else os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DOWNLOADS = os.environ.get('HOLIFE_DOWNLOADS', r'C:\Users\Eugene\Downloads')
CACHE = os.path.join(ROOT, 'tools', '.cache', '27_28_static')
OUT_DIR = os.path.join(ROOT, 'source-assets', 'models')  # npm run assets:build packs it into public/
OUT = os.path.join(OUT_DIR, '27-28-static.glb')
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)
PREVIEWS = os.environ.get('HOLIFE_BAKE_PREVIEWS')  # a folder: renders each download beside its baked copy

# name: (source kind, source path, crop or None, target Blender size x/y/z, triangle budget, atlas)
# A crop is (turn in degrees about the upright axis, low corner, high corner of the box kept after that turn), in source units.
FAMILIES = [
    ('cityCoach', ('glb', 'a_long_city_bus_full_interior.glb', None, (3.03, 18.23, 3.43), 20000, 2048)),
    ('vwCrafter', ('glb', 'volkswagen_crafter.glb', None, (1.83, 5.62, 2.01), 18000, 1024)),
    ('workVan', ('glb', 'van_with_interior_free_raw_scan.glb', (-32.9, (-17.3, -17.2, -7.6), (21.1, -2.0, 6.6)), (2.1, 5.6, 2.05), 15000, 1024)),  # a wreck, scanned standing askew
    ('gmcYukon', ('zip', 'gmc-yukon.zip', None, (2.52, 5.51, 2.01), 16000, 1024)),
    ('farmhouseSet', ('glb', 'wip_-_interior_environment_farm_house.glb', (0, (-4.2, 16.2, 0.06), (-1.2, 18.3, 1.4)), None, 5000, 1024)),
]
ZIP_INNER = {'gmc-yukon.zip': 'source/GMC_Yukon_evc23yukb.glb'}
HOLLOW = {'cityCoach', 'vwCrafter', 'workVan', 'gmcYukon'}  # parked, with dark windows: only the outside is ever seen
# The farmhouse is a whole furnished house (with a rifle on its wall): only the low table and its three chairs are wanted.
ONLY_MATERIALS = {'farmhouseSet': {'Group_4'}}

REPORT = []


def log(*parts):
    print('STATIC27', *parts, flush=True)


def source_path(kind, filename):
    if kind == 'glb':
        return os.path.join(DOWNLOADS, filename)
    folder = os.path.join(CACHE, filename[:-4])
    with zipfile.ZipFile(os.path.join(DOWNLOADS, filename)) as z:
        z.extract(ZIP_INNER[filename], folder)
    return os.path.join(folder, ZIP_INNER[filename])


def mesh_objects():
    return [o for o in bpy.data.objects if o.type == 'MESH']


def clear_scene(keep=()):
    keep = set(keep)
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    for c in list(bpy.data.collections):
        if c.name != 'EXPORT27' and not any(o.name in c.objects for o in keep):
            if c.users == 0:
                bpy.data.collections.remove(c)


def import_file(path):
    before = set(mesh_objects())
    if path.lower().endswith('.glb'):
        bpy.ops.import_scene.gltf(filepath=path)
    else:
        bpy.ops.import_scene.fbx(filepath=path)
    return [o for o in mesh_objects() if o not in before]


def crop(o, box):
    if not box:
        return
    turn, *corners = box
    lo, hi = (Vector(v) for v in corners)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(turn), 3, 'Z'))
    dead = [f for f in bm.faces if any((f.verts[0].co[i] < lo[i] or f.verts[0].co[i] > hi[i]) for i in range(3))]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(o.data)
    bm.free()


def bounds(o):
    pts = [v.co for v in o.data.vertices]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    return lo, hi


def normalize(o, size):
    lo, hi = bounds(o)
    d = hi - lo
    size = size or tuple(d)  # None: the source is in metres already
    if (d.x > d.y) != (size[0] > size[1]):  # the van scan lies along the other axis
        for v in o.data.vertices:
            v.co = Vector((-v.co.y, v.co.x, v.co.z))
        lo, hi = bounds(o)
        d = hi - lo
    center = (lo + hi) / 2
    scale = Vector([size[i] / max(d[i], 1e-6) for i in range(3)])
    log('SCALE', o.name, [round(v, 4) for v in scale])
    if max(scale) / min(scale) > 1.12:
        raise RuntimeError(f'{o.name}: would be stretched {[round(v, 3) for v in scale]}; is it whole and straight?')
    for v in o.data.vertices:
        v.co = Vector([(v.co[i] - center[i]) * scale[i] for i in range(3)])
    lo, _ = bounds(o)
    for v in o.data.vertices:
        v.co.z -= lo.z
    o.name = o.name  # keeps the exported node name stable through the join below


def join(o, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for p in [o] + parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.join()
    bpy.ops.object.select_all(action='DESELECT')


def build_one(name, spec, keep):
    kind, filename, crop_box, size, budget, atlas_size = spec
    clear_scene(keep=keep)
    parts = import_file(source_path(kind, filename))
    if not parts:
        raise RuntimeError(f'{name}: no mesh imported from {filename}')
    place_parts(parts)
    if name in ONLY_MATERIALS:
        kept = [p for p in parts if {m.name for m in p.data.materials if m} & ONLY_MATERIALS[name]]
        for p in [p for p in parts if p not in kept]:
            bpy.data.objects.remove(p, do_unlink=True)
        parts = kept
    if crop_box:
        for p in parts:
            crop(p, crop_box)
        parts = [p for p in parts if p.data.vertices]
    # Join in the source's own proportions first. Normalising each part separately would stack five copies of the
    # whole set at the same size and turn a house into a cube.
    main = parts[0]
    if len(parts) > 1:
        join(main, parts[1:])
    normalize(main, size)

    if PREVIEWS:
        preview(main, os.path.join(PREVIEWS, f'{name}-1-download.png'))
    log('WELD', name, *weld(main))
    tris, detail = reduce(main, budget, log, hollow=name in HOLLOW)
    atlas, bake_report = bake_atlas(main, atlas_size, name, source=detail)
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


bpy.ops.wm.read_factory_settings(use_empty=True)
export_collection = bpy.data.collections.new('EXPORT27')
bpy.context.scene.collection.children.link(export_collection)
finished = []
wanted = set(ARGS[1:])
for family_name, family_spec in FAMILIES:
    if wanted and family_name not in wanted:
        continue
    obj = build_one(family_name, family_spec, finished)
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    export_collection.objects.link(obj)
    finished.append(obj)

clear_scene(keep=finished)
if wanted:
    OUT = os.path.join(CACHE, '27-28-static-partial.glb')
bpy.ops.object.select_all(action='DESELECT')
for obj in finished:
    obj.select_set(True)
bpy.context.view_layer.objects.active = finished[0]
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', use_selection=True, export_animations=False,
    export_materials='EXPORT', export_image_format='AUTO', export_yup=True,
    export_apply=False, export_cameras=False, export_lights=False, export_skins=False, export_morph=False,
)
log('OUTPUT', OUT, os.path.getsize(OUT))
log('REPORT_JSON', json.dumps(REPORT))
