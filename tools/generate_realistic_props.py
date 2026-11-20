"""
Ho Life – Realistic Props Generator  (Blender 5.1 / Python 3.11)
================================================================
Generates 5 GLBs with convincing geometry and PBR materials:
  tree_stylized.glb        – neem/mango shade tree with forked trunk and leaf clusters
  street_bin.glb           – ribbed metal litter bin with hinged lid
  roadside_kiosk.glb       – corrugated-iron market stall with awning and shelves
  keke_static_blockout.glb – Pragya/Keke tricycle taxi (3-wheeler with cabin)
  car_static_blockout.glb  – aging Ghanaian taxi sedan

All materials: Principled BSDF, no external textures.
Target: Intel HD 520 – triangle counts kept low (~500–3000 per asset).
Export: C:\\Users\\Eugene\\HoLife\\generated_assets\\
"""
import bpy, os, math, random
from mathutils import Vector, Matrix, Euler

OUT = r'C:\Users\Eugene\HoLife\generated_assets'
os.makedirs(OUT, exist_ok=True)

RNG = random.Random(42)

# ---------------------------------------------------------------------------
# Material helpers
# ---------------------------------------------------------------------------
def mat(name, color, metallic=0.0, rough=0.65, alpha=1.0,
        emission=None, specular=0.5):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.blend_method = 'OPAQUE' if alpha >= 1.0 else 'BLEND'
    p = m.node_tree.nodes.get('Principled BSDF')
    if p:
        p.inputs['Base Color'].default_value = (*color, 1.0)
        p.inputs['Metallic'].default_value = metallic
        p.inputs['Roughness'].default_value = rough
        p.inputs['Alpha'].default_value = alpha
        if emission:
            p.inputs['Emission Color'].default_value = (*emission, 1.0)
            p.inputs['Emission Strength'].default_value = 1.0
    return m

# --- palette -----------------------------------------------------------------
BARK       = mat('Bark',        (0.18, 0.09, 0.045), rough=0.92)
BARK_DARK  = mat('BarkDark',    (0.11, 0.055, 0.025), rough=0.95)
LEAF       = mat('Leaf',        (0.055, 0.19, 0.04), rough=0.85)
LEAF2      = mat('LeafLight',   (0.09, 0.26, 0.055), rough=0.80)
LEAF_DRY   = mat('LeafDry',     (0.22, 0.17, 0.05),  rough=0.90)

STEEL_DARK = mat('SteelDark',   (0.065, 0.07, 0.07), metallic=0.75, rough=0.55)
STEEL_GREY = mat('SteelGrey',   (0.18, 0.19, 0.19),  metallic=0.55, rough=0.60)
PAINT_GRN  = mat('PaintGreen',  (0.04, 0.17, 0.06),  metallic=0.05, rough=0.70)
PAINT_GRN2 = mat('PaintGrnLid', (0.055, 0.21, 0.07), metallic=0.05, rough=0.65)
RUBBER_BLK = mat('RubberBlk',   (0.015, 0.015, 0.015), rough=0.95)

CORR_IRON  = mat('CorrIron',    (0.26, 0.24, 0.22),  metallic=0.35, rough=0.72)
CORR_RUST  = mat('CorrRust',    (0.42, 0.18, 0.06),  metallic=0.15, rough=0.88)
PLYWOOD    = mat('Plywood',     (0.46, 0.30, 0.14),  rough=0.90)
SIGN_BLUE  = mat('SignBlue',    (0.04, 0.09, 0.42),  rough=0.75)
AWNING_YEL = mat('AwningYel',   (0.72, 0.55, 0.06),  rough=0.80)
SHELF_WOOD = mat('ShelfWood',   (0.38, 0.22, 0.09),  rough=0.88)
CONCRETE   = mat('Concrete',    (0.42, 0.40, 0.36),  rough=0.95)
GLASS_CLR  = mat('GlassClear',  (0.55, 0.72, 0.78),  metallic=0.05, rough=0.08, alpha=0.35)

KEKE_YEL   = mat('KeKeYellow',  (0.90, 0.60, 0.04),  rough=0.60)
KEKE_BLK   = mat('KekeBlack',   (0.025, 0.025, 0.025), rough=0.70)
KEKE_CHROME= mat('KeKeChrome',  (0.72, 0.72, 0.70),  metallic=0.95, rough=0.25)
KEKE_SEAT  = mat('KekeSeat',    (0.08, 0.06, 0.05),  rough=0.88)
KEKE_GLASS = mat('KeKeGlass',   (0.5, 0.65, 0.68),   metallic=0.0,  rough=0.10, alpha=0.45)

CAR_WHITE  = mat('CarWhite',    (0.78, 0.76, 0.70),  metallic=0.05, rough=0.45)
CAR_RUST   = mat('CarRust',     (0.52, 0.22, 0.06),  rough=0.90)
CAR_GLASS  = mat('CarGlass',    (0.35, 0.50, 0.55),  metallic=0.0,  rough=0.08, alpha=0.40)
CAR_CHROME = mat('CarChrome',   (0.75, 0.75, 0.73),  metallic=0.95, rough=0.20)
CAR_TYRE   = mat('CarTyre',     (0.018, 0.018, 0.018), rough=0.95)
CAR_BRAKE  = mat('CarBrake',    (0.42, 0.10, 0.06),  metallic=0.5,  rough=0.55)
CAR_LIGHT  = mat('CarLight',    (0.92, 0.88, 0.70),  emission=(1.0, 0.95, 0.70))
CAR_TAIL   = mat('CarTail',     (0.80, 0.08, 0.04),  emission=(0.80, 0.08, 0.04))
CAR_SEAT   = mat('CarSeat',     (0.14, 0.09, 0.05),  rough=0.90)

TAXI_YEL   = mat('TaxiStripe',  (0.95, 0.65, 0.03),  rough=0.70)

# ---------------------------------------------------------------------------
# Primitive helpers
# ---------------------------------------------------------------------------
def clear():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)

def apply_all(o):
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

def cube(name, loc, dims, m, bevel=0.0, bev_segs=2, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m)
    if bevel > 0:
        mod = o.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = bev_segs
    if parent:
        o.parent = parent
    return o

def cyl(name, loc, radius, depth, m, verts=16, rot=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius,
                                        depth=depth, location=loc)
    o = bpy.context.object
    o.name = name
    if rot:
        o.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.data.materials.append(m)
    return o

def cone_prim(name, loc, r1, r2, depth, m, verts=12):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2,
                                    depth=depth, location=loc)
    o = bpy.context.object; o.name = name
    o.data.materials.append(m)
    return o

def torus_wheel(name, loc, R, r, m, verts_maj=20, verts_min=10, rot_y=True):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r,
                                     major_segments=verts_maj,
                                     minor_segments=verts_min,
                                     location=loc)
    o = bpy.context.object; o.name = name
    if rot_y:
        o.rotation_euler = (math.pi/2, 0, 0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.data.materials.append(m)
    return o

def ico(name, loc, radius, m, subdiv=1):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv,
                                          radius=radius, location=loc)
    o = bpy.context.object; o.name = name
    o.data.materials.append(m)
    return o

def uv_sphere(name, loc, radius, m, rings=8, segs=12):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=loc,
                                         segments=segs, ring_count=rings)
    o = bpy.context.object; o.name = name
    o.data.materials.append(m)
    return o

def plane(name, loc, dims, m, rot=None):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc)
    o = bpy.context.object; o.name = name
    o.dimensions = (*dims, 0)
    if rot:
        o.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o.data.materials.append(m)
    return o

# ---------------------------------------------------------------------------
# EXPORT
# ---------------------------------------------------------------------------
def export(name, build_fn):
    clear()
    build_fn()
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.select_set(True)
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials='EXPORT',
    )
    print('EXPORTED', path)

# ===========================================================================
# 1. TREE – neem/mango shade tree
# ===========================================================================
def build_tree():
    rng = RNG

    # --- trunk ---------------------------------------------------------------
    # Tapered trunk with slight S-curve using scaled cylinders stacked
    trunk_segs = 6
    trunk_height = 3.4
    for i in range(trunk_segs):
        t = i / trunk_segs
        bot = t * trunk_height
        top_seg = (i + 1) / trunk_segs * trunk_height
        h = top_seg - bot
        cx = math.sin(t * 1.1) * 0.08
        cz = math.cos(t * 0.7) * 0.06
        r = 0.19 * (1.0 - t * 0.55)
        o = cyl(f'Trunk{i}', (cx, bot + h/2, cz), r, h, BARK, verts=10)
        o.data.materials.append(BARK_DARK)   # second slot for variation

    # --- trunk flare at base -------------------------------------------------
    cone_prim('TrunkFlare', (0, 0.18, 0), 0.28, 0.19, 0.38, BARK, verts=10)

    # --- main fork at ~65% of trunk height ----------------------------------
    fork_h = 2.2
    branch_defs = [
        # (angle_deg, spread_deg, length, start_tilt)
        (20,  25, 1.6,  28),
        (110, 20, 1.5,  32),
        (220, 18, 1.75, 25),
        (310, 22, 1.4,  30),
    ]
    for ang_d, spread, blen, tilt_d in branch_defs:
        ang = math.radians(ang_d + RNG.uniform(-8, 8))
        tilt = math.radians(tilt_d + RNG.uniform(-5, 5))
        # primary branch as cylinder, slightly tapered via two stacked cyls
        bx = math.sin(ang) * 0.1
        bz = math.cos(ang) * 0.1
        r_base = 0.085
        r_tip  = 0.045
        for k in range(3):
            frac = k / 2
            seg_len = blen / 3
            px = math.sin(ang) * frac * blen * 0.9 + bx * 0.3
            py = fork_h + math.sin(tilt) * frac * blen + seg_len/2
            pz = math.cos(ang) * frac * blen * 0.9 + bz * 0.3
            r  = r_base + (r_tip - r_base) * frac
            o  = cyl(f'Branch_{ang_d}_{k}',
                     (px, py, pz), r, seg_len, BARK, verts=8,
                     rot=(tilt, 0, -ang))

        # sub-branches (2 per branch)
        for sub in range(2):
            sub_ang = ang + math.radians((-1 if sub == 0 else 1) *
                                         RNG.uniform(30, 55))
            sub_tilt = tilt + math.radians(RNG.uniform(10, 20))
            sub_len = blen * 0.52
            sx = math.sin(ang) * blen * 0.6
            sy = fork_h + math.sin(tilt) * blen * 0.6
            sz = math.cos(ang) * blen * 0.6
            cyl(f'SubBr_{ang_d}_{sub}',
                (sx, sy, sz), 0.035, sub_len, BARK, verts=7,
                rot=(sub_tilt, 0, -sub_ang))

    # --- leaf clusters -------------------------------------------------------
    # 3 sphere layers per main branch + a top crown dome
    cluster_defs = [
        # (cx, cy, cz, rx, ry, rz, mat)
        (0.0,  4.4, 0.0,  1.1, 0.75, 1.1, LEAF),   # top dome
        (0.6,  3.9, 0.3,  0.7, 0.55, 0.7, LEAF2),
        (-0.5, 4.0, 0.5,  0.65, 0.5, 0.65, LEAF),
        (0.4,  3.7, -0.6, 0.6, 0.48, 0.6, LEAF2),
        (-0.4, 3.5, -0.3, 0.55, 0.45, 0.55, LEAF),
        (0.7,  3.4,  0.5, 0.52, 0.42, 0.52, LEAF2),
        (-0.6, 3.6,  0.6, 0.5, 0.40, 0.5, LEAF),
        # lower hanging clusters
        (0.9,  3.1,  0.2, 0.42, 0.38, 0.42, LEAF2),
        (-0.8, 3.2, -0.4, 0.44, 0.35, 0.44, LEAF),
        (0.2,  3.0,  0.9, 0.40, 0.32, 0.40, LEAF2),
        (-0.1, 3.3, -0.8, 0.38, 0.30, 0.38, LEAF),
    ]
    for i, (cx, cy, cz, rx, ry, rz, lm) in enumerate(cluster_defs):
        o = uv_sphere(f'Leaves{i}', (cx, cy, cz), 1.0, lm, rings=6, segs=8)
        o.scale = (rx, ry, rz)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # a few hanging dry leaf tips for realism
    for d in range(4):
        a = math.radians(d * 90 + 15)
        dx = math.sin(a) * 0.9
        dz = math.cos(a) * 0.9
        cone_prim(f'DryClump{d}', (dx, 2.9, dz), 0.15, 0.05, 0.4, LEAF_DRY, verts=6)

    # ground-level surface roots (subtle)
    for r in range(5):
        a = math.radians(r * 72)
        rx2 = math.sin(a) * 0.3
        rz2 = math.cos(a) * 0.3
        o = cyl(f'Root{r}', (rx2, 0.04, rz2), 0.055, 0.5, BARK, verts=6,
                rot=(math.radians(80), 0, -a))


# ===========================================================================
# 2. STREET BIN – ribbed metal litter bin
# ===========================================================================
def build_bin():
    # Main body: 16-sided cylinder, slightly tapered (wider at base)
    body_r_bot = 0.235
    body_r_top = 0.21
    body_h = 0.72
    # Use two cones stacked to get taper
    cyl('BinBody', (0, body_h/2 + 0.08, 0), body_r_top, body_h, PAINT_GRN, verts=16)

    # Slight flare at base using truncated cone
    cone_prim('BinFlare', (0, 0.09, 0), body_r_bot, body_r_top * 0.98, 0.18, PAINT_GRN, verts=16)

    # Ribs (horizontal rings) spaced every ~8 cm
    rib_zs = [0.15, 0.27, 0.39, 0.51, 0.63, 0.73]
    for i, z in enumerate(rib_zs):
        o = cyl(f'Rib{i}', (0, z, 0), body_r_top + 0.01, 0.025, STEEL_DARK, verts=16)

    # Bottom disk
    cyl('BinBase', (0, 0.04, 0), body_r_bot + 0.01, 0.08, STEEL_DARK, verts=16)

    # Lid (slightly domed top)
    cyl('LidFlange', (0, body_h + 0.095, 0), body_r_top + 0.025, 0.06, PAINT_GRN2, verts=16)
    # dome cap using ico sphere, squashed
    o = ico('LidDome', (0, body_h + 0.145, 0), 0.21, PAINT_GRN2, subdiv=2)
    o.scale = (1.0, 0.38, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # Lid hinge at rear
    cube('LidHinge', (0, body_h + 0.11, 0.195), (0.08, 0.025, 0.05), STEEL_DARK)

    # Opening slot (front face — represent as thin recessed cube, dark)
    cube('SlotMask', (0, body_h * 0.78, -(body_r_top + 0.005)),
         (0.22, 0.09, 0.015), RUBBER_BLK)

    # Foot ring (keeps bin off ground, prevents rusting)
    cyl('FootRing', (0, 0.02, 0), body_r_bot + 0.03, 0.04, RUBBER_BLK, verts=16)

    # Wall mounting bracket (back plate)
    cube('MountPlate', (0, 0.46, body_r_top + 0.03), (0.14, 0.26, 0.04), STEEL_GREY, bevel=0.005)
    cube('MountBolt1', (0.04, 0.55, body_r_top + 0.055), (0.025, 0.025, 0.025), STEEL_DARK)
    cube('MountBolt2', (-0.04, 0.37, body_r_top + 0.055), (0.025, 0.025, 0.025), STEEL_DARK)


# ===========================================================================
# 3. ROADSIDE KIOSK – corrugated iron market stall
# ===========================================================================
def build_kiosk():
    # Overall: a container-style stall ~2.8m wide, 1.8m deep, 2.5m tall
    W, D, H = 2.8, 1.8, 2.5
    wall_t = 0.065

    # --- back wall -----------------------------------------------------------
    cube('WallBack',  (0, D/2, H/2), (W, wall_t, H), CORR_IRON)

    # --- side walls ----------------------------------------------------------
    cube('WallL', (-W/2 + wall_t/2, 0, H/2), (wall_t, D, H), CORR_IRON)
    cube('WallR', ( W/2 - wall_t/2, 0, H/2), (wall_t, D, H), CORR_IRON)

    # --- floor ---------------------------------------------------------------
    cube('Floor', (0, 0, 0.03), (W - wall_t*2, D, 0.06), CONCRETE)

    # --- Corrugated iron roof (slight forward pitch) -------------------------
    # Represented as a flattened prism via tilted plane
    roof_tilt = math.radians(8)
    cube('Roof', (0, D/2 * 0.5, H + 0.07), (W + 0.35, D + 0.42, 0.055), CORR_IRON,
         bevel=0.01)
    bpy.context.object.rotation_euler = (roof_tilt, 0, 0)
    bpy.ops.object.transform_apply(rotation=True)

    # Roof overhang ridge caps
    for x in [-W/2 - 0.08, W/2 + 0.08]:
        cube(f'RidgeCap_{x:.1f}', (x, D/2 * 0.5, H + 0.14), (0.055, D + 0.3, 0.04), CORR_IRON)

    # --- Front awning --------------------------------------------------------
    awning_tilt = math.radians(-22)
    o = cube('Awning', (0, -0.72, H + 0.04), (W + 0.1, 1.5, 0.045), AWNING_YEL)
    o.rotation_euler = (awning_tilt, 0, 0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # Awning support poles
    for x in [-W/2 + 0.18, 0, W/2 - 0.18]:
        cyl(f'AwningPole{x:.1f}', (x, -1.25, H * 0.47), 0.025, H * 0.94, STEEL_DARK, verts=8)

    # --- Counter / display shelf (front, waist-height) ----------------------
    cube('Counter',    (0, -D/2 + wall_t + 0.42, 0.9), (W - wall_t*2 - 0.05, 0.75, 0.065), PLYWOOD, bevel=0.01)
    cube('CounterFront', (0, -D/2 + wall_t + 0.055, 0.46), (W - wall_t*2, 0.07, 0.86), PLYWOOD)

    # Shelf inside at two heights
    for z in [0.52, 1.1, 1.65]:
        cube(f'Shelf{z:.2f}', (0, D/2 * 0.4, z), (W - wall_t*2 - 0.08, D * 0.65, 0.04), SHELF_WOOD)

    # Items on shelves (small cubes represent goods)
    item_colors = [SIGN_BLUE, AWNING_YEL, PAINT_GRN, PAINT_GRN2, CORR_RUST]
    for iz, z in enumerate([0.57, 1.14, 1.70]):
        for ix in range(6):
            x = -W/2 + 0.28 + ix * 0.38
            w2 = 0.10 + RNG.uniform(-0.03, 0.03)
            h2 = 0.14 + RNG.uniform(-0.04, 0.05)
            cube(f'Item{iz}_{ix}', (x, D/2 * 0.42, z + h2/2 + 0.025), (w2, 0.12, h2),
                 item_colors[(iz + ix) % len(item_colors)], bevel=0.008)

    # --- Signboard above opening -------------------------------------------
    cube('Signboard', (0, -D/2 + wall_t/2, H - 0.22), (W - 0.08, wall_t * 1.5, 0.38), SIGN_BLUE, bevel=0.012)

    # Sign lettering suggestion: horizontal stripe
    cube('SignStripe', (0, -D/2 + wall_t/2 + 0.055, H - 0.22), (W - 0.14, 0.01, 0.1), AWNING_YEL)

    # --- Rust streaks on walls (thin vertical strips) -----------------------
    for rx in [-0.9, 0.3, 1.1]:
        cube(f'Rust{rx:.1f}', (rx, D/2 - 0.01, H * 0.55), (0.04, 0.02, H * 0.6), CORR_RUST)

    # --- Step at entrance ---------------------------------------------------
    cube('Step', (0, -D/2 - 0.22, 0.07), (W - wall_t*2, 0.44, 0.14), CONCRETE, bevel=0.01)


# ===========================================================================
# 4. KEKE / PRAGYA TRICYCLE TAXI
# ===========================================================================
def build_keke():
    """
    Ghanaian Pragya three-wheeler:
    - Two rear wheels wide apart, one front wheel in centre
    - Rear cabin: yellow fibreglass body, bench seat, roll frame
    - Front: exposed engine/forks, front mudguard, handlebar
    Overall ~2.8m long, ~1.3m wide, ~1.7m tall
    """
    AXLE_H = 0.31   # wheel centre height

    # ---- WHEELS -------------------------------------------------------------
    wheel_R  = 0.28
    wheel_r  = 0.085

    # Rear two wheels
    for side in [-1, 1]:
        wx = side * 0.63
        # Tyre
        torus_wheel(f'RearTyre_{side}', (wx, 0.42, AXLE_H),
                    wheel_R, wheel_r, CAR_TYRE, verts_maj=20, verts_min=8)
        # Rim
        cyl(f'RearRim_{side}', (wx, 0.42, AXLE_H), wheel_R * 0.56, 0.055,
            KEKE_CHROME, verts=10, rot=(0, 0, math.pi/2))
        # Hub cap
        cyl(f'RearHub_{side}', (wx, 0.42, AXLE_H), 0.07, 0.07,
            KEKE_CHROME, verts=8, rot=(0, 0, math.pi/2))

    # Front wheel (centred)
    torus_wheel('FrontTyre', (0, -1.18, AXLE_H),
                wheel_R * 0.88, wheel_r * 0.9, CAR_TYRE, verts_maj=18, verts_min=8)
    cyl('FrontRim', (0, -1.18, AXLE_H), wheel_R * 0.88 * 0.52, 0.045,
        KEKE_CHROME, verts=10, rot=(0, 0, math.pi/2))

    # ---- AXLES --------------------------------------------------------------
    cyl('RearAxle', (0, 0.42, AXLE_H), 0.028, 1.4, STEEL_DARK, verts=8,
        rot=(0, 0, math.pi/2))

    # ---- CHASSIS FRAME -------------------------------------------------------
    # Main spine tube (front to back)
    cyl('Spine', (0, -0.42, 0.52), 0.045, 2.1, STEEL_DARK, verts=8,
        rot=(math.radians(5), 0, 0))

    # Rear cross members
    for y in [0.2, 0.52]:
        cyl(f'CrossMember{y:.2f}', (0, y, 0.52), 0.03, 1.22, STEEL_DARK, verts=6,
            rot=(0, 0, math.pi/2))

    # Front fork (single down-tube)
    cyl('FrontFork', (0, -1.02, 0.60), 0.038, 0.72, STEEL_DARK, verts=8,
        rot=(math.radians(-18), 0, 0))

    # ---- CABIN BODY ----------------------------------------------------------
    # Floor pan of cabin
    cube('CabinFloor', (0, 0.42, 0.59), (1.28, 1.52, 0.055), KEKE_YEL, bevel=0.02)

    # Rear wall
    cube('CabinRear', (0, 1.18, 1.1), (1.28, 0.065, 1.0), KEKE_YEL)

    # Side panels (lower half, solid; upper half open)
    for side, x in [(-1, -0.645), (1, 0.645)]:
        cube(f'CabinSide{side}_Low', (x, 0.45, 0.78), (0.055, 1.42, 0.38), KEKE_YEL, bevel=0.01)
        # Roll bar vertical
        cyl(f'RollBar{side}', (x, 1.12, 1.26), 0.028, 0.84, STEEL_DARK, verts=8)
        cyl(f'RollBarFront{side}', (x, -0.08, 1.14), 0.025, 0.72, STEEL_DARK, verts=8)

    # Roll bar top rail
    cyl('RollTop', (0, 0.52, 1.72), 0.028, 1.28, STEEL_DARK, verts=8,
        rot=(0, 0, math.pi/2))
    cyl('RollTopFront', (0, -0.1, 1.60), 0.025, 1.22, STEEL_DARK, verts=8,
        rot=(0, 0, math.pi/2))

    # Roof (fibreglass panel, slight curve via thin cube)
    cube('CabinRoof', (0, 0.52, 1.74), (1.3, 1.5, 0.062), KEKE_YEL, bevel=0.025)

    # Roof overhang front
    cube('RoofVisor', (0, -0.44, 1.69), (1.3, 0.3, 0.045), KEKE_YEL)

    # Front windscreen (partial, trapezoidal approximated by scaled cube)
    cube('Windscreen', (0, -0.26, 1.28), (1.1, 0.065, 0.55), KEKE_GLASS, bevel=0.01)
    # Give it a slight rearward tilt
    bpy.context.object.rotation_euler = (math.radians(-8), 0, 0)
    bpy.ops.object.transform_apply(rotation=True)

    # ---- BENCH SEAT (rear cabin) -------------------------------------------
    cube('SeatBase', (0, 0.72, 0.68), (1.1, 0.95, 0.12), KEKE_SEAT, bevel=0.02)
    cube('SeatBack', (0, 1.14, 0.98), (1.08, 0.08, 0.6), KEKE_SEAT, bevel=0.02)

    # ---- FRONT NOSE / ENGINE COVER -----------------------------------------
    cube('NoseCover', (0, -0.72, 0.72), (0.78, 0.68, 0.46), KEKE_YEL, bevel=0.04)
    # Fuel cap suggestion
    cyl('FuelCap', (0, -0.72, 0.97), 0.055, 0.04, STEEL_DARK, verts=8)

    # Front mudguard
    cube('FrontGuard', (0, -1.14, 0.56), (0.42, 0.5, 0.075), KEKE_YEL, bevel=0.025)

    # Handlebar
    cyl('Handlebar', (0, -0.44, 1.02), 0.022, 0.7, STEEL_DARK, verts=8,
        rot=(0, 0, math.pi/2))
    for side in [-1, 1]:
        cyl(f'HandleGrip{side}', (side * 0.32, -0.44, 1.02), 0.028, 0.1,
            RUBBER_BLK, verts=8, rot=(0, 0, math.pi/2))

    # ---- EXHAUST PIPE -------------------------------------------------------
    cyl('ExhaustPipe', (-0.42, 0.68, 0.46), 0.028, 0.72, STEEL_GREY, verts=8,
        rot=(math.radians(12), 0, math.radians(8)))

    # ---- HEADLIGHT ----------------------------------------------------------
    cyl('HeadLight', (0, -1.08, 0.78), 0.065, 0.055, KEKE_CHROME, verts=10)
    cyl('HeadLens',  (0, -1.11, 0.78), 0.055, 0.015,
        mat('KekeHeadlamp', (1.0, 0.95, 0.75), emission=(1.0, 0.95, 0.75)), verts=10)

    # ---- REAR BUMPER / STEP ------------------------------------------------
    cube('RearStep', (0, 1.24, 0.60), (0.9, 0.08, 0.055), STEEL_DARK, bevel=0.01)


# ===========================================================================
# 5. CAR – aging Ghanaian taxi sedan (Toyota Corolla-ish)
# ===========================================================================
def build_car():
    """
    Generic aging sedan ~4.3m long, ~1.72m wide, ~1.42m tall.
    Detailed enough to read clearly without excessive tris.
    """
    CL = 4.3     # car length
    CW = 1.72    # car width
    CH = 1.42    # car height
    WH = 0.31    # wheel hub height from ground
    WR = 0.295   # wheel outer radius

    # ===== BODY ==============================================================
    # Lower body sill (full length base)
    cube('BodyLower', (0, 0, 0.44), (CW, CL, 0.78), CAR_WHITE, bevel=0.04, bev_segs=3)

    # Cabin upper (narrower, shorter length)
    cabin_l = CL * 0.62
    cabin_z = 0.44 + 0.78/2 + 0.32
    cube('Cabin', (0, -CL*0.04, cabin_z), (CW - 0.12, cabin_l, 0.64), CAR_WHITE, bevel=0.06, bev_segs=3)

    # Hood (front engine bay, slightly lower)
    cube('Hood', (0, -CL*0.5 + CL*0.18, 0.80), (CW - 0.08, CL*0.36, 0.1), CAR_WHITE, bevel=0.025, bev_segs=2)

    # Boot lid (rear trunk)
    cube('BootLid', (0, CL*0.5 - CL*0.15, 0.80), (CW - 0.08, CL*0.3, 0.09), CAR_WHITE, bevel=0.02, bev_segs=2)

    # Roof
    cube('Roof', (0, -CL*0.04, cabin_z + 0.32 + 0.07), (CW - 0.26, cabin_l - 0.42, 0.14), CAR_WHITE, bevel=0.05, bev_segs=2)

    # ===== FRONT/REAR FASCIA =================================================
    # Front bumper
    cube('FrontBumper', (0, -CL/2 + 0.055, 0.30), (CW + 0.04, 0.09, 0.42), CAR_WHITE, bevel=0.025)

    # Rear bumper
    cube('RearBumper', (0, CL/2 - 0.055, 0.30), (CW + 0.04, 0.09, 0.42), CAR_WHITE, bevel=0.025)

    # Front grille
    cube('Grille', (0, -CL/2 + 0.04, 0.42), (CW - 0.6, 0.065, 0.22), STEEL_DARK, bevel=0.01)

    # Front lower air intake
    cube('AirIntake', (0, -CL/2 + 0.04, 0.22), (CW - 0.95, 0.065, 0.14), STEEL_DARK)

    # ===== WINDOWS ===========================================================
    # Windscreen (front, tilted back)
    o = cube('Windscreen', (0, -CL*0.5 + CL*0.32, 1.09), (CW - 0.26, 0.065, 0.56), CAR_GLASS, bevel=0.015)
    o.rotation_euler = (math.radians(-24), 0, 0)
    bpy.ops.object.transform_apply(rotation=True)

    # Rear screen (tilted forward)
    o = cube('RearScreen', (0, CL*0.5 - CL*0.26, 1.09), (CW - 0.26, 0.065, 0.50), CAR_GLASS, bevel=0.015)
    o.rotation_euler = (math.radians(28), 0, 0)
    bpy.ops.object.transform_apply(rotation=True)

    # Side windows (front door)
    for s, x in [(-1, -(CW/2 - 0.03)), (1, CW/2 - 0.03)]:
        cube(f'SideWinF{s}', (x, -CL*0.17, 1.14), (0.065, CL * 0.22, 0.44), CAR_GLASS)
        cube(f'SideWinR{s}', (x, CL*0.12, 1.14), (0.065, CL * 0.18, 0.40), CAR_GLASS)

    # ===== DOOR DETAILS ======================================================
    for s, x in [(-1, -(CW/2 - 0.01)), (1, CW/2 - 0.01)]:
        # Door panel crease (embossed line, thin)
        cube(f'DoorCreaseF{s}', (x, -CL*0.19, 0.60), (0.025, CL*0.26, 0.055), CAR_WHITE)
        cube(f'DoorCreaseR{s}', (x, CL*0.11, 0.60), (0.025, CL*0.22, 0.055), CAR_WHITE)
        # Door handle
        cube(f'DoorHandleF{s}', (x, -CL*0.13, 0.80), (0.045, 0.1, 0.028), CAR_CHROME, bevel=0.008)
        cube(f'DoorHandleR{s}', (x, CL*0.17, 0.80), (0.045, 0.1, 0.028), CAR_CHROME, bevel=0.008)
        # Side mirror
        cube(f'Mirror{s}', (x + s * 0.065, -CL*0.5 + CL*0.29, 0.98), (0.08, 0.14, 0.07), CAR_WHITE, bevel=0.015)

    # ===== LIGHTS ============================================================
    # Headlights (rectangular, recessed)
    for s, x in [(-1, -CW/2 + 0.26), (1, CW/2 - 0.26)]:
        cube(f'HeadLight{s}', (x, -CL/2 + 0.065, 0.62), (0.3, 0.07, 0.15), CAR_LIGHT, bevel=0.01)
        cube(f'HeadInner{s}', (x, -CL/2 + 0.055, 0.62), (0.22, 0.04, 0.11), CAR_CHROME)

    # Tail lights
    for s, x in [(-1, -CW/2 + 0.26), (1, CW/2 - 0.26)]:
        cube(f'TailLight{s}', (x, CL/2 - 0.055, 0.62), (0.28, 0.065, 0.14), CAR_TAIL, bevel=0.01)

    # ===== WHEELS ============================================================
    wheel_positions = [
        ('FL', -CW/2 + 0.03, -CL/2 + 0.72),
        ('FR',  CW/2 - 0.03, -CL/2 + 0.72),
        ('RL', -CW/2 + 0.03,  CL/2 - 0.72),
        ('RR',  CW/2 - 0.03,  CL/2 - 0.72),
    ]
    for label, wx, wy in wheel_positions:
        # Tyre
        torus_wheel(f'Tyre{label}', (wx, wy, WH),
                    WR, WR * 0.28, CAR_TYRE, verts_maj=22, verts_min=10)
        # Hubcap
        cyl(f'Hub{label}', (wx, wy, WH), WR * 0.56, 0.065,
            CAR_CHROME, verts=10, rot=(0, 0, math.pi/2))
        # Lug nuts (5-point)
        for lug in range(5):
            la = math.radians(lug * 72)
            lx = wx
            ly = wy
            lz = WH
            lr = WR * 0.33
            nx = lr * math.cos(la)
            nz = lr * math.sin(la)
            cyl(f'Lug{label}_{lug}', (lx + nx, ly, lz + nz),
                0.022, 0.07, STEEL_DARK, verts=6, rot=(0, 0, math.pi/2))
        # Brake disc (inner, dark)
        cyl(f'Disc{label}', (wx, wy, WH), WR * 0.42, 0.045,
            CAR_BRAKE, verts=10, rot=(0, 0, math.pi/2))

    # ===== UNDERCARRIAGE =====================================================
    cube('Undercarriage', (0, 0, 0.1), (CW - 0.4, CL - 0.6, 0.12), STEEL_DARK, bevel=0.02)
    # Exhaust pipe (rear left)
    cyl('Exhaust', (-CW/2 + 0.28, CL/2 - 0.08, 0.14), 0.045, 0.3,
        STEEL_GREY, verts=8, rot=(math.radians(90), 0, 0))
    cyl('ExhaustTip', (-CW/2 + 0.28, CL/2 + 0.06, 0.14), 0.055, 0.045,
        STEEL_GREY, verts=8, rot=(math.radians(90), 0, 0))

    # ===== TAXI STRIPE =======================================================
    # Yellow stripe along lower body (Ghanaian taxi style)
    cube('TaxiStripeL', (-CW/2 + 0.012, 0, 0.26), (0.025, CL - 0.3, 0.14), TAXI_YEL)
    cube('TaxiStripeR', ( CW/2 - 0.012, 0, 0.26), (0.025, CL - 0.3, 0.14), TAXI_YEL)

    # ===== INTERIOR (visible through glass) ==================================
    # Dash
    cube('Dash', (0, -CL*0.5 + CL*0.33, 0.78), (CW - 0.4, 0.07, 0.24), STEEL_DARK)
    # Steering wheel (ring + hub)
    torus_wheel('SteeringRing', (0.22, -CL*0.5 + CL*0.33 + 0.08, 0.90),
                0.11, 0.015, RUBBER_BLK, verts_maj=16, verts_min=6, rot_y=False)
    cyl('SteeringHub', (0.22, -CL*0.5 + CL*0.33 + 0.07, 0.90), 0.025, 0.055,
        STEEL_DARK, verts=8, rot=(math.radians(90), 0, 0))
    # Front seat (driver)
    cube('SeatDriverBase', (0.42, -CL*0.5 + CL*0.42, 0.68), (0.52, 0.52, 0.12), CAR_SEAT, bevel=0.02)
    cube('SeatDriverBack', (0.42, -CL*0.5 + CL*0.42 + 0.22, 0.90), (0.50, 0.08, 0.44), CAR_SEAT, bevel=0.02)
    # Rear bench
    cube('SeatRear', (0, CL*0.5 - CL*0.32, 0.68), (CW - 0.5, 0.52, 0.12), CAR_SEAT, bevel=0.02)
    cube('SeatRearBack', (0, CL*0.5 - CL*0.32 + 0.22, 0.90), (CW - 0.5, 0.08, 0.44), CAR_SEAT, bevel=0.02)

    # ===== RUST PATCHES ======================================================
    # Subtle surface rust blobs (thin cube patches)
    rust_spots = [
        (-CW/2 + 0.01, -CL*0.1, 0.22, 0.15, 0.4, 0.06),
        ( CW/2 - 0.01,  CL*0.3, 0.19, 0.22, 0.28, 0.07),
        ( CW/2 - 0.01, -CL*0.4, 0.26, 0.18, 0.35, 0.05),
    ]
    for i, (rx, ry, rz, rw, rl, rh) in enumerate(rust_spots):
        cube(f'Rust{i}', (rx, ry, rz), (rw, rl, rh), CAR_RUST, bevel=0.015)


# ===========================================================================
# MAIN
# ===========================================================================
ASSETS = [
    ('tree_stylized',        build_tree),
    ('street_bin',           build_bin),
    ('roadside_kiosk',       build_kiosk),
    ('keke_static_blockout', build_keke),
    ('car_static_blockout',  build_car),
]

print('=== Ho Life Realistic Props Generator ===')
print(f'Output: {OUT}')
for name, fn in ASSETS:
    print(f'\nBuilding {name}...')
    try:
        export(name, fn)
    except Exception as e:
        import traceback
        print(f'FAILED {name}: {e}')
        traceback.print_exc()

print('\nDone.')
