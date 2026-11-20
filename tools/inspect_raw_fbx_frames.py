import bpy
import math

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=r"C:\Users\Eugene\HoLife-rocketbox-spike\build\anims-v2\m_run_neutral_01.max.fbx")
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
act = next(a for a in bpy.data.actions if "Footsteps" not in a.name)

fs, fe = int(act.frame_range[0]), int(act.frame_range[1])
print(f"Action: {act.name}, frames: {fs} to {fe}")

scene = bpy.context.scene
l_foot = arm.pose.bones.get("Bip01 L Foot")
r_foot = arm.pose.bones.get("Bip01 R Foot")
pelvis = arm.pose.bones.get("Bip01 Pelvis")

for f in range(fs, fe + 1):
    scene.frame_set(f)
    bpy.context.view_layer.update()
    p_pel = (arm.matrix_world @ pelvis.matrix).to_translation()
    p_l = (arm.matrix_world @ l_foot.matrix).to_translation()
    p_r = (arm.matrix_world @ r_foot.matrix).to_translation()
    # Relative to pelvis:
    rel_l = p_l - p_pel
    rel_r = p_r - p_pel
    print(f"F{f:02d}: Pelvis=({p_pel.x:.2f}, {p_pel.y:.2f}, {p_pel.z:.2f}) | L_Foot_rel=({rel_l.x:.2f}, {rel_l.y:.2f}, {rel_l.z:.2f}) | R_Foot_rel=({rel_r.x:.2f}, {rel_r.y:.2f}, {rel_r.z:.2f})")
