"""Bake the 19 unique tevy.dev GLBs of 29 November 2026 into one low-cost static GLB.

Usage:
  blender -b --factory-startup --python tools/blender/build_29_nov_decor.py -- [repo root]

Sources are the plain GLBs written by tools/decode_tevy_compressed_glbs.mjs in tools/.cache/nov29_decor. Nothing is
downloaded or installed. Each family is imported, joined in its own proportions, normalised to a real-world size,
decimated to its approved budget, UV-packed, diffuse-baked into one small JPEG atlas and given one material. All
families export together as public/models/29-nov-decor.glb with named meshes, one primitive/material per family and no
external URIs. The meshes are visual only: the game adds no collider, seat, ground height, route or gameplay item.
"""

import json
import os
import sys

import bpy
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ROOT = os.path.abspath(ARGS[0]) if ARGS else os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CACHE = os.path.join(ROOT, 'tools', '.cache', 'nov29_decor')
OUT_DIR = os.path.join(ROOT, 'public', 'models')
OUT = os.path.join(OUT_DIR, '29-nov-decor.glb')
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)

# family: (decoded source, target Blender size x/y/z in metres, triangle ceiling, atlas edge)
# Blender is z-up; the target sizes below are width / depth / height in that order.
FAMILIES = [
    ('apartmentBlock', 'apartmentBlock.glb', (30.240, 17.300, 22.320), 16000, 1024),
    ('billboardTower', 'billboardTower.glb', (13.448, 3.885, 14.270), 7000, 512),
    ('movingBoxes', 'movingBoxes.glb', (0.714, 0.496, 1.143), 4500, 512),
    ('cornerSofa', 'cornerSofa.glb', (2.820, 1.918, 0.919), 20000, 1024),
    ('drainChannel', 'drainChannel.glb', (2.000, 0.420, 0.362), 300, 512),
    ('cubiclePod', 'cubiclePod.glb', (3.140, 2.935, 1.232), 18000, 1024),
    ('doubleBed', 'doubleBed.glb', (1.804, 2.100, 1.120), 8000, 512),
    ('footballGoal', 'footballGoal.glb', (7.560, 2.205, 2.580), 6000, 512),
    ('footballPitch', 'footballPitch.glb', (111.000, 74.005, 0.020), 900, 1024),
    ('glassShelter', 'glassShelter.glb', (4.637, 1.663, 2.500), 8000, 1024),
    ('groceryShelves', 'groceryShelves.glb', (2.541, 1.034, 2.270), 14000, 1024),
    ('trafficSignal', 'trafficSignal.glb', (5.204, 0.656, 6.060), 2000, 512),
    ('newsstand', 'newsstand.glb', (3.282, 1.780, 2.520), 3000, 512),
    ('laserPrinter', 'laserPrinter.glb', (0.400, 0.360, 0.239), 4000, 512),
    ('produceDisplay', 'produceDisplay.glb', (2.450, 1.294, 2.150), 12000, 1024),
    ('rooftopCondensers', 'rooftopCondensers.glb', (2.800, 1.800, 1.200), 350, 512),
    ('rooftopDish', 'rooftopDish.glb', (1.880, 2.000, 2.367), 800, 512),
    ('storefront', 'storefront.glb', (12.000, 2.710, 6.000), 1400, 512),
    ('wallClock', 'wallClock.glb', (0.300, 0.042, 0.300), 3200, 512),
]

FALLBACK = {
    'aiStandardSurface1': (0.055, 0.055, 0.06, 1),
    'aiStandardSurface2': (0.12, 0.12, 0.13, 1),
    'aiStandardSurface3': (0.55, 0.55, 0.57, 1),
    'aiStandardSurface4': (0.08, 0.08, 0.085, 1),
    'aiStandardSurface5': (0.18, 0.18, 0.19, 1),
    'aiStandardSurface6': (0.30, 0.29, 0.27, 1),
}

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


def bake_transforms():
    """Apply parent rotations and source scales to real vertex positions before joining or measuring."""
    deps = bpy.context.evaluated_depsgraph_get()
    for o in mesh_objects():
        ev = o.evaluated_get(deps)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=deps)
        old = o.data
        o.parent = None
        o.matrix_world.identity()
        o.data = me
        if old.users == 0:
            bpy.data.meshes.remove(old)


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
    scale = Vector([size[i] / max(d[i], 1e-6) for i in range(3)])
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


def triangles(o):
    return sum(len(poly.vertices) - 2 for poly in o.data.polygons)


def decimate(o, budget):
    """Collapse in passes: Blender refuses a single ratio below about 0.25 on the dense scans."""
    before = triangles(o)
    if before <= budget:
        return before
    bpy.context.view_layer.objects.active = o  # noqa: F821
    o.select_set(True)
    for _ in range(10):
        if triangles(o) <= budget:
            break
        mod = o.modifiers.new('Budget29', 'DECIMATE')
        mod.ratio = max(0.001, (budget * 0.82) / triangles(o))
        bpy.ops.object.modifier_apply(modifier=mod.name)  # noqa: F821
    o.select_set(False)
    after = triangles(o)
    if after > budget:
        raise RuntimeError(f'{o.name}: decimation stopped at {after} triangles, budget {budget}')
    log('DECIMATE', o.name, before, '->', after)
    return after


def triangulate(o):
    bpy.context.view_layer.objects.active = o  # noqa: F821
    o.select_set(True)
    mod = o.modifiers.new('Triangles29', 'TRIANGULATE')
    bpy.ops.object.modifier_apply(modifier=mod.name)  # noqa: F821
    o.select_set(False)


def pack_uv(o):
    bpy.context.view_layer.objects.active = o  # noqa: F821
    o.select_set(True)
    if not o.data.uv_layers:
        bpy.ops.object.mode_set(mode='EDIT')  # noqa: F821
        bpy.ops.uv.smart_project(island_margin=0.006)  # noqa: F821
        bpy.ops.object.mode_set(mode='OBJECT')  # noqa: F821
    bpy.ops.object.mode_set(mode='EDIT')  # noqa: F821
    bpy.ops.mesh.select_all(action='SELECT')  # noqa: F821
    bpy.ops.uv.select_all(action='SELECT')  # noqa: F821
    bpy.ops.uv.pack_islands(margin=0.006)  # noqa: F821
    bpy.ops.object.mode_set(mode='OBJECT')  # noqa: F821
    o.select_set(False)


def make_atlas(size, name):
    im = bpy.data.images.new(f'atlas29_{name}', width=size, height=size, alpha=False, float_buffer=False)  # noqa: F821
    im.colorspace_settings.name = 'sRGB'
    return im


def bake(o, atlas, name):
    for slot in o.material_slots:
        mat = slot.material
        if mat is None:
            mat = bpy.data.materials.new(f'{name}_fallback')  # noqa: F821
            slot.material = mat
        if not mat.use_nodes:
            mat.use_nodes = True
        nt = mat.node_tree
        node = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.get('atlas29')), None)
        if node is None:
            node = nt.nodes.new('ShaderNodeTexImage')  # noqa: F821
            node['atlas29'] = 1
        node.image = atlas
        node.select = True
        nt.nodes.active = node
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf is not None and not bsdf.inputs['Base Color'].is_linked:
            col = FALLBACK.get(mat.name)
            if col:
                bsdf.inputs['Base Color'].default_value = col
    scene = bpy.context.scene  # noqa: F821
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 1
    bpy.ops.object.select_all(action='DESELECT')  # noqa: F821
    o.select_set(True)
    bpy.context.view_layer.objects.active = o  # noqa: F821
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, target='IMAGE_TEXTURES', use_clear=True, margin=4)  # noqa: F821
    o.select_set(False)


def finish(o, atlas, name):
    mat = bpy.data.materials.new(f'{name}_baked')  # noqa: F821
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')  # noqa: F821
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')  # noqa: F821
    bsdf.inputs['Roughness'].default_value = 0.72
    bsdf.inputs['Metallic'].default_value = 0.0
    tex = nt.nodes.new('ShaderNodeTexImage')  # noqa: F821
    tex.image = atlas
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    while o.material_slots:
        bpy.ops.object.material_slot_remove()  # noqa: F821
    o.data.materials.append(mat)
    path = os.path.join(CACHE, f'{name}-atlas.jpg')
    atlas.file_format = 'JPEG'
    atlas.filepath_raw = path
    atlas.save()
    packed = bpy.data.images.load(path, check_existing=False)  # noqa: F821
    packed.colorspace_settings.name = 'sRGB'
    tex.image = packed
    return mat


def build_one(name, filename, size, budget, atlas_size, keep):
    clear_scene(keep=keep)
    parts = import_file(os.path.join(CACHE, filename))
    if not parts:
        raise RuntimeError(f'{name}: no mesh imported from {filename}')
    bake_transforms()
    main = join(parts)
    normalize(main, size)
    tris = decimate(main, budget)
    triangulate(main)
    pack_uv(main)
    atlas = make_atlas(atlas_size, name)
    bake(main, atlas, name)
    finish(main, atlas, name)
    main.name = name
    main.data.name = name
    lo, hi = bounds(main)
    report = {
        'name': name, 'source': filename, 'tris': tris,
        'size': [round(hi[i] - lo[i], 4) for i in range(3)],
        'atlas': atlas_size,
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
    export_materials='EXPORT', export_image_format='JPEG', export_yup=True,
    export_apply=False, export_cameras=False, export_lights=False, export_skins=False, export_morph=False,
)
log('OUTPUT', OUT, os.path.getsize(OUT))
log('REPORT_JSON', json.dumps(REPORT))
