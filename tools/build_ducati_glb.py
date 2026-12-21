r"""Convert the user's already downloaded Ducati XDiavel S into Ho Life's rideable motorbike GLB.

Run (Blender 5.1; no download is made):
  "C:\Program Files\Blender Foundation\Blender 5.1\blender.exe" -b --factory-startup \
      -P tools/build_ducati_glb.py

Source: HOLIFE_DOWNLOADS/ducati-xdiavel-s.zip (default C:\Users\Eugene\Downloads), containing source/xdiavel.fbx and
the real factory PNGs. The FBX nose is Blender -y, which glTF's Y-up export puts at +z; the right side is -x; the bike
is lifted so its tyres touch y = 0. Everything is in metres. It writes source-assets/models/motorbike.glb;
`node tools/build_assets.mjs models/motorbike.glb` then packs that into public/models. The source stays in Downloads:
only this converter and the converted GLB live in the repo.

The download has three picture sheets, each with its own UVs: the painted bodywork (..._occ), the engine, wheels and
controls (..._df) and the tyres (bike_tyre_df). They go side by side into one atlas (SHEETS), so the game still draws
the bike with one material. (Until 2026-12-19 every part was painted with the engine's sheet, which left the tank
mottled and the tyres chequered.) Its light beams and halos (Material.004) are see-through cards up to a metre long
that mean nothing in a solid material: they are left out, and the lamp lenses light up through an emissive map instead.

The game draws four moving nodes — body, steer, wheel_front, wheel_rear. Named empties say where the rider sits and
holds the bars and where the lamps are. No third-party licence is claimed; this is a local prototype use of the user's
own download.
"""
import bmesh
import bpy
import glob
import json
import math
import os
import shutil
import sys
import zipfile

import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'source-assets', 'models', 'motorbike.glb')
CACHE = os.path.join(ROOT, 'tools', '.cache', 'ducati')
DOWNLOADS = os.environ.get('HOLIFE_DOWNLOADS', r'C:\Users\Eugene\Downloads')
ZIP = os.path.join(DOWNLOADS, 'ducati-xdiavel-s.zip')

# [guess] steering head, measured from the fork tops and bars in the downloaded model (Blender x, -glTF z, glTF y).
STEER_PIVOT = Vector((0.0, -0.55, 0.88))

# The atlas: each sheet's left, top and size in pixels. Parts with no picture (chrome, the plate) take a plain swatch.
ATLAS = (2048, 1536)
SHEETS = {'occ': (0, 0, 1024), 'df': (1024, 0, 1024), 'tyre': (0, 1024, 512)}
SHEET_OF = {'Material.001': 'occ', 'Material.002': 'df', 'Material.003': 'tyre'}
SWATCHES = {'plate': (640, 1024, 64), 'chrome': (768, 1024, 64), 'black': (896, 1024, 64)}
# sRGB colour, roughness, metalness
SWATCH_LOOK = {'plate': ((0.86, 0.86, 0.83), 0.45, 0.0), 'chrome': ((0.72, 0.73, 0.74), 0.18, 0.9), 'black': ((0.05, 0.05, 0.055), 0.5, 0.0)}
# [guess] Ducati red over the sheet's bare grey paint, where the download's own mask (..._occ_mk1) says paint goes.
PAINT = (0xC8, 0x10, 0x18)
# The lamp lenses in the sheets (sheet, left, top, right, bottom in its pixels): what glows when the lamps are on.
LENSES = [('occ', 59, 713, 173, 850), ('occ', 196, 728, 298, 822), ('df', 820, 372, 1020, 534)]


def log(*parts):
    print('DUCATI', *parts, flush=True)


def source():
    if not os.path.isfile(ZIP):
        raise SystemExit(f'no downloaded Ducati zip at {ZIP}')
    os.makedirs(CACHE, exist_ok=True)
    with zipfile.ZipFile(ZIP) as z:
        z.extractall(CACHE)
    textures = os.path.join(CACHE, 'textures')
    # The FBX asks for its images in source/xdiavel.fbm; put the zip's copies there too before importing.
    expected = os.path.join(CACHE, 'source', 'xdiavel.fbm')
    os.makedirs(expected, exist_ok=True)
    for png in glob.glob(os.path.join(textures, '*.png')):
        shutil.copyfile(png, os.path.join(expected, os.path.basename(png)))
    fbx = os.path.join(CACHE, 'source', 'xdiavel.fbx')
    log('source', fbx)
    return fbx, textures


def clear():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(block):
            if item.users == 0:
                block.remove(item)


def bounds(objects):
    pts = []
    for o in objects:
        a = np.empty(len(o.data.vertices) * 3, dtype=np.float32)
        o.data.vertices.foreach_get('co', a)
        pts.append(a.reshape(-1, 3))
    if not pts:
        return Vector((0, 0, 0)), Vector((0, 0, 0))
    pts = np.concatenate(pts)
    return Vector(pts.min(axis=0)), Vector(pts.max(axis=0))


def load(fbx):
    bpy.ops.import_scene.fbx(filepath=fbx, use_image_search=False, use_anim=False)
    meshes = []
    for o in list(bpy.data.objects):
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
            continue
        # beams and halos; and the lamps' glass, which in a solid material would hide the reflector behind it
        if 'glass' in o.name.lower() or any(s.material and s.material.name.startswith('Material.004') for s in o.material_slots):
            log('left out', o.name, len(o.data.polygons), 'faces')
            bpy.data.objects.remove(o)
            continue
        # FBX parents re-apply their transforms on the next depsgraph update, so bake the world matrix into the mesh.
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_parent_inverse = Matrix.Identity(4)
        o.data.transform(world)
        if world.determinant() < 0:
            o.data.flip_normals()
        o.matrix_world = Matrix.Identity(4)
        for mod in list(o.modifiers):  # skinned imports keep armature modifiers pointing at objects we remove
            o.modifiers.remove(mod)
        meshes.append(o)
    lo, _ = bounds(meshes)
    for o in meshes:
        o.data.transform(Matrix.Translation((0, 0, -lo.z)))
    return meshes


def linear(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)


def picture(textures, name, n):
    """One of the download's PNGs as n x n x 3 sRGB values, top row first."""
    img = bpy.data.images.load(os.path.join(textures, name))
    if tuple(img.size) != (n, n):
        img.scale(n, n)
    px = np.empty(n * n * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(n, n, 4)[::-1, :, :3]


def image(name, rgb, data=False):
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False, is_data=data)
    img.pixels.foreach_set(np.dstack([rgb[::-1], np.ones((h, w), np.float32)]).astype(np.float32).ravel())
    img.pack()
    return img


def atlas(textures):
    """The colour, finish (green roughness, blue metalness) and lamp pictures, all in the atlas layout."""
    w, h = ATLAS
    colour = np.zeros((h, w, 3), np.float32)
    finish = np.zeros((h, w, 3), np.float32)
    finish[..., 1] = 0.5
    glow = np.zeros((h, w, 3), np.float32)
    paint = picture(textures, 'bike_ducati_xdiavel_s_occ_mk1.png', 1024)[..., :1]
    body = linear(picture(textures, 'bike_ducati_xdiavel_s_occ.png', 1024))
    grey = body.mean(axis=2, keepdims=True)
    bare = float(np.percentile(grey[(paint > 0.5) & (grey > 0.2)], 60))  # the sheet's plain unpainted panel
    red = np.clip(grey / bare, 0, 1.5) * linear(np.array(PAINT, np.float32) / 255)
    sheets = {
        'occ': srgb(np.clip(body * (1 - paint) + red * paint, 0, 1)),
        'df': picture(textures, 'bike_ducati_xdiavel_s_df.png', 1024),
        'tyre': picture(textures, 'bike_tyre_df.png', 512),
    }
    look = {'occ': (np.where(paint[..., 0] > 0.5, 0.24, 0.5), 0.1), 'df': (0.42, 0.45), 'tyre': (0.92, 0.0)}
    for k, (x, y, n) in SHEETS.items():
        colour[y:y + n, x:x + n] = sheets[k]
        finish[y:y + n, x:x + n, 1], finish[y:y + n, x:x + n, 2] = look[k]
    for k, (x, y, n) in SWATCHES.items():
        rgb, rough, metal = SWATCH_LOOK[k]
        colour[y:y + n, x:x + n] = rgb
        finish[y:y + n, x:x + n, 1:] = rough, metal
    for k, x0, y0, x1, y1 in LENSES:
        x, y, _ = SHEETS[k]
        lens = sheets[k][y0:y1, x0:x1]
        # the head lamps' bright reflectors, the tail lamp's red lens: not the dark housing round them
        lit = lens.max(axis=2, keepdims=True) if k == 'occ' else np.clip((lens[..., :1] - lens[..., 1:2]) * 3, 0, 1)
        glow[y + y0:y + y1, x + x0:x + x1] = lens * np.clip((lit - 0.25) * 2, 0, 1)
    half = lambda a: a.reshape(h // 2, 2, w // 2, 2, 3).mean(axis=(1, 3))
    return image('xdiavel_colour', colour), image('xdiavel_finish', half(finish), True), image('xdiavel_lamps', half(glow))


def into_atlas(o):
    """Moves an object's UVs from its own sheet to that sheet's place in the atlas."""
    slot = o.material_slots[0].material.name if o.material_slots and o.material_slots[0].material else ''
    sheet = next((v for k, v in SHEET_OF.items() if slot.startswith(k)), None)
    n = o.name.lower()
    plain = None if sheet else 'plate' if 'licenseplate' in n else 'chrome' if 'chrome' in n else 'black'
    x, y, side = SHEETS[sheet] if sheet else SWATCHES[plain]
    old = np.full(len(o.data.loops) * 2, 0.5, np.float32)
    if sheet:
        o.data.uv_layers.active.data.foreach_get('uv', old)
        assert old.min() > -0.001 and old.max() < 1.001, f'{o.name}: its picture repeats, which an atlas cannot'
    uv = old.reshape(-1, 2).copy()
    uv[:, 0] = (x + uv[:, 0] * side) / ATLAS[0]
    uv[:, 1] = 1 - (y + (1 - uv[:, 1]) * side) / ATLAS[1]
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.ravel())
    while o.data.color_attributes:
        o.data.color_attributes.remove(o.data.color_attributes[0])
    log('sheet', o.name, sheet or plain, len(o.data.polygons))


def livery_material(colour, finish, lamps):
    mat = bpy.data.materials.new('xdiavel')
    if mat.node_tree is None:
        mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new('ShaderNodeOutputMaterial')
    bsdf = nodes.new('ShaderNodeBsdfPrincipled')
    links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    def sheet(img):
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = img
        return tex.outputs['Color']

    links.new(sheet(colour), bsdf.inputs['Base Color'])
    parts = nodes.new('ShaderNodeSeparateColor')
    links.new(sheet(finish), parts.inputs['Color'])
    links.new(parts.outputs['Green'], bsdf.inputs['Roughness'])
    links.new(parts.outputs['Blue'], bsdf.inputs['Metallic'])
    links.new(sheet(lamps), bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1
    mat.use_backface_culling = True
    return mat


def whole_parts(o):
    """Each face's connected piece (faces that share a corner's place), and every piece's box: (ids, lo, hi)."""
    me = o.data
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    place = np.unique(np.round(co, 4), axis=0, return_inverse=True)[1].ravel()
    up = np.arange(place.max() + 1)

    def top(a):
        while up[a] != a:
            up[a] = up[up[a]]
            a = up[a]
        return a

    for f in me.polygons:
        v = [place[k] for k in f.vertices]
        for k in v[1:]:
            up[top(k)] = top(v[0])
    root = np.array([top(a) for a in range(len(up))])
    ids = [int(root[place[f.vertices[0]]]) for f in me.polygons]
    of = root[place]
    return ids, {r: (co[of == r].min(axis=0), co[of == r].max(axis=0)) for r in set(ids)}


def split_faces(obj, keep, name):
    """A copy with the chosen faces; those faces leave the original. Keeps the UVs."""
    dup = obj.copy()
    dup.data = obj.data.copy()
    dup.name = name
    bpy.context.collection.objects.link(dup)

    def prune(o, want):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        gone = [f for f in bm.faces if keep(f) != want]
        bmesh.ops.delete(bm, geom=gone, context='FACES')
        bm.to_mesh(o.data)
        bm.free()

    prune(dup, True)
    prune(obj, False)
    return dup if len(dup.data.polygons) else None


def join(name, objects):
    objects = [o for o in objects if o and o.type == 'MESH' and len(o.data.polygons)]
    if not objects:
        return None
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    return o


def pivot(o, at):
    o.data.transform(Matrix.Translation(-Vector(at)))
    o.location = Vector(at)


def empty(name, gltf):
    x, y, z = gltf
    e = bpy.data.objects.new(name, None)  # glTF (x, y up, z forward) back to Blender
    e.empty_display_type = 'SPHERE'
    e.empty_display_size = 0.05
    e.location = (x, -z, y)
    bpy.context.collection.objects.link(e)
    return e


def pieces(meshes):
    # The wheels are the Wheel_* objects. The download's skinned_mesh_* objects are the parts its own game moved: the
    # fork, its brake calipers, bars, mirrors and clocks in front, the swinging arm behind. Whole connected parts go one way or
    # the other, so nothing tears when the bars turn. The head lamp hangs on the fork (above the radiator, ahead of the
    # steering head).
    front, rear, steer, rest = [], [], [], []
    for o in meshes:
        n = o.name.lower()
        if n.startswith('wheel_f'):
            front.append(o)
            continue
        if n.startswith('wheel_b'):
            rear.append(o)
            continue
        ids, boxes = whole_parts(o)

        def turns(r, n=n, boxes=boxes):
            lo, hi = boxes[r]
            y, z = (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2
            return y < 0 if n.startswith('skinned_mesh') else y < -0.5 and z > 0.66

        turning = {r for r in boxes if turns(r)}
        part = split_faces(o, lambda f: ids[f.index] in turning, f'{o.name}_steer') if turning else None
        if part:
            steer.append(part)
        rest.append(o)

    out = {
        'body': join('body', rest),
        'steer': join('steer', steer),
        'wheel_front': join('wheel_front', front),
        'wheel_rear': join('wheel_rear', rear),
    }
    for k, o in out.items():
        if not o:
            raise SystemExit(f'no geometry for {k}')
        col = o.data.color_attributes.new(name='Col', type='BYTE_COLOR', domain='CORNER')  # white: the pictures are the paint
        for d in col.data:
            d.color = (1, 1, 1, 1)
        o.data.color_attributes.active_color = col
    for key in ('wheel_front', 'wheel_rear'):
        lo, hi = bounds([out[key]])
        # The axle is on the bike's centreline; the assembly's bounding box can drift a few cm to one side.
        pivot(out[key], Vector((0.0, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2)))
    pivot(out['steer'], STEER_PIVOT)
    return out


def report(parts):
    # bounds() is local to each mesh; the wheels and steer have pivots, so add their offsets for the real model bounds.
    lo = Vector((math.inf, math.inf, math.inf))
    hi = Vector((-math.inf, -math.inf, -math.inf))
    for o in parts.values():
        a, b = bounds([o])
        lo.x, lo.y, lo.z = min(lo.x, a.x + o.location.x), min(lo.y, a.y + o.location.y), min(lo.z, a.z + o.location.z)
        hi.x, hi.y, hi.z = max(hi.x, b.x + o.location.x), max(hi.y, b.y + o.location.y), max(hi.z, b.z + o.location.z)
    hubs = {k: parts[k].location.copy() for k in ('wheel_front', 'wheel_rear')}
    info = dict(length=hi.y - lo.y, width=hi.x - lo.x, height=hi.z - lo.z, ground=lo.z,
                front=-hubs['wheel_front'].y, rear=-hubs['wheel_rear'].y,
                steer_gltf=[0.0, STEER_PIVOT.z, -STEER_PIVOT.y])
    log('SPEC', json.dumps({k: round(v, 3) if isinstance(v, float) else v for k, v in info.items()}))


def export(parts):
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    empties = [
        # measured on the model's faces: the saddle's dip, the middle of the grips' rubber, the tops of the footpegs
        empty('seat_rider', (0, 0.765, -0.4)),
        empty('grip_left', (0.385, 1.08, 0.18)),
        empty('grip_right', (-0.385, 1.08, 0.18)),
        empty('peg_left', (0.3, 0.335, 0.19)),
        empty('peg_right', (-0.3, 0.335, 0.19)),
        empty('lamp_head', (0, 0.82, 0.78)),
        empty('lamp_tail', (0, 0.78, -0.96)),
    ]
    for o in [*parts.values(), *empties]:
        o.select_set(True)
    options = dict(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True,
                   export_yup=True, export_materials='EXPORT', export_image_format='AUTO',
                   export_texcoords=True, export_normals=True)
    try:
        bpy.ops.export_scene.gltf(**options, export_vertex_color='ACTIVE')
    except TypeError:
        bpy.ops.export_scene.gltf(**options, export_colors=True)
    tris = sum(len(o.data.polygons) for o in parts.values())
    log(f'built {OUT}: {tris:,} triangles, {os.path.getsize(OUT) // 1024} KiB')


def main():
    fbx, textures = source()
    clear()
    meshes = load(fbx)
    for o in meshes:
        into_atlas(o)
    material = livery_material(*atlas(textures))
    for o in meshes:
        o.data.materials.clear()
        o.data.materials.append(material)
    parts = pieces(meshes)
    report(parts)
    export(parts)


if __name__ == '__main__':
    main()
