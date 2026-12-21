"""Bake the Mixamo FBX downloads into one animation-only GLB on the Rocketbox rig.

Usage:
  blender -b --factory-startup --python tools/mixamo/bake_anims.py

Optional arguments after `--`: <avatar.glb> <out.glb> <set>. Defaults are the repo's
male_adult_12.glb and public/models/anim/mixamo-extra.glb; <set> is `extra` (in/, the
first eleven) or `life` (life/in/, the 29 November downloads, into mixamo-life.glb by
default). The life set's jump and climb are baked in place with their root path in
the report and in life/report.json (retarget_mixamo.py travel="root").

The existing avatar GLBs are read but never written. Only the new animation GLB
is created. Prints a REPORT block with one line per clip.
"""
import json, sys, pathlib
import bpy

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from retarget_mixamo import bone_map, retarget  # noqa: E402

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
REPO = HERE.parent.parent
SET = argv[2] if len(argv) > 2 else "extra"
AVATAR = pathlib.Path(argv[0]) if len(argv) > 0 and argv[0] else REPO / "public/models/male_adult_12.glb"
OUT = pathlib.Path(argv[1]) if len(argv) > 1 and argv[1] else REPO / f"public/models/anim/mixamo-{SET}.glb"
SRC = HERE / "in" if SET == "extra" else HERE / SET / "in"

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

# The 29 November downloads (life/in/): moves every body can borrow (talk, wave, jump, climb), conversation gestures,
# sitting, being hit, and dances. Left out on purpose: the guns and rifle clips, the groin kick, smoking, the torch
# turn and the crouch-walk. "root": the game carries the body through it (retarget_mixamo.py travel="root").
LIFE_CLIPS = [
    ("Jumping.fbx", "Jumping", "root"),
    ("Jumping Down (2).fbx", "JumpDown2", "root"),
    ("Climbing To Top.fbx", "ClimbUp", "root"),
    ("Talking.fbx", "Talking"),
    ("Waving.fbx", "Waving"),
    ("Acknowledging.fbx", "Acknowledging"),
    ("Head Gesture.fbx", "HeadGesture"),
    ("Happy Hand Gesture.fbx", "HappyHand"),
    ("Dismissing Gesture.fbx", "Dismissing"),
    ("Pointing.fbx", "Pointing"),
    ("Counting.fbx", "Counting"),
    ("Fist Pump.fbx", "FistPump"),
    ("Terrified.fbx", "Terrified"),
    ("Seated Idle.fbx", "SeatedIdle"),
    ("Dodge While Sitting.fbx", "SeatedDodge"),
    ("Light Hit To Head.fbx", "HitLight"),
    ("Medium Hit To Head.fbx", "HitHead"),
    ("Fall Flat.fbx", "FallFlat"),
    ("Punching.fbx", "Punching"),
    ("Mma Kick.fbx", "MmaKick"),
    ("Running To Stop.fbx", "RunToStop"),
    ("Standing Turn Right 90.fbx", "TurnRight90"),
    ("Flair.fbx", "Flair"),
    ("Breakdance Ready.fbx", "BreakReady"),
    ("Breakdance Freeze Var 3.fbx", "BreakFreeze"),
    ("Breakdance Ending 1.fbx", "BreakEnd"),
]
if SET == "life":
    CLIPS = LIFE_CLIPS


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
for entry in CLIPS:
    filename, name = entry[0], entry[1]
    travel = entry[2] if len(entry) > 2 else "horizontal"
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
    action, info = retarget(src, tgt, mapping, name, travel=travel)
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
    print(f"clip: { {k: v for k, v in r.items() if k != 'path'} }")
if SET != "extra":
    (HERE / SET / "report.json").write_text(json.dumps(report, indent=1))
    print(f"report: {HERE / SET / 'report.json'}")
print("==== END")
