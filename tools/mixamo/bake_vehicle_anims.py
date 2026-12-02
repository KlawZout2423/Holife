"""Bake the 28 November vehicle/sleep FBX downloads into an animation-only GLB.

Usage:
  blender -b --factory-startup --python tools/mixamo/bake_vehicle_anims.py

Reads the copies in tools/.cache/mixamo_27_28 (made by
`python tools/build_27_28_assets.py anims`) and writes
public/models/anim/mixamo-drive.glb. The avatar GLB is read, never written.
Clip names are kept exactly as downloaded so the game can wire them to real
vehicle and sleep states. Prints one REPORT line per clip.
"""
import json
import pathlib
import sys

import bpy

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from retarget_mixamo import _fcurve_collections, bone_map, retarget  # noqa: E402

REPO = HERE.parent.parent
AVATAR = REPO / "public/models/male_adult_12.glb"
OUT = REPO / "public/models/anim/mixamo-drive.glb"
SRC = REPO / "tools/.cache/mixamo_27_28"

CLIPS = [
    ("Entering Car.fbx", "Entering Car"),
    ("Exiting Car.fbx", "Exiting Car"),
    ("Driving.fbx", "Driving"),
    ("Honking Horn.fbx", "Honking Horn"),
    ("Sleeping Idle.fbx", "Sleeping Idle"),
    ("Laying Sleeping.fbx", "Laying Sleeping"),
]

# The car slide in src/player.ts takes SLIDE = 1.1 s. The downloaded clips hold a long idle tail; scaling the whole
# action keeps every first/last pose and makes the visible move happen while the feet are still at the door.
RETIME = {"Entering Car": 1.1, "Exiting Car": 1.1}


def retime(action, seconds):
    """Linearly map an action's key times (and Bezier handles) onto `seconds` at the bake's 30 FPS."""
    curves = [fc for coll in _fcurve_collections(action) for fc in coll]
    keys = [kp for fc in curves for kp in fc.keyframe_points]
    if not keys:
        return
    lo = min(kp.co.x for kp in keys)
    hi = max(kp.co.x for kp in keys)
    if hi <= lo:
        return
    to_lo = 1.0
    # glTF exports an action starting at frame 1 with duration end_frame / fps (165 frames -> 5.5 s).
    to_hi = seconds * bpy.context.scene.render.fps
    for fc in curves:
        for kp in fc.keyframe_points:
            for point in (kp.co, kp.handle_left, kp.handle_right):
                point.x = to_lo + (point.x - lo) / (hi - lo) * (to_hi - to_lo)
        fc.update()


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
for a in list(bpy.data.actions):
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
    for o in new_objs:
        if o is not src:
            bpy.data.objects.remove(o, do_unlink=True)
    assign(src.animation_data_create(), act_src)
    mapping = bone_map(src, tgt)
    if len(mapping) < 50:
        report.append({"clip": name, "file": filename, "error": f"only {len(mapping)} bones mapped"})
        continue
    action, info = retarget(src, tgt, mapping, name)
    if name in RETIME:
        retime(action, RETIME[name])
        info["retimed_s"] = RETIME[name]
    report.append({"clip": name, "file": filename, "bones": len(mapping), **info})
    baked.append((name, action))
    if src.name in bpy.data.objects:
        bpy.data.objects.remove(src, do_unlink=True)
    for a in new_acts:
        if a.name in bpy.data.actions:
            bpy.data.actions.remove(a, do_unlink=True)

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
if len(baked) != len(CLIPS):
    raise RuntimeError(f"only {len(baked)}/{len(CLIPS)} clips baked: {report}")
print("==== REPORT")
print(f"out: {OUT}")
print(f"kb: {OUT.stat().st_size // 1024}")
print(f"bones: {len(tgt.data.bones)}")
print(f"fps: {bpy.context.scene.render.fps}")
print(f"clips: {[name for name, _ in baked]}")
for r in report:
    print(f"clip: {json.dumps(r)}")
print("==== END")
