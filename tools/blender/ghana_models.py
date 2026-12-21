"""
Things in Ho that no CC0 library has, modelled at real size in Blender (run by build_props.py, not on its own).
Each builder makes one object at the origin (z up, base on z = 0, front towards -y) with plain-coloured
materials; build_props.py gives every colour a swatch in the props atlas.

  coal_pot   the charcoal stove every food seller cooks on: a bowl on a waisted stand with an air door, three
             lugs on the rim to hold the pot, charcoal in the bowl. 30 cm across, 30 cm high. [guess] sizes from
             the common cast-aluminium kind
  polytank   a black 1,000-litre plastic water tank: 1.08 m across, 1.25 m high, ribbed sides, domed top, a
             screw lid and an outlet near the foot
  tomato     a 6 cm tomato, lobed, with its green star of sepals
  pepper     a scotch bonnet ("kpakpo shito" sellers sell them by the heap), 4 cm, squat and lobed; yellow-orange
             (the game tints some red)
  garden_egg the Ghanaian garden egg: a small cream-and-green egg-shaped aubergine, 6 cm, with a green cap
  yam        a puna yam tuber, 42 cm long, rough brown, thicker at one end
  chest_freezer  the white chest freezer at the back of every drinking spot: 1.0 x 0.65 x 0.9 m, a lid with its grey
             seal and handle, a red band, the motor's grille and a lamp, on feet. [guess] sizes from the common 250 l kind
  speaker    a floor loudspeaker as spots play highlife through: 40 x 40 x 100 cm, two cones, a horn, corner caps
  bed        a double bed, 1.5 x 2.05 m: wooden headboard and foot, mattress, a cloth folded over the end, two pillows
  wardrobe   a three-door wardrobe, 1.3 x 0.6 x 2.0 m, with a mirror on the middle door, handles, plinth and cornice
  monitor    a 22 inch office screen on its stand
"""
import math, random

import bpy


def srgb(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def material(name, hexcolor):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = (*srgb(hexcolor), 1)
    m['hex'] = hexcolor  # build_props.py paints this colour into the palette
    return m


def revolve(name, profile, segments, mat, wobble=None):
    """A solid of revolution about z from a list of (radius, z) points, bottom to top, closed at both ends.
    `wobble(angle, z)` multiplies the radius (lobes, ribs)."""
    verts, faces = [], []
    for r, z in profile:
        for s in range(segments):
            a = s / segments * math.tau
            k = wobble(a, z) if wobble else 1.0
            verts.append((r * k * math.cos(a), r * k * math.sin(a), z))
    rings = len(profile)
    for i in range(rings - 1):
        for s in range(segments):
            a, b = i * segments + s, i * segments + (s + 1) % segments
            faces.append((a, b, b + segments, a + segments))
    bottom = len(verts)
    verts.append((0, 0, profile[0][1]))
    top = len(verts)
    verts.append((0, 0, profile[-1][1]))
    for s in range(segments):
        faces.append((bottom, (s + 1) % segments, s))
        last = (rings - 1) * segments
        faces.append((top, last + s, last + (s + 1) % segments))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def join(name, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    return ob


def box(name, size, loc, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    o.data.materials.append(mat)
    return o


def coal_pot():
    metal = material('coal pot metal', 0x4a4a46)
    soot = material('soot', 0x1c1a18)
    coal = material('charcoal', 0x2a2622)
    # stand: waisted, flaring to a foot
    stand = revolve('stand', [(0.13, 0.0), (0.12, 0.03), (0.085, 0.1), (0.08, 0.15), (0.1, 0.19)], 16, metal)
    # bowl on top: outside wall up and out, rim, then the inside down to the grate
    bowl = revolve('bowl', [(0.1, 0.19), (0.145, 0.27), (0.15, 0.285), (0.135, 0.285), (0.1, 0.215)], 16, metal)
    inside = revolve('coals', [(0.12, 0.25), (0.06, 0.262), (0.0, 0.268)], 12, coal,
                     wobble=lambda a, z: 1 + 0.08 * math.sin(a * 5))
    door = box('air door', (0.09, 0.012, 0.07), (0, -0.085, 0.09), soot)
    lugs = []
    for k in range(3):
        a = k / 3 * math.tau + math.pi / 2
        lugs.append(box(f'lug {k}', (0.03, 0.03, 0.035), (0.14 * math.cos(a), 0.14 * math.sin(a), 0.3), metal))
    return join('coal_pot', [stand, bowl, inside, door, *lugs])


def polytank():
    black = material('tank plastic', 0x1c1c1c)
    # profile: foot, ribbed wall, shoulder, dome, lid seat
    prof = [(0.5, 0.0), (0.54, 0.04)]
    for i in range(7):  # ribs: a groove every ~14 cm
        z = 0.1 + i * 0.14
        prof += [(0.54, z), (0.52, z + 0.03), (0.54, z + 0.06)]
    prof += [(0.54, 1.0), (0.5, 1.12), (0.38, 1.2), (0.22, 1.24), (0.2, 1.24)]
    tank = revolve('tank', prof, 20, black)
    lid = revolve('lid', [(0.2, 1.24), (0.2, 1.29), (0.17, 1.3), (0.0, 1.3)], 16, black,
                  wobble=lambda a, z: 1 + 0.03 * (math.sin(a * 16) > 0) * (z > 1.25))
    outlet = box('outlet', (0.06, 0.08, 0.06), (0, -0.56, 0.08), black)
    return join('polytank', [tank, lid, outlet])


def sepals(name, r, z, mat, points=5, length=None):
    """A green star of `points` pointed sepals lying on the top at height z."""
    length = length or r * 0.9
    verts, faces = [(0, 0, z + 0.003)], []
    for k in range(points):
        a = k / points * math.tau
        w = math.pi / points * 0.45
        verts += [(length * 0.3 * math.cos(a - w), length * 0.3 * math.sin(a - w), z),
                  (length * math.cos(a), length * math.sin(a), z - 0.004),
                  (length * 0.3 * math.cos(a + w), length * 0.3 * math.sin(a + w), z)]
        b = 1 + k * 3
        faces.append((0, b, b + 1, b + 2))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def tomato():
    red = material('tomato red', 0xc42a1c)
    green = material('calyx green', 0x3f6b23)
    r, h = 0.033, 0.05
    prof = [(math.sin(t * math.pi) * r + 0.002, h * (1 - math.cos(t * math.pi)) / 2) for t in [i / 8 for i in range(9)]]
    prof[0] = (0.004, 0.0)
    prof[-1] = (0.006, h)
    body = revolve('tomato', prof, 12, red, wobble=lambda a, z: 1 + 0.05 * math.cos(a * 5))
    cap = sepals('sepals', r, h + 0.001, green)
    stalk = box('stalk', (0.004, 0.004, 0.008), (0, 0, h + 0.005), green)
    return join('tomato', [body, cap, stalk])


def pepper():
    yellow = material('scotch bonnet', 0xf0a92a)
    green = material('pepper stem', 0x4d7a2a)
    prof = [(0.004, 0.0), (0.016, 0.004), (0.022, 0.012), (0.024, 0.022), (0.021, 0.03), (0.012, 0.035), (0.004, 0.036)]
    body = revolve('pepper', prof, 10, yellow, wobble=lambda a, z: 1 + 0.12 * math.cos(a * 4) * (z < 0.02))
    stem = box('stem', (0.005, 0.005, 0.012), (0, 0, 0.041), green)
    return join('pepper', [body, stem])


def garden_egg():
    cream = material('garden egg', 0xe4e6b4)
    green = material('garden egg cap', 0x56802e)
    prof = [(0.004, 0.0)] + [(0.028 * math.sin(t * math.pi) ** 0.8 * (1 - 0.15 * t), 0.062 * (1 - math.cos(t * math.pi)) / 2)
                             for t in [i / 8 for i in range(1, 8)]] + [(0.006, 0.062)]
    body = revolve('egg', prof, 10, cream)
    cap = sepals('cap', 0.024, 0.056, green, points=5, length=0.022)
    return join('garden_egg', [body, cap])


def yam():
    brown = material('yam skin', 0x6b4a2e)
    rand = random.Random(7)
    prof = []
    n = 10
    for i in range(n + 1):
        t = i / n
        r = 0.045 * (0.55 + 0.6 * math.sin(math.pi * (0.15 + 0.8 * t)) ** 0.7) * (1 + 0.25 * t)
        prof.append((r * (1 + rand.uniform(-0.08, 0.08)), 0.42 * t))
    prof[0] = (0.01, 0.0)
    prof[-1] = (0.02, 0.42)
    ob = revolve('yam', prof, 9, brown, wobble=lambda a, z: 1 + 0.07 * math.sin(a * 3 + z * 20))
    # lie it down along x, resting on the ground
    ob.rotation_euler = (0, math.pi / 2, 0)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.transform_apply(rotation=True)
    return ob


def rounded(name, size, loc, mat, r=0.02, seg=2):
    o = box(name, size, loc, mat)
    m = o.modifiers.new('bevel', 'BEVEL')
    m.width, m.segments, m.limit_method = r, seg, 'NONE'
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.modifier_apply(modifier=m.name)
    for p in o.data.polygons:
        p.use_smooth = len(p.vertices) < 4 or min((o.data.vertices[a].co - o.data.vertices[b].co).length for a, b in p.edge_keys) < r * 1.5
    return o


def disc(name, r, depth, loc, mat, segments=20, inner=None):
    """A round piece facing the front (-y), `loc` the middle of its back."""
    o = revolve(name, inner or [(r, 0.0), (r, depth), (r * 0.94, depth)], segments, mat)
    o.rotation_euler = (math.pi / 2, 0, 0)
    o.location = loc
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True)
    return o


def chest_freezer():
    white, grey, red = material('freezer white', 0xe9ebea), material('freezer seal', 0x6f7478), material('freezer red', 0xb3261e)
    dark, steel = material('freezer grille', 0x2c2f31), material('freezer handle', 0xb9bdc0)
    green = material('freezer lamp', 0x3fae4a)
    parts = [rounded('tub', (1.0, 0.63, 0.76), (0, 0.01, 0.43), white, 0.025),
             box('seal', (0.975, 0.6, 0.02), (0, 0.01, 0.818), grey),
             rounded('lid', (1.0, 0.65, 0.075), (0, 0, 0.8625), white, 0.028),
             box('band', (0.985, 0.004, 0.09), (0, -0.3065, 0.66), red),
             box('grille', (0.22, 0.004, 0.15), (0.33, -0.3065, 0.17), dark),
             rounded('handle', (0.24, 0.035, 0.03), (0, -0.33, 0.85), steel, 0.008, 1),
             box('lamp', (0.03, 0.005, 0.012), (0.33, -0.3065, 0.275), green)]
    parts += [box(f'slat {k}', (0.2, 0.008, 0.008), (0.33, -0.3095, 0.115 + k * 0.027), grey) for k in range(5)]
    parts += [box(f'foot {x} {y}', (0.05, 0.05, 0.06), (x, y, 0.03), dark) for x in (-0.44, 0.44) for y in (-0.24, 0.26)]
    return join('chest_freezer', parts)


def speaker():
    case, ring = material('speaker case', 0x1d1c1b), material('speaker ring', 0x8d9092)
    cone, cap, steel = material('speaker cone', 0x2f2d2b), material('speaker cap', 0x55524e), material('speaker corner', 0x9a9c9d)
    parts = [rounded('case', (0.4, 0.38, 1.0), (0, 0.01, 0.5), case, 0.012, 1)]
    for z, r in ((0.27, 0.165), (0.63, 0.145)):
        parts.append(disc('ring', r, 0.012, (0, -0.18, z), ring, 20, [(r, 0.0), (r, 0.012), (r * 0.9, 0.012), (r * 0.9, 0.002)]))
        parts.append(disc('cone', r * 0.9, 0.0, (0, -0.1795, z), cone, 20, [(r * 0.9, 0.009), (r * 0.5, 0.001)]))
        parts.append(disc('cap', r * 0.33, 0.0, (0, -0.1795, z), cap, 12, [(r * 0.33, 0.001), (r * 0.25, 0.012), (r * 0.1, 0.017)]))
    parts.append(box('horn', (0.26, 0.012, 0.1), (0, -0.184, 0.87), cone))
    parts.append(box('horn mouth', (0.16, 0.008, 0.045), (0, -0.192, 0.87), ring))
    parts += [box(f'corner {x} {z}', (0.05, 0.05, 0.05), (x, -0.158, z), steel) for x in (-0.178, 0.178) for z in (0.022, 0.978)]
    parts += [box(f'grip {x}', (0.008, 0.13, 0.04), (x, 0.01, 0.72), steel) for x in (-0.2, 0.2)]
    return join('speaker', parts)


def bed():
    wood, dark = material('bed wood', 0x6f4526), material('bed wood dark', 0x54331b)
    sheet, cloth, stripe = material('bed sheet', 0xe6e0d2), material('bed cloth', 0x2f5d8a), material('bed stripe', 0xd9a441)
    pillow = material('pillow', 0xf1ede4)
    # head at the back (+y), foot at the front (-y)
    parts = [rounded('headboard', (1.5, 0.06, 0.82), (0, 0.995, 0.59), wood, 0.02, 2),
             box('head rail', (1.5, 0.075, 0.05), (0, 0.985, 0.985), dark),
             rounded('footboard', (1.5, 0.05, 0.42), (0, -1.0, 0.25), wood, 0.015, 1)]
    parts += [box(f'panel {k}', (0.44, 0.012, 0.34), (-0.48 + 0.48 * k, 0.962, 0.74), dark) for k in range(3)]
    parts += [box(f'side {x}', (0.035, 1.95, 0.16), (x, 0, 0.27), wood) for x in (-0.725, 0.725)]
    parts += [box(f'post {x} {y}', (0.07, 0.07, h), (x, y, h / 2), dark) for x in (-0.715, 0.715) for y, h in ((0.985, 1.0), (-0.99, 0.5))]
    parts += [rounded('mattress', (1.4, 1.9, 0.2), (0, 0.0, 0.4), sheet, 0.05, 3),
              rounded('cloth', (1.43, 1.0, 0.2), (0, -0.46, 0.408), cloth, 0.05, 3)]
    parts += [box(f'stripe {k}', (1.3, 0.05, 0.004), (0, -0.2 - k * 0.25, 0.509), stripe) for k in range(3)]
    for x in (-0.35, 0.35):
        p = rounded('pillow', (0.6, 0.38, 0.13), (x, 0.72, 0.555), pillow, 0.06, 3)
        parts.append(p)
    return join('bed', parts)


def wardrobe():
    wood, panel, dark = material('wardrobe wood', 0x7b4d2a), material('wardrobe panel', 0x8c5a33), material('wardrobe dark', 0x4a2c17)
    glass, brass = material('wardrobe mirror', 0x9fb2bb), material('wardrobe brass', 0xc09a48)
    parts = [box('carcase', (1.26, 0.55, 1.86), (0, 0.01, 1.0), wood), box('plinth', (1.22, 0.53, 0.08), (0, 0.01, 0.04), dark),
             rounded('cornice', (1.3, 0.6, 0.07), (0, 0, 1.965), dark, 0.015, 1)]
    for k in range(3):
        x = (k - 1) * 0.415
        parts.append(rounded(f'door {k}', (0.4, 0.022, 1.78), (x, -0.275, 1.0), wood, 0.006, 1))
        if k == 1:
            parts.append(box('mirror', (0.3, 0.006, 1.4), (x, -0.288, 1.05), glass))
        else:
            parts += [box(f'panel {k} {z}', (0.28, 0.01, h), (x, -0.288, z), panel) for z, h in ((0.55, 0.72), (1.4, 0.8))]
        parts.append(box(f'handle {k}', (0.014, 0.025, 0.12), (x + (0.165 if k < 1 else -0.165), -0.298, 1.0), brass))
    return join('wardrobe', parts)


def monitor():
    case, glass, stand = material('monitor case', 0x1b1c1e), material('monitor screen', 0x23303f), material('monitor stand', 0x2b2d30)
    parts = [rounded('case', (0.5, 0.035, 0.31), (0, 0, 0.265), case, 0.006, 1), box('screen', (0.475, 0.003, 0.268), (0, -0.0185, 0.272), glass),
             box('neck', (0.05, 0.03, 0.14), (0, 0.025, 0.08), stand), rounded('foot', (0.24, 0.18, 0.015), (0, 0, 0.0075), stand, 0.005, 1)]
    return join('monitor', parts)


MADE = [
    ('coal_pot', coal_pot),
    ('polytank', polytank),
    ('tomato', tomato),
    ('pepper', pepper),
    ('garden_egg', garden_egg),
    ('yam', yam),
    ('chest_freezer', chest_freezer),
    ('speaker', speaker),
    ('bed', bed),
    ('wardrobe', wardrobe),
    ('monitor', monitor),
]
