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


MADE = [
    ('coal_pot', coal_pot),
    ('polytank', polytank),
    ('tomato', tomato),
    ('pepper', pepper),
    ('garden_egg', garden_egg),
    ('yam', yam),
]
