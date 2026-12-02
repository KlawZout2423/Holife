r"""Convert the user's already downloaded Ducati XDiavel S into Ho Life's rideable motorbike GLB.

Run (Blender 5.1; no download is made):
  "C:\Program Files\Blender Foundation\Blender 5.1\blender.exe" -b --factory-startup \
      -P tools/build_ducati_glb.py

Source: HOLIFE_DOWNLOADS/ducati-xdiavel-s.zip (default C:\Users\Eugene\Downloads), containing source/xdiavel.fbx and
the real factory PNGs. The FBX nose is Blender -y, which glTF's Y-up export puts at +z; the right side is -x; the bike
is lifted so its tyres touch y = 0. Everything is in metres. The output replaces the earlier generated prototype at
public/models/motorbike.glb. The source stays in Downloads: only this converter and the converted GLB live in the repo.

The game draws four moving nodes — body, steer, wheel_front, wheel_rear — with one material and the embedded factory
livery. Named empties say where the rider sits and holds the bars and where the lamps are. No third-party licence is
claimed; this is a local prototype use of the user's own download.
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
OUT = os.path.join(ROOT, 'public', 'models', 'motorbike.glb')
CACHE = os.path.join(ROOT, 'tools', '.cache', 'ducati')
DOWNLOADS = os.environ.get('HOLIFE_DOWNLOADS', r'C:\Users\Eugene\Downloads')
ZIP = os.path.join(DOWNLOADS, 'ducati-xdiavel-s.zip')

# [guess] budgets: the real FBX is ~32k triangles; the four instanced draws stay under 28k together.
BUDGET = {'body': 15500, 'steer': 3400, 'wheel_front': 4300, 'wheel_rear': 3800}
# [guess] steering head, measured from the fork tops and bars in the downloaded model (Blender x, -glTF z, glTF y).
STEER_PIVOT = Vector((0.0, -0.55, 0.88))

CAT_BODY = 1
CAT_TYRE = 2
CAT_GLOW = 3
CAT_GLASS = 4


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


def load(fbx, textures):
    bpy.ops.import_scene.fbx(filepath=fbx, use_image_search=False, use_anim=False)
    meshes = []
    for o in list(bpy.data.objects):
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
            continue
        # FBX parents re-apply their transforms on the next depsgraph update, so bake the world matrix into the mesh.
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_parent_inverse = Matrix.Identity(4)
        o.data.transform(world)
        o.matrix_world = Matrix.Identity(4)
        for mod in list(o.modifiers):  # skinned imports keep armature modifiers pointing at objects we remove
            o.modifiers.remove(mod)
        meshes.append(o)
    for img in bpy.data.images:
        where = os.path.basename(bpy.path.abspath(img.filepath)) + ' ' + img.name
        found = next((p for p in glob.glob(os.path.join(textures, '*.png')) if os.path.basename(p) in where), None)
        if found:
            img.filepath = found
            try:
                img.reload()
            except RuntimeError:
                pass
    diffuse = next((i for i in bpy.data.images if 'xdiavel_s_df' in i.name), None)
    if diffuse is None:
        raise SystemExit('the downloaded diffuse texture was not imported')
    lo, _ = bounds(meshes)
    for o in meshes:
        o.data.transform(Matrix.Translation((0, 0, -lo.z)))
    return meshes, diffuse


def tag(objects):
    """Record each face's source finish before all slots are replaced by the one livery material."""
    for o in objects:
        attr = o.data.attributes.new(name='Cat', type='INT', domain='FACE')
        for p in o.data.polygons:
            name = o.material_slots[p.material_index].material.name if p.material_index < len(o.material_slots) else ''
            n = o.name.lower()
            cat = CAT_TYRE if 'Material.003' in name else CAT_GLOW if 'Material.004' in name else CAT_GLASS if 'glass' in n else CAT_BODY
            attr.data[p.index].value = cat
        if not o.data.uv_layers:
            uv = o.data.uv_layers.new(name='UVMap')
            for loop in uv.data:
                loop.uv = (0.5, 0.5)


def livery_material(diffuse):
    mat = bpy.data.materials.new('xdiavel')
    if mat.node_tree is None:
        mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new('ShaderNodeOutputMaterial')
    bsdf = nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.38
    bsdf.inputs['Metallic'].default_value = 0.16
    if 'Coat Weight' in bsdf.inputs:
        bsdf.inputs['Coat Weight'].default_value = 0.55
        bsdf.inputs['Coat Roughness'].default_value = 0.08
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = diffuse
    tex.interpolation = 'Linear'
    col = nodes.new('ShaderNodeVertexColor')
    col.layer_name = 'Col'
    mul = nodes.new('ShaderNodeMixRGB')
    mul.blend_type = 'MULTIPLY'
    mul.inputs['Fac'].default_value = 1
    links.new(tex.outputs['Color'], mul.inputs['Color1'])
    links.new(col.outputs['Color'], mul.inputs['Color2'])
    links.new(mul.outputs['Color'], bsdf.inputs['Base Color'])
    links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    mat.use_backface_culling = True
    return mat


def split_faces(obj, keep, name):
    """A copy with the chosen faces; those faces leave the original. Keeps the Cat layer and UVs."""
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


def reduce(o, tris):
    """Weld and dissolve flat faces, triangulate, then collapse only if still above budget."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(0.5), use_dissolve_boundaries=False,
                             verts=bm.verts[:], edges=bm.edges[:], delimit={'MATERIAL', 'NORMAL'})
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges[:])
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(o.data)
    bm.free()
    if o.data.validate(clean_customdata=False):
        log('repaired', o.name)  # exporter validates too; do it here so it has nothing left to complain about
    before = len(o.data.polygons)
    if before > tris:
        mod = o.modifiers.new('decimate', 'DECIMATE')
        mod.ratio = tris / before
        mod.use_collapse_triangulate = True
        mod.use_symmetry = True
        mod.symmetry_axis = 'X'
        bpy.ops.object.select_all(action='DESELECT')
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    o.select_set(False)
    log('reduce', o.name, f'{before:,} -> {len(o.data.polygons):,}')


def colour_faces(o):
    """Corner colours: dark tyres/glass, engines white for the paint. Lamp glow edits these in the game."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    cats = bm.faces.layers.int.get('Cat')
    cols = bm.loops.layers.color.get('Col') or bm.loops.layers.color.new('Col')
    tint = {CAT_BODY: (1, 1, 1, 1), CAT_TYRE: (0.13, 0.13, 0.13, 1),
            CAT_GLOW: (1, 0.95, 0.85, 1), CAT_GLASS: (0.22, 0.24, 0.26, 1)}
    for f in bm.faces:
        c = tint.get(f[cats] if cats else CAT_BODY, (1, 1, 1, 1))
        for loop in f.loops:
            loop[cols] = c
    bm.to_mesh(o.data)
    bm.free()
    attr = o.data.color_attributes.get('Col')
    if attr:
        o.data.color_attributes.active_color = attr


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
    # The two wheel assemblies are already separate objects in the download.
    front_names = {'wheel_f_rims', 'wheel_f_tires', 'skinned_mesh_rims', 'skinned_mesh_tires', 'skinned_mesh_chrome'}
    rear_names = {'wheel_b_rims', 'wheel_b_tires'}
    front, rear, rest = [], [], []
    for o in meshes:
        n = o.name.lower()
        (front if n in front_names else rear if n in rear_names else rest).append(o)

    # Fork, bars and mirrors turn with the handlebars. Keep the wide fairing with the body; only the narrow
    # fork tubes below the bars and anything above them move.
    steer_parts = []
    for o in list(rest):
        def keep(f, o=o):
            c = f.calc_center_median()
            return c.y < -0.35 and (c.z > 0.95 or (c.z < 0.95 and abs(c.x) < 0.115))
        part = split_faces(o, keep, f'{o.name}_steer')
        if part:
            steer_parts.append(part)

    out = {
        'body': join('body', rest),
        'steer': join('steer', steer_parts),
        'wheel_front': join('wheel_front', front),
        'wheel_rear': join('wheel_rear', rear),
    }
    for k in ('body', 'steer', 'wheel_front', 'wheel_rear'):
        if not out[k]:
            raise SystemExit(f'no geometry for {k}')
        reduce(out[k], BUDGET[k])
        colour_faces(out[k])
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
        empty('seat_rider', (0, 0.78, -0.12)),
        empty('grip_left', (0.34, 1.05, 0.58)),
        empty('grip_right', (-0.34, 1.05, 0.58)),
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
    meshes, diffuse = load(fbx, textures)
    tag(meshes)
    material = livery_material(diffuse)
    for o in meshes:
        o.data.materials.clear()
        o.data.materials.append(material)
    parts = pieces(meshes)
    report(parts)
    export(parts)


if __name__ == '__main__':
    main()
