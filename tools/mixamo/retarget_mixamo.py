"""World-space animation retarget: Mixamo `mixamorig:*` FBX -> Rocketbox `Bip01*` rig.

Adapted from HoLife-rocketbox-spike/tools/retarget.py (numeric retarget by the
project author). The differences are a Mixamo bone map, Rocketbox aim children,
a configurable root bone, and horizontal-only travel removal so sitting/jumping
clips keep their vertical motion.

For every mapped bone and frame:
    delta(f)      = R_src_world(f) * R_src_rest^-1          (turn from rest)
    R_tgt_world   = delta(f) * A * R_tgt_rest               (A aligns the rests)
then converted to each target pose bone's local basis, parents first. The pelvis
also gets the source's offset from rest, scaled by the pelvis-height ratio; the
clip's horizontal start->end travel is removed so gestures play on the spot.
"""
import bpy
from mathutils import Quaternion, Vector

# Rocketbox target bone -> Mixamo bone suffix (the namespace varies: mixamorig:,
# mixamorig12:, mixamorig4: ...), so the prefix is found on the imported source.
TARGET_TO_SOURCE_SUFFIX = [
    ("Bip01 Pelvis", "Hips"),
    ("Bip01 Spine", "Spine"), ("Bip01 Spine1", "Spine1"), ("Bip01 Spine2", "Spine2"),
    ("Bip01 Neck", "Neck"), ("Bip01 Head", "Head"),
]
FINGERS = (
    ("Finger0", ("HandThumb1", "HandThumb2", "HandThumb3")),
    ("Finger1", ("HandIndex1", "HandIndex2", "HandIndex3")),
    ("Finger2", ("HandMiddle1", "HandMiddle2", "HandMiddle3")),
    ("Finger3", ("HandRing1", "HandRing2", "HandRing3")),
    ("Finger4", ("HandPinky1", "HandPinky2", "HandPinky3")),
)
for side, mix_side in (("L", "Left"), ("R", "Right")):
    TARGET_TO_SOURCE_SUFFIX += [
        (f"Bip01 {side} Clavicle", f"{mix_side}Shoulder"),
        (f"Bip01 {side} UpperArm", f"{mix_side}Arm"),
        (f"Bip01 {side} Forearm", f"{mix_side}ForeArm"),
        (f"Bip01 {side} Hand", f"{mix_side}Hand"),
        (f"Bip01 {side} Thigh", f"{mix_side}UpLeg"),
        (f"Bip01 {side} Calf", f"{mix_side}Leg"),
        (f"Bip01 {side} Foot", f"{mix_side}Foot"),
        (f"Bip01 {side} Toe0", f"{mix_side}ToeBase"),
    ]
    for target_finger, source_fingers in FINGERS:
        for i, sfx in enumerate(source_fingers):
            TARGET_TO_SOURCE_SUFFIX.append((f"Bip01 {side} {target_finger}{i if i else ''}", f"{mix_side}{sfx}"))

# Which child defines a bone's pointing direction (target-side names).
AIM_CHILD = {
    "Bip01 Pelvis": "Bip01 Spine", "Bip01 Spine": "Bip01 Spine1",
    "Bip01 Spine1": "Bip01 Spine2", "Bip01 Spine2": "Bip01 Neck",
    "Bip01 Neck": "Bip01 Head",
}
for side in ("L", "R"):
    AIM_CHILD.update({
        f"Bip01 {side} Clavicle": f"Bip01 {side} UpperArm",
        f"Bip01 {side} UpperArm": f"Bip01 {side} Forearm",
        f"Bip01 {side} Forearm": f"Bip01 {side} Hand",
        f"Bip01 {side} Hand": f"Bip01 {side} Finger2",
        f"Bip01 {side} Thigh": f"Bip01 {side} Calf",
        f"Bip01 {side} Calf": f"Bip01 {side} Foot",
        f"Bip01 {side} Foot": f"Bip01 {side} Toe0",
    })
    for first, second in (("Finger0", "Finger01"), ("Finger01", "Finger02"),
                          ("Finger1", "Finger11"), ("Finger11", "Finger12"),
                          ("Finger2", "Finger21"), ("Finger21", "Finger22"),
                          ("Finger3", "Finger31"), ("Finger31", "Finger32"),
                          ("Finger4", "Finger41"), ("Finger41", "Finger42")):
        AIM_CHILD[f"Bip01 {side} {first}"] = f"Bip01 {side} {second}"


def bone_map(src, tgt):
    """Target bone name -> actual source bone name, for bones present in both."""
    found = {}
    for b in src.data.bones:
        found.setdefault(b.name.split(":", 1)[-1], b.name)
    return {t: found[s] for t, s in TARGET_TO_SOURCE_SUFFIX
            if s in found and t in tgt.data.bones}


def _world_rest(arm, name):
    return arm.matrix_world @ arm.data.bones[name].matrix_local


def _fcurve_collections(act):
    """Legacy Action.fcurves, or Blender 4.4+/5.x slotted layers -> strips -> channelbags."""
    try:
        return [act.fcurves]
    except AttributeError:
        return [cb.fcurves for layer in getattr(act, "layers", []) for strip in layer.strips
                for cb in getattr(strip, "channelbags", [])]


def _q(m):
    """Rotation of a (possibly scaled, e.g. Rocketbox 0.01) matrix as a unit quaternion."""
    return m.to_3x3().normalized().to_quaternion()


def retarget(src, tgt, mapping, action_name, root_bone="Bip01 Pelvis", aim_child=AIM_CHILD, travel="horizontal"):
    """Bake src's current action onto tgt as a new action. Returns (action, info).

    travel="horizontal" (gestures): the clip's horizontal start->end travel is removed, evenly over the clip, so it
    plays on the spot and keeps its height change (sitting down, the JumpDown drop).
    travel="root" (moves the game itself carries the body through: a jump, a climb): the travel is taken out frame by
    frame instead, so the clip plays in place, and reported as the root's path for the game to follow. Forward: the
    pelvis's travel along the start->end direction (its sway to the sides stays). Up: how far the lowest foot is off
    the clip's floor (a crouch stays in the clip; the flight, or the climb onto the top, is the game's). info["path"]
    lists (seconds, forward m, up m) per frame, in the game's metres.
    """
    scene = bpy.context.scene
    inv = mapping
    tnames = [b.name for b in tgt.data.bones]           # bones are stored parents-first
    act_src = src.animation_data.action
    f0, f1 = (int(round(x)) for x in act_src.frame_range)

    Rs_rest = {t: _q(_world_rest(src, s)) for t, s in inv.items()}
    Rt_rest = {t: _q(_world_rest(tgt, t)) for t in inv}
    src_head = {t: _world_rest(src, s).translation for t, s in inv.items()}
    tgt_head = {t: _world_rest(tgt, t).translation for t in inv}
    align = {}
    for t in tnames:
        if t not in inv:
            continue
        c = aim_child.get(t)
        if c and c in inv:
            dt = (tgt_head[c] - tgt_head[t]).normalized()
            ds = (src_head[c] - src_head[t]).normalized()
            align[t] = dt.rotation_difference(ds)
        else:                                             # leaf: inherit the parent's alignment
            p = tgt.data.bones[t].parent
            align[t] = align.get(p.name, Quaternion()) if p else Quaternion()

    s_root = inv.get(root_bone)
    h_src = src_head[root_bone].z if s_root else 1.0
    h_tgt = tgt_head[root_bone].z if s_root else 1.0
    k = (h_tgt / h_src) if h_src > 1e-6 else 1.0

    samples = {}
    for f in range(f0, f1 + 1):
        scene.frame_set(f)
        samples[f] = {t: (src.matrix_world @ src.pose.bones[s].matrix) for t, s in inv.items()}
    p_first = samples[f0][root_bone].translation.copy() if s_root else Vector()
    p_last = samples[f1][root_bone].translation.copy() if s_root else Vector()
    # Horizontal travel only: a sitting or jumping clip must keep its height change.
    drift = Vector((p_last.x - p_first.x, p_last.y - p_first.y, 0.0))
    fwd = drift.normalized() if drift.length > 1e-4 else Vector((0.0, 0.0, 0.0))
    along = {}

    tw_q = _q(tgt.matrix_world)
    tw_inv = tgt.matrix_world.inverted()
    act = bpy.data.actions.new(action_name)
    tgt.animation_data_create()
    tgt.animation_data.action = act
    if hasattr(tgt.animation_data, "action_slot") and tgt.animation_data.action_slot is None and getattr(act, "slots", None):
        if len(act.slots):
            tgt.animation_data.action_slot = act.slots[0]
    for pb in tgt.pose.bones:
        pb.rotation_mode = "QUATERNION"

    prev = {}
    for f in range(f0, f1 + 1):
        posed = {}                                        # armature-space posed rotation per bone
        for t in tnames:
            b = tgt.data.bones[t]
            r_rest_arm = b.matrix_local.to_quaternion()
            parent_posed = posed.get(b.parent.name) if b.parent else None
            if b.parent:
                rel_rest = b.parent.matrix_local.to_quaternion().inverted() @ r_rest_arm
            if t in inv:
                delta = _q(samples[f][t]) @ Rs_rest[t].inverted()
                want_arm = tw_q.inverted() @ (delta @ align[t] @ Rt_rest[t])
                basis = (rel_rest.inverted() @ parent_posed.inverted() @ want_arm) if b.parent else (r_rest_arm.inverted() @ want_arm)
            else:
                basis = Quaternion()
                want_arm = (parent_posed @ rel_rest) if b.parent else r_rest_arm
            posed[t] = want_arm
            if t in inv:
                basis.normalize()
                if t in prev and prev[t].dot(basis) < 0:  # keep the shortest path between keys
                    basis.negate()
                prev[t] = basis
                pb = tgt.pose.bones[t]
                pb.rotation_quaternion = basis
                pb.keyframe_insert("rotation_quaternion", frame=f, group=t)
        if s_root:
            p = samples[f][root_bone].translation
            frac = (f - f0) / max(1, (f1 - f0))
            if travel == "root":
                along[f] = (p - p_first).dot(fwd)
                pc = p - fwd * along[f]
            else:
                pc = p - drift * frac
            src_rest_z = src_head[root_bone].z
            off = Vector(((pc.x - p_first.x) * k, (pc.y - p_first.y) * k, (pc.z - src_rest_z) * k))
            want_head_arm = tw_inv @ (tgt_head[root_bone] + off)
            rest = tgt.data.bones[root_bone].matrix_local   # pelvis has no parent in the game GLB
            loc = rest.to_3x3().inverted() @ (want_head_arm - rest.translation)
            pb = tgt.pose.bones[root_bone]
            pb.location = loc
            pb.keyframe_insert("location", frame=f, group=root_bone)
    # Ground the clip. Shift the pelvis so the lowest foot over the clip sits where it sits at rest.
    feet = [n for n in ("Bip01 L Toe0", "Bip01 R Toe0", "Bip01 L Foot", "Bip01 R Foot") if n in tgt.data.bones]
    shift = 0.0
    if s_root and feet:
        rest_min = min((tgt.matrix_world @ tgt.data.bones[n].head_local).z for n in feet)
        clip_min = 1e9
        for f in range(f0, f1 + 1):
            scene.frame_set(f)
            clip_min = min(clip_min, min((tgt.matrix_world @ tgt.pose.bones[n].head).z for n in feet))
        shift = rest_min - clip_min
        d_loc = tgt.data.bones[root_bone].matrix_local.to_3x3().inverted() @ (tw_inv.to_3x3() @ Vector((0, 0, shift)))
        for coll in _fcurve_collections(act):
            for fc in coll:
                if fc.data_path == f'pose.bones["{root_bone}"].location':
                    for kp in fc.keyframe_points:
                        kp.co[1] += d_loc[fc.array_index]
                        kp.handle_left[1] += d_loc[fc.array_index]
                        kp.handle_right[1] += d_loc[fc.array_index]
                    fc.update()
    path = []
    if travel == "root" and s_root and feet:
        # The lift: the lowest foot off the clip's floor, frame by frame, taken out of the pelvis (the game lifts the root).
        lift = {}
        for f in range(f0, f1 + 1):
            scene.frame_set(f)
            low = min((tgt.matrix_world @ tgt.pose.bones[n].head).z for n in feet)
            lift[f] = max(0.0, low - rest_min)
        up_dir = tgt.data.bones[root_bone].matrix_local.to_3x3().inverted() @ (tw_inv.to_3x3() @ Vector((0, 0, 1)))
        for coll in _fcurve_collections(act):
            for fc in coll:
                if fc.data_path == f'pose.bones["{root_bone}"].location':
                    for kp in fc.keyframe_points:
                        d = lift.get(int(round(kp.co[0])), 0.0) * up_dir[fc.array_index]
                        kp.co[1] -= d
                        kp.handle_left[1] -= d
                        kp.handle_right[1] -= d
                    fc.update()
        fps = scene.render.fps
        path = [(round((f - f0) / fps, 4), round(along.get(f, 0.0) * k, 4), round(lift[f], 4)) for f in range(f0, f1 + 1)]
    tgt.animation_data.action = None
    act.use_fake_user = True
    info = {"frames": (f0, f1), "bones": len(inv), "pelvis_scale": round(k, 3),
            "ground_shift_m": round(shift, 3),
            "horizontal_drift_removed_m": tuple(round(x, 3) for x in drift)}
    if path:
        info["path"] = path
    return act, info
