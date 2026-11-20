"""
Renders preview snapshots of the generated GLB assets using Blender.
Saves rendered images to the artifact directory.
"""
import bpy, os, math

ARTIFACT_DIR = r"C:\Users\Eugene\.gemini\antigravity\brain\9057ccb8-3ed3-4467-a67e-d6c0ca02eafb"
ASSETS_DIR = r"C:\Users\Eugene\HoLife\generated_assets"

PROPS = [
    ("tree_stylized", 4.5, 3.5, 2.0),
    ("street_bin", 1.8, 1.2, 0.5),
    ("roadside_kiosk", 4.8, 2.8, 1.3),
    ("keke_static_blockout", 4.5, 2.2, 0.9),
    ("car_static_blockout", 6.2, 2.5, 0.8),
]

def clear():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)

def setup_scene():
    # Setup camera
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 45
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam

    # Setup Key Light (Sun)
    sun_data = bpy.data.lights.new("Sun", 'SUN')
    sun_data.energy = 3.5
    sun_data.color = (1.0, 0.98, 0.95)
    sun = bpy.data.objects.new("Sun", sun_data)
    sun.rotation_euler = (math.radians(50), math.radians(20), math.radians(-35))
    bpy.context.scene.collection.objects.link(sun)

    # Setup Fill Light (Sun)
    fill_data = bpy.data.lights.new("Fill", 'SUN')
    fill_data.energy = 1.2
    fill_data.color = (0.85, 0.9, 1.0)
    fill = bpy.data.objects.new("Fill", fill_data)
    fill.rotation_euler = (math.radians(30), math.radians(-40), math.radians(140))
    bpy.context.scene.collection.objects.link(fill)

    # Render settings
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 800
    scene.render.resolution_y = 600
    scene.render.film_transparent = False
    
    # World background
    world = bpy.data.worlds.new("PreviewWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs['Color'].default_value = (0.15, 0.16, 0.18, 1.0)
        bg.inputs['Strength'].default_value = 0.8
    scene.world = world

    return cam

for name, cam_dist, cam_z, target_z in PROPS:
    clear()
    cam = setup_scene()

    glb_path = os.path.join(ASSETS_DIR, name + ".glb")
    if not os.path.exists(glb_path):
        print(f"Skipping {name}: not found")
        continue

    # Import GLB
    bpy.ops.import_scene.gltf(filepath=glb_path)

    # Position camera angled at asset
    # Camera placed at an isometric / 3/4 perspective
    angle = math.radians(35)
    cam_x = cam_dist * math.cos(angle)
    cam_y = -cam_dist * math.sin(angle)
    cam.location = (cam_x, cam_y, cam_z)

    # Point camera at target
    direction = (0 - cam_x, 0 - cam_y, target_z - cam_z)
    rot_quat = cam.rotation_euler.to_quaternion()
    # Align cam Z to -direction, Y to up
    import mathutils
    dir_vec = mathutils.Vector(direction).normalized()
    up_vec = mathutils.Vector((0, 0, 1))
    right_vec = dir_vec.cross(up_vec).normalized()
    actual_up = right_vec.cross(dir_vec).normalized()
    mat = mathutils.Matrix([
        [right_vec.x, actual_up.x, -dir_vec.x],
        [right_vec.y, actual_up.y, -dir_vec.y],
        [right_vec.z, actual_up.z, -dir_vec.z]
    ]).to_4x4()
    cam.matrix_world = mat
    cam.location = (cam_x, cam_y, cam_z)

    out_png = os.path.join(ARTIFACT_DIR, f"preview_{name}.png")
    bpy.context.scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    print(f"Rendered: {out_png}")

print("Preview rendering complete!")
