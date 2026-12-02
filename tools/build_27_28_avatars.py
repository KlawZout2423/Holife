r"""Convert the two 27/28 Nov downloaded GLBs into Rocketbox-compatible crowd avatars.

Inputs (read-only, in Downloads):
  samanta_03.glb            unrigged, ~1.07M triangles, one embedded JPEG, long axis in Blender Z
  indian_man_in_suit.glb    skinned Mixamo-style rig, ~78.5k triangles, ~3.3 m tall

Outputs:
  public/models/mixamo_samanta.glb
  public/models/mixamo_indian_suit.glb

Both get Bip01 bone names, the five core Rocketbox clips retargeted from
HoLife-rocketbox-spike/build/anims-v2, <=12k triangles, <=512px embedded textures,
a ~1.78 m standing height, feet at glTF y=0 and the crowd's facing. Rebuild:

  & "C:\Program Files\Blender Foundation\Blender 5.1\blender.exe" -b --factory-startup --python tools/build_27_28_avatars.py
"""
import json
import math
import pathlib
import re
import sys
import bpy
from mathutils import Vector
from mathutils.kdtree import KDTree

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "mixamo"))
from retarget_mixamo import TARGET_TO_SOURCE_SUFFIX, AIM_CHILD, retarget  # noqa: E402

REPO = HERE.parent
DOWNLOADS = pathlib.Path(r"C:\Users\Eugene\Downloads")
ANIMS = REPO.parent / "HoLife-rocketbox-spike/build/anims-v2"
# The shop attendant is a woman: pick the closest Rocketbox female body rather than forcing a male donor's proportions.
FEMALE_DONORS = [
    "female_adult_08.glb", "female_adult_12.glb", "female_party_02.glb", "business_female_01.glb",
]

JOBS = [
    ("samanta_03.glb", REPO / "public/models/mixamo_samanta.glb"),
    ("indian_man_in_suit.glb", REPO / "public/models/mixamo_indian_suit.glb"),
]
CORE_CLIPS = [
    ("m_idle_neutral_01.max.fbx", "Idle"),
    ("m_walk_neutral_01.max.fbx", "Walk"),
    ("m_run_neutral_01.max.fbx", "Run"),
    ("m_run_fast_01.max.fbx", "Sprint"),
    ("m_sit_chair_breathe_01.max.fbx", "Sit"),
]
SOURCE_TO_TARGET = {suffix: target for target, suffix in TARGET_TO_SOURCE_SUFFIX}
TEX_SIZE = 512
TARGET_TRIS = 12000
HEIGHT = 1.78


def select_only(objects, active):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


def mesh_objects():
    return [o for o in bpy.data.objects if o.type == "MESH"]


def tri_count(objects):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in objects)


def clear_actions(arm):
    if arm.animation_data:
        arm.animation_data_clear()
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a, do_unlink=True)


def normalize_rig(arm, meshes, height=HEIGHT):
    """Scale and ground a skinned import in one shared world space, preserving its weights."""
    for o in meshes:
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = world
    arm_world = arm.matrix_world.copy()
    if arm.parent:
        arm.parent = None
        arm.matrix_world = arm_world

    pts = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    zmin, zmax = min(p.z for p in pts), max(p.z for p in pts)
    xmin, xmax = min(p.x for p in pts), max(p.x for p in pts)
    ymin, ymax = min(p.y for p in pts), max(p.y for p in pts)
    s = height / (zmax - zmin)
    shift = Vector((-(xmin + xmax) * 0.5 * s, -(ymin + ymax) * 0.5 * s, -zmin * s))

    for o in meshes:
        world = o.matrix_world.copy()
        for v in o.data.vertices:
            v.co = shift + s * (world @ v.co)
        o.data.update()
        o.matrix_world.identity()

    select_only([arm], arm)
    bpy.ops.object.mode_set(mode="EDIT")
    for eb in arm.data.edit_bones:
        eb.head = shift + s * (arm_world @ eb.head)
        eb.tail = shift + s * (arm_world @ eb.tail)
    bpy.ops.object.mode_set(mode="OBJECT")
    arm.matrix_world.identity()

    for o in meshes:
        o.parent = arm
        o.matrix_parent_inverse.identity()
    return s, round(zmax - zmin, 4)


def normalize_vertices(objects, height=HEIGHT):
    """Bake each object's world matrix into its vertices, then scale/translate in place.

    Used for the unrigged scan, whose glTF nodes carry rotations and offsets. Working on vertex
    coordinates directly avoids transform_apply reordering a rotated object's data.
    """
    for o in objects:
        m = o.matrix_world.copy()
        for v in o.data.vertices:
            v.co = m @ v.co
        o.matrix_world.identity()
    pts = [v.co for o in objects for v in o.data.vertices]
    zmin, zmax = min(p.z for p in pts), max(p.z for p in pts)
    xmin, xmax = min(p.x for p in pts), max(p.x for p in pts)
    ymin, ymax = min(p.y for p in pts), max(p.y for p in pts)
    s = height / (zmax - zmin)
    t = Vector((-(xmin + xmax) * 0.5 * s, -(ymin + ymax) * 0.5 * s, -zmin * s))
    for o in objects:
        for v in o.data.vertices:
            v.co = s * v.co + t
        o.data.update()
    return s, round(zmax - zmin, 4)


def decimate(objects, target=TARGET_TRIS):
    """Reduce to target triangles; scan parts often stop early, so repeat with the remaining ratio."""
    total = tri_count(objects)
    for _ in range(8):
        current = tri_count(objects)
        if current <= target:
            break
        ratio = max(0.001, target / current)
        for o in objects:
            if not o.data.polygons:
                continue
            mod = o.modifiers.new("CrowdLOD", "DECIMATE")
            mod.ratio = ratio
            mod.use_collapse_triangulate = True
            o.modifiers.move(len(o.modifiers) - 1, 0)
            select_only([o], o)
            bpy.ops.object.modifier_apply(modifier=mod.name)
        if tri_count(objects) >= current:
            break
    return total, tri_count(objects)


def rotate_z(objects, radians):
    c, s = math.cos(radians), math.sin(radians)
    for o in objects:
        for v in o.data.vertices:
            x, y = v.co.x, v.co.y
            v.co.x, v.co.y = c * x - s * y, s * x + c * y
        o.data.update()


def weld(objects, threshold=0.01):
    """Merge the scan's duplicated part boundaries and drop loose geometry in edit mode."""
    for o in objects:
        select_only([o], o)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=threshold)
        bpy.ops.mesh.delete_loose()
        bpy.ops.object.mode_set(mode="OBJECT")


def parent_to_armature(o, arm):
    world = o.matrix_world.copy()
    o.parent = arm
    o.matrix_parent_inverse = arm.matrix_world.inverted()
    o.matrix_world = world
    if not any(m.type == "ARMATURE" and m.object == arm for m in o.modifiers):
        mod = o.modifiers.new("Armature", "ARMATURE")
        mod.object = arm


def import_objects(path, exclude=()):
    """Import a GLB and return the objects it added."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    return [o for o in bpy.data.objects if o not in before and o not in exclude]


def donor_fit(body, meshes):
    """Mean nearest-surface distance from the scan to a donor, used to pick a matched body."""
    pts = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices if o.data.vertices]
    if not pts:
        return float("inf")
    zmin, zmax = min(p.z for p in pts), max(p.z for p in pts)
    xmin, xmax = min(p.x for p in pts), max(p.x for p in pts)
    ymin, ymax = min(p.y for p in pts), max(p.y for p in pts)
    s = HEIGHT / (zmax - zmin)
    shift = Vector((-(xmin + xmax) * 0.5 * s, -(ymin + ymax) * 0.5 * s, -zmin * s))
    aligned = [s * p + shift for p in pts]
    tree = KDTree(len(aligned))
    for i, p in enumerate(aligned):
        tree.insert(p, i)
    tree.balance()
    sample = [body.matrix_world @ v.co for v in body.data.vertices]
    step = max(1, len(sample) // 4000)
    sample = sample[::step]
    return sum(tree.find(p)[2] for p in sample) / len(sample)


def pick_female_donor(body):
    best = None
    for name in FEMALE_DONORS:
        added = import_objects(REPO / "public/models" / name)
        meshes = [o for o in added if o.type == "MESH" and o.data.vertices]
        arms = [o for o in added if o.type == "ARMATURE"]
        clean = arms and all(b.name == "Bip01" or b.name.startswith("Bip01 ") for b in arms[0].data.bones)
        score = donor_fit(body, meshes) if clean else float("inf")
        print(f"donor {name}: surface distance {score if clean else 'unusable rig'}")
        for o in added:
            bpy.data.objects.remove(o, do_unlink=True)
        if best is None or score < best[0]:
            best = (score, name)
    if best is None:
        raise RuntimeError("no female donor found")
    print(f"donor chosen: {best[1]}")
    return import_objects(REPO / "public/models" / best[1])


def transfer_weights(body, donors, neighbors=12, smooth_iterations=6, smooth_strength=0.5):
    """Transfer normalized weights by inverse-distance blend, then smooth them across the mesh."""
    src_verts = []
    for donor in donors:
        if donor.type != "MESH":
            continue
        for v in donor.data.vertices:
            weights = [(donor.vertex_groups[g.group].name, g.weight) for g in v.groups]
            if weights:
                src_verts.append((donor.matrix_world @ v.co, weights))
    tree = KDTree(len(src_verts))
    for i, (p, _) in enumerate(src_verts):
        tree.insert(p, i)
    tree.balance()
    for g in list(body.vertex_groups):
        body.vertex_groups.remove(g)
    for name in sorted({n for _, ws in src_verts for n, _ in ws}):
        body.vertex_groups.new(name=name)
    weights = []
    for v in body.data.vertices:
        acc = {}
        for _, idx, dist in tree.find_n(body.matrix_world @ v.co, neighbors):
            # A soft inverse-distance vote avoids the hard seams left by copying only the single nearest donor.
            vote = 1.0 / (dist + 0.02) ** 2
            for name, weight in src_verts[idx][1]:
                acc[name] = acc.get(name, 0.0) + weight * vote
        weights.append(normalize_weights(acc))
    write_weights(body, weights)
    smooth_weights([body], iterations=smooth_iterations, strength=smooth_strength)


def normalize_weights(weights):
    """Keep the four strongest influences and renormalize; glTF stores four per vertex."""
    top = sorted(((k, v) for k, v in weights.items() if v > 1e-6), key=lambda kv: -kv[1])[:4]
    total = sum(v for _, v in top)
    if total < 1e-8:
        return {}
    return {k: v / total for k, v in top}


def smooth_weights(objects, iterations=6, strength=0.5):
    """Laplacian-smooth skin weights over each mesh's edges, preserving every vertex and triangle.

    Vertices at the same position but split for UVs, materials or meshes are welded for the weight solve:
    they receive one averaged weight after every round, so an edge smoothing pass cannot reopen a seam.
    """
    meshes = [o for o in objects if o.type == "MESH" and o.data.vertices]
    if not meshes:
        return
    adjacency = []
    current = []
    for o in meshes:
        adj = [set() for _ in o.data.vertices]
        for e in o.data.edges:
            a, b = e.vertices
            adj[a].add(b)
            adj[b].add(a)
        adjacency.append(adj)
        current.append([
            {o.vertex_groups[g.group].name: g.weight for g in v.groups}
            for v in o.data.vertices
        ])

    # 1e-5 m rounding: only vertices occupying the same point are welded, never real neighbours.
    by_position = {}
    for mi, o in enumerate(meshes):
        for vi, v in enumerate(o.data.vertices):
            by_position.setdefault(tuple(round(c, 5) for c in v.co), []).append((mi, vi))
    welded = [group for group in by_position.values() if len(group) > 1]

    for _ in range(iterations):
        nxt = []
        for mi, o in enumerate(meshes):
            smoothed = []
            for i, w in enumerate(current[mi]):
                neighbours = [current[mi][j] for j in adjacency[mi][i] if current[mi][j]]
                if not w or not neighbours:
                    smoothed.append(w)
                    continue
                mixed = {}
                for name in set(w) | set().union(*(set(n) for n in neighbours)):
                    avg = sum(n.get(name, 0.0) for n in neighbours) / len(neighbours)
                    mixed[name] = (1 - strength) * w.get(name, 0.0) + strength * avg
                smoothed.append(normalize_weights(mixed))
            nxt.append(smoothed)
        current = nxt
        # Welding comes last so the final pass leaves identical weights at every split vertex.
        for group in welded:
            total = {}
            for mi, vi in group:
                for name, w in current[mi][vi].items():
                    total[name] = total.get(name, 0.0) + w / len(group)
            avg = normalize_weights(total)
            for mi, vi in group:
                current[mi][vi] = avg

    for o, weights in zip(meshes, current):
        write_weights(o, weights)


def write_weights(o, weights):
    names = sorted({name for w in weights for name in w})
    existing = {g.name: g for g in o.vertex_groups}
    for name in names:
        if name not in existing:
            existing[name] = o.vertex_groups.new(name=name)
    for g in o.vertex_groups:
        if g.name not in names:
            o.vertex_groups.remove(g)
    for i, w in enumerate(weights):
        for name, group in existing.items():
            if name in names:
                group.add([i], w.get(name, 0.0), "REPLACE")


def join(objects):
    if len(objects) < 2:
        return objects[0]
    select_only(objects, objects[0])
    bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def shrink_images():
    for im in bpy.data.images:
        if im.source != "FILE":
            continue
        try:
            if max(im.size) > TEX_SIZE:
                im.scale(TEX_SIZE, TEX_SIZE)
            im.pack()
        except RuntimeError as exc:
            print(f"WARNING: cannot shrink {im.name}: {exc}")


def assign(adt, action):
    adt.action = action
    if hasattr(adt, "action_slot") and adt.action_slot is None and getattr(action, "slots", None) and len(action.slots):
        adt.action_slot = action.slots[0]


def retarget_clips(arm):
    """Bake the five Rocketbox FBX clips onto arm; returns report lines."""
    baked, info_lines = [], []
    for filename, name in CORE_CLIPS:
        before_objs, before_acts = set(bpy.data.objects), set(bpy.data.actions)
        bpy.ops.import_scene.fbx(filepath=str(ANIMS / filename))
        new_objs = [o for o in bpy.data.objects if o not in before_objs]
        src = next((o for o in new_objs if o.type == "ARMATURE"), None)
        new_acts = [a for a in bpy.data.actions if a not in before_acts]
        # A target rig already named Bip01 makes the FBX armature/action "Bip01.001", so take the
        # action the importer assigned to the new armature instead of matching a fixed prefix.
        act = src.animation_data.action if src and src.animation_data else None
        if act is None and src:
            act = next((a for a in new_acts if a.name.startswith(src.name + "|")), None)
        if not src or not act:
            raise RuntimeError(f"{filename}: no Bip01 armature/action")
        for o in new_objs:
            if o is not src:
                bpy.data.objects.remove(o, do_unlink=True)
        assign(src.animation_data_create(), act)
        mapping = {b.name: b.name for b in arm.data.bones if b.name in src.data.bones}
        action, info = retarget(src, arm, mapping, name, root_bone="Bip01 Pelvis", aim_child=AIM_CHILD)
        baked.append((name, action))
        info_lines.append(f"clip: {name} {info}")
        if src.name in bpy.data.objects:
            bpy.data.objects.remove(src, do_unlink=True)
        for a in new_acts:
            if a.name in bpy.data.actions:
                bpy.data.actions.remove(a, do_unlink=True)
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = None
    for name, action in baked:
        tr = arm.animation_data.nla_tracks.new()
        tr.name = name
        st = tr.strips.new(name, int(action.frame_range[0]), action)
        if hasattr(st, "action_slot") and st.action_slot is None and getattr(action, "slots", None) and len(action.slots):
            st.action_slot = action.slots[0]
    return info_lines


def export(out, arm, meshes):
    out.parent.mkdir(parents=True, exist_ok=True)
    select_only([arm] + meshes, arm)
    bpy.ops.export_scene.gltf(
        filepath=str(out), export_format="GLB", use_selection=True,
        export_animations=True, export_animation_mode="NLA_TRACKS",
        export_skins=True, export_morph=False, export_image_format="AUTO",
        export_yup=True, export_optimize_animation_size=True,
    )


def image_dims(raw):
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        return (int.from_bytes(raw[16:20], "big"), int.from_bytes(raw[20:24], "big"))
    if raw[:2] == b"\xff\xd8":
        i = 2
        while i + 9 < len(raw):
            if raw[i] != 0xff:
                i += 1
                continue
            marker = raw[i + 1]
            if marker == 0xff:
                i += 1
                continue
            if marker == 0xd8 or marker == 0xd9 or 0xd0 <= marker <= 0xd7:
                i += 2
                continue
            if marker == 0xda:
                break
            length = int.from_bytes(raw[i + 2:i + 4], "big")
            if 0xc0 <= marker <= 0xcf and marker not in (0xc4, 0xc8, 0xcc):
                return (int.from_bytes(raw[i + 7:i + 9], "big"), int.from_bytes(raw[i + 5:i + 7], "big"))
            i += 2 + length
    return None


def glb_stats(out):
    data = out.read_bytes()
    pos, j, blob = 12, None, b""
    while pos + 8 <= len(data):
        size = int.from_bytes(data[pos:pos + 4], "little")
        kind = int.from_bytes(data[pos + 4:pos + 8], "little")
        pos += 8
        chunk = data[pos:pos + size]
        if kind == 0x4e4f534a:
            j = json.loads(chunk)
        elif kind == 0x004e4942:
            blob = chunk
        pos += size
    tris = 0
    ys = []
    for mesh in j.get("meshes", []):
        for prim in mesh["primitives"]:
            acc = j["accessors"][prim.get("indices", prim["attributes"]["POSITION"])]
            tris += acc["count"] // 3
            pos_acc = j["accessors"][prim["attributes"]["POSITION"]]
            ys.extend([pos_acc["min"][1], pos_acc["max"][1]])
    textures = []
    for im in j.get("images", []):
        view = j["bufferViews"][im["bufferView"]]
        start = view.get("byteOffset", 0)
        textures.append(image_dims(blob[start:start + view["byteLength"]]))
    external = sum("uri" in x for x in j.get("buffers", []) + j.get("images", []))
    return {
        "tris": tris,
        "clips": [a.get("name") for a in j.get("animations", [])],
        "bones": len(j["skins"][0]["joints"]) if j.get("skins") else 0,
        "textures": textures,
        "y": (min(ys), max(ys)),
        "external": external,
    }


def show_report(out, arm, meshes, before, scale, source_height, extra):
    s = glb_stats(out)
    print("==== REPORT")
    print(f"out: {out}")
    print(f"bytes: {out.stat().st_size}")
    print(f"tris: {before} -> {s['tris']}")
    print(f"meshes: {len(meshes)} bones: {s['bones']}")
    print(f"height_m: {source_height} -> {HEIGHT} (scale {scale:.4f}), glTF y={s['y']}")
    print(f"textures: {s['textures']} external_uris: {s['external']}")
    print(f"clips: {s['clips']}")
    for line in extra:
        print(line)
    print("==== END")


def build_samanta(src, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src))
    parts = mesh_objects()
    scale, source_height = normalize_vertices(parts)
    # The source face points toward Blender +Y; crowd rigs face Blender -Y (glTF +Z).
    rotate_z(parts, math.pi)

    # The scan has many duplicate boundary vertices from the source's 11-part split. Weld them
    # first; otherwise Blender's decimator bottoms out around 22k triangles.
    body = join(parts)
    weld([body], threshold=0.01)
    before = tri_count([body])
    decimate([body], target=11000)

    # A matched Rocketbox female donor carries accurate Bip01 weights. Compare candidate bodies
    # against the scan and use a soft nearest-surface vote so the transferred bind has no hard seams.
    added = pick_female_donor(body)
    donor_meshes = [o for o in added if o.type == "MESH" and o.data.vertices]
    arm = next(o for o in added if o.type == "ARMATURE")
    # Keep the donor's object transform: baking it into its bones puts a 120-degree rotation on
    # Bip01 Pelvis and makes the exported mesh stand along glTF X instead of glTF Y.
    clear_actions(arm)
    bpy.context.view_layer.update()
    transfer_weights(body, donor_meshes, smooth_iterations=22, smooth_strength=0.7)
    for o in donor_meshes:
        bpy.data.objects.remove(o, do_unlink=True)

    # The transferred groups are the only weights; parent without moving the mesh.
    parent_to_armature(body, arm)

    shrink_images()
    info = retarget_clips(arm)
    export(out, arm, [body])
    show_report(out, arm, [body], before, scale, source_height, info)


def build_indian(src, out):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src))
    # The importer creates a helper icosphere for the source's light; it is not part of the avatar.
    for o in list(mesh_objects()):
        if not [m for m in o.modifiers if m.type == "ARMATURE"]:
            bpy.data.objects.remove(o, do_unlink=True)
    parts = mesh_objects()
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    # Sketchfab wrapped the rig in a 1.83x empty. Bake that scale into the meshes and bones so the
    # exported armature has no stray root transform.
    scale, source_height = normalize_rig(arm, parts)
    before, _ = decimate(parts)

    renames = {}
    for b in arm.data.bones:
        if b.name == "_rootJoint":
            renames[b.name] = "Bip01"
        else:
            base = re.sub(r"_\d+$", "", b.name)
            renames[b.name] = SOURCE_TO_TARGET.get(base, f"Bip01 {base}")
    for old, new in renames.items():
        if old in arm.data.bones:
            arm.data.bones[old].name = new
    for o in parts:
        for g in o.vertex_groups:
            if g.name in renames:
                g.name = renames[g.name]
    # The Mixamo source skin is sound but decimation and renamed groups leave small seams; smooth
    # weights over the existing edges without moving any vertex or texture.
    smooth_weights(parts)

    # Drop the source's single-frame bind-pose animation before baking the five real clips.
    clear_actions(arm)
    shrink_images()
    info = retarget_clips(arm)
    export(out, arm, parts)
    show_report(out, arm, parts, before, scale, source_height, info)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    jobs = [job for job in JOBS if not args or any(a in job[0] for a in args)]
    for filename, out in jobs:
        src = DOWNLOADS / filename
        if not src.exists():
            raise FileNotFoundError(src)
        if not ANIMS.exists():
            raise FileNotFoundError(ANIMS)
        print(f"==== BUILD {filename} -> {out}")
        if filename.startswith("samanta"):
            build_samanta(src, out)
        else:
            build_indian(src, out)


if __name__ == "__main__":
    main()
