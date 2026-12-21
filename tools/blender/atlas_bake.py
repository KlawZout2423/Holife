"""Puts a downloaded model together, makes it lighter and bakes its own colours into one small picture, for
build_27_28_static.py and build_29_nov_decor.py.

The first version of those scripts shipped models that were mostly black, and some were in pieces. Six things went wrong,
and this file exists so that they don't again:
- It copied every part in the part's own space and then forgot where the part belonged, so anything made of several parts
  was a heap: a bus shelter in slices, a traffic light behind lamps five metres wide. place_parts() keeps the positions.
- It collapsed edges across whole models to reach a triangle budget, which tore walls. reduce() first drops the faces that
  nobody can see from outside and merges flat ones, and only then collapses what is left over.
- It baked Blender's DIFFUSE colour, which is zero for anything metallic or transmissive: car paint, steel and glass
  came out black. Here the base colour is sent to an emission shader and that is baked, so every surface has one.
- It repacked the model's own UV map and then read the source textures through the repacked map, from the wrong places.
  Here the source map is left alone and the atlas gets a UV layer of its own.
- It left the space between the islands black, which bleeds in as soon as the GPU shrinks the picture. Here the islands
  are stretched outwards and the rest is filled with the model's mean colour.
- It swapped in near-black colours for materials by name. Here a material keeps the colour it was downloaded with.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ATLAS_UV = 'AtlasUV'
EMPTY = (1.0, 0.0, 1.0, 1.0)  # marks the pixels no surface landed on; no download is this pink
GLASS = (0.012, 0.016, 0.02, 1)  # window glass has no colour of its own to bake: the dark cabin behind it
GLASS_ALPHA = 0.28  # how solid glass looks on a model you can see through (bake_atlas(see_through=True))


def _edit(o, *steps):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    for step in steps:
        step()
    bpy.ops.object.mode_set(mode='OBJECT')
    o.select_set(False)


def place_parts(objects):
    """Writes every part's real place, turn and scale into its vertices, so that parts can be joined and measured."""
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    placed = []
    for o in objects:
        ev = o.evaluated_get(deps)
        me = bpy.data.meshes.new_from_object(ev, preserve_all_data_layers=True, depsgraph=deps)
        world = ev.matrix_world.copy()
        me.transform(world)
        if world.determinant() < 0:
            me.flip_normals()
        placed.append((o, me))
    for o, me in placed:  # only now: emptying a parent early would move the children still to be read
        o.parent = None
        o.matrix_world.identity()
        o.modifiers.clear()
        o.data = me
        if 'UVMap' in me.uv_layers:
            me.uv_layers['UVMap'].active_render = True


def triangles(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def _directions(n):
    golden = math.pi * (3 - math.sqrt(5))
    out = []
    for i in range(n):
        z = 1 - 2 * (i + 0.5) / n
        k = math.sqrt(1 - z * z)
        out.append(Vector((k * math.cos(golden * i), k * math.sin(golden * i), z)))
    return out


def _pieces(me):
    """The number of the loose piece each triangle belongs to (pieces share no vertex)."""
    tri = np.empty(len(me.polygons) * 3, np.int64)
    me.loops.foreach_get('vertex_index', tri)
    tri = tri.reshape(-1, 3)
    label = np.arange(len(me.vertices))
    while True:
        low = label[tri].min(axis=1)
        new = label.copy()
        np.minimum.at(new, tri.ravel(), np.repeat(low, 3))
        new = new[new]
        if (new == label).all():
            return label[tri[:, 0]]
        label = new


def cull_hidden(o, rays=40, sample=80):
    """Deletes the faces that can't be seen from outside (a bus's engine, the rooms of a block). Windows count as solid.

    A loose piece none of whose `sample` evenly picked faces can be seen goes as a whole, which is most of a cabin."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    me = o.data
    tree = BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons], epsilon=0.0)
    size = max(o.dimensions) or max(max(v.co) - min(v.co) for v in me.vertices)
    eps, floor = size * 2e-5, min(v.co.z for v in me.vertices) + 0.15
    ways = _directions(rays)
    last = ways[0]

    def visible(p):
        nonlocal last
        c = p.center
        spots = [c]
        if p.area > (size * 0.01) ** 2:  # a big face can be half covered: look at its corners too
            spots += [c.lerp(me.vertices[i].co, 0.8) for i in p.vertices[:4]]
        for spot in spots:
            for d in [last, *ways]:
                reach = size * 3
                if d.z < 0:  # downwards only as far as the ground, where people stand
                    reach = (spot.z - floor) / -d.z
                    if reach < size * 0.02:
                        continue
                if tree.ray_cast(spot + d * eps, d, reach)[0] is None:
                    last = d
                    return True
        return False

    piece = _pieces(me)
    order = np.argsort(piece, kind='stable')
    dead = []
    for group in np.split(order, np.flatnonzero(np.diff(piece[order])) + 1):
        if len(group) > sample and not any(visible(me.polygons[int(i)]) for i in group[::len(group) // sample]):
            dead += group.tolist()
        else:
            dead += [int(i) for i in group if not visible(me.polygons[int(i)])]
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in dead], context='FACES')
    bm.to_mesh(me)
    bm.free()
    return len(dead)


def _merge_flat(o, degrees):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(degrees), verts=bm.verts, edges=bm.edges, delimit={'MATERIAL', 'UV'})
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()


def _drop_crumbs(o, spare):
    """Deletes the smallest loose pieces (bolts, letters, clips) holding about `spare` triangles; says how big they got."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    seen, pieces = set(), []
    for f in bm.faces:
        if f.index in seen:
            continue
        seen.add(f.index)
        stack, piece = [f], []
        while stack:
            g = stack.pop()
            piece.append(g)
            for v in g.verts:
                for h in v.link_faces:
                    if h.index not in seen:
                        seen.add(h.index)
                        stack.append(h)
        pts = [v.co for g in piece for v in g.verts]
        pieces.append((max(max(q[i] for q in pts) - min(q[i] for q in pts) for i in range(3)), piece))
    pieces.sort(key=lambda t: t[0])
    dead, biggest, n = [], 0.0, 0
    for span, piece in pieces[:-1]:
        if len(dead) + len(piece) > spare:
            break
        dead += piece
        biggest, n = span, n + 1
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.to_mesh(o.data)
    bm.free()
    return n, round(biggest, 3)


def _collapse(o, goal):
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    mod = o.modifiers.new('Budget', 'DECIMATE')
    mod.ratio = max(0.001, goal / triangles(o))
    bpy.ops.object.modifier_apply(modifier=mod.name)
    o.select_set(False)


def reduce(o, budget, log, hollow=False):
    """Brings `o` under `budget` triangles, gentlest step first. `hollow`: nobody looks inside, so the inside can go.

    Returns the count, and the copy from before any edge was collapsed (or None): collapsing smears a picture wherever its
    pieces meet, so bake_atlas() takes the colours from that copy."""
    steps = [('start', triangles(o))]
    detail = None
    if hollow:
        if triangles(o) > 900_000:  # a raw scan: far finer than its picture can show
            _collapse(o, 600_000)
            steps.append(('scan', triangles(o)))
        cull_hidden(o)
        steps.append(('hidden', triangles(o)))
    for degrees in (0.5, 2):
        if triangles(o) > budget:
            _merge_flat(o, degrees)
            steps.append((f'flat {degrees}', triangles(o)))
    for _ in range(12):
        before = triangles(o)
        if before <= budget:
            break
        if detail is None:
            detail = o.copy()
            detail.data = o.data.copy()
            bpy.context.scene.collection.objects.link(detail)
        _collapse(o, budget * 0.97)
        steps.append(('collapse', triangles(o)))
        if triangles(o) > budget and triangles(o) > before * 0.9:  # only loose pieces left that can't get simpler
            n, span = _drop_crumbs(o, (triangles(o) - budget) * 1.2)
            steps.append((f'{n} crumbs up to {span} m', triangles(o)))
            if n == 0:
                break
    _merge_flat(o, 0.01)  # triangles throughout
    log('REDUCE', o.name, ' | '.join(f'{k} {v}' for k, v in steps))
    if triangles(o) > budget:
        raise RuntimeError(f'{o.name}: stopped at {triangles(o)} triangles, budget {budget}')
    return triangles(o), detail


def weld(o):
    """glTF splits a vertex at every UV and normal seam, which leaves loose shards a decimator cannot collapse."""
    size = max(o.dimensions) or max(max(v.co) - min(v.co) for v in o.data.vertices)
    before = len(o.data.vertices)
    bpy.context.view_layer.objects.active = o
    if o.data.has_custom_normals:
        o.select_set(True)
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    _edit(o, lambda: bpy.ops.mesh.remove_doubles(threshold=min(0.002, size * 1e-4)))
    return before, len(o.data.vertices)


def _colour_input(nt):
    """(principled node or None, the socket or colour that says what colour this material is)."""
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is not None:
        return bsdf, bsdf.inputs['Base Color']
    for kind in ('BSDF_DIFFUSE', 'EMISSION', 'BSDF_GLOSSY', 'BACKGROUND'):
        node = next((n for n in nt.nodes if n.type == kind), None)
        if node is not None:
            return None, node.inputs['Color']
    tex = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image), None)
    return None, tex.outputs['Color'] if tex else None


def _is_glass(bsdf):
    def value(name):
        s = bsdf.inputs.get(name)
        return None if s is None or s.is_linked else s.default_value
    return (value('Transmission Weight') or 0) > 0.5 or (value('Alpha') is not None and value('Alpha') < 0.6)


def _glass_picture(bsdf):
    """The socket of a picture that says which parts of a material are glass, or None."""
    s = bsdf.inputs.get('Transmission Weight') if bsdf is not None else None
    return s.links[0].from_socket if s is not None and s.is_linked else None


def _mix(nt, amount, a, b):
    m = nt.nodes.new('ShaderNodeMix')
    m.data_type, m.blend_type = 'RGBA', 'MIX'
    nt.links.new(amount, m.inputs[0])
    for value, to in ((a, m.inputs[6]), (b, m.inputs[7])):
        if isinstance(value, tuple):
            to.default_value = value
        else:
            nt.links.new(value, to)
    return m.outputs[2]


def show_base_colour(mat, see_through=False):
    """Rewires a material so it glows with its own base colour (and its own lamps). Returns a word for the report."""
    if not mat.use_nodes:
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf, source = _colour_input(nt)
    out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output), None) or nt.nodes.new('ShaderNodeOutputMaterial')
    glow = nt.nodes.new('ShaderNodeEmission')
    glow.inputs['Strength'].default_value = 1
    kind = 'colour'
    glass = bsdf is not None and _is_glass(bsdf)
    glass_picture = _glass_picture(bsdf)
    clear = (GLASS_ALPHA, GLASS_ALPHA, GLASS_ALPHA, 1)
    if glass and not see_through:  # see-through glass keeps the colour it came with
        glow.inputs['Color'].default_value = GLASS
        kind = 'glass'
    elif source is None:
        glow.inputs['Color'].default_value = (0.5, 0.5, 0.5, 1)
        kind = 'nothing'
    else:
        def feed(socket, to):
            if getattr(socket, 'is_output', False):
                nt.links.new(socket, to)
            elif socket.is_linked:
                nt.links.new(socket.links[0].from_socket, to)
            else:
                to.default_value = socket.default_value
        feed(source, glow.inputs['Color'])
        kind = 'picture' if getattr(source, 'is_output', False) or source.is_linked else 'colour'
        lamp = bsdf.inputs.get('Emission Color') if bsdf is not None else None
        if lamp is not None and bsdf.inputs['Emission Strength'].default_value > 0 and (lamp.is_linked or max(lamp.default_value[:3]) > 0.01):
            add = nt.nodes.new('ShaderNodeMix')
            add.data_type, add.blend_type, add.clamp_result = 'RGBA', 'ADD', True
            add.inputs[0].default_value = 1
            feed(source, add.inputs[6])
            feed(lamp, add.inputs[7])
            nt.links.new(add.outputs[2], glow.inputs['Color'])
            kind += '+lamp'
        if glass_picture and not see_through:
            lit = glow.inputs['Color']
            own = lit.links[0].from_socket if lit.is_linked else tuple(lit.default_value)
            nt.links.new(_mix(nt, glass_picture, own, GLASS), lit)
            kind += '+glass'
    nt.links.new(glow.outputs[0], out.inputs['Surface'])
    alpha = bsdf.inputs['Alpha'] if bsdf is not None else None
    holes = None
    if alpha is not None and alpha.is_linked:  # a net, a leaf: the picture says where there is nothing
        holes = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(alpha.links[0].from_socket, holes.inputs['Color'])
    if see_through and (glass or glass_picture):
        kind = 'see-through'
        holes = nt.nodes.new('ShaderNodeEmission')
        if glass:
            holes.inputs['Color'].default_value = clear
        else:
            nt.links.new(_mix(nt, glass_picture, (1, 1, 1, 1), clear), holes.inputs['Color'])
    return kind, (nt, out, glow, holes)


def bake_atlas(o, size, name, source=None, see_through=False):
    """Bakes `o`'s colours to a picture laid out on a new UV layer; then, wherever `o` lies close to its full-detail copy
    `source`, the colours of that copy over them. Removes `source`.

    `see_through`: its glass becomes part-transparent, drawn last, instead of a dark window."""
    if source and see_through:  # the copy's clear panes would hide what stands just behind them
        bpy.data.objects.remove(source, do_unlink=True)
        source = None
    me = o.data
    reading = me.uv_layers.get('UVMap') or (me.uv_layers[0] if me.uv_layers else None)
    reading_name = reading.name if reading else None
    atlas_uv = me.uv_layers.new(name=ATLAS_UV, do_init=False)
    me.uv_layers.active = atlas_uv
    if reading_name:
        me.uv_layers[reading_name].active_render = True  # what the textures are read through
    _edit(o, lambda: bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=3 / size, margin_method='ADD', correct_aspect=False))
    image = bpy.data.images.new(f'{name}-atlas', width=size, height=size, alpha=True, float_buffer=False)
    image.colorspace_settings.name = 'sRGB'
    kinds = {}
    shown = []
    for holder in ([o, source] if source else [o]):
        if not holder.data.materials:
            holder.data.materials.append(bpy.data.materials.new(f'{name}_plain'))
        for slot in holder.material_slots:
            if slot.material is None:
                slot.material = bpy.data.materials.new(f'{name}_plain')
            mat = slot.material
            if mat.get('atlas_ready'):
                continue
            mat['atlas_ready'] = 1
            kind, nodes = show_base_colour(mat, see_through)
            shown.append(nodes)
            mat['glass'] = kind == 'see-through'
            kinds[kind] = kinds.get(kind, 0) + 1
            target = mat.node_tree.nodes.new('ShaderNodeTexImage')
            target.image = image
            for n in mat.node_tree.nodes:
                n.select = False
            target.select = True
            mat.node_tree.nodes.active = target
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 4
    scene.cycles.use_denoising = False
    reach = max(max(v.co) - min(v.co) for v in me.vertices)

    def shoot():
        image.pixels.foreach_set(np.tile(np.array(EMPTY, np.float32), size * size))
        image.update()
        for near in ([None, source] if source else [None]):
            bpy.ops.object.select_all(action='DESELECT')
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            extra = {}
            if near:  # a ray that meets nothing leaves the first pass's pixel as it is
                near.select_set(True)
                extra = {'use_selected_to_active': True, 'cage_extrusion': reach * 0.003, 'max_ray_distance': reach * 0.01}
            bpy.ops.object.bake(type='EMIT', target='IMAGE_TEXTURES', use_clear=False, margin=12, margin_type='EXTEND', **extra)
        got = np.empty(size * size * 4, np.float32)
        image.pixels.foreach_get(got)
        return got.reshape(-1, 4)

    px = shoot()
    covered = np.abs(px[:, :3] - np.array(EMPTY[:3], np.float32)).max(axis=1) > 0.004
    mean = px[covered, :3].mean(axis=0)
    black = float((px[covered, :3].sum(axis=1) < 0.03).mean())
    px[~covered, :3] = mean
    px[:, 3] = 1
    if any(holes for *_, holes in shown):
        for nt, out, glow, holes in shown:
            glow.inputs['Color'].default_value = (1, 1, 1, 1)
            for link in list(glow.inputs['Color'].links):
                nt.links.remove(link)
            if holes:
                nt.links.new(holes.outputs[0], out.inputs['Surface'])
        solid = shoot()[:, 1]
        solid = np.where(solid <= 0.04045, solid / 12.92, ((solid + 0.055) / 1.055) ** 2.4)  # a number, not a colour
        if float((solid[covered] < 0.9).mean()) > 0.02:
            px[covered, 3] = solid[covered]
            kinds['cut-outs'] = 1
            glassy = [bool(slot.material.get('glass')) for slot in o.material_slots]
            bm = bmesh.new()
            bm.from_mesh(me)
            bm.faces.ensure_lookup_table()
            order = sorted(range(len(bm.faces)), key=lambda i: glassy[bm.faces[i].material_index])
            for place, i in enumerate(order):
                bm.faces[i].index = place
            bm.faces.sort()
            bm.to_mesh(me)
            bm.free()
    image.pixels.foreach_set(px.ravel())
    image.update()
    if source:
        bpy.data.objects.remove(source, do_unlink=True)
    for layer in [u.name for u in me.uv_layers if u.name != ATLAS_UV]:
        me.uv_layers.remove(me.uv_layers[layer])
    for colours in [c.name for c in me.color_attributes]:
        me.color_attributes.remove(me.color_attributes[colours])
    return image, {'covered': round(float(covered.mean()), 3), 'black': round(black, 3), 'mean': [round(float(v), 3) for v in mean], 'materials': kinds}


def finish_material(o, image, name, cache, cut_outs=False):
    """One plain material with the picture, saved as a PNG: tools/build_assets.mjs makes the small WebP from it."""
    path = os.path.join(cache, f'{name}-atlas.png')
    image.file_format = 'PNG'
    image.filepath_raw = path
    image.save()
    mat = bpy.data.materials.new(f'{name}_baked')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.72
    bsdf.inputs['Metallic'].default_value = 0.0
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(path, check_existing=False)
    tex.image.colorspace_settings.name = 'sRGB'
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if cut_outs:
        nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    o.data.materials.clear()
    o.data.materials.append(mat)
    o.data.validate(clean_customdata=False)  # merging flat faces can leave two on the same corners
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35))
    o.select_set(False)
    return mat


def preview(o, path):
    """A small picture of one model in plain daylight, to judge a bake against its download. Only if asked for."""
    scene = bpy.context.scene
    others = [x for x in bpy.data.objects if x is not o and not x.hide_render]
    for x in others:
        x.hide_render = True
    lo = Vector([min(v.co[i] for v in o.data.vertices) for i in range(3)])
    hi = Vector([max(v.co[i] for v in o.data.vertices) for i in range(3)])
    mid, r = (lo + hi) / 2, (hi - lo).length / 2
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3
    sun.rotation_euler = (0.7, 0.2, -0.5)
    cam.data.clip_end = 1000
    cam.location = mid + Vector((0.75, -1.0, 0.5)).normalized() * r * 2.9
    cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler()
    for x in (cam, sun):
        scene.collection.objects.link(x)
    world = bpy.data.worlds.get('daylight') or bpy.data.worlds.new('daylight')
    world.use_nodes = True
    back = next((n for n in world.node_tree.nodes if n.type == 'BACKGROUND'), None)
    if back is None:
        back = world.node_tree.nodes.new('ShaderNodeBackground')
        wo = world.node_tree.nodes.new('ShaderNodeOutputWorld')
        world.node_tree.links.new(back.outputs[0], wo.inputs[0])
    back.inputs[0].default_value = (0.55, 0.65, 0.8, 1)
    scene.world, scene.camera = world, cam
    scene.render.engine = 'CYCLES'
    scene.cycles.samples, scene.cycles.use_denoising = 12, True
    scene.render.resolution_x = scene.render.resolution_y = 400
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'Standard'
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for x in (cam, sun):
        bpy.data.objects.remove(x, do_unlink=True)
    for x in others:
        x.hide_render = False
