"""
Leaf pictures for Ho Life's trees, from real leaves modelled at real size in Blender and rendered from above.

  "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe" -b --factory-startup --python tools/blender/build_leaves.py -- <abs repo root>
  python -P tools/blender/finish_leaves.py        (fills the see-through pixels; see there)

No CC0 library has the trees round HTU, so their foliage is built here (Cycles, CPU, a few minutes):
  broad  mango: leathery lanceolate leaves 18-32 cm, crowded in rosettes at the twig ends, glossy dark green,
         pale midribs, a few copper-red young leaves in the middle of a rosette (mango flushes red)
  fine   neem: compound leaves 20-35 cm of 9-15 sickle-shaped, toothed leaflets 4-7 cm, bright green
  frond  coconut: a frond's rachis from the base (top of the picture) to the tip, narrow pinnae 50-80 cm angled
         towards the tip and drooping, yellow-green, a few torn away and some with dry brown tips
Each is lit only by an even white sky (colour times ambient shading); the game's sun lights the cards on top.
Same layouts as the painted pictures they replace (src/scene/trees.ts leafTexture): broad and fine 512 x 512 for
a card CARD m across, frond 256 x 1024 for a frond FROND m long with its base on the top row.

Writes tools/blender/out/leaves_<kind>.png (RGBA, straight alpha).
"""
import math, os, random, sys

import bpy

ROOT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
OUT_DIR = os.path.join(ROOT, 'tools', 'blender', 'out')
CARD = {'broad': 1.8, 'fine': 1.5}  # metres across, as nature.ts cardSize for the trees that use them
FROND = (0.9, 3.6)  # metres across, long (PALM_SPEC.frondLength)


def srgb(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


# ------------------------------------------------------------------------------------------------------ geometry
class Mesh:
    """Vertices, quads, UVs and a colour per vertex, built up leaf by leaf."""

    def __init__(self):
        self.v, self.f, self.uv, self.col = [], [], [], []

    def grid(self, pts, uvs, color):
        """pts[i][j]: a (rows x cols) grid of points; quads between them."""
        rows, cols = len(pts), len(pts[0])
        base = len(self.v)
        for i in range(rows):
            for j in range(cols):
                self.v.append(pts[i][j])
                self.uv.append(uvs[i][j])
                self.col.append(color)
        for i in range(rows - 1):
            for j in range(cols - 1):
                a = base + i * cols + j
                self.f.append((a, a + cols, a + cols + 1, a + 1))

    def build(self, name, material):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        uv = me.uv_layers.new(name='UVMap')
        for poly in me.polygons:
            for li in poly.loop_indices:
                uv.data[li].uv = self.uv[me.loops[li].vertex_index]
        ca = me.color_attributes.new('leafcol', 'FLOAT_COLOR', 'POINT')
        for i, c in enumerate(self.col):
            ca.data[i].color = (*c, 1.0)
        me.materials.append(material)
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        for p in me.polygons:
            p.use_smooth = True
        return ob


def frame_at(origin, yaw, pitch, roll=0.0):
    """Turns local (x along, y across, z up) into the scene: yaw about z, then pitch down about the local y."""
    cy, sy = math.cos(yaw), math.sin(yaw)
    cp, sp = math.cos(pitch), math.sin(pitch)
    cr, sr = math.cos(roll), math.sin(roll)

    def f(x, y, z):
        y, z = y * cr - z * sr, y * sr + z * cr  # roll about the leaf's own length
        x, z = x * cp + z * sp, -x * sp + z * cp  # pitch: + tips the end down
        return (origin[0] + x * cy - y * sy, origin[1] + x * sy + y * cy, origin[2] + z)

    return f


def leaf(mesh, origin, yaw, pitch, length, width, color, shape='lance', fold=0.18, droop=0.12, roll=0.0, teeth=0, curve=0.0):
    """One leaf blade from `origin` along `yaw`: a grid along its length and across, folded at the midrib (edges
    up by `fold` x half-width), drooping towards the tip, and for leaflets curved (sickle) and toothed."""
    n, m = 14, 3
    f = frame_at(origin, yaw, pitch, roll)
    pts, uvs = [], []
    for i in range(n + 1):
        t = i / n
        if shape == 'lance':  # mango: widest a third of the way, long pointed tip
            half = width / 2 * (math.sin(math.pi * min(1, t * 1.15)) ** 0.75) * (1 - 0.35 * t)
        elif shape == 'falcate':  # neem leaflet: lopsided, a sickle
            half = width / 2 * math.sin(math.pi * t) ** 0.8
        else:  # 'pinna': a long strap, narrowing to a point
            half = width / 2 * min(1, t * 8) * (1 - t ** 3)
        if teeth:
            saw = (t * teeth) % 1
            half *= 1 + 0.14 * (saw - 0.5) * (0.2 < t < 0.95)
        row, urow = [], []
        for j in range(-m, m + 1):
            s = j / m
            y = s * half + curve * length * (t * t - t) * 2  # the sickle bends the centreline sideways
            z = fold * abs(s) * half * 2 - droop * length * t * t
            row.append(f(t * length, y, z))
            urow.append((t, 0.5 + 0.5 * s))
        pts.append(row)
        uvs.append(urow)
    mesh.grid(pts, uvs, color)


def strip(mesh, a, b, width, color, z_up=0.0):
    """A twig or rachis seen from above: a flat strip from a to b, a little thicker at a."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy) or 1
    nx, ny = -dy / L, dx / L
    pts, uvs = [], []
    for i in range(7):
        t = i / 6
        w = width * (1 - 0.5 * t) / 2
        cx, cy, cz = a[0] + dx * t, a[1] + dy * t, a[2] + (b[2] - a[2]) * t + z_up
        pts.append([(cx - nx * w, cy - ny * w, cz), (cx, cy, cz + w * 0.6), (cx + nx * w, cy + ny * w, cz)])
        uvs.append([(t, 0.45), (t, 0.5), (t, 0.55)])
    mesh.grid(pts, uvs, color)


# ------------------------------------------------------------------------------------------------------ materials
def leaf_material(name, gloss):
    """Per-leaf colour (leafcol), a paler midrib, darker towards the edges, and blotchy variation."""
    m = bpy.data.materials.new(name)
    if hasattr(m, 'use_nodes'):
        m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Roughness'].default_value = gloss
    attr = nt.nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 'leafcol'
    uv = nt.nodes.new('ShaderNodeUVMap')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(uv.outputs['UV'], sep.inputs[0])
    # distance from the midrib, 0 at the rib .. 1 at the edge
    d = nt.nodes.new('ShaderNodeMath'); d.operation = 'SUBTRACT'; d.inputs[1].default_value = 0.5
    nt.links.new(sep.outputs['Y'], d.inputs[0])
    a = nt.nodes.new('ShaderNodeMath'); a.operation = 'ABSOLUTE'
    nt.links.new(d.outputs[0], a.inputs[0])
    a2 = nt.nodes.new('ShaderNodeMath'); a2.operation = 'MULTIPLY'; a2.inputs[1].default_value = 2.0
    nt.links.new(a.outputs[0], a2.inputs[0])
    shade = nt.nodes.new('ShaderNodeFloatCurve')  # rib pale, body even, edge a little darker
    c = shade.mapping.curves[0]
    c.points[0].location = (0.0, 1.45)
    c.points[1].location = (1.0, 0.78)
    c.points.new(0.08, 1.0)
    c.points.new(0.7, 0.95)
    shade.mapping.update()
    nt.links.new(a2.outputs[0], shade.inputs['Value'])
    noise = nt.nodes.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 9.0; noise.inputs['Detail'].default_value = 4.0
    ramp = nt.nodes.new('ShaderNodeMapRange'); ramp.inputs['To Min'].default_value = 0.82; ramp.inputs['To Max'].default_value = 1.12
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Value'])
    m1 = nt.nodes.new('ShaderNodeMix'); m1.data_type = 'RGBA'; m1.blend_type = 'MULTIPLY'; m1.inputs['Factor'].default_value = 1.0
    nt.links.new(attr.outputs['Color'], m1.inputs['A'])
    comb = nt.nodes.new('ShaderNodeCombineXYZ')
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'
    nt.links.new(shade.outputs['Value'], mul.inputs[0])
    nt.links.new(ramp.outputs['Result'], mul.inputs[1])
    for k in 'XYZ':
        nt.links.new(mul.outputs[0], comb.inputs[k])
    nt.links.new(comb.outputs[0], m1.inputs['B'])
    nt.links.new(m1.outputs['Result'], p.inputs['Base Color'])
    return m


# ------------------------------------------------------------------------------------------------------ the three kinds
def build_broad(rand):
    """Mango: 7 twigs from near the middle, each ending in a rosette of 10-15 drooping leaves with a second rosette
    on a side shoot; older leaves along the twig; a few copper-red young leaves at a rosette's heart."""
    mesh = Mesh()
    R = CARD['broad'] / 2
    greens = [srgb(h) for h in (0x2c5222, 0x335c26, 0x3d672b, 0x284a1e, 0x47702f, 0x305a2a)]
    young = [srgb(h) for h in (0x8a3b22, 0x9c5a2a, 0x7a4426)]
    bark = srgb(0x5a4632)
    def rosette(tip, a0, n):
        for i in range(n):
            ya = a0 + (i / n) * math.tau * 0.9 - math.tau * 0.45 + rand.uniform(-0.15, 0.15)
            length = rand.uniform(0.24, 0.36)
            # keep the whole leaf inside the card, so none is cut straight by its edge
            ex, ey = tip[0] + math.cos(ya) * length, tip[1] + math.sin(ya) * length
            if math.hypot(ex, ey) > R * 0.97:
                length *= (R * 0.95 - math.hypot(tip[0], tip[1])) / max(length, 1e-3)
                if length < 0.12:
                    continue
            leaf(mesh, tip, ya, rand.uniform(0.1, 0.35), length, length * rand.uniform(0.24, 0.3), rand.choice(greens),
                 droop=0.16, roll=rand.uniform(-0.3, 0.3))
        for i in range(rand.randint(0, 2)):  # the flush: soft red-bronze young leaves in the middle
            leaf(mesh, (tip[0], tip[1], tip[2] + 0.04), rand.uniform(0, math.tau), 0.05, rand.uniform(0.14, 0.2),
                 0.05, rand.choice(young), fold=0.1, droop=0.15)

    for k in range(7):
        a0 = k / 7 * math.tau + rand.uniform(-0.3, 0.3)
        reach = R * rand.uniform(0.5, 0.62)
        r0 = rand.uniform(0.0, 0.12)
        start = (math.cos(a0 + 1) * r0, math.sin(a0 + 1) * r0, 0.0)
        tip = (start[0] + math.cos(a0) * reach, start[1] + math.sin(a0) * reach, 0.12)
        strip(mesh, start, tip, 0.018, bark)
        side_a = a0 + rand.choice((-1, 1)) * rand.uniform(0.6, 0.9)
        mid = (start[0] + (tip[0] - start[0]) * 0.45, start[1] + (tip[1] - start[1]) * 0.45, 0.07)
        side_tip = (mid[0] + math.cos(side_a) * reach * 0.4, mid[1] + math.sin(side_a) * reach * 0.4, 0.1)
        strip(mesh, mid, side_tip, 0.012, bark)
        rosette(side_tip, side_a, rand.randint(8, 11))
        # older leaves along the twig, alternate
        for i in range(4):
            t = 0.25 + i * 0.17
            p = (start[0] + (tip[0] - start[0]) * t, start[1] + (tip[1] - start[1]) * t, 0.06 + 0.05 * t)
            side = 1 if i % 2 else -1
            leaf(mesh, p, a0 + side * rand.uniform(0.7, 1.1), rand.uniform(0.15, 0.35), rand.uniform(0.18, 0.26),
                 rand.uniform(0.045, 0.06), rand.choice(greens), droop=0.18, roll=side * 0.3)
        rosette(tip, a0, rand.randint(10, 15))
    return mesh.build('mango leaves', leaf_material('mango leaf', 0.35))


def build_fine(rand):
    """Neem: compound leaves radiating from 7 twig ends, each a rachis with 9-15 sickle-shaped toothed leaflets."""
    mesh = Mesh()
    R = CARD['fine'] / 2
    greens = [srgb(h) for h in (0x4c7a2a, 0x588a30, 0x467026, 0x649634, 0x527f2c)]
    stem = srgb(0x6e7a3a)
    bark = srgb(0x5a4632)
    for k in range(9):
        a0 = k / 9 * math.tau + rand.uniform(-0.3, 0.3)
        reach = R * rand.uniform(0.2, 0.42)
        tip = (math.cos(a0) * reach, math.sin(a0) * reach, 0.1)
        strip(mesh, (0, 0, 0), tip, 0.018, bark)
        for c in range(rand.randint(7, 9)):  # compound leaves fanning from the twig end
            ya = a0 + rand.uniform(-1.6, 1.6)
            L = rand.uniform(0.24, 0.4)
            end = (tip[0] + math.cos(ya) * L, tip[1] + math.sin(ya) * L, tip[2] - 0.05)
            if math.hypot(end[0], end[1]) > R * 0.9:
                continue
            strip(mesh, tip, end, 0.006, stem, z_up=0.005)
            pairs = rand.randint(4, 7)
            for i in range(pairs):
                t = 0.15 + 0.85 * i / pairs
                p = (tip[0] + (end[0] - tip[0]) * t, tip[1] + (end[1] - tip[1]) * t, tip[2] - 0.05 * t + 0.01)
                for side in (-1, 1):
                    leaf(mesh, p, ya + side * rand.uniform(0.75, 1.05), 0.1, rand.uniform(0.055, 0.08), rand.uniform(0.02, 0.025),
                         rand.choice(greens), shape='falcate', fold=0.1, droop=0.1, teeth=9, curve=0.12 * side)
            leaf(mesh, end, ya, 0.1, 0.06, 0.018, rand.choice(greens), shape='falcate', fold=0.1, droop=0.1, teeth=9)
    return mesh.build('neem leaves', leaf_material('neem leaf', 0.5))


def build_frond(rand):
    """Coconut: the rachis down the middle from the base (top) to the tip; pinnae both sides angled towards the
    tip and drooping, longest in the middle third; some torn away, some with dry brown tips."""
    mesh = Mesh()
    W, L = FROND
    top, bottom = L / 2, -L / 2
    greens = [srgb(h) for h in (0x6b8a2e, 0x7a9634, 0x5f7f2a, 0x86a03c)]
    dry = srgb(0xb8a064)
    rachis = srgb(0x9c9a52)
    strip(mesh, (0, top, 0.05), (0, bottom, -0.02), 0.07, rachis, z_up=0.02)
    y = top - L * 0.07
    while y > bottom + 0.05:
        t = (top - y) / L
        room = math.sin(math.pi * min(1, max(0, (t - 0.06) / 0.98))) ** 0.6 * (1 - 0.25 * t)
        for side in (-1, 1):
            if rand.random() < 0.07:
                continue  # torn away
            length = (0.6 + 0.35 * room) * rand.uniform(0.9, 1.05) * (0.3 + 0.7 * room)
            if length < 0.08:
                continue
            # towards the tip (-y), out to the side, drooping down
            ya = -math.pi / 2 + side * rand.uniform(0.75, 0.95)
            color = dry if rand.random() < 0.06 else rand.choice(greens)
            leaf(mesh, (0, y, 0.03), ya, 0.2, length, 0.038, color, shape='pinna', fold=0.3, droop=0.15,
                 roll=side * 0.5)
        y -= rand.uniform(0.028, 0.038)
    # keep everything inside the card's width
    for i, v in enumerate(mesh.v):
        if abs(v[0]) > W / 2 * 0.98:
            mesh.v[i] = (math.copysign(W / 2 * 0.98, v[0]), v[1], v[2])
    return mesh.build('coconut frond', leaf_material('coconut pinna', 0.45))


# ------------------------------------------------------------------------------------------------------ render
def render(kind, ob, size_xy, res):
    scene = bpy.context.scene
    for o in list(scene.collection.objects):
        o.hide_render = o is not ob and o.type == 'MESH'
    cam = bpy.data.objects.get('cam')
    if cam is None:
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
        scene.collection.objects.link(cam)
        scene.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = max(size_xy)
    cam.location = (0, 0, 5)
    cam.rotation_euler = (0, 0, 0)  # looking down -z, +y up the picture
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.filepath = os.path.join(OUT_DIR, f'leaves_{kind}.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', kind, res)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.view_settings.view_transform = 'Standard'
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
world = bpy.data.worlds.new('sky')
scene.world = world
if hasattr(world, 'use_nodes'):
    world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 1, 1, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
os.makedirs(OUT_DIR, exist_ok=True)

rand = random.Random(81)
broad = build_broad(rand)
fine = build_fine(random.Random(82))
frond = build_frond(random.Random(83))
render('broad', broad, (CARD['broad'], CARD['broad']), (512, 512))
render('fine', fine, (CARD['fine'], CARD['fine']), (512, 512))
render('frond', frond, FROND, (256, 1024))
