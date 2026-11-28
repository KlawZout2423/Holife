"""Skinned Mixamo character FBX -> game GLB on the Rocketbox Bip01 rig.

Usage:
  blender -b --factory-startup --python tools/mixamo/build_avatar.py

Optional arguments after `--`: <character.fbx> <out.glb> <rocketbox_anim_dir>.
The character must be a Mixamo FBX with skin and packed textures. Its bones are
renamed to Bip01 names and the five core Rocketbox clips are retargeted onto it
at build time, so the game code sees the same rig and clip names as its Rocketbox
avatars.
"""
import sys, pathlib
import bpy

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from retarget_mixamo import TARGET_TO_SOURCE_SUFFIX, AIM_CHILD, retarget  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
REPO = HERE.parent.parent
SRC = pathlib.Path(argv[0]) if len(argv) > 0 else HERE / "characters/in/Ch01_nonPBR.fbx"
OUT = pathlib.Path(argv[1]) if len(argv) > 1 else REPO / "public/models/mixamo_ch01.glb"
ANIMS = pathlib.Path(argv[2]) if len(argv) > 2 else REPO.parent / "HoLife-rocketbox-spike/build/anims-v2"

CORE_CLIPS = [
    ("m_idle_neutral_01.max.fbx", "Idle"),
    ("m_walk_neutral_01.max.fbx", "Walk"),
    ("m_run_neutral_01.max.fbx", "Run"),
    ("m_run_fast_01.max.fbx", "Sprint"),
    ("m_sit_chair_breathe_01.max.fbx", "Sit"),
]
SOURCE_TO_TARGET = {suffix: target for target, suffix in TARGET_TO_SOURCE_SUFFIX}
# A Rocketbox crowd body is ~6.7k triangles. Keep the Mixamo bodies close to that so a crowd full of them stays
# within the visual-realism spec's +25% triangle gate, and 512px maps keep four bundles well under +25 MB of heap.
TEX_SIZE = 512
TARGET_TRIS = 8000


def assign(adt, action):
    adt.action = action
    if hasattr(adt, "action_slot") and adt.action_slot is None and getattr(action, "slots", None) and len(action.slots):
        adt.action_slot = action.slots[0]


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(SRC))
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
meshes = [o for o in bpy.data.objects if o.type == "MESH"]

# The Mixamo FBX importer leaves a 0.01 object scale and a +90 degree X rotation on the armature. Exporting that as
# the glTF root would lay the skinned mesh on its back and shrink it to 1.7 cm, unlike the Rocketbox bodies. Bake both
# into the armature data so the GLB root has an identity transform and the metres-sized mesh stands up in the game.
bpy.ops.object.select_all(action="DESELECT")
arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

# Rename bones and their vertex groups together. The extra Mixamo end bones get a
# Bip01-prefixed name too, so no node keeps a colon in the exported GLB.
renames = {}
for b in arm.data.bones:
    suffix = b.name.split(":", 1)[-1]
    renames[b.name] = SOURCE_TO_TARGET.get(suffix, f"Bip01 {suffix}")
for old, new in renames.items():
    if old in arm.data.bones:
        arm.data.bones[old].name = new
for o in meshes:
    for group in list(o.vertex_groups):
        if group.name in renames:
            group.name = renames[group.name]
for a in list(bpy.data.actions):                 # the FBX's 2-frame bind pose
    bpy.data.actions.remove(a, do_unlink=True)
if arm.animation_data:
    arm.animation_data_clear()

# Decimate before baking: the downloaded bodies are ~42k triangles against a Rocketbox crowd body's ~6.7k. Skin
# weights survive the modifier; it goes before the armature modifier so the reduced mesh is what gets deformed.
total_tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
ratio = min(1.0, TARGET_TRIS / max(1, total_tris))
if ratio < 1.0:
    for o in meshes:
        mod = o.modifiers.new("CrowdLOD", 'DECIMATE')
        mod.ratio = ratio
        o.modifiers.move(len(o.modifiers) - 1, 0)
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=mod.name)

# Small, clean materials: diffuse + normal only. 4K Mixamo maps would blow the
# mobile memory budget; specular/glossiness add little at this scale.
scaled = set()
for m in list(bpy.data.materials):
    old_nodes = [n for n in m.node_tree.nodes if n.type == "TEX_IMAGE" and n.image] if m.use_nodes else []
    images = [n.image for n in old_nodes]
    diffuse = next((im for im in images if "diffuse" in (im.name + im.filepath).lower()), None)
    normal = next((im for im in images if "normal" in (im.name + im.filepath).lower()), None)
    for im in images:
        if im in scaled:
            continue
        scaled.add(im)
        if max(im.size) > TEX_SIZE:
            im.scale(TEX_SIZE, TEX_SIZE)
        im.pack()
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = 0.75
    if diffuse:
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = diffuse
        nt.links.new(n.outputs["Color"], bsdf.inputs["Base Color"])
        if "hair" in m.name.lower() or "lash" in m.name.lower():
            rnd = nt.nodes.new("ShaderNodeMath")
            rnd.operation = "ROUND"
            nt.links.new(n.outputs["Alpha"], rnd.inputs[0])
            nt.links.new(rnd.outputs["Value"], bsdf.inputs["Alpha"])
            for attr, val in (("surface_render_method", "DITHERED"), ("blend_method", "CLIP")):
                try:
                    setattr(m, attr, val)
                except (AttributeError, TypeError):
                    pass
    if normal:
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = normal
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])

# Join parts that share a material: fewer draw calls per crowd body.
by_material = {}
for o in meshes:
    key = tuple(s.material.name for s in o.material_slots if s.material)
    by_material.setdefault(key, []).append(o)
for key, parts in by_material.items():
    if len(parts) < 2:
        continue
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
meshes = [o for o in bpy.data.objects if o.type == "MESH"]

# Keep the downloaded texture exactly as it is. outfits.dress() only touches materials named *_body, *_head or
# *_opacity; renaming them makes these avatars wear their own clothes and skin, as Mixamo shipped them.
for m in bpy.data.materials:
    m.name = (m.name.replace("_body", "_cloth").replace("_head", "_face").replace("_opacity", "_alpha"))

baked = []
for filename, name in CORE_CLIPS:
    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=str(ANIMS / filename))
    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    src = next((o for o in new_objs if o.type == "ARMATURE"), None)
    new_acts = [a for a in bpy.data.actions if a not in before_acts]
    act = next((a for a in new_acts if a.name.startswith("Bip01|")), None)
    if not src or not act:
        raise RuntimeError(f"{filename}: no Bip01 armature/action")
    for o in new_objs:
        if o is not src:
            bpy.data.objects.remove(o, do_unlink=True)
    assign(src.animation_data_create(), act)
    mapping = {b.name: b.name for b in arm.data.bones if b.name in src.data.bones}
    action, info = retarget(src, arm, mapping, name, root_bone="Bip01 Pelvis", aim_child=AIM_CHILD)
    baked.append((name, action, info))
    if src.name in bpy.data.objects:
        bpy.data.objects.remove(src, do_unlink=True)
    for a in new_acts:
        if a.name in bpy.data.actions:
            bpy.data.actions.remove(a, do_unlink=True)

if arm.animation_data is None:
    arm.animation_data_create()
arm.animation_data.action = None
for name, action, _ in baked:
    tr = arm.animation_data.nla_tracks.new()
    tr.name = name
    st = tr.strips.new(name, int(action.frame_range[0]), action)
    if hasattr(st, "action_slot") and st.action_slot is None and getattr(action, "slots", None) and len(action.slots):
        st.action_slot = action.slots[0]

bpy.ops.object.select_all(action="DESELECT")
for o in [arm] + meshes:
    o.select_set(True)
bpy.context.view_layer.objects.active = arm
OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(OUT), export_format="GLB", use_selection=True,
    export_animations=True, export_animation_mode="NLA_TRACKS",
    export_skins=True, export_morph=False, export_image_format="AUTO",
    export_yup=True, export_optimize_animation_size=True,
)
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
print("==== REPORT")
print(f"out: {OUT}")
print(f"kb: {OUT.stat().st_size // 1024}")
print(f"tris: {tris}")
print(f"meshes: {len(meshes)}")
print(f"materials: {len(bpy.data.materials)}")
print(f"bones: {len(arm.data.bones)}")
print(f"texture_size: {TEX_SIZE}")
for name, _, info in baked:
    print(f"clip: {name} {info}")
print("==== END")
