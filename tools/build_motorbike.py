"""HoLife's rideable commuter motorbike, built from scratch in Blender and exported to
public/models/motorbike.glb. Run with the installed Blender 5.1:

    blender -b --factory-startup -P tools/build_motorbike.py

The bike is a local prototype, not a download. Everything is [guess] unless noted: a small 100-150 cc
commuter, 1.90 x 0.75 x 1.15 m, 1.25 m wheelbase, 0.30 m tyres, made from simple real-size pieces.
Axes while building: +Y front, +X right, +Z up, origin on the ground under the middle. At export the
whole scene is turned 180 degrees about Z so the glTF front is +Z and the rider's right is -X, as in
the cars and keke. One vertex-coloured material carries every finish; no image is used.

Node names read by the game: body, steer, wheel_front, wheel_rear, seat_rider, grip_left, grip_right,
lamp_head, lamp_tail. The steer and wheels are pivoted at their hubs/steering head so they can move.
"""
import bpy
import math
import os
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'models', 'motorbike.glb')

LENGTH, WIDTH, HEIGHT = 1.90, 0.75, 1.15
WHEELBASE = 1.25
TYRE_R = 0.30
FRONT_Y, REAR_Y = 0.63, -0.62
HUB_Z = TYRE_R
STEER_HEAD = Vector((0.0, 0.45, 0.82))

BLUE = 0x2f6fbd
DARK = 0x17191c
BLACK = 0x0b0b0c
CHROME = 0xc9ccd0
SILVER = 0xa9adb2
SEAT = 0x121417
ENGINE = 0x3a3d40
HEAD = 0xf2f5f7
TAIL = 0xb23b32
AMBER = 0xd9a52a

bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)


def srgb(c):
    """Hex sRGB to the linear values glTF vertex colours expect."""
    v = ((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255)
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)


MAT = bpy.data.materials.new('bike')
MAT.use_nodes = True
MAT.diffuse_color = (1, 1, 1, 1)
bsdf = MAT.node_tree.nodes.get('Principled BSDF')
bsdf.inputs['Base Color'].default_value = (1, 1, 1, 1)
bsdf.inputs['Roughness'].default_value = 0.48
bsdf.inputs['Metallic'].default_value = 0.12
attribute = MAT.node_tree.nodes.new('ShaderNodeAttribute')
attribute.attribute_name = 'Col'
MAT.node_tree.links.new(attribute.outputs['Color'], bsdf.inputs['Base Color'])


def active(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def bake(o):
    active(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def colour(o, rgb):
    r, g, b = srgb(rgb)
    attr = o.data.color_attributes.get('Col') or o.data.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='CORNER')
    for corner in attr.data:
        corner.color = (r, g, b, 1)
    o.data.color_attributes.active_color = attr
    o.data.materials.append(MAT)
    return o


def box(name, size, centre, rgb, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=centre)
    o = bpy.context.object
    o.name = name
    o.scale = size
    o.rotation_euler = rot
    return colour(bake(o), rgb)


def sphere(name, size, centre, rgb):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=1, location=centre)
    o = bpy.context.object
    o.name = name
    o.scale = tuple(s / 2 for s in size)
    return colour(bake(o), rgb)


def cylinder(name, radius, length, centre, rgb, axis='Z', vertices=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=1, depth=1, location=centre)
    o = bpy.context.object
    o.name = name
    o.scale = (radius, radius, length)
    if axis == 'Y':
        o.rotation_euler = (math.pi / 2, 0, 0)
    elif axis == 'X':
        o.rotation_euler = (0, math.pi / 2, 0)
    if axis == 'Y' or axis == 'X':
        # scale is local; apply it before the rotation so the cylinder keeps its length
        active(o)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        o.rotation_euler = (math.pi / 2, 0, 0) if axis == 'Y' else (0, math.pi / 2, 0)
    return colour(bake(o), rgb)


def rod(name, a, b, radius, rgb, vertices=10):
    """A cylinder from a to b, used for forks, frame tubes and mirror stems."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=1, depth=1, location=(a + b) / 2)
    o = bpy.context.object
    o.name = name
    o.scale = (radius, radius, d.length)
    o.rotation_euler = Vector((0, 0, 1)).rotation_difference(d).to_euler()
    return colour(bake(o), rgb)


def torus(name, major, minor, centre, rgb, axis='X', segments=24):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor,
                                     major_segments=segments, minor_segments=6, location=centre)
    o = bpy.context.object
    o.name = name
    if axis == 'X':
        o.rotation_euler = (0, math.pi / 2, 0)
    return colour(bake(o), rgb)


def join(parts, name, pivot=None):
    active(parts[0])
    for p in parts[1:]:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = parts[0]
    o.name = name
    o.data.materials.clear()
    o.data.materials.append(MAT)
    if pivot is not None:
        o.data.transform(Matrix.Translation(-Vector(pivot)))
        o.location = Vector(pivot)
    return o


def empty(name, gx, gy, gz):
    o = bpy.data.objects.new(name, None)
    o.empty_display_type = 'SPHERE'
    o.empty_display_size = 0.06
    o.location = (gx, gy, gz)
    bpy.context.collection.objects.link(o)
    return o


def wheel(name, hy):
    """Tyre, rim, hub and ten spokes, all about the hub at (0, hy, HUB_Z)."""
    parts = [torus(f'{name}_tyre', TYRE_R - 0.04, 0.04, (0, hy, HUB_Z), BLACK),
             cylinder(f'{name}_rim', 0.22, 0.055, (0, hy, HUB_Z), SILVER, 'X', 20),
             cylinder(f'{name}_hub', 0.055, 0.11, (0, hy, HUB_Z), CHROME, 'X', 12)]
    for i in range(10):
        t = 2 * math.pi * i / 10
        parts.append(box(f'{name}_spoke_{i}', (0.014, 0.018, 0.23),
                         (0, hy + 0.12 * math.sin(t), HUB_Z + 0.12 * math.cos(t)),
                         SILVER, (t, 0, 0)))
    return join(parts, name, (0, hy, HUB_Z))


def mudguard(name, hy, r, colour_rgb):
    """Seven short plates following the top of a wheel, instead of a heavy torus."""
    parts = []
    for i in range(7):
        t = math.radians(-60 + i * 20)
        parts.append(box(f'{name}_{i}', (0.11, 0.022, 0.10),
                         (0, hy + r * math.sin(t), HUB_Z + r * math.cos(t)),
                         colour_rgb, (t, 0, 0)))
    return parts


# --- body -------------------------------------------------------------------------------------------------------
body = [
    sphere('tank', (0.44, 0.50, 0.28), (0, 0.20, 0.79), BLUE),
    cylinder('fuel_cap', 0.045, 0.02, (0, 0.20, 0.935), CHROME, 'Z', 12),
    box('seat', (0.36, 0.66, 0.10), (0, -0.28, 0.79), SEAT),
    box('pillow', (0.30, 0.24, 0.08), (0, -0.64, 0.78), SEAT),
    box('engine', (0.30, 0.34, 0.26), (0, -0.02, 0.42), ENGINE),
]
for i in range(4):
    body.append(box(f'fin_{i}', (0.32, 0.02, 0.018), (0, -0.12 + i * 0.07, 0.56), SILVER))
body += [
    rod('frame_l', (0.14, -0.56, 0.52), (0.14, 0.36, 0.54), 0.016, DARK),
    rod('frame_r', (-0.14, -0.56, 0.52), (-0.14, 0.36, 0.54), 0.016, DARK),
    box('panel_l', (0.022, 0.32, 0.20), (0.20, -0.10, 0.60), BLUE),
    box('panel_r', (0.022, 0.32, 0.20), (-0.20, -0.10, 0.60), BLUE),
    cylinder('exhaust', 0.042, 0.62, (0.25, -0.60, 0.30), CHROME, 'Y', 12),
    cylinder('muffler', 0.068, 0.26, (0.25, -0.80, 0.30), DARK, 'Y', 12),
    cylinder('peg_l', 0.018, 0.12, (0.25, -0.20, 0.31), CHROME, 'X', 10),
    cylinder('peg_r', 0.018, 0.12, (-0.25, -0.20, 0.31), CHROME, 'X', 10),
]
body += mudguard('front_guard', FRONT_Y, 0.345, BLUE)
body += mudguard('rear_guard', REAR_Y, 0.335, BLUE)
body += [
    cylinder('lamp_ring', 0.15, 0.035, (0, 0.88, 0.82), CHROME, 'Y', 20),
    cylinder('lamp_head', 0.125, 0.06, (0, 0.92, 0.82), HEAD, 'Y', 20),
    box('lamp_tail', (0.16, 0.04, 0.09), (0, -0.90, 0.76), TAIL),
    box('plate_front', (0.15, 0.02, 0.13), (0, 0.95, 0.58), HEAD),
]
for x in (-0.22, 0.22):
    for y in (0.70, -0.78):
        body.append(box(f'indicator_{x}_{y}', (0.055, 0.025, 0.05), (x, y, 0.72), AMBER))
body += [
    rod('carrier_l', (0.16, -0.40, 0.84), (0.16, -0.88, 0.88), 0.011, CHROME),
    rod('carrier_r', (-0.16, -0.40, 0.84), (-0.16, -0.88, 0.88), 0.011, CHROME),
    rod('carrier_back', (-0.16, -0.88, 0.88), (0.16, -0.88, 0.88), 0.011, CHROME),
]
body_node = join(body, 'body')

# --- steering head: bars, forks, levers and mirrors turn together -------------------------------------------------
steer = [
    cylinder('stem', 0.032, 0.20, (0, 0.45, 0.86), DARK, 'Z', 12),
    box('upper_clamp', (0.17, 0.10, 0.04), (0, 0.49, 0.94), SILVER),
    cylinder('bars', 0.018, 0.70, (0, 0.54, 0.98), CHROME, 'X', 12),
]
for side in (-1, 1):
    x = side * 0.33
    steer += [
        cylinder(f'grip_{side}', 0.028, 0.10, (x, 0.54, 0.98), BLACK, 'X', 12),
        rod(f'lever_{side}', (x, 0.53, 0.96), (x - side * 0.09, 0.50, 0.97), 0.010, SILVER),
        rod(f'mirror_stem_{side}', (side * 0.29, 0.54, 0.99), (x, 0.57, 1.08), 0.010, CHROME),
        sphere(f'mirror_{side}', (0.10, 0.04, 0.06), (x, 0.57, 1.10), SILVER),
        rod(f'fork_{side}', (side * 0.09, 0.48, 0.86), (0, FRONT_Y, HUB_Z), 0.022, CHROME),
    ]
steer_node = join(steer, 'steer', STEER_HEAD)

front_node = wheel('wheel_front', FRONT_Y)
rear_node = wheel('wheel_rear', REAR_Y)

# The game reads these empties for the rider's seat, hands and lamp glow.
grips = [empty('grip_left', -0.34, 0.54, 0.98), empty('grip_right', 0.34, 0.54, 0.98)]
empties = [empty('seat_rider', 0, -0.05, 0.78), empty('lamp_head', 0, 0.94, 0.82),
           empty('lamp_tail', 0, -0.90, 0.76)] + grips

objects = [body_node, steer_node, front_node, rear_node] + empties

# Turn the front from +Y to -Y so the exporter's Y-up conversion puts it on glTF +Z.
turn = Matrix.Rotation(math.pi, 4, 'Z')
for o in objects:
    o.location = turn @ o.location
    if o.type == 'MESH':
        o.data.transform(turn)

bpy.ops.object.select_all(action='DESELECT')
for o in objects:
    o.select_set(True)
bpy.context.view_layer.objects.active = body_node
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True,
                          export_yup=True)
tris = sum(len(p.vertices) - 2 for o in objects if o.type == 'MESH' for p in o.data.polygons)
print(f'BIKE exported {OUT}: {tris} triangles, {os.path.getsize(OUT) // 1024} KiB')
