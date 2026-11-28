"""Bake the Mixamo FBX downloads into one animation-only GLB on the Rocketbox rig.

Usage:
  blender -b --factory-startup --python tools/mixamo/bake_anims.py

Optional arguments after `--`: <avatar.glb> <out.glb>. Defaults are the repo's
male_adult_12.glb and public/models/anim/mixamo-extra.glb.

The existing avatar GLBs are read but never written. Only the new animation GLB
is created. Prints a REPORT block with one line per clip.
"""
import sys, pathlib
import bpy

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from retarget_mixamo import bone_map, retarget  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
REPO = HERE.parent.parent
AVATAR = pathlib.Path(argv[0]) if len(argv) > 0 else REPO / "public/models/male_adult_12.glb"
OUT = pathlib.Path(argv[1]) if len(argv) > 1 else REPO / "public/models/anim/mixamo-extra.glb"
SRC = HERE / "in"

# Priority order. The 109.89 MB Jumping Down.fbx is a skinned duplicate of (1).
CLIPS = [
    ("Sitting.fbx", "Sit2"),
    ("Stepping Backward.fbx", "BackStep"),
    ("Pick Fruit.fbx", "PickFruit"),
    ("Jumping Down (1).fbx", "JumpDown"),
    ("Female Sitting Pose.fbx", "SitPose"),
    ("Bboy Hip Hop Move.fbx", "Bboy"),
    ("Boxing.fbx", "Boxing"),
    ("Dying.fbx", "Dying"),
    ("Male Standing Pose.fbx", "StandPose"),
    ("Receiving An Uppercut.fbx", "Uppercut"),
    ("Taunt.fbx", "Taunt"),
]


def assign(adt, action):
    adt.action = action
    if hasattr(adt, "action_slot") and adt.action_slot is None and getattr(action, "slots", None) and len(action.slots):
        adt.action_slot = action.slots[0]


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(AVATAR))
tgt = next(o for o in bpy.data.objects if o.type == "ARMATURE")
keep_world = tgt.matrix_world.copy()
for o in list(bpy.data.objects):
    if o is not tgt:
        bpy.data.objects.remove(o, do_unlink=True)
tgt.parent = None
tgt.matrix_world = keep_world
for a in list(bpy.data.actions):                 # Idle/Walk/Run/Sprint/Sit from the avatar
    bpy.data.actions.remove(a, do_unlink=True)
if tgt.animation_data:
    tgt.animation_data_clear()
bpy.context.scene.render.fps = 30

baked = []
report = []
for filename, name in CLIPS:
    before_objs = set(bpy.data.objects)
    before_acts = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=str(SRC / filename))
    new_objs = [o for o in bpy.data.objects if o not in before_objs]
    src = next((o for o in new_objs if o.type == "ARMATURE"), None)
    new_acts = [a for a in bpy.data.actions if a not in before_acts]
    act_src = next((a for a in new_acts if "Footsteps" not in a.name), None)
    if not src or not act_src:
        report.append({"clip": name, "file": filename, "error": "no armature/action"})
        continue
    for o in new_objs:                            # Dying.fbx carries two stray meshes
        if o is not src:
            bpy.data.objects.remove(o, do_unlink=True)
    assign(src.animation_data_create(), act_src)
    mapping = bone_map(src, tgt)
    action, info = retarget(src, tgt, mapping, name)
    report.append({"clip": name, "file": filename, **info})
    baked.append((name, action))
    if src.name in bpy.data.objects:
        bpy.data.objects.remove(src, do_unlink=True)
    for a in new_acts:
        if a.name in bpy.data.actions:
            bpy.data.actions.remove(a, do_unlink=True)

# One NLA track per clip -> one glTF animation per clip.
if tgt.animation_data is None:
    tgt.animation_data_create()
tgt.animation_data.action = None
for name, action in baked:
    tr = tgt.animation_data.nla_tracks.new()
    tr.name = name
    st = tr.strips.new(name, int(action.frame_range[0]), action)
    if hasattr(st, "action_slot") and st.action_slot is None and getattr(action, "slots", None) and len(action.slots):
        st.action_slot = action.slots[0]

bpy.ops.object.select_all(action="DESELECT")
tgt.select_set(True)
bpy.context.view_layer.objects.active = tgt
OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(OUT), export_format="GLB", use_selection=True,
    export_animations=True, export_animation_mode="NLA_TRACKS",
    export_skins=False, export_morph=False, export_yup=True,
    export_optimize_animation_size=True,
)
print("==== REPORT")
print(f"out: {OUT}")
print(f"kb: {OUT.stat().st_size // 1024}")
print(f"bones: {len(tgt.data.bones)}")
print(f"fps: {bpy.context.scene.render.fps}")
print(f"clips: {[name for name, _ in baked]}")
for r in report:
    print(f"clip: {r}")
print("==== END")
