"""Build the downloaded cars into solid, real-size, finished GLBs (vehicleFleets.ts draws them).

Usage (Blender 5.1; a few minutes a car on the i5-6300U laptop):
  "C:\\Program Files\\Blender Foundation\\Blender 5.1\\blender.exe" -b --factory-startup \
      -P tools/build_vehicle_glbs.py -- [r8] [gt500] [bus]

Sources are the user's downloads in HOLIFE_DOWNLOADS (default C:\\Users\\Eugene\\Downloads):
  r8.obj                 Audi R8 in millimetres. Its .mtl was not in the download (every material imports grey), so
                         PLAN gives each named material its finish. r8.fbx is an ASCII FBX Blender 5.1 cannot read.
                         Its nose is at Blender -y like the others' (the LED day lights, "Emissive Cool", are there);
                         the old converter turned it round, so the game drove it tail first.
  upload.fbx             Ford Mustang Shelby GT500, modelled about 1.4x too big: it is scaled so its wheelbase is the
                         real car's 2.72 m. Its binary lights hit a Cycles light bug in the headless FBX importer, so
                         the light reader is stubbed. It carries a ~1 km ground plane ("Plane"), which is dropped.
  bus_byjoao3DModels.fbx A high-floor coach. Its texture files (the real livery) are not in the download; its colour
                         layer ("Col") is a texture-painting ID mask of flat blocks (blue body, cyan headlamps...),
                         so PLAN["bus"]["ids"] gives each block a finish: a pearl-white coach with a black glazing band.

Each car is made in five steps:
  1. import; bake every transform into the vertices; real size; stand it on z = 0 with its nose at Blender -y
     (glTF +z after export); give every source material a real finish (paint, glass, chrome, rubber, lamps).
  2. split it into the body, the cabin (seats, dash, steering wheel: for the first-person view) and the four wheels
     (tyre and rim, which turn about their own hubs in the game; brake calipers stay with the body).
  3. reduce each piece gently to its triangle budget: weld split corners, dissolve flat areas (no change in shape),
     then collapse edges, mirrored left to right. The bodies stay whole: the old 1-2% reduction tore their panels.
     (CurioMesh was tried on 2026-11-27: on these thin-panelled CAD cars its quad retopology changed 42% of the R8
     body's look and wrecked the wheels, so it is not used here.)
  4. finish: every face's UVs point at its finish's cell in a small palette texture (colour; roughness and
     metalness; clear coat), so one material draws the whole car with exact, crisp colours at any distance. Ambient
     occlusion from Cycles goes into the vertex colours (times the bus's painted livery).
  5. export one material, the body, four wheels about their own hubs and the seat empties as source-assets/models/<key>.glb.
"""

import bpy
import bmesh
import json
import math
import os
import sys
import time

import io_scene_fbx.import_fbx as fbximp
import numpy as np
from mathutils import Matrix, Vector

fbximp.blen_read_light = lambda *a, **k: None

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# the plain model; `node tools/build_assets.mjs models/<key>.glb` then packs it into public/models
OUT = os.path.join(ROOT, "source-assets", "models")
CACHE = os.path.join(ROOT, "tools", ".cache", "cars")
DOWNLOADS = os.environ.get("HOLIFE_DOWNLOADS", r"C:\Users\Eugene\Downloads")
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def finish(rgb, rough, metal=0.0, coat=0.0, vcol=False):
    """A surface: colour (sRGB hex; white where the mesh's own colour layer paints it), roughness, metalness, coat."""
    return {"rgb": rgb, "rough": rough, "metal": metal, "coat": coat, "vcol": vcol}


# [guess] The finishes, chosen to look like the real cars': deep coated paint, chrome, rubber, tinted glass.
GLASS = finish(0x0b0e11, 0.03, 0.0, 1.0)  # dark tinted glass: almost black and mirror-smooth, so it shows the sky
HEADLAMP = finish(0xcfd6dc, 0.05, 0.85, 1.0)  # a clear lens over a chrome reflector
TAIL_LAMP = finish(0x8c0808, 0.08, 0.0, 1.0)
RUBBER = finish(0x1c1c1c, 0.9)
CHROME = finish(0xe6e6e6, 0.06, 1.0)
ALLOY = finish(0xb9bbbd, 0.26, 1.0)  # polished alloy wheels
ALUMINIUM = finish(0xc4c6c8, 0.32, 1.0)
STEEL = finish(0x8c8c8c, 0.4, 1.0)
GUNMETAL = finish(0x303134, 0.35, 1.0)
GLOSS_BLACK = finish(0x0b0b0c, 0.1, 0.0, 1.0)
CARBON = finish(0x151618, 0.22, 0.25, 1.0)
MATTE_BLACK = finish(0x161616, 0.65)
PLASTIC = finish(0x191919, 0.72)
LEATHER_BLACK = finish(0x161616, 0.55)
LEATHER_TAN = finish(0x8c6a48, 0.55)
HEADLINER = finish(0x252525, 0.92)
CALIPER = finish(0xa30f12, 0.28, 0.0, 1.0)
LAMP_AMBER = finish(0xc65a00, 0.1, 0.0, 1.0)
LAMP_WHITE = finish(0xf2f6ff, 0.05, 0.0, 1.0)

PLAN = {
    "r8": dict(
        source="r8.obj", scale=0.001,
        # Tango red metallic over the R8's grey, carbon side blades, alloy rims, tan cabin.
        looks={
            "Paint Metallic Cool Grey #1": finish(0x8c0b10, 0.34, 0.45, 1.0),
            "Paint Metallic Orange peel Cool Grey #1": ALLOY,  # the wheel rims
            "Carbon Fiber Gloss 5mm #3": CARBON,
            "Paint Gloss Black #2": GLOSS_BLACK,
            "Paint Matte Black #1": MATTE_BLACK,
            "Paint Gloss Red #2": CALIPER,
            "Soft Rough Black #1": PLASTIC,
            "Tire #1": RUBBER,
            "Aluminium 1": ALUMINIUM,
            "Aluminum 2": ALUMINIUM,
            "Steel Textured #1": STEEL,
            "Steel Rough Scratched #1": CHROME,  # the headlamp reflectors
            "Default 150:150:150": STEEL,
            "Metal Rough Black 10mm Circular Mesh #1": finish(0x111111, 0.5, 0.6),
            "Glass Basic White #2": GLASS,
            "Emissive Cool #1": LAMP_WHITE,
            "Emissive Warm #3": TAIL_LAMP,
            "Cloth Beige #1": LEATHER_TAN,
            "interior roof": HEADLINER,
            "logo red": CALIPER,
        },
        # The R8 is one mesh: its wheels are the tyre and rim faces round each hub.
        wheel_materials=("Tire #1", "Paint Metallic Orange peel Cool Grey #1"),
        cabin_materials=("Cloth Beige #1", "interior roof"),
        seat_materials=("Cloth Beige #1",),
        lens_below=0.72,  # glass under this height (m) is a lamp lens, not a window (glass_heights in the log)
        lens_ends=0.45,  # and so is glass this near the nose or tail (the tail lamps stand higher)
        cabin_box=(-0.6, 1.2),
        # the download has no steering wheel: one is made (glTF centre, radius), where vehicleSpecs.ts's grips hold it
        steering_wheel=((0.35, 0.80, 0.34), 0.17),
        # its doors are cut from the one mesh along the real shut lines: behind the front wheel arch (z 0.78) to the
        # carbon side blade (-0.36), sill (0.2) to the frameless window's top (1.08); glass only where it faces out
        door_region=dict(outer=0.55, z=(-0.36, 0.78), y=(0.2, 1.08), sides=(1, -1)),  # glTF z: the part of the body that is solid from inside too (cabin_inside)
        budget=dict(body=45000, cabin=5000, wheel=2500, door=2500),
    ),
    "gt500": dict(
        source="upload.fbx", scale=1.0, wheelbase=2.72,
        # Ford Performance Blue with white Le Mans stripes, gloss black wheels, red Brembo calipers.
        looks={
            "carpaint.001": finish(0xe9e9e6, 0.3, 0.0, 1.0),
            "carpaint": finish(0x173b9c, 0.33, 0.45, 1.0),
            "front_glass": GLASS,
            "tinted_glass": GLASS,
            "glossblack": GLOSS_BLACK,
            "lambert1": GUNMETAL,
            "leather": LEATHER_BLACK,
            "seat": LEATHER_BLACK,
            "light": CHROME,
            "Material": PLASTIC,
            "mirror": CHROME,
            "orange": LAMP_AMBER,
            "plate": GUNMETAL,
            "rearlight": TAIL_LAMP,
            "roll": GUNMETAL,
            "tire": RUBBER,
            "white_gloss": finish(0xf0f0ee, 0.2, 0.0, 1.0),
            "brake": CALIPER,
        },
        wheel_objects=lambda n: "wheel." in n and "wheelbrake" not in n,
        cabin_objects=lambda n: any(k in n for k in ("dash", "seat", "steer", "gauges", "sunvisor", "rollcage")),
        steering_objects=lambda n: "steer" in n,
        door_objects=lambda n: any(k in n for k in (".door.", ".doorglass.", ".mirror.l", ".mirror.r")),
        seat_materials=("seat",),
        lens_below=0.82,
        lens_ends=0.45,
        cabin_box=(-1.0, 0.95),
        budget=dict(body=50000, cabin=7500, wheel=3750, door=3125),
    ),
    "bus": dict(
        source="bus_byjoao3DModels.fbx", scale=1.0,
        looks={"glass": GLASS, "bus": PLASTIC, "base2": PLASTIC},  # "bus" and "base2" are replaced face by face:
        # (part of the object name, the ID colour of the mask, the finish): measured 2026-11-27 by where each block is
        ids=[
            ("w_", (0.1, 0.1, 0.2), RUBBER), ("w_", (0.6, 0.6, 0.0), ALLOY),
            ("glass", None, GLASS),
            ("steering", None, LEATHER_BLACK),
            ("bus", (0.0, 0.0, 1.0), finish(0xf4f3ef, 0.28, 0.1, 1.0)),  # the shell: pearl white
            ("bus", (1.0, 1.0, 1.0), GLOSS_BLACK),  # the band round the side windows, 1.9-2.2 m up
            ("bus", (0.0, 0.1, 0.0), GLOSS_BLACK),  # window rubbers and seams
            ("bus", (0.1, 0.1, 0.1), MATTE_BLACK),  # bumpers and skirt
            ("bus", (0.0, 0.0, 0.1), PLASTIC),
            ("bus", (0.1, 0.0, 0.0), GUNMETAL),  # the rubbing strip along the sides
            ("bus", (0.5, 0.0, 0.0), TAIL_LAMP),
            ("bus", (0.9, 1.0, 0.0), LAMP_AMBER),  # side markers
            ("bus", (0.5, 0.3, 0.0), LAMP_AMBER),  # roof markers
            ("bus", (0.0, 1.0, 1.0), HEADLAMP),
            ("(int)", (0.1, 0.0, 0.1), finish(0xc9c7c1, 0.8)),  # walls and ceiling
            ("(int)", (0.4, 0.3, 0.2), finish(0x9c9284, 0.75)),  # trim and racks
            ("(int)", (0.1, 0.1, 0.2), finish(0x2b2b2d, 0.8)),  # luggage bays and chassis
            ("(int)", (0.8, 0.1, 0.0), finish(0x3a3b3e, 0.85)),  # the floor
            ("(int)", (0.1, 0.1, 0.5), finish(0x1e2b5a, 0.9)),  # seat cushions: deep blue cloth
            ("(int)", (0.1, 0.2, 0.1), LEATHER_BLACK),  # the driver's seat
            ("(int)", (1.0, 0.8, 0.0), LAMP_AMBER),  # gauges
            ("(int)", (0.4, 0.0, 0.0), LAMP_WHITE),  # ceiling lights
            ("(int)", (0.2, 0.5, 0.4), LAMP_WHITE),
            ("(int)", (0.0, 0.0, 0.0), PLASTIC),
        ],
        wheel_objects=lambda n: n.startswith("w_f") or n.startswith("w_r"),
        cabin_objects=lambda n: "(int)" in n or "steering" in n,
        steering_objects=lambda n: "steering" in n,
        # the passenger door at the front on the kerb side (the right), ahead of the front wheel. [measured 2026-12-19]
        # its outline (glTF z, y) follows the model's own shut lines: straight up behind, leaning with the windscreen
        # pillar in front. A plain box from z 2.98 to 3.98 took 23 cm of the bus's side along with the door.
        door_region=dict(outer=0.95, sides=(-1,), outline=[
            (3.215, 0.32), (3.97, 0.32), (3.985, 0.5), (4.01, 0.95), (4.01, 1.5), (4.0, 1.8), (3.93, 2.2), (3.84, 2.39),
            (3.215, 2.39)]),
        lens_below=0.95,
        lens_ends=0.0,  # the coach's windscreen is its nose
        cabin_box=None,  # its interior is a shell of its own, facing in
        budget=dict(body=26000, cabin=10000, wheel=2700, door=1500),
    ),
}

# Where people sit: the top of each seat cushion, glTF metres (x is the car's left, y up from the road, z forward),
# measured on 2026-11-27 from the models' upward cushion faces and steering wheels (the "cushion" lines in the log;
# tools/.cache/cars/ has the probe). All three are left-hand drive, as cars in Ghana are: the steering wheels are on
# the left (+x). The R8 is a two-seater (its engine is behind the seats). The bus is a high-floor coach: its aisle
# floor is 1.30 m up, the passenger cushions 1.60 m, the driver's seat marker 1.48 m (set with the eye and grips).
SEATS = {
    # the sports cars' cushions are deep buckets: the measured faces include the bolsters, so the seat is set into the
    # bucket, low enough that an upright sitter's head stays under the roof (the body ducks the rest, character.ts)
    "r8": [("seat_driver", 0.35, 0.3, -0.02), ("seat_passenger_0", -0.35, 0.3, -0.02)],
    "gt500": [("seat_driver", 0.41, 0.36, 0.06), ("seat_passenger_0", -0.41, 0.36, 0.06),
              ("seat_passenger_1", 0.33, 0.57, -0.55), ("seat_passenger_2", -0.33, 0.57, -0.55)],
    "bus": [("seat_driver", 0.62, 1.48, 3.38)] +
           [(f"seat_passenger_{i}", x, 1.6, z)
            for i, (x, z) in enumerate((x, z) for z in (2.4, 1.4, 0.4, -0.6) for x in (0.6, -0.6))],
}

PIECES = ("body", "wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr", "door_l", "door_r")
CELL = 16  # palette cell, pixels
COLUMNS = 8


def log(*parts):
    print("CARS", *parts, flush=True)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def linear(hex_rgb):
    return tuple(srgb_to_linear(((hex_rgb >> s) & 255) / 255) for s in (16, 8, 0))


# --- 1. import ----------------------------------------------------------------------------------------------------

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(block):
            block.remove(item)


def load(spec):
    path = os.path.join(DOWNLOADS, spec["source"])
    if path.lower().endswith(".obj"):
        bpy.ops.wm.obj_import(filepath=path)
    else:
        bpy.ops.import_scene.fbx(filepath=path, use_image_search=False, use_anim=False)
    meshes = []
    for o in list(bpy.data.objects):
        if o.type != "MESH" or "plane" in o.name.lower():
            continue
        # FBX meshes carry parent transforms that are re-applied on the next depsgraph update (e.g. object.join),
        # so capture the world matrix, detach, and bake it into the vertices.
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_parent_inverse = Matrix.Identity(4)
        o.data.transform(world)
        o.matrix_world = Matrix.Identity(4)
        meshes.append(o)
    for o in list(bpy.data.objects):
        if o not in meshes:
            bpy.data.objects.remove(o)
    transform(meshes, Matrix.Scale(spec["scale"], 4))
    ground(meshes)
    return meshes


def transform(objects, m):
    for o in objects:
        o.data.transform(m)


def bounds(objects):
    pts = []
    for o in objects:
        a = np.empty(len(o.data.vertices) * 3)
        o.data.vertices.foreach_get("co", a)
        pts.append(a.reshape(-1, 3))
    pts = np.concatenate(pts)
    return Vector(pts.min(axis=0)), Vector(pts.max(axis=0))


def ground(objects):
    lo, _ = bounds(objects)
    transform(objects, Matrix.Translation((0, 0, -lo.z)))


def look_of(spec, name):
    looks = spec["looks"]
    if name in looks:
        return looks[name]
    for key in sorted(looks, key=len, reverse=True):  # "carpaint.001" before "carpaint"
        if name.startswith(key):
            return looks[key]
    log("no finish for material", repr(name), "- plastic")
    return PLASTIC


def dress(spec, objects):
    """Every material slot gets a material carrying its finish (one per source material)."""
    made = {}
    for o in objects:
        for slot in o.material_slots:
            src = slot.material.name if slot.material else "-"
            if src not in made:
                f = look_of(spec, src)
                m = bpy.data.materials.new("f:" + src)
                m["finish"] = json.dumps(f)
                m.diffuse_color = (1, 1, 1, 1) if f["vcol"] else (*linear(f["rgb"]), 1)  # for the preview
                m.roughness, m.metallic = f["rough"], f["metal"]
                made[src] = m
            slot.material = made[src]


def dress_by_ids(spec, objects):
    """Each face of an ID-masked object gets the finish of the nearest ID colour listed for that object."""
    made = {}

    def material(f):
        k = json.dumps(f, sort_keys=True)
        if k not in made:
            m = bpy.data.materials.new(f"f:id{len(made)}")
            m["finish"] = k
            m.diffuse_color = (*linear(f["rgb"]), 1)
            made[k] = m
        return made[k]

    for o in objects:
        n = o.name.lower()
        rules = [(rgb, f) for part, rgb, f in spec["ids"] if part in n]
        if not rules:
            continue
        me = o.data
        faces = len(me.polygons)
        if "Col" in me.color_attributes:
            corners = np.empty(len(me.loops) * 4, dtype=np.float32)
            me.color_attributes["Col"].data.foreach_get("color", corners)
            corners = corners.reshape(-1, 4)[:, :3]
            starts = np.empty(faces, dtype=np.int64)
            me.polygons.foreach_get("loop_start", starts)
            sizes = np.empty(faces, dtype=np.int64)
            me.polygons.foreach_get("loop_total", sizes)
            colour = np.add.reduceat(corners, starts) / sizes[:, None]
        else:
            colour = np.zeros((faces, 3))
        known = [r for r in rules if r[0] is not None]
        if known:
            ids = np.array([r[0] for r in known])
            pick = np.argmin(((colour[:, None, :] - ids[None]) ** 2).sum(-1), axis=1)
            chosen = [known[i][1] for i in pick]
        else:
            chosen = [rules[0][1]] * faces
        finishes = []
        for f in chosen:
            if f not in finishes:
                finishes.append(f)
        me.materials.clear()
        for f in finishes:
            me.materials.append(material(f))
        me.polygons.foreach_set("material_index", np.array([finishes.index(f) for f in chosen], dtype=np.int64))


def finish_of(m):
    return json.loads(m["finish"]) if m and "finish" in m else PLASTIC


# --- 2. pieces ----------------------------------------------------------------------------------------------------

def join(name, objects):
    objects = [o for o in objects if o and o.type == "MESH" and len(o.data.polygons)]
    if not objects:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    o.data.name = name
    return o


def split_faces(obj, keep, name):
    """A copy of obj with only the faces keep(face, material name) is true for; those faces leave obj."""
    dup = obj.copy()
    dup.data = obj.data.copy()
    dup.name = name
    bpy.context.collection.objects.link(dup)
    names = [s.material.name if s.material else "-" for s in obj.material_slots]

    def prune(o, want):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        gone = [f for f in bm.faces if keep(f, names[f.material_index] if f.material_index < len(names) else "-") != want]
        bmesh.ops.delete(bm, geom=gone, context="FACES")
        bm.to_mesh(o.data)
        bm.free()

    prune(dup, True)
    prune(obj, False)
    return dup if len(dup.data.polygons) else None


def corner(c):
    """Which wheel a point belongs to: front is Blender -y, left is +x."""
    return ("wheel_f" if c.y < 0 else "wheel_r") + ("l" if c.x > 0 else "r")


def pieces_of(key, spec, meshes):
    """The body, cabin and four wheels."""
    wheels = {k: [] for k in PIECES[1:5]}
    doors = {"door_l": [], "door_r": []}
    cabin, body = [], []
    if "wheel_materials" in spec:  # the R8: one mesh
        src = meshes[0]
        wanted = {"f:" + m for m in spec["wheel_materials"]}
        for k in wheels:
            part = split_faces(src, lambda f, mat, k=k: mat in wanted and corner(f.calc_center_median()) == k, k)
            if part:
                wheels[k].append(part)
        seats = {"f:" + m for m in spec["cabin_materials"]}
        cab = split_faces(src, lambda f, mat: mat in seats, "cabin")
        cabin = [cab] if cab else []
        body = [src]
    else:
        for o in meshes:
            n = o.name.lower()
            lo, hi = bounds([o])
            if spec.get("steering_objects", lambda n: False)(n):
                log(key, f"steering {o.name}: glTF x {(lo.x + hi.x) / 2:+.2f}, height {(lo.z + hi.z) / 2:.2f}, z {-(lo.y + hi.y) / 2:+.2f} (before scaling)")
            if spec["wheel_objects"](n) and max(hi - lo) < 1.4:
                wheels[corner((lo + hi) / 2)].append(o)
            elif spec.get("door_objects", lambda n: False)(n):
                doors["door_l" if (lo.x + hi.x) / 2 > 0 else "door_r"].append(o)
            elif spec["cabin_objects"](n):
                cabin.append(o)
            else:
                body.append(o)
    out = {"body": join("body", body), "cabin": join("cabin", cabin)}
    for k, objs in [*wheels.items(), *doors.items()]:
        out[k] = join(k, objs)
    return {k: v for k, v in out.items() if v}


def in_polygon(z, y, ring):
    hit = False
    for (z0, y0), (z1, y1) in zip(ring, ring[1:] + ring[:1]):
        if (y0 > y) != (y1 > y) and z < z0 + (y - y0) / (y1 - y0) * (z1 - z0):
            hit = not hit
    return hit


def door_cut_outline(key, r, pieces):
    """A door whose shut lines are not a plain box (the coach's): the outer skin on that side is sliced along each edge
    of the outline in turn, then the faces inside the outline become the door."""
    ring = r["outline"]
    (z0, z1), (y0, y1) = [(min(p[k] for p in ring), max(p[k] for p in ring)) for k in (0, 1)]
    for side in r["sides"]:
        bm = bmesh.new()
        bm.from_mesh(pieces["body"].data)

        def skin():
            """The faces of the outer skin that reach into the door's box."""
            out = []
            for f in bm.faces:
                xs, zs, ys = [side * v.co.x for v in f.verts], [-v.co.y for v in f.verts], [v.co.z for v in f.verts]
                if max(xs) > r["outer"] and max(zs) > z0 - 0.01 and min(zs) < z1 + 0.01 and max(ys) > y0 - 0.01 and min(ys) < y1 + 0.01:
                    out.append(f)
            return out

        def cut(co, no):
            faces = skin()
            geom = list({*faces, *(e for f in faces for e in f.edges), *(v for f in faces for v in f.verts)})
            bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=co, plane_no=no)

        cut((side * r["outer"], 0, 0), (1, 0, 0))
        for (za, ya), (zb, yb) in zip(ring, ring[1:] + ring[:1]):
            length = math.hypot(zb - za, yb - ya)
            # glTF (z, y) is Blender (-y, z): the plane holds the edge and the x axis
            cut((0, -za, ya), (0, (yb - ya) / length, (zb - za) / length))
        bm.to_mesh(pieces["body"].data)
        bm.free()

        glass = {i for i, s in enumerate(pieces["body"].material_slots) if finish_of(s.material) == GLASS}

        def inside(f, _mat, side=side):
            c = f.calc_center_median()
            if side * c.x < r["outer"] or not in_polygon(-c.y, c.z, ring):
                return False
            return f.material_index not in glass or abs(f.normal.x) > 0.6  # the windscreen's corner stays with the body

        door = split_faces(pieces["body"], inside, "door_l" if side > 0 else "door_r")
        if door:
            pieces[door.name] = door
            log(key, f"{door.name}: {len(door.data.polygons):,} faces cut from the body")


def door_cut(key, spec, pieces):
    """Doors cut out of a one-piece body (the R8, the coach): the faces inside the door's box on that side, glass only
    where it faces sideways (so the windscreen's corners stay with the body)."""
    r = spec.get("door_region")
    if not r:
        return
    if "outline" in r:
        door_cut_outline(key, r, pieces)
        return
    (z0, z1), (y0, y1) = r["z"], r["y"]
    # slice the body along the door's straight shut lines first, so no triangle straddles them: cut by face centres
    # alone, the long triangles of the R8's flat panels left spikes along the door's edges
    bm = bmesh.new()
    bm.from_mesh(pieces["body"].data)
    planes = [((0, -z0, 0), (0, 1, 0)), ((0, -z1, 0), (0, 1, 0)), ((0, 0, y0), (0, 0, 1)), ((0, 0, y1), (0, 0, 1))]
    planes += [((side * r["outer"], 0, 0), (1, 0, 0)) for side in r["sides"]]
    for co, no in planes:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=co, plane_no=no)
    bm.to_mesh(pieces["body"].data)
    bm.free()
    names = {i: finish_of(s.material) == GLASS for i, s in enumerate(pieces["body"].material_slots)}
    for side in r["sides"]:
        def inside(f, mat, side=side):
            c = f.calc_center_median()
            if (c.x > 0) != (side > 0) or abs(c.x) < r["outer"] or not (z0 < -c.y < z1 and y0 < c.z < y1):
                return False
            return not names.get(f.material_index) or abs(f.normal.x) > 0.6
        door = split_faces(pieces["body"], inside, "door_l" if side > 0 else "door_r")
        if door:
            pieces[door.name] = door
            log(key, f"{door.name}: {len(door.data.polygons):,} faces cut from the body")


def fit_wheelbase(spec, pieces):
    """Scale the whole car so the distance between its axles is the real one."""
    if "wheelbase" not in spec:
        return
    centre = lambda o: sum(bounds([o]), Vector()) / 2
    front = (centre(pieces["wheel_fl"]).y + centre(pieces["wheel_fr"]).y) / 2
    rear = (centre(pieces["wheel_rl"]).y + centre(pieces["wheel_rr"]).y) / 2
    k = spec["wheelbase"] / abs(rear - front)
    log(f"wheelbase {abs(rear - front):.3f} m -> {spec['wheelbase']} m: scale {k:.4f}")
    transform(pieces.values(), Matrix.Scale(k, 4))
    ground(list(pieces.values()))


def seat_report(key, spec, pieces):
    """Where the seat cushions are (glTF x, height, z): the upward faces of the seat material, per side and per
    0.2 m along the car, so SEATS puts people on them."""
    names = {"f:" + m for m in spec.get("seat_materials", ())}
    rows = {}
    for o in pieces.values():
        for p in o.data.polygons:
            m = o.material_slots[p.material_index].material if p.material_index < len(o.material_slots) else None
            if not m or m.name not in names or p.normal.z < 0.75:
                continue
            c = p.center
            k = ("left" if c.x > 0 else "right", round(-c.y / 0.2) * 0.2)
            r = rows.setdefault(k, [0.0, 0.0, 0.0, -1.0])
            r[0] += p.area
            r[1] += c.x * p.area
            r[2] += c.z * p.area
            r[3] = max(r[3], c.z)
    for (side, z), (a, x, h, top) in sorted(rows.items()):
        if a > 0.002:
            log(key, f"cushion {side:5s} z {z:+.1f}: x {x / a:+.2f}, height {h / a:.2f} (top {top:.2f}), {a:.3f} m2")


def seats_face_up(key, spec, pieces):
    """Seat cushions are open surfaces, so turn_outward can't judge them: if a seat material's flat faces mostly
    look down, the whole material was modelled inside out (the R8's), and is turned over."""
    names = {"f:" + m for m in spec.get("seat_materials", ())}
    for o in pieces.values():
        index = {i for i, s in enumerate(o.material_slots) if s.material and s.material.name in names}
        if not index:
            continue
        up = sum(p.area for p in o.data.polygons if p.material_index in index and p.normal.z > 0.7)
        down = sum(p.area for p in o.data.polygons if p.material_index in index and p.normal.z < -0.7)
        if down > 2 * up:
            bm = bmesh.new()
            bm.from_mesh(o.data)
            faces = [f for f in bm.faces if f.material_index in index]
            bmesh.ops.reverse_faces(bm, faces=faces)
            bm.to_mesh(o.data)
            bm.free()
            log(key, f"{o.name}: the seats were inside out ({down:.2f} m2 looking down, {up:.2f} up): turned over")


def glass_heights(key, pieces):
    """How much glass there is at each height (lens_below: lamp lenses sit lower than the windows)."""
    rows = {}
    for o in pieces.values():
        for p in o.data.polygons:
            m = o.material_slots[p.material_index].material if p.material_index < len(o.material_slots) else None
            if finish_of(m) == GLASS:
                z = round(p.center.z, 1)
                rows[z] = rows.get(z, 0.0) + p.area
    log(key, "glass m2 by height", {k: round(v, 3) for k, v in sorted(rows.items())})


# --- 3. reduce ----------------------------------------------------------------------------------------------------

def turn_outward(bm):
    """Closed parts modelled inside out (the R8's seats: every cushion face looks down) are turned the right way out;
    the game draws front faces only, so they were invisible from the driver's seat. A part counts as closed when its
    signed volume is a fair share of its box's; open panels are left alone."""
    seen = set()
    flipped = 0
    for start in bm.faces:
        if start.index in seen:
            continue
        part, todo = [], [start]
        seen.add(start.index)
        while todo:
            f = todo.pop()
            part.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen:
                        seen.add(g.index)
                        todo.append(g)
        pts = [v.co for f in part for v in f.verts]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        c = (lo + hi) / 2
        box = max((hi.x - lo.x) * (hi.y - lo.y) * (hi.z - lo.z), 1e-12)
        vol = 0.0
        for f in part:
            a = f.verts[0].co - c
            for i in range(1, len(f.verts) - 1):
                vol += a.dot((f.verts[i].co - c).cross(f.verts[i + 1].co - c)) / 6
        if vol < -0.15 * box:
            bmesh.ops.reverse_faces(bm, faces=part)
            flipped += len(part)
    return flipped


def reduce(o, tris):
    """Weld, turn inside-out parts round, dissolve flat areas, triangulate, then collapse (mirrored) down to `tris`
    triangles if still above."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    bm.faces.ensure_lookup_table()
    bm.faces.index_update()
    flipped = turn_outward(bm)
    if flipped:
        log(f"  {o.name}: {flipped:,} faces of inside-out parts turned round")
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(0.5), use_dissolve_boundaries=False,
                             verts=bm.verts[:], edges=bm.edges[:], delimit={"MATERIAL", "NORMAL"})
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(o.data)
    bm.free()
    before = len(o.data.polygons)
    if before > tris:
        mod = o.modifiers.new("decimate", "DECIMATE")
        mod.ratio = tris / before
        mod.use_collapse_triangulate = True
        mod.use_symmetry = True
        mod.symmetry_axis = "X"
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35), keep_sharp_edges=True)
    o.select_set(False)
    return before


def drop_inner_glass(key, o, mid=None):
    """Thick glass has an inner skin, which from the driver's seat is an opaque wall: the glass faces that look into
    the car are removed, so the windows are dark glass from outside and clear from inside."""
    glass = {i for i, s in enumerate(o.material_slots) if finish_of(s.material) == GLASS}
    if not glass:
        return
    if mid is None:
        lo, hi = bounds([o])
        mid = (lo + hi) / 2
    bm = bmesh.new()
    bm.from_mesh(o.data)
    inward, outward = [], 0
    for f in bm.faces:
        if f.material_index in glass:
            c = f.calc_center_median()
            if f.normal.dot(Vector((c.x - mid.x, c.y - mid.y, c.z - mid.z * 0.8))) < 0:
                inward.append(f)
            else:
                outward += 1
    if inward and outward:
        bmesh.ops.delete(bm, geom=inward, context="FACES")
        bm.to_mesh(o.data)
    bm.free()
    log(key, f"glass: {outward} faces look out, {len(inward)} looked in" + (" (removed)" if inward and outward else ""))


def steering_wheel(spec, pieces):
    """A leather-rimmed steering wheel on three spokes and a column, facing the driver and tipped back 25 degrees,
    for a car modelled without one (the R8). It joins the cabin."""
    (gx, gy, gz), radius = spec["steering_wheel"]
    parts = []
    bpy.ops.mesh.primitive_torus_add(major_radius=radius, minor_radius=0.016, major_segments=36, minor_segments=8)
    parts.append(bpy.context.active_object)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.045, depth=0.05, vertices=16)
    parts.append(bpy.context.active_object)
    for angle in (0.0, math.pi, -math.pi / 2):  # spokes to 3, 9 and 6 o'clock
        bpy.ops.mesh.primitive_cube_add(size=1)
        bar = bpy.context.active_object
        bar.data.transform(Matrix.Translation((radius / 2, 0, 0)) @ Matrix.Diagonal((radius, 0.03, 0.014, 1)))
        bar.data.transform(Matrix.Rotation(angle, 4, "Z"))
        parts.append(bar)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.028, depth=0.3, vertices=12, location=(0, 0, -0.17))
    parts.append(bpy.context.active_object)  # the column, into the dash
    wheel = join("steering wheel", parts)
    # the wheel's face (+Z) turns to the driver (Blender +y) and up: about X by -65 degrees; then to its place
    wheel.data.transform(Matrix.Translation((gx, -gz, gy)) @ Matrix.Rotation(math.radians(-65), 4, "X"))
    wheel.data.materials.clear()
    m = bpy.data.materials.new("f:steering wheel")
    m["finish"] = json.dumps(LEATHER_BLACK)
    wheel.data.materials.append(m)
    pieces["cabin"] = join("cabin", [pieces["cabin"], wheel]) if "cabin" in pieces else wheel


def cabin_inside(key, spec, o):
    """Car bodies are modelled to be seen from outside: from the driver's seat the dash, doors, floor and roof were
    one-sided and the game culled them, so the road and the front wheel showed through the dashboard. Every face
    (but glass) in the cabin's length gets a twin facing the other way, so it is solid from both sides, while the
    windows stay clear from inside."""
    if not spec["cabin_box"]:
        return
    glass = {i for i, s in enumerate(o.material_slots) if finish_of(s.material) == GLASS}
    z0, z1 = spec["cabin_box"]
    bm = bmesh.new()
    bm.from_mesh(o.data)
    faces = [f for f in bm.faces if f.material_index not in glass and z0 < -f.calc_center_median().y < z1]
    made = bmesh.ops.duplicate(bm, geom=faces)
    twins = [g for g in made["geom"] if isinstance(g, bmesh.types.BMFace)]
    bmesh.ops.reverse_faces(bm, faces=twins)
    bm.to_mesh(o.data)
    bm.free()
    log(key, f"{o.name}: {len(twins):,} cabin faces made two-sided")


def lamps(spec, o):
    """Glass low on the car is a lamp lens: a clear headlamp at the front, red at the back."""
    glass = {i for i, s in enumerate(o.material_slots) if finish_of(s.material) == GLASS}
    if not glass:
        return
    head = bpy.data.materials.get("f:headlamp") or bpy.data.materials.new("f:headlamp")
    head["finish"] = json.dumps(HEADLAMP)
    tail = bpy.data.materials.get("f:tail lamp") or bpy.data.materials.new("f:tail lamp")
    tail["finish"] = json.dumps(TAIL_LAMP)
    o.data.materials.append(head)
    o.data.materials.append(tail)
    hi_i, tail_i = len(o.data.materials) - 2, len(o.data.materials) - 1
    lo, hi = bounds([o])
    for p in o.data.polygons:
        if p.material_index not in glass:
            continue
        end = min(p.center.y - lo.y, hi.y - p.center.y) < spec["lens_ends"]
        if p.center.z < spec["lens_below"] or end:
            p.material_index = hi_i if p.center.y < (lo.y + hi.y) / 2 else tail_i


# --- 4. finish ----------------------------------------------------------------------------------------------------

def palette(key, objects):
    """Every finish on the car gets a cell; each face's UVs sit in the middle of its finish's cell. Returns the
    colour, roughness/metalness and coat images."""
    finishes = []
    for o in objects:
        for s in o.material_slots:
            f = finish_of(s.material)
            if f not in finishes:
                finishes.append(f)
    rows = (len(finishes) + COLUMNS - 1) // COLUMNS
    w, h = COLUMNS * CELL, max(rows, 1) * CELL
    color = np.ones((h, w, 4), dtype=np.float32)
    orm = np.ones((h, w, 4), dtype=np.float32)
    coat = np.ones((h, w, 4), dtype=np.float32)
    centre = []
    for i, f in enumerate(finishes):
        col, row = i % COLUMNS, i // COLUMNS
        ys, xs = slice(row * CELL, (row + 1) * CELL), slice(col * CELL, (col + 1) * CELL)
        color[ys, xs, :3] = [((f["rgb"] >> s) & 255) / 255 for s in (16, 8, 0)]  # sRGB, as stored
        orm[ys, xs, :3] = [1.0, f["rough"], f["metal"]]
        coat[ys, xs, :3] = f["coat"]
        centre.append(((col + 0.5) / COLUMNS, (row + 0.5) / max(rows, 1)))
    for o in objects:
        index = [finishes.index(finish_of(s.material)) for s in o.material_slots]
        uv = o.data.uv_layers.new(name="palette")
        o.data.uv_layers.active = uv
        mat = np.empty(len(o.data.polygons), dtype=np.int64)
        o.data.polygons.foreach_get("material_index", mat)
        per_face = np.array([centre[index[m]] if m < len(index) else centre[0] for m in mat], dtype=np.float32)
        sizes = np.empty(len(o.data.polygons), dtype=np.int64)
        o.data.polygons.foreach_get("loop_total", sizes)
        uv.data.foreach_set("uv", np.repeat(per_face, sizes, axis=0).ravel())
        for other in [u for u in o.data.uv_layers if u.name != "palette"]:
            o.data.uv_layers.remove(other)

    def image(name, px, space):
        img = bpy.data.images.new(f"{key}_{name}", w, h, alpha=False)
        img.colorspace_settings.name = space
        img.pixels.foreach_set(px.ravel())
        img.filepath_raw = os.path.join(CACHE, f"{key}_{name}.png")
        img.file_format = "PNG"
        img.save()
        return img

    os.makedirs(CACHE, exist_ok=True)
    log(key, f"palette: {len(finishes)} finishes in a {w}x{h} texture")
    return image("color", color, "sRGB"), image("orm", orm, "Non-Color"), image("coat", coat, "Non-Color")


def occlusion(key, pieces, livery):
    """Cycles ambient occlusion into a colour layer: the body and cabin with the wheels in place, the wheels on their
    own (they turn, so they must not carry the wheel arch's shadow). Times the bus's painted livery."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 32
    sc.world = sc.world or bpy.data.worlds.new("world")
    sc.world.light_settings.distance = 0.6  # [guess] occlusion reach: panel gaps, wheel arches, under the bumpers
    t = time.time()
    for o in pieces.values():
        # per point, not per face corner, so the exported vertices are shared (a third of the file)
        o.data.color_attributes.new(name="AO", type="FLOAT_COLOR", domain="POINT")
        o.data.color_attributes.active_color = o.data.color_attributes["AO"]
    wheels = [k for k in pieces if k.startswith("wheel")]
    for group in ([k for k in pieces if k not in wheels], wheels):
        bpy.ops.object.select_all(action="DESELECT")
        for k, o in pieces.items():
            o.hide_render = group is wheels and k not in wheels
        for k in group:
            pieces[k].select_set(True)
            bpy.context.view_layer.objects.active = pieces[k]
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    log(key, f"occlusion baked in {time.time() - t:.0f} s")
    for o in pieces.values():
        o.hide_render = False
        attrs = o.data.color_attributes
        n = len(o.data.vertices)
        ao = np.empty(n * 4, dtype=np.float32)
        attrs["AO"].data.foreach_get("color", ao)
        ao = ao.reshape(-1, 4)[:, 0]
        shade = 0.35 + 0.65 * np.clip(ao, 0, 1)  # cavities darken, but never to black
        out = np.ones((n, 4), dtype=np.float32)
        out[:, :3] = shade[:, None]
        if livery and "Col" in attrs:
            # the livery is painted per face corner: average it onto the points
            corners = np.empty(len(o.data.loops) * 4, dtype=np.float32)
            attrs["Col"].data.foreach_get("color", corners)
            which = np.empty(len(o.data.loops), dtype=np.int64)
            o.data.loops.foreach_get("vertex_index", which)
            total = np.zeros((n, 4), dtype=np.float64)
            np.add.at(total, which, corners.reshape(-1, 4))
            count = np.maximum(np.bincount(which, minlength=n), 1)
            out[:, :3] *= (total[:, :3] / count[:, None]).astype(np.float32)
        for name in [a.name for a in attrs]:
            attrs.remove(attrs[name])
        final = attrs.new(name="Col", type="FLOAT_COLOR", domain="POINT")
        final.data.foreach_set("color", out.ravel())
        attrs.active_color = final


def car_material(key, color, orm, coat):
    m = bpy.data.materials.new(key)
    if m.node_tree is None:  # Blender before 5.0 makes node-less materials
        m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes.get("Principled BSDF")

    def image(img):
        n = nodes.new("ShaderNodeTexImage")
        n.image = img
        n.interpolation = "Closest"
        return n

    base = image(color)
    links.new(base.outputs["Color"], bsdf.inputs["Base Color"])
    nodes.active = base
    sep = nodes.new("ShaderNodeSeparateColor")
    links.new(image(orm).outputs["Color"], sep.inputs["Color"])
    links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    c = nodes.new("ShaderNodeSeparateColor")
    links.new(image(coat).outputs["Color"], c.inputs["Color"])
    links.new(c.outputs["Red"], bsdf.inputs["Coat Weight"])
    bsdf.inputs["Coat Roughness"].default_value = 0.04
    # one-sided (glTF doubleSided false): the windows are clear from inside, and the cabin's own twin faces
    # (cabin_inside) make the dash, doors and roof solid from there; Blender exports double-sided otherwise
    m.use_backface_culling = True
    return m


# --- 5. export ----------------------------------------------------------------------------------------------------

def pivot(o):
    """The geometry about its own centre, so the node's translation is the wheel's hub."""
    lo, hi = bounds([o])
    mid = (lo + hi) / 2
    o.data.transform(Matrix.Translation(-mid))
    o.location = mid


def hinge(key, o):
    """A door's geometry about its hinge: the front edge, on the outside, half way up; the node sits there, so the
    game swings it open by turning it about the vertical. Logs the door for vehicleSpecs.ts."""
    lo, hi = bounds([o])
    side = 1 if (lo.x + hi.x) > 0 else -1
    at = Vector((hi.x if side > 0 else lo.x, lo.y, (lo.z + hi.z) / 2))  # Blender: front is -y
    o.data.transform(Matrix.Translation(-at))
    o.location = at
    log("DOOR", key, json.dumps({"side": side, "hinge": [round(at.x, 3), round(at.z, 3), round(-at.y, 3)],
                                  "rear": round(-hi.y, 3), "low": round(lo.z, 3), "high": round(hi.z, 3)}))


def seat(name, gx, gy, gz):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "SPHERE"
    e.empty_display_size = 0.08
    e.location = (gx, -gz, gy)  # glTF (x, y, z) back to Blender
    bpy.context.collection.objects.link(e)
    return e


def export(key, objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    path = os.path.join(OUT, key + ".glb")
    options = dict(filepath=path, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                   export_materials="EXPORT", export_image_format="AUTO", export_texcoords=True,
                   export_normals=True)
    try:
        bpy.ops.export_scene.gltf(**options, export_vertex_color="ACTIVE")
    except TypeError:
        bpy.ops.export_scene.gltf(**options, export_colors=True)
    tris = sum(len(o.data.polygons) for o in objects if o.type == "MESH")
    log(f"VEHICLE {key}: {path} ({tris} triangles, {os.path.getsize(path) // 1024} KiB)")


def describe(key, pieces):
    """The numbers vehicleSpecs.ts takes from the model, in glTF axes (x left, y up, z forward)."""
    lo, hi = bounds([pieces["body"]])
    hubs = {k: pieces[k].location.copy() for k in PIECES[1:5] if k in pieces}
    radius = [(bounds([pieces[k]])[1].z - bounds([pieces[k]])[0].z) / 2 for k in hubs]
    front = -(hubs["wheel_fl"].y + hubs["wheel_fr"].y) / 2
    rear = -(hubs["wheel_rl"].y + hubs["wheel_rr"].y) / 2
    info = dict(length=hi.y - lo.y, width=hi.x - lo.x, height=hi.z - lo.z, top=hi.z, nose=-lo.y, tail=-hi.y,
                frontAxle=front, rearAxle=rear, wheelbase=front - rear,
                track=abs(hubs["wheel_fl"].x - hubs["wheel_fr"].x), tyre=sum(radius) / len(radius))
    log("SPEC", key, json.dumps({k: round(v, 3) for k, v in info.items()}))


def preview(key, objects):
    """Two workbench pictures of the finished car for review, in tools/.cache/cars/."""
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "TEXTURE"
    sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = 1200, 700
    lo, hi = bounds([o for o in objects if o.name == "body"])  # the wheels' points are about their hubs now
    mid = (lo + hi) / 2
    size = (hi - lo).length
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 40
    bpy.context.collection.objects.link(cam)
    sc.camera = cam
    for i, (sx, sy) in enumerate(((0.8, -1.0), (-0.85, 0.95))):
        cam.location = mid + Vector((sx, sy, 0.45)) * size
        cam.rotation_euler = (mid - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(CACHE, f"{key}_{i}.png")
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam)


def build(key, spec):
    t = time.time()
    clear()
    meshes = load(spec)
    dress(spec, meshes)
    if "ids" in spec:
        dress_by_ids(spec, meshes)
    pieces = pieces_of(key, spec, meshes)
    fit_wheelbase(spec, pieces)
    door_cut(key, spec, pieces)
    if "steering_wheel" in spec:
        steering_wheel(spec, pieces)
    glass_heights(key, pieces)
    seats_face_up(key, spec, pieces)
    seat_report(key, spec, pieces)
    budget = spec["budget"]
    for k, o in pieces.items():
        tris = budget["body"] if k == "body" else budget["cabin"] if k == "cabin" else budget["door"] if k.startswith("door") else budget["wheel"]
        before = reduce(o, tris)
        log(key, f"{k}: {before:,} -> {len(o.data.polygons):,} triangles")
    lo, hi = bounds([pieces["body"]])
    for k in ("body", "door_l", "door_r"):
        if k in pieces:
            drop_inner_glass(key, pieces[k], (lo + hi) / 2)
    lamps(spec, pieces["body"])
    for k in ("body", "cabin", "door_l", "door_r"):
        if k in pieces:
            cabin_inside(key, spec, pieces[k])
    color, orm, coat = palette(key, list(pieces.values()))
    occlusion(key, pieces, livery=any(f["vcol"] for f in spec["looks"].values()))
    material = car_material(key, color, orm, coat)
    for o in pieces.values():
        o.data.materials.clear()
        o.data.materials.append(material)
    if "cabin" in pieces:  # the cabin never moves apart from the body
        pieces["body"] = join("body", [pieces["body"], pieces.pop("cabin")])
    for k in PIECES[1:5]:
        pieces[k].name = k
        pivot(pieces[k])
    for k in PIECES[5:]:
        if k in pieces:
            pieces[k].name = k
            hinge(key, pieces[k])
    describe(key, pieces)
    preview(key, list(pieces.values()))
    empties = [seat(*s) for s in SEATS[key]]
    export(key, [*pieces.values(), *empties])
    log(key, f"built in {time.time() - t:.0f} s")


for key in [a for a in ARGS if a in PLAN] or list(PLAN):
    build(key, PLAN[key])
