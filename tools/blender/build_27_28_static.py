"""Bake the readable 27 Nov vehicle/interior downloads into one low-cost static GLB.

Usage:
  blender -b --factory-startup --python tools/blender/build_27_28_static.py -- [repo root]

Sources are the user's downloads; nothing is downloaded or installed. Each family is imported, cropped/normalised to
real metres, decimated to the approved budget, UV-packed, diffuse-baked to one small JPEG atlas and given one material.
All families are exported together as public/models/27-28-static.glb with named meshes, one material per family and no
external URIs. The meshes are visual only: the game adds no collider, seat, route or ground entry for them.
"""

import bmesh
import bpy
import json
import os
import sys
import zipfile
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ROOT = os.path.abspath(ARGS[0]) if ARGS else os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DOWNLOADS = os.environ.get('HOLIFE_DOWNLOADS', r'C:\Users\Eugene\Downloads')
CACHE = os.path.join(ROOT, 'tools', '.cache', '27_28_static')
OUT_DIR = os.path.join(ROOT, 'public', 'models')
OUT = os.path.join(OUT_DIR, '27-28-static.glb')
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)

# name: (source kind, source path, crop box in source metres or None, target Blender size x/y/z, triangle budget, atlas)
FAMILIES = [
    ('cityCoach', ('glb', 'a_long_city_bus_full_interior.glb', None, (3.03, 18.23, 3.43), 20000, 2048)),
    ('vwCrafter', ('glb', 'volkswagen_crafter.glb', None, (1.83, 5.62, 2.01), 18000, 1024)),
    ('workVan', ('glb', 'van_with_interior_free_raw_scan.glb', ((-15, -24, -8.5), (26, -3.5, 6.5)), (2.1, 5.6, 2.2), 15000, 1024)),
    ('gmcYukon', ('zip', 'gmc-yukon.zip', None, (2.52, 5.51, 2.01), 16000, 1024)),
    ('farmhouseSet', ('glb', 'wip_-_interior_environment_farm_house.glb', None, (5.8, 7.0, 3.3), 28000, 1024)),
]
# The steering wheel download has 8.25 cm geometry and unresolved external maps. It is scaled to a real 41 cm wheel,
# given a plain dark finish (no invented texture), and merged into the van's own mesh/material before the bake.
STEERING_ZIP = 'steering-wheel-l505.zip'
STEERING_INNER = 'source/Sketchfab.fbx'
ZIP_INNER = {'gmc-yukon.zip': 'source/GMC_Yukon_evc23yukb.glb', STEERING_ZIP: STEERING_INNER}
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


def bake_transforms():
    """Replace each mesh by its evaluated world-space copy so parent turns and 0.01 FBX scales really land."""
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


def crop(o, box):
    if not box:
        return
    lo, hi = (Vector(v) for v in box)
    bm = bmesh.new()
    bm.from_mesh(o.data)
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
    center = (lo + hi) / 2
    scale = Vector([size[i] / max(d[i], 1e-6) for i in range(3)])
    for v in o.data.vertices:
        v.co = Vector([(v.co[i] - center[i]) * scale[i] for i in range(3)])
    lo, _ = bounds(o)
    for v in o.data.vertices:
        v.co.z -= lo.z
    o.name = o.name  # keeps the exported node name stable through the join below


def place_steering(o, wheel):
    lo, hi = bounds(wheel)
    d = hi - lo
    k = 0.41 / max(d.x, d.z)  # the download is 8.25 cm across; a real wheel is about 41 cm
    c = (lo + hi) / 2
    for v in wheel.data.vertices:
        v.co = Vector([(v.co[i] - c[i]) * k for i in range(3)])
    lo, hi = bounds(wheel)
    for v in wheel.data.vertices:
        v.co.z -= lo.z
    # glTF front is +z, which is Blender -y. Left-hand drive, at a plausible driver's hand height.
    for v in wheel.data.vertices:
        v.co += Vector((0.36, -1.05, 0.78))


def decimate(o, budget):
    """Collapse in passes: Blender refuses to take a single ratio below about 0.25 on these scans."""
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    log('DECIMATE_BEFORE', o.name, tris, 'faces', len(o.data.polygons))
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    for _ in range(8):
        if tris <= budget:
            break
        mod = o.modifiers.new('Budget27', 'DECIMATE')
        mod.ratio = max(0.001, (budget * 0.85) / tris)
        bpy.ops.object.modifier_apply(modifier=mod.name)
        after = sum(len(p.vertices) - 2 for p in o.data.polygons)
        if after >= tris:
            break
        tris = after
    o.select_set(False)
    log('DECIMATE_AFTER', o.name, tris, 'faces', len(o.data.polygons))
    return tris


def voxel_proxy(o, voxel_size):
    """Make a closed low-cost proxy of a scan whose loose panels stop collapse decimation at ~25%."""
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    mod = o.modifiers.new('Voxel27', 'REMESH')
    mod.mode = 'VOXEL'
    mod.voxel_size = voxel_size
    mod.use_smooth_shade = False
    bpy.ops.object.modifier_apply(modifier=mod.name)
    o.select_set(False)
    log('VOXEL_AFTER', o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), voxel_size)


def join(o, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for p in [o] + parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.join()
    bpy.ops.object.select_all(action='DESELECT')


def pack_uv(o):
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    if not o.data.uv_layers:
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.uv.smart_project(island_margin=0.006)
        bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(margin=0.006)
    bpy.ops.object.mode_set(mode='OBJECT')
    o.select_set(False)


def make_atlas(size):
    im = bpy.data.images.new(f'atlas27_{size}', width=size, height=size, alpha=False, float_buffer=False)
    im.colorspace_settings.name = 'sRGB'
    return im


def bake(o, atlas, name):
    for slot in o.material_slots:
        mat = slot.material
        if mat is None:
            mat = bpy.data.materials.new(f'{name}_fallback')
            slot.material = mat
        if not mat.use_nodes:
            mat.use_nodes = True
        nt = mat.node_tree
        node = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.get('atlas27')), None)
        if node is None:
            node = nt.nodes.new('ShaderNodeTexImage')
            node['atlas27'] = 1
        node.image = atlas
        node.select = True
        nt.nodes.active = node
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf is not None and not bsdf.inputs['Base Color'].is_linked:
            col = FALLBACK.get(mat.name)
            if col:
                bsdf.inputs['Base Color'].default_value = col
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 1
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    # Blender 5.1 keeps the colour pass on the operator; the scene's render.bake.type is only the old displacement set.
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, target='IMAGE_TEXTURES', use_clear=True, margin=4)


def finish(o, atlas, name):
    mat = bpy.data.materials.new(f'{name}_baked')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.72
    bsdf.inputs['Metallic'].default_value = 0.0
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = atlas
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    while o.material_slots:
        bpy.ops.object.material_slot_remove()
    o.data.materials.append(mat)
    path = os.path.join(CACHE, f'{name}-atlas.jpg')
    atlas.file_format = 'JPEG'
    atlas.filepath_raw = path
    atlas.save()
    # Re load the saved JPEG so the exporter embeds a compact, ordinary image rather than a generated buffer.
    packed = bpy.data.images.load(path, check_existing=False)
    packed.colorspace_settings.name = 'sRGB'
    tex.image = packed
    return mat


def build_one(name, spec, keep):
    kind, filename, crop_box, size, budget, atlas_size = spec
    clear_scene(keep=keep)
    parts = import_file(source_path(kind, filename))
    if not parts:
        raise RuntimeError(f'{name}: no mesh imported from {filename}')
    bake_transforms()
    if name == 'farmhouseSet':
        # The source includes a rifle prop. This is a university workshop detail, so it never ships.
        kept = []
        for p in parts:
            if 'rifle' in p.name.lower():
                bpy.data.objects.remove(p, do_unlink=True)
            else:
                kept.append(p)
        parts = kept
        if not parts:
            raise RuntimeError('farmhouseSet: nothing left after omitting the rifle')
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

    if name == 'vwCrafter':
        wheel_parts = import_file(source_path('zip', STEERING_ZIP))
        bake_transforms()
        wheel = wheel_parts[0]
        if len(wheel_parts) > 1:
            join(wheel, wheel_parts[1:])
        place_steering(wheel, wheel)
        join(main, [wheel])
        # The Crafter's thin loose panels stop collapse decimation near 250k triangles. A closed 7.5 cm voxel proxy
        # keeps the van's silhouette and the merged wheel, then the normal collapse takes it to the 18k budget.
        voxel_proxy(main, 0.075)

    tris = decimate(main, budget)
    pack_uv(main)
    atlas = make_atlas(atlas_size)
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
    export_materials='EXPORT', export_image_format='JPEG', export_yup=True,
    export_apply=False, export_cameras=False, export_lights=False, export_skins=False, export_morph=False,
)
log('OUTPUT', OUT, os.path.getsize(OUT))
log('REPORT_JSON', json.dumps(REPORT))
