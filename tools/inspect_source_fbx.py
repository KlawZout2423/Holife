import sys
import bpy
import math
from mathutils import Vector, Quaternion, Matrix, Euler

fbx_path = r"C:\Users\Eugene\HoLife-rocketbox-spike\build\anims-v2\m_run_neutral_01.max.fbx"
sprint_fbx = r"C:\Users\Eugene\HoLife-rocketbox-spike\build\anims-v2\m_run_fast_01.max.fbx"

def analyze_fbx(path, label):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=path)
    
    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if not arm:
        print(f"[{label}] No armature found!")
        return

    act = next((a for a in bpy.data.actions if "Footsteps" not in a.name), None)
    print(f"\n==================== {label} ====================")
    print(f"File: {path}")
    print(f"Action: {act.name if act else 'None'}")
    if not act:
        return
        
    fs, fe = int(act.frame_range[0]), int(act.frame_range[1])
    print(f"Frame range: {fs} to {fe} (duration: {(fe - fs + 1)/30.0:.3f}s)")
    
    # Check bones of interest: Bip01, Bip01 Pelvis, Bip01 Spine, Bip01 Spine1, Bip01 Spine2
    bones_to_track = ["Bip01", "Bip01 Pelvis", "Bip01 Spine", "Bip01 Spine1", "Bip01 Spine2"]
    
    # Store min/max euler angles in world/local space across frames
    rot_data = {b: [] for b in bones_to_track}
    
    # We evaluate pose at each frame
    scene = bpy.context.scene
    for f in range(fs, fe + 1):
        scene.frame_set(f)
        bpy.context.view_layer.update()
        for bname in bones_to_track:
            pb = arm.pose.bones.get(bname)
            if pb:
                # World matrix of the bone
                m_world = arm.matrix_world @ pb.matrix
                # Local matrix relative to parent
                if pb.parent:
                    m_local = pb.parent.matrix.inverted() @ pb.matrix
                else:
                    m_local = pb.matrix.copy()
                
                # Decompose rotation
                q_world = m_world.to_quaternion()
                q_local = m_local.to_quaternion()
                
                # Bone rest matrix
                b_rest = arm.data.bones[bname]
                
                rot_data[bname].append({
                    "frame": f,
                    "loc": pb.location.copy(),
                    "q_world": q_world,
                    "q_local": q_local,
                    "euler_local": q_local.to_euler('YXZ'),
                    "euler_world": q_world.to_euler('XYZ')
                })

    for bname in bones_to_track:
        frames = rot_data[bname]
        if not frames:
            print(f"Bone '{bname}' not found!")
            continue
        
        # Calculate angular swing / range
        # Reference frame 0
        q0 = frames[0]["q_world"]
        max_diff = 0.0
        
        # Transverse (twist around vertical axis):
        # In Blender standard coordinates: Z is up.
        # Let's see how the bone's facing axis rotates in XY plane (yaw).
        # Also let's measure relative rotation difference between frames.
        angles_x = [math.degrees(fr["euler_world"].x) for fr in frames]
        angles_y = [math.degrees(fr["euler_world"].y) for fr in frames]
        angles_z = [math.degrees(fr["euler_world"].z) for fr in frames]
        
        # Angular difference from rest/first frame in degrees
        diffs = [math.degrees(q0.rotation_difference(fr["q_world"]).angle) for fr in frames]
        
        print(f"\nBone: {bname}")
        print(f"  World Euler X (pitch/roll): min={min(angles_x):.2f}°, max={max(angles_x):.2f}°, range={max(angles_x)-min(angles_x):.2f}°")
        print(f"  World Euler Y (pitch/roll): min={min(angles_y):.2f}°, max={max(angles_y):.2f}°, range={max(angles_y)-min(angles_y):.2f}°")
        print(f"  World Euler Z (yaw/transverse): min={min(angles_z):.2f}°, max={max(angles_z):.2f}°, range={max(angles_z)-min(angles_z):.2f}°")
        print(f"  Total 3D rotation deviation from frame {fs}: max={max(diffs):.2f}°")
        
        # If pelvis, let's examine local twist vs root/world
        if bname == "Bip01 Pelvis":
            # Let's inspect the forward vector of the pelvis across time
            # In 3ds Max biped convention: what is the forward vector of the pelvis?
            # Let's get the world direction of local Y, local X, local Z
            for axis_name, axis_vec in [("X", Vector((1,0,0))), ("Y", Vector((0,1,0))), ("Z", Vector((0,0,1)))]:
                dirs = [(fr["q_world"] @ axis_vec) for fr in frames]
                # Heading in XY plane:
                yaws = [math.degrees(math.atan2(d.y, d.x)) for d in dirs]
                # unwrapped yaw range
                yaw_range = max(yaws) - min(yaws)
                print(f"  Axis {axis_name} world heading range: {yaw_range:.2f}° (min={min(yaws):.2f}°, max={max(yaws):.2f}°)")

analyze_fbx(fbx_path, "RAW FBX: m_run_neutral_01 (Jog)")
analyze_fbx(sprint_fbx, "RAW FBX: m_run_fast_01 (Sprint)")
