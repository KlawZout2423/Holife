import bpy, os, math

# Ho Life starter asset generator for Blender 5.1.
# Creates simple blockout props and exports each as a separate GLB.
# These are placeholders, not photorealistic final assets or rigged vehicles.
OUT = r'C:\Users\Eugene\HoLife\generated_assets'
os.makedirs(OUT, exist_ok=True)

def mat(name, color, metallic=0.0, rough=0.8):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    if p: p.inputs['Base Color'].default_value=(*color,1); p.inputs['Metallic'].default_value=metallic; p.inputs['Roughness'].default_value=rough
    return m
WOOD=mat('Weathered wood',(0.27,.14,.06)); GREEN=mat('Leaf green',(.13,.3,.09)); GREEN2=mat('Leaf highlight',(.24,.4,.13)); METAL=mat('Dark metal',(.07,.08,.075),.55,.5); CREAM=mat('Painted cream',(.76,.68,.52)); ROOF=mat('Roof metal',(.23,.26,.27),.25); GLASS=mat('Blue grey glass',(.12,.25,.29),.1,.25); RED=mat('Keke red',(.65,.045,.025)); RUBBER=mat('Rubber',(.02,.022,.02)); WHITE=mat('Warm white',(.88,.83,.7)); YELLOW=mat('Safety yellow',(.95,.57,.04)); CONC=mat('Concrete',(.42,.4,.36))

def clear():
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)

def cube(n, loc, dims, m, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o=bpy.context.object; o.name=n; o.dimensions=dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.data.materials.append(m)
    if bevel:
        b=o.modifiers.new('Soft edges','BEVEL'); b.width=bevel; b.segments=2; o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return o

def cyl(n, loc, radius, depth, m, verts=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc); o=bpy.context.object; o.name=n; o.data.materials.append(m); return o

def cone(n, loc, r1, r2, depth, m):
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=r1, radius2=r2, depth=depth, location=loc); o=bpy.context.object; o.name=n; o.data.materials.append(m); return o

def export(name, build):
    clear(); build(); bpy.ops.object.select_all(action='SELECT'); objs=list(bpy.context.selected_objects)
    meshes=[o for o in objs if o.type=='MESH']
    if len(meshes)>1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in meshes: o.select_set(True)
        bpy.context.view_layer.objects.active=meshes[0]; bpy.ops.object.join()
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,name+'.glb'), export_format='GLB', use_selection=True, export_apply=True, export_yup=True)
    print('EXPORTED',os.path.join(OUT,name+'.glb'))

def tree():
    cyl('Trunk',(0,0,1.1),.15,2.2,WOOD); cone('Foliage lower',(0,0,2.35),.95,.2,1.5,GREEN); cone('Foliage upper',(0,0,3.15),.68,.05,1.2,GREEN2)
def lamp():
    cyl('Pole',(0,0,2.45),.065,4.9,METAL); cube('Lamp arm',(.42,0,4.65),(.9,.08,.08),METAL); cube('Lamp head',(.82,0,4.58),(.38,.22,.12),WHITE,.03); cube('Base',(0,0,.08),(.32,.32,.16),METAL,.02)
def bench():
    for i in range(4): cube('Seat plank',(0,(i-1.5)*.13,.48),(1.6,.1,.08),WOOD,.015)
    for x in [-.62,.62]:
        cube('Leg',(x,0,.23),(.09,.42,.46),METAL,.02); cube('Back support',(x,-.18,.78),(.07,.07,.68),METAL,.01)
    for i in range(3): cube('Back plank',(0,-.18,.59+i*.17),(1.6,.08,.11),WOOD,.015)
def binprop():
    cube('Bin body',(0,0,.45),(.55,.5,.85),GREEN,.04); cube('Lid',(0,0,.91),(.62,.57,.1),METAL,.03); cube('Opening',(0,-.255,.67),(.25,.02,.1),RUBBER)
def shop():
    cube('Shop shell',(0,0,1.6),(4.6,3.1,3.2),CREAM,.025); cube('Front shutter',(0,-1.57,1.35),(1.7,.05,1.8),ROOF)
    for z in [.55,.78,1.01,1.24,1.47,1.7,1.93,2.16]: cube('Shutter rib',(0,-1.61,z),(1.68,.025,.025),METAL)
    cube('Signboard',(0,-1.62,2.75),(2.8,.12,.42),GREEN,.02); cube('Roof',(0,0,3.27),(4.85,3.35,.14),ROOF,.02); cube('Step',(0,-1.8,.1),(2.4,.45,.2),CONC,.02)
def kiosk():
    cube('Counter',(0,0,.78),(1.7,1.0,1.35),WOOD,.02); cube('Counter top',(0,0,1.48),(1.9,1.2,.12),CREAM,.02)
    for x in [-.85,.85]: cube('Post',(x,0,2.05),(.08,.08,1.05),METAL)
    cube('Canopy',(0,0,2.62),(2.1,1.45,.13),GREEN,.02); cube('Display',(0,-.51,1.2),(1.0,.03,.35),GLASS)
def barrier():
    cube('Foot',(0,0,.12),(1.8,.32,.24),METAL,.03); cube('Beam',(0,0,.65),(1.65,.18,.68),YELLOW,.03)
    for x in [-.5,0,.5]:
        o=cube('Hazard stripe',(x,-.1,.65),(.14,.025,.66),RUBBER); o.rotation_euler[1]=math.radians(18)
def keke():
    cube('Chassis',(0,0,.5),(1.2,1.9,.35),RUBBER,.06); cube('Cabin',(0,.1,1.25),(1.25,1.3,1.2),RED,.06); cube('Windscreen',(0,-.57,1.5),(.9,.035,.48),GLASS); cube('Roof',(0,.1,1.9),(1.35,1.45,.13),METAL,.03); cube('Nose',(0,-.86,.72),(.85,.16,.25),RED,.03)
    for x,y,r in [(-.65,-.55,.27),(.65,-.55,.27),(0,.72,.25)]:
        bpy.ops.mesh.primitive_torus_add(major_radius=r*.72,minor_radius=r*.28,major_segments=12,minor_segments=6,location=(x,y,r)); o=bpy.context.object; o.name='Tyre'; o.data.materials.append(RUBBER); o.rotation_euler[1]=math.pi/2

def car():
    cube('Car body',(0,0,.53),(1.75,3.8,.6),RED,.14); cube('Cabin',(0,.12,1.08),(1.4,2,.75),CREAM,.12); cube('Windscreen',(0,-.88,1.22),(1.25,.035,.42),GLASS)
    for x in [-.88,.88]:
        for y in [-1.2,1.2]:
            bpy.ops.mesh.primitive_torus_add(major_radius=.28,minor_radius=.1,major_segments=14,minor_segments=7,location=(x,y,.32)); o=bpy.context.object; o.name='Tyre'; o.data.materials.append(RUBBER); o.rotation_euler[1]=math.pi/2
    for x in [-.55,.55]: cube('Headlight',(x,-1.92,.6),(.28,.04,.15),WHITE,.02)

ASSETS=[('tree_stylized',tree),('streetlight',lamp),('campus_bench',bench),('street_bin',binprop),('roadside_shop_blockout',shop),('roadside_kiosk',kiosk),('road_barrier',barrier),('keke_static_blockout',keke),('car_static_blockout',car)]
print('Generating Ho Life starter assets to',OUT)
for name,fn in ASSETS:
    try: export(name,fn)
    except Exception as e: print('FAILED',name,repr(e))
print('Finished. These are blockout assets; inspect them before using in-game.')
