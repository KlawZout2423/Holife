"""
A woven tray as a plain shell with its weave baked on, for build_props.py.

Cutting a basket down the usual way ruins it: each strand is a strip of its own, so at 400 triangles Poly Haven's
wicker_basket_01 (22,276) was a ring of loose shards. Here a tray of 174 triangles follows the real one's walls,
rim and floor, and Cycles bakes the real one onto it, the dark between the strands included. The underside is left open:
a basket stands on something. Opposite sides share their part of the picture, which makes it twice as sharp.
"""
import math

import bpy
import numpy as np

ARC = 3  # edges round each corner
SIDE = 2 * (ARC + 1)  # edges in half a turn: two corners, a long side and a short one

# The tray's cross-section, up the outside, over the rim and down the inside, measured on wicker_basket_01:
# half width, half depth, corner radius, height (metres; its floor is the last one).
PROFILE = [
    (0.1665, 0.1285, 0.030, 0.000),
    (0.1835, 0.1395, 0.034, 0.092),
    (0.1916, 0.1475, 0.038, 0.104),
    (0.1830, 0.1390, 0.034, 0.1165),
    (0.1725, 0.1285, 0.030, 0.104),
    (0.1550, 0.1165, 0.026, 0.014),
]
SHARP = {1, 4, 5}  # rings where the surface turns a corner: under the rim on both sides, and round the floor
GAP = 0.012  # kept clear between the parts of the picture, as a share of its width
STRIPS = 0.52  # the share of the picture's height the walls and rim get; the floor has the rest


def ring(hx, hy, r, z):
    """Once round a rectangle with rounded corners, from the end of one long side."""
    out = []
    for cx, cy, a0 in ((hx - r, hy - r, 0), (r - hx, hy - r, 90), (r - hx, r - hy, 180), (hx - r, r - hy, 270)):
        for k in range(ARC + 1):
            a = math.radians(a0 + 90 * k / ARC)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
    return out


def tray(name):
    rings = [ring(*p) for p in PROFILE]
    n = len(rings[0])
    verts = [v for r in rings for v in r]
    faces, uvs = [], []
    # Along the picture: how far round the rim, for half a turn. Up it: the walls and rim by their real widths.
    rim = rings[2]
    step = [math.dist(rim[k], rim[(k + 1) % n]) for k in range(SIDE)]
    along = [sum(step[:k]) / sum(step) for k in range(SIDE + 1)]
    wide = [math.hypot(b[0] - a[0], b[3] - a[3]) for a, b in zip(PROFILE, PROFILE[1:])]
    groups = [[0], [1, 2, 3], [4]]  # outside wall, rim, inside wall
    room = STRIPS - GAP * len(groups)
    low = {}
    at = GAP / 2
    for g in groups:
        for b in g:
            low[b] = (at, at + room * wide[b] / sum(wide))
            at = low[b][1]
        at += GAP
    for b in range(len(rings) - 1):
        for k in range(n):
            k1 = (k + 1) % n
            faces.append((b * n + k, b * n + k1, (b + 1) * n + k1, (b + 1) * n + k))
            u0, u1 = (GAP / 2 + (1 - GAP) * along[j] for j in (k % SIDE, k % SIDE + 1))
            v0, v1 = low[b]
            uvs.append(((u0, v0), (u1, v0), (u1, v1), (u0, v1)))
    last = (len(rings) - 1) * n
    faces.append(tuple(last + k for k in range(n)))
    hx, hy = PROFILE[-1][:2]
    scale = min((1 - GAP) / (2 * hx), (1 - STRIPS - GAP) / (2 * hy))
    uvs.append(tuple((0.5 + x * scale, (1 + STRIPS) / 2 + y * scale) for x, y, _z in rings[-1]))

    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    layer = me.uv_layers.new(name='UVMap')
    for poly, uv in zip(me.polygons, uvs):
        poly.use_smooth = True
        for li, at in zip(poly.loop_indices, uv):
            layer.data[li].uv = at
    for e in me.edges:
        a, b = e.vertices
        e.use_edge_sharp = a // n == b // n and a // n in SHARP
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob, n


def weave_shell(source, img, side, samples=48):
    """The shell in place of `source` (its transforms applied, standing about its own middle), and its baked picture."""
    ob, n = tray('shell')
    vs = np.array([v.co[:] for v in source.data.vertices])
    lo, hi = vs.min(0), vs.max(0)
    for v in ob.data.vertices:
        v.co = (v.co[0] + (lo[0] + hi[0]) / 2, v.co[1] + (lo[1] + hi[1]) / 2, v.co[2] + lo[2])

    # What the real one looks like with light from all round: its colour, darker the deeper between the strands.
    mat = bpy.data.materials.new('weave')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    tex, bsdf, end = (nt.nodes.new(t) for t in ('ShaderNodeTexImage', 'ShaderNodeBsdfDiffuse', 'ShaderNodeOutputMaterial'))
    tex.image = img
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Color'])
    nt.links.new(bsdf.outputs['BSDF'], end.inputs['Surface'])
    source.data.materials.clear()
    source.data.materials.append(mat)
    target = bpy.data.materials.new('target')
    target.use_nodes = True
    ob.data.materials.append(target)
    baked = bpy.data.images.new('weave', side, side, alpha=True)
    into = target.node_tree.nodes.new('ShaderNodeTexImage')
    into.image = baked
    target.node_tree.nodes.active = into

    scene = bpy.context.scene
    old_world, old_engine = scene.world, scene.render.engine
    scene.world = bpy.data.worlds.new('even light')
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get('Background')
    background.inputs[0].default_value = (1, 1, 1, 1)
    background.inputs[1].default_value = 1
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    others = [o for o in scene.objects if o not in (source, ob) and not o.hide_render]  # or they would shade it
    for o in others:
        o.hide_render = True
    # Only half the faces are baked: the other half's corners are moved off the picture, and back afterwards.
    uv = ob.data.uv_layers[0].data
    twins = [li for p in ob.data.polygons[:-1] if p.index % n >= SIDE for li in p.loop_indices]
    for li in twins:
        uv[li].uv = (uv[li].uv[0] + 2, uv[li].uv[1])
    bpy.ops.object.select_all(action='DESELECT')
    source.hide_render = False
    source.select_set(True)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type='COMBINED', use_selected_to_active=True, cage_extrusion=0.012, max_ray_distance=0.026,
                        margin=max(2, round(side * GAP / 2)), margin_type='EXTEND', use_clear=True)
    for li in twins:
        uv[li].uv = (uv[li].uv[0] - 2, uv[li].uv[1])
    scene.world, scene.render.engine = old_world, old_engine
    for o in others:
        o.hide_render = False

    # Where a ray went through between two strands nothing was baked: the dark inside of the weave.
    px = np.empty(side * side * 4, np.float32)
    baked.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    hit = px[:, 3] > 0.5
    print(f'WEAVE {hit.mean():.2f} of the picture hit a strand, typical colour {np.median(px[hit, :3], axis=0).round(3)}')
    px[~hit, :3] = np.percentile(px[hit, :3], 10, axis=0)
    px[:, 3] = 1
    baked.pixels.foreach_set(px.ravel())
    baked.update()
    baked.pack()  # a copy of an unsaved picture is blank
    bpy.data.objects.remove(source)
    ob.data.materials.clear()
    return ob, baked
