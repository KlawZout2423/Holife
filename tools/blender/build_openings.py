"""
Windows and doors as they are in Ho, modelled at real size in Blender and rendered into one texture atlas.

  "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe" -b --factory-startup --python tools/blender/build_openings.py -- <abs repo root>

No CC0 library has Ghanaian windows, so these are built here (Blender 5.1, Cycles on the CPU, several minutes):
  louvre   naco louvre blades (frosted glass in aluminium clips) behind steel burglar-proof bars, a print curtain inside:
           the commonest window on Ho houses
  sliding  two-pane sliding aluminium window with bronze-tinted glass, burglar-proof bars: newer houses
  shutter  wooden louvre shutters, painted green, on older houses
  campus   clear louvres in a white-painted frame behind white bars: the HTU blocks
  steel    a painted steel security door with a grille window and pressed panels (rendered pale grey; the game tints it)
  wood     a six-panel mahogany door in a painted frame
  double   the campus blocks' aluminium double doors with tinted glass and push bars
Each is lit only by an even white sky, so the atlas holds colour times ambient shading (the gaps between blades and
the room behind the glass come out dark) and the game's own sun lights it on top. Atlas layout: OPENINGS in
src/scene/openings.ts, which must match ATLAS below.

Writes public/textures/openings/atlas.jpg (2048 x 1024) and tools/blender/out/openings_<name>.png.
"""
import math, os, sys

import bpy

ROOT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
OUT_DIR = os.path.join(ROOT, 'tools', 'blender', 'out')
ATLAS = os.path.join(ROOT, 'public', 'textures', 'openings', 'atlas.jpg')

# name: (width m, height m, atlas x, atlas y, atlas w, atlas h) in pixels, y down from the top
ATLAS_CELLS = {
    'louvre': (1.2, 1.3, 0, 0, 512, 512),
    'sliding': (1.2, 1.3, 512, 0, 512, 512),
    'shutter': (1.2, 1.3, 0, 512, 512, 512),
    'campus': (1.2, 1.3, 512, 512, 512, 512),
    'steel': (0.95, 2.15, 1024, 0, 256, 1024),
    'wood': (0.95, 2.15, 1280, 0, 256, 1024),
    'double': (1.9, 2.2, 1536, 0, 512, 1024),
}

# ------------------------------------------------------------------------------------------------- scene and materials
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 24  # denoised; this laptop's CPU is slow at glass
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 4
scene.cycles.transmission_bounces = 3
scene.cycles.glossy_bounces = 2
scene.view_settings.view_transform = 'Standard'
scene.render.film_transparent = False
world = bpy.data.worlds.new('sky')
scene.world = world
if hasattr(world, 'use_nodes'):
    world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (1, 1, 1, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0


def mat(name, rgb, rough=0.6, metal=0.0, transmission=0.0, alpha=1.0, ior=1.45):
    m = bpy.data.materials.new(name)
    if hasattr(m, 'use_nodes'):
        m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*rgb, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    p.inputs['Transmission Weight'].default_value = transmission
    p.inputs['IOR'].default_value = ior
    p.inputs['Alpha'].default_value = alpha
    return m


def srgb(h):
    """Hex sRGB to linear, as Blender colour inputs want."""
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


ALU = mat('aluminium', srgb(0xb8bcc0), rough=0.35, metal=1.0)
ALU_BRONZE = mat('bronze aluminium', srgb(0x5a4632), rough=0.4, metal=0.8)
STEEL_BLACK = mat('black steel', srgb(0x1c1c1e), rough=0.45)
STEEL_WHITE = mat('white steel', srgb(0xe8e6e0), rough=0.45)
FROSTED = mat('frosted glass', srgb(0xd8e2e0), rough=0.35, transmission=0.85)
CLEAR = mat('clear glass', srgb(0xeef4f2), rough=0.03, transmission=1.0)
TINTED = mat('bronze glass', srgb(0x6b5a44), rough=0.03, transmission=0.9)
WALL_IN = mat('room wall', srgb(0xb0a594), rough=0.9)
FLOOR_IN = mat('room floor', srgb(0x6b5f55), rough=0.8)
CURTAIN = mat('curtain', srgb(0xb03a48), rough=0.9)
CURTAIN2 = mat('curtain print', srgb(0xe2b23a), rough=0.9)
SHUTTER = mat('green paint', srgb(0x3e6b4a), rough=0.7)
FRAME_PAINT = mat('frame paint', srgb(0xf0ece0), rough=0.6)
GREY_PAINT = mat('pale steel', srgb(0xcfcfcb), rough=0.5)
MAHOGANY = mat('mahogany', srgb(0x5c2f1c), rough=0.45)
HANDLE = mat('handle', srgb(0xc9a24a), rough=0.3, metal=1.0)
RUBBER = mat('rubber', srgb(0x202020), rough=0.8)
REVEAL = mat('plaster reveal', srgb(0xe8e2d4), rough=0.9)


def box(name, size, loc, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.scale = size
    o.data.materials.append(material)
    return o


def cyl(name, r, depth, loc, material, rot=(0, 0, 0), verts=12):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, location=loc, rotation=rot, vertices=verts)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(material)
    return o


# Coordinates: each opening faces -Y (the camera looks along +Y), its face in the plane y = 0, x across, z up, with
# its lower left corner at (ox, 0, 0). The room behind it is at +y.

def room(ox, w, h, depth=3.0):
    """The wall round the opening (so light reaches the room only through it) and a room behind it."""
    t = 0.2
    box('facade top', (w + 4, t, 2), (ox + w / 2, t / 2, h + 1), REVEAL)
    box('facade bottom', (w + 4, t, 2), (ox + w / 2, t / 2, -1), REVEAL)
    box('facade left', (2, t, h), (ox - 1, t / 2, h / 2), REVEAL)
    box('facade right', (2, t, h), (ox + w + 1, t / 2, h / 2), REVEAL)
    box('room back', (w + 4, 0.1, h + 4), (ox + w / 2, depth, h / 2), WALL_IN)
    box('room floor', (w + 4, depth, 0.1), (ox + w / 2, depth / 2, -1.1), FLOOR_IN)
    box('room ceiling', (w + 4, depth, 0.1), (ox + w / 2, depth / 2, h + 1.6), WALL_IN)
    box('room left', (0.1, depth, h + 4), (ox - 2, depth / 2, h / 2), WALL_IN)
    box('room right', (0.1, depth, h + 4), (ox + w + 2, depth / 2, h / 2), WALL_IN)


def frame(ox, w, h, material, s=0.05, d=0.06, y=0.06):
    box('frame top', (w, d, s), (ox + w / 2, y, h - s / 2), material)
    box('frame bottom', (w, d, s), (ox + w / 2, y, s / 2), material)
    box('frame left', (s, d, h - 2 * s), (ox + s / 2, y, h / 2), material)
    box('frame right', (s, d, h - 2 * s), (ox + w - s / 2, y, h / 2), material)


def burglar_bars(ox, w, h, material, y=-0.04):
    """Steel burglar-proof bars: 12 mm square uprights every ~11 cm, two rails, and a diamond in the middle band."""
    n = round(w / 0.11)
    for i in range(1, n):
        box('bar', (0.012, 0.012, h - 0.05), (ox + i * w / n, y + 0.002, h / 2), material)
    for z in (0.33 * h, 0.67 * h):
        box('rail', (w - 0.05, 0.012, 0.012), (ox + w / 2, y - 0.013, z), material)
    for i in range(1, n, 2):  # diamonds between the rails, the usual decoration
        cx = ox + (i + 0.5) * w / n
        cz = h / 2
        r = 0.045
        for a in (45, -45):
            box('diamond', (r * 1.414, 0.012, 0.012), (cx, y, cz + r / 2), material, rot=(0, math.radians(a), 0))
            box('diamond', (r * 1.414, 0.012, 0.012), (cx, y, cz - r / 2), material, rot=(0, math.radians(-a), 0))
    box('bar frame top', (w, 0.02, 0.025), (ox + w / 2, y, h - 0.0125), material)
    box('bar frame bottom', (w, 0.02, 0.025), (ox + w / 2, y, 0.0125), material)
    box('bar frame left', (0.025, 0.02, h - 0.05), (ox + 0.0125, y, h / 2), material)
    box('bar frame right', (0.025, 0.02, h - 0.05), (ox + w - 0.0125, y, h / 2), material)


def curtain(ox, w, h, open_frac=0.35):
    """Two print curtains half drawn, hanging in folds a little behind the glass."""
    for side in (0, 1):
        cw = w * (1 - open_frac) / 2 + 0.15
        x0 = ox - 0.1 if side == 0 else ox + w + 0.1 - cw
        folds = 9
        for k in range(folds):
            fx = x0 + (k + 0.5) * cw / folds
            m = CURTAIN if (k + side) % 3 else CURTAIN2
            cyl('fold', cw / folds * 0.62, h + 0.4, (fx, 0.32 + 0.03 * (k % 2), h / 2 + 0.1), m, verts=10)


def louvre_blades(ox, w, h, material, n=9, tilt=18, clip=ALU):
    """Naco louvres: n glass blades overlapping a little, tilted open at the bottom, held at each end by clips."""
    pitch = (h - 0.1) / n
    for i in range(n):
        z = 0.05 + (i + 0.5) * pitch
        box('blade', (w - 0.1, 0.004, pitch * 1.12), (ox + w / 2, 0.07, z), material, rot=(math.radians(tilt), 0, 0))
        for x in (ox + 0.06, ox + w - 0.06):
            box('clip', (0.03, 0.03, pitch * 1.0), (x, 0.07, z), clip, rot=(math.radians(tilt), 0, 0))
    box('mullion', (0.03, 0.05, h - 0.12), (ox + 0.055, 0.1, h / 2), clip)
    box('mullion', (0.03, 0.05, h - 0.12), (ox + w - 0.055, 0.1, h / 2), clip)


# ------------------------------------------------------------------------------------------------------- the openings
X = {name: k * 20.0 for k, name in enumerate(ATLAS_CELLS)}


def build_louvre(ox, w, h):
    room(ox, w, h)
    curtain(ox, w, h)
    frame(ox, w, h, ALU)
    box('middle mullion', (0.04, 0.05, h - 0.1), (ox + w / 2, 0.07, h / 2), ALU)
    louvre_blades(ox, w / 2, h, FROSTED)
    louvre_blades(ox + w / 2, w / 2, h, FROSTED)
    burglar_bars(ox, w, h, STEEL_BLACK)


def build_sliding(ox, w, h):
    room(ox, w, h)
    curtain(ox, w, h, open_frac=0.55)
    frame(ox, w, h, ALU_BRONZE, s=0.06)
    for i, y in enumerate((0.05, 0.09)):
        px = ox + (w * 0.26 if i == 0 else w * 0.74)
        box('sash', (w / 2 + 0.02, 0.03, h - 0.1), (px, y, h / 2), ALU_BRONZE)
        box('pane', (w / 2 - 0.08, 0.006, h - 0.22), (px, y - 0.016, h / 2), TINTED)
    box('handle', (0.015, 0.03, 0.12), (ox + w * 0.47, 0.02, h / 2), STEEL_BLACK)
    burglar_bars(ox, w, h, STEEL_BLACK)


def build_shutter(ox, w, h):
    room(ox, w, h)
    frame(ox, w, h, SHUTTER, s=0.06)
    for leaf in range(2):
        lx = ox + 0.06 + leaf * (w - 0.12) / 2
        lw = (w - 0.12) / 2
        box('stile', (0.05, 0.04, h - 0.12), (lx + 0.025, 0.03, h / 2), SHUTTER)
        box('stile', (0.05, 0.04, h - 0.12), (lx + lw - 0.025, 0.03, h / 2), SHUTTER)
        box('rail', (lw - 0.1, 0.04, 0.06), (lx + lw / 2, 0.03, 0.09), SHUTTER)
        box('rail', (lw - 0.1, 0.04, 0.06), (lx + lw / 2, 0.03, h - 0.09), SHUTTER)
        box('rail', (lw - 0.1, 0.04, 0.05), (lx + lw / 2, 0.03, h / 2), SHUTTER)
        n = 16
        for i in range(n):
            z = 0.13 + (i + 0.5) * (h - 0.26) / n
            box('slat', (lw - 0.104, 0.008, 0.075), (lx + lw / 2, 0.03, z), SHUTTER, rot=(math.radians(-40), 0, 0))
    box('latch', (0.02, 0.03, 0.1), (ox + w / 2, 0.0, h / 2), HANDLE)


def build_campus(ox, w, h):
    room(ox, w, h)
    frame(ox, w, h, FRAME_PAINT, s=0.06)
    box('middle mullion', (0.05, 0.05, h - 0.12), (ox + w / 2, 0.07, h / 2), FRAME_PAINT)
    louvre_blades(ox, w / 2, h, CLEAR, n=8, tilt=12, clip=ALU)
    louvre_blades(ox + w / 2, w / 2, h, CLEAR, n=8, tilt=12, clip=ALU)
    burglar_bars(ox, w, h, STEEL_WHITE)


def build_steel(ox, w, h):
    room(ox, w, h)
    box('door frame', (w - 0.12, 0.08, 0.06), (ox + w / 2, 0.04, h - 0.03), GREY_PAINT)
    box('door frame', (0.06, 0.08, h), (ox + 0.03, 0.04, h / 2), GREY_PAINT)
    box('door frame', (0.06, 0.08, h), (ox + w - 0.03, 0.04, h / 2), GREY_PAINT)
    lw, lh = w - 0.12, h - 0.08
    box('leaf', (lw, 0.045, lh), (ox + w / 2, 0.03, lh / 2 + 0.01), GREY_PAINT)
    # grille window in the top third with bars, then pressed panels below
    gw, gh, gz = lw - 0.2, 0.55, lh - 0.42
    box('grille hole', (gw, 0.05, gh), (ox + w / 2, 0.025, gz), STEEL_BLACK)
    for i in range(1, 7):
        box('grille bar', (0.014, 0.012, gh), (ox + w / 2 - gw / 2 + i * gw / 7, -0.006, gz), GREY_PAINT)
    box('grille rail', (gw, 0.012, 0.014), (ox + w / 2, -0.02, gz), GREY_PAINT)
    for z, ph in ((0.95, 0.55), (0.3, 0.45)):
        for side in (-1, 1):
            px = ox + w / 2 + side * lw / 4.4
            box('panel', (lw / 2.6, 0.015, ph), (px, 0.0, z), GREY_PAINT)
            box('panel inner', (lw / 2.6 - 0.06, 0.012, ph - 0.06), (px, -0.008, z), GREY_PAINT)
    box('handle plate', (0.05, 0.01, 0.22), (ox + w - 0.16, 0.0, 1.05), GREY_PAINT)
    box('handle', (0.12, 0.03, 0.02), (ox + w - 0.2, -0.03, 1.08), HANDLE)
    cyl('lock', 0.02, 0.02, (ox + w - 0.16, -0.01, 0.98), HANDLE, rot=(math.pi / 2, 0, 0))


def build_wood(ox, w, h):
    room(ox, w, h)
    box('door frame', (w - 0.14, 0.08, 0.07), (ox + w / 2, 0.04, h - 0.035), FRAME_PAINT)
    box('door frame', (0.07, 0.08, h), (ox + 0.035, 0.04, h / 2), FRAME_PAINT)
    box('door frame', (0.07, 0.08, h), (ox + w - 0.035, 0.04, h / 2), FRAME_PAINT)
    lw, lh = w - 0.14, h - 0.08
    box('leaf', (lw, 0.045, lh), (ox + w / 2, 0.035, lh / 2 + 0.01), MAHOGANY)
    rows = ((lh - 0.35, 0.5), (lh - 0.95, 0.5), (0.45, 0.6))
    for z, ph in rows:
        for side in (-1, 1):
            px = ox + w / 2 + side * lw / 4.3
            box('panel', (lw / 2.7, 0.01, ph), (px, 0.008, z), MAHOGANY)
            box('raised', (lw / 2.7 - 0.07, 0.02, ph - 0.07), (px, 0.0, z), MAHOGANY)
    box('handle', (0.03, 0.05, 0.16), (ox + w - 0.17, -0.02, 1.0), HANDLE)
    cyl('keyhole', 0.012, 0.02, (ox + w - 0.17, 0.0, 0.88), STEEL_BLACK, rot=(math.pi / 2, 0, 0))


def build_double(ox, w, h):
    room(ox, w, h)
    box('frame', (w - 0.12, 0.08, 0.08), (ox + w / 2, 0.04, h - 0.04), ALU)
    box('frame', (0.06, 0.08, h), (ox + 0.03, 0.04, h / 2), ALU)
    box('frame', (0.06, 0.08, h), (ox + w - 0.03, 0.04, h / 2), ALU)
    box('frame', (0.05, 0.08, h - 0.08), (ox + w / 2, 0.04, (h - 0.08) / 2), ALU)
    for side in (0, 1):
        lx = ox + 0.06 + side * (w / 2 - 0.035)
        lw = w / 2 - 0.085
        box('stile', (0.06, 0.05, h - 0.1), (lx + 0.03, 0.03, h / 2), ALU)
        box('stile', (0.06, 0.05, h - 0.1), (lx + lw - 0.03, 0.03, h / 2), ALU)
        box('kick rail', (lw - 0.12, 0.05, 0.22), (lx + lw / 2, 0.03, 0.15), ALU)
        box('mid rail', (lw - 0.12, 0.05, 0.08), (lx + lw / 2, 0.03, 1.0), ALU)
        box('top rail', (lw - 0.12, 0.05, 0.08), (lx + lw / 2, 0.03, h - 0.12), ALU)
        box('glass', (lw - 0.12, 0.008, h - 0.5), (lx + lw / 2, 0.045, h / 2 + 0.05), TINTED)
        bx = lx + (lw - 0.12 if side == 0 else 0.12)
        box('push bar', (0.025, 0.04, 0.7), (bx, -0.03, 1.1), STEEL_BLACK)


for name, (w, h, *_rest) in ATLAS_CELLS.items():
    globals()[f'build_{name}'](X[name], w, h)

# ------------------------------------------------------------------------------------------------------------ render
cam_data = bpy.data.cameras.new('cam')
cam_data.type = 'ORTHO'
cam = bpy.data.objects.new('cam', cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
cam.rotation_euler = (math.pi / 2, 0, 0)  # looking along +y
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(os.path.dirname(ATLAS), exist_ok=True)
for name, (w, h, ax, ay, aw, ah) in ATLAS_CELLS.items():
    # Render at the opening's own proportions; the atlas cell stretches it, and the game's quad of the same
    # proportions un-stretches it.
    if w / h >= aw / ah:
        rx, ry = aw, round(aw * h / w)
    else:
        rx, ry = round(ah * w / h), ah
    scene.render.resolution_x, scene.render.resolution_y = rx, ry
    cam_data.ortho_scale = max(w, h)
    cam.location = (X[name] + w / 2, -5, h / 2)
    scene.render.filepath = os.path.join(OUT_DIR, f'openings_{name}.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', name, rx, ry)

# Composite into the atlas with Blender's own image API (no PIL inside Blender).
atlas_w, atlas_h = 2048, 1024
pix = [0.0] * (atlas_w * atlas_h * 4)
for name, (w, h, ax, ay, aw, ah) in ATLAS_CELLS.items():
    img = bpy.data.images.load(os.path.join(OUT_DIR, f'openings_{name}.png'))
    img.scale(aw, ah)
    src = list(img.pixels)
    for y in range(ah):
        # Blender images are bottom-up; atlas y is from the top.
        ty = atlas_h - 1 - (ay + (ah - 1 - y))
        row = src[y * aw * 4:(y + 1) * aw * 4]
        start = (ty * atlas_w + ax) * 4
        pix[start:start + aw * 4] = row
atlas = bpy.data.images.new('openings', atlas_w, atlas_h)
atlas.pixels = pix
atlas.filepath_raw = ATLAS
atlas.file_format = 'JPEG'
atlas.save(filepath=ATLAS, quality=90)
print('wrote', ATLAS)
