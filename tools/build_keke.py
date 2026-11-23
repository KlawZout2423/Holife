"""
HoLife keke: the motor tricycle taxi ("keke", "pragya", "MahamaCando") that rules Ho's roads, built in Blender
from the measurements of the Bajaj RE it is modelled on, and exported to public/models/keke.glb.

    blender -b --factory-startup -P tools/build_keke.py -- [--render docs/keke]

--render also renders preview stills (Eevee, lit by the Poly Haven sky in public/sky) into that folder.

Sources, tagged like layout.ts:
[spec]  Bajaj RE 4S spec sheet (bajajauto.com): 2658 x 1300 x 1700 mm, 2000 mm wheelbase, 4.00-8 tyres,
        200 mm ground clearance.
[photo] how a Bajaj RE is put together: single-sided leading-link front fork, round headlamp in the front
        panel, black rexine hood on a tube frame, rolled side curtains, bench for three over the engine.
[ho]    Ho specifics: mostly yellow (Graphic, GBC), yellow commercial plates like the taxis (cars.ts),
        "VR" Volta Region plates, slogans on the rear canvas and the windscreen band.
[guess] everything else; correct after a look at a real one.

Axes while building: +Y is the front, +X the right-hand side, +Z up, origin on the ground under the middle.
At export everything is turned 180 degrees so the glTF front is +Z, like the cars (cars.ts: yaw 0 faces +z).
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'public', 'models', 'keke.glb')
HDR = os.path.join(ROOT, 'public', 'sky', 'kloofendal_48d_partly_cloudy_puresky_2k.hdr')
ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
RENDER = os.path.join(ROOT, ARGV[ARGV.index('--render') + 1]) if '--render' in ARGV else None

# --- measurements --------------------------------------------------------------------------------------------
LENGTH, WIDTH, HEIGHT = 2.658, 1.30, 1.70  # [spec]
WHEELBASE = 2.0  # [spec]
TYRE_R = 0.204  # [spec] 4.00-8: 8 in rim + 2 x 4 in section = 406 mm across
TYRE_W = 0.104  # [spec] 4 in section
RIM_R = 0.104
TRACK = 1.15  # [guess] rear track; the rear wheels sit inside the 1.30 m body
YF = 0.95  # [photo] front axle, just behind the nose
YR = YF - WHEELBASE  # -1.05
REAR = -LENGTH / 2  # -1.329
FLOOR = 0.28  # [guess] top of the floor mat: a low step in, as on the RE (200 mm ground clearance under it)
HALF = WIDTH / 2  # 0.65
SEAT_TOP = 0.64  # [guess] passenger bench, 36 cm over the floor, so a seated 1.8 m man's head clears the roof
ROOF_TOP = HEIGHT
# [photo] The roof is humped, not flat: across, the rexine rises steeply off its edges and is nearly level over the
# middle, an oval in section; along, it rounds down over the windscreen and over the back. [guess] the numbers.
ROOF_HX = HALF + 0.025  # half its width at the edges: it overhangs the body a little
ROOF_FRONT, ROOF_BACK = 1.02, REAR - 0.02  # its ends, along the middle
ROOF_EDGE = 1.50  # height of its side edges; ROOF_TOP (1.70, the [spec] height) along its crest
ROOF_DROP = (0.12, 0.16)  # how far the crest comes down at the front and at the back, in an arc along its length
ROOF_T = 0.045  # the rexine over its hoops


def roof_top(x, y):
    """Height of the top of the roof over (x, y). keke.ts kekeRoof has the same shape, for ducking under it."""
    t = min(1.0, abs(x) / ROOF_HX)
    mid, half = (ROOF_FRONT + ROOF_BACK) / 2, (ROOF_FRONT - ROOF_BACK) / 2
    u = max(-1.0, min(1.0, (y - mid) / half))
    crest = ROOF_TOP - ROOF_DROP[0 if u > 0 else 1] * (1 - math.sqrt(max(0.0, 1 - u ** 2)))
    return ROOF_EDGE + (crest - ROOF_EDGE) * math.sqrt(max(0.0, 1 - t ** 3))


def roof_under(x, y):
    return roof_top(x, y) - ROOF_T
BAR_Z = 1.04  # [guess] the handlebar's middle, at a seated driver's lower chest
# The steering turns about a line through the front hub and the top of the column, raked back a little.
STEER_FROM, STEER_TO = (0.0, YF - 0.02, TYRE_R), (0.0, 0.80, 1.04)
STEER_PARTS = {'steering_column', 'handlebar', 'grip', 'lever', 'fork_leg', 'fork_link', 'shock', 'shock_spring',
               'front_drum', 'mudguard'}

# --- materials ------------------------------------------------------------------------------------------------
def srgb(h):
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def mat(name, rgb, metal=0.0, rough=0.5, alpha=1.0):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*rgb, 1.0)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if alpha < 1.0:
        p.inputs['Alpha'].default_value = alpha
        for attr, val in (('surface_render_method', 'BLENDED'), ('blend_method', 'BLEND')):
            try:
                setattr(m, attr, val)
            except Exception:
                pass
    m.diffuse_color = (*rgb, alpha)
    return m


# Names are read by src/scene/keke.ts. "paint" is recoloured per keke there.
PAINT = mat('paint', srgb(0xF2C21B), rough=0.32)  # [ho] taxi yellow
TRIM = mat('trim', srgb(0x1A1A1C), rough=0.6)  # black plastic: dash, toe board, wheel wells
REXINE = mat('rexine', srgb(0x141416), rough=0.78)  # [photo] the black hood
CANVAS = mat('canvas', srgb(0x23262B), rough=0.85)  # rolled side curtains, a little lighter than the hood
VINYL = mat('vinyl', srgb(0x1C1716), rough=0.42)  # seats
CHROME = mat('chrome', srgb(0xD8DADF), metal=1.0, rough=0.16)
STEEL = mat('steel', srgb(0x2A2C2F), metal=0.4, rough=0.55)  # frame, fork, chassis
RUBBER = mat('rubber', srgb(0x0F0F10), rough=0.92)
RIM = mat('rim', srgb(0xB9BCC0), metal=0.5, rough=0.38)  # painted steel split rims
GLASS = mat('glass', srgb(0x2B3A40), rough=0.04, alpha=0.28)
LENS = mat('lens', srgb(0xE9ECEF), rough=0.08)
RED = mat('lamp_red', srgb(0xB0140F), rough=0.12)
AMBER = mat('lamp_amber', srgb(0xF08A12), rough=0.12)
# The lamps that light up (keke.ts turns them on with the engine when it gets dark): their own materials, so the
# dial on the dash and the red reflectors stay as they are.
HEADLAMP = mat('headlamp', srgb(0xF1EFE6), rough=0.06)
TAIL = mat('tail_lamp', srgb(0xB0140F), rough=0.12)
PLATE = mat('plate', srgb(0xF2C230), rough=0.45)  # [ho] commercial plates are yellow (cars.ts TAXI_PLATE)
INK = mat('ink', srgb(0x111111), rough=0.5)
DECAL = mat('decal', srgb(0xF4F1E8), rough=0.5)  # white sticker lettering
BAND = mat('band', srgb(0x0D3B2A), rough=0.1, alpha=0.82)  # green tint strip across the top of the windscreen

# --- mesh helpers ---------------------------------------------------------------------------------------------
SCN = bpy.context.scene


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)


def link(name, me, mats):
    o = bpy.data.objects.new(name, me)
    SCN.collection.objects.link(o)
    for m in mats:
        me.materials.append(m)
    return o


def mesh(name, verts, faces, mats, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.validate()
    me.update()
    if smooth:
        me.shade_smooth()
    return link(name, me, mats)


def weld(o, closed=True):
    """Merge coincident vertices and, for closed shells, point every face outwards."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    if closed:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    o.data.update()
    return o


def face_out(o, inside):
    """Open surfaces: flip every face if most of them face the point `inside`."""
    inside = Vector(inside)
    s = sum(p.normal.dot(p.center - inside) * p.area for p in o.data.polygons)
    if s < 0:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(o.data)
        bm.free()
        o.data.update()
    return o


def apply(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    o.modifiers.clear()
    old = o.data
    o.data = me
    bpy.data.meshes.remove(old)
    return o


def solidify(o, t, offset=-1.0, inner=None):
    m = o.modifiers.new('solid', 'SOLIDIFY')
    m.thickness = t
    m.offset = offset
    m.use_even_offset = True
    if inner is not None:
        o.data.materials.append(inner)
        m.material_offset = len(o.data.materials) - 1
    return apply(o)


def bevel(o, w, segs=2, angle=35):
    m = o.modifiers.new('bevel', 'BEVEL')
    m.width = w
    m.segments = segs
    m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(angle)
    return apply(o)


def boolean(o, cutter, op='DIFFERENCE', transfer=False):
    m = o.modifiers.new('bool', 'BOOLEAN')
    m.operation = op
    m.object = cutter
    m.solver = 'EXACT'
    if transfer:
        m.material_mode = 'TRANSFER'
    apply(o)
    bpy.data.objects.remove(cutter, do_unlink=True)
    return o


def cr(vals, t):
    """Catmull-Rom through values spaced evenly over t in [0, 1]."""
    n = len(vals) - 1
    x = min(max(t, 0.0), 1.0) * n
    i = min(int(x), n - 1)
    f = x - i
    p0, p1, p2, p3 = vals[max(i - 1, 0)], vals[i], vals[i + 1], vals[min(i + 2, n)]
    return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3)


def spline(pts, per=6, closed=False):
    """A smooth path through `pts` (Catmull-Rom), `per` points per span."""
    P = [Vector(p) for p in pts]
    n = len(P)
    out = []
    spans = n if closed else n - 1
    for i in range(spans):
        p0 = P[(i - 1) % n] if closed else P[max(i - 1, 0)]
        p1, p2 = P[i], P[(i + 1) % n]
        p3 = P[(i + 2) % n] if closed else P[min(i + 2, n - 1)]
        for s in range(per):
            f = s / per
            out.append(0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3))
    if not closed:
        out.append(P[-1])
    return out


def fillet(pts, r, steps=5):
    """A polyline with every inner corner rounded off (quadratic arcs reaching `r` back along each leg)."""
    P = [Vector(p) for p in pts]
    out = [P[0]]
    for i in range(1, len(P) - 1):
        a, b, c = P[i - 1], P[i], P[i + 1]
        p0 = b + (a - b).normalized() * min(r, (a - b).length / 2)
        p2 = b + (c - b).normalized() * min(r, (c - b).length / 2)
        for s in range(steps + 1):
            t = s / steps
            out.append((1 - t) ** 2 * p0 + 2 * (1 - t) * t * b + t * t * p2)
    out.append(P[-1])
    return out


def tube(name, pts, r, m, sides=10, closed=False, caps=True):
    """A round tube swept along a path (parallel-transport frames, so it never twists)."""
    P = [Vector(p) for p in pts]
    n = len(P)
    T = []
    for i in range(n):
        a = P[(i - 1) % n] if closed else P[max(i - 1, 0)]
        b = P[(i + 1) % n] if closed else P[min(i + 1, n - 1)]
        T.append((b - a).normalized())
    up = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0))
    N = T[0].cross(up).normalized()
    verts = []
    for i in range(n):
        N = (N - T[i] * N.dot(T[i])).normalized()
        B = T[i].cross(N)
        for k in range(sides):
            a = 2 * math.pi * k / sides
            verts.append(P[i] + (N * math.cos(a) + B * math.sin(a)) * r)
    faces = []
    for i in range(n if closed else n - 1):
        i2 = (i + 1) % n
        for k in range(sides):
            k2 = (k + 1) % sides
            faces.append((i * sides + k, i * sides + k2, i2 * sides + k2, i2 * sides + k))
    if caps and not closed:
        faces.append(tuple(reversed(range(sides))))
        faces.append(tuple((n - 1) * sides + k for k in range(sides)))
    return weld(mesh(name, verts, faces, [m]))


def lathe(name, profile, m, segs=32, axis='X', at=(0, 0, 0), flip=False):
    """Turns a profile of (radius, height) points round an axis; `flip` points the heights the other way."""
    verts, faces = [], []
    n = len(profile)
    sgn = -1 if flip else 1
    for s in range(segs):
        a = 2 * math.pi * s / segs
        for r, h in profile:
            c, si, h = math.cos(a) * r, math.sin(a) * r, h * sgn
            v = {'X': (h, c, si), 'Y': (c, h, si), 'Z': (c, si, h)}[axis]
            verts.append(Vector(v) + Vector(at))
    for s in range(segs):
        s2 = (s + 1) % segs
        for j in range(n - 1):
            faces.append((s * n + j, s2 * n + j, s2 * n + j + 1, s * n + j + 1))
    return weld(mesh(name, verts, faces, [m]))


def box(name, size, at, m, bev=0.0, segs=2, rot=None):
    sx, sy, sz = (s / 2 for s in size)
    verts = [(x * sx, y * sy, z * sz) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = weld(mesh(name, verts, faces, [m], smooth=bev > 0))
    if bev:
        bevel(o, bev, segs, angle=30)
    if rot:
        o.data.transform(Matrix.Rotation(rot[1], 4, rot[0]))
    o.data.transform(Matrix.Translation(Vector(at)))
    return o


def extrude(name, pts2d, axis, a0, a1, m):
    """A flat outline extruded into a solid. axis 'X': points are (y, z); 'Z': points are (x, y)."""
    n = len(pts2d)
    def v(p, a):
        return (a, p[0], p[1]) if axis == 'X' else (p[0], p[1], a)
    verts = [v(p, a0) for p in pts2d] + [v(p, a1) for p in pts2d]
    faces = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))]
    faces += [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return weld(mesh(name, verts, faces, [m], smooth=False))


def surface(name, fn, nu, nv, m, cu=False):
    U = nu if cu else nu + 1
    V = nv + 1
    verts = [fn(i / nu, j / nv) for i in range(U) for j in range(V)]
    faces = [(i * V + j, ((i + 1) % U) * V + j, ((i + 1) % U) * V + j + 1, i * V + j + 1)
             for i in range(nu) for j in range(nv)]
    return weld(mesh(name, verts, faces, [m]), closed=False)


def rounded_rect(x0, x1, y0, y1, r, steps=4, corners=(1, 1, 1, 1)):
    """Plan outline, anticlockwise; `corners` (sw, se, ne, nw) say which corners are rounded."""
    out = []
    for (cx, cy, a0, on) in ((x0 + r, y0 + r, 180, corners[0]), (x1 - r, y0 + r, 270, corners[1]),
                             (x1 - r, y1 - r, 0, corners[2]), (x0 + r, y1 - r, 90, corners[3])):
        if not on:
            out.append((cx - r if a0 in (180, 90) else cx + r, cy - r if a0 in (180, 270) else cy + r))
            continue
        for s in range(steps + 1):
            a = math.radians(a0 + 90 * s / steps)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


def text(name, body, at, right, up, height, max_w, m, bold=0.02):
    """Sticker lettering as flat geometry, centred on `at`, reading along `right`, letters `height` tall."""
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = body
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.offset = bold
    cu.resolution_u = 3
    tmp = bpy.data.objects.new(name + '_font', cu)
    SCN.collection.objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp, do_unlink=True)
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    w, h = max(xs) - min(xs), max(ys) - min(ys)
    k = min(height / max(h, 1e-6), max_w / max(w, 1e-6))
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    R, U = Vector(right).normalized(), Vector(up).normalized()
    N = R.cross(U)
    basis = Matrix((
        (R.x, U.x, N.x, at[0]),
        (R.y, U.y, N.y, at[1]),
        (R.z, U.z, N.z, at[2]),
        (0, 0, 0, 1),
    ))
    me.transform(basis @ Matrix.Scale(k, 4) @ Matrix.Translation((-cx, -cy, 0)))
    me.materials.clear()
    o = bpy.data.objects.new(name, me)
    SCN.collection.objects.link(o)
    me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = False
    return o


# --- the body ---------------------------------------------------------------------------------------------------
COWL_FZ = [0.48, 0.62, 0.78, 0.92, 1.045]  # [photo] the front panel's centre line, bottom to top...
COWL_FY = [1.165, 1.225, 1.24, 1.195, 1.085]  # ...bulging forward round the headlamp
COWL_W = [0.50, 0.53, 0.56, 0.58, 0.585]  # half-width
SIDE_Y, SIDE_Z = (0.66, 0.86), (FLOOR, 1.045)  # where the panel's sides stop, bottom and top


def cowl(u, v):
    th = (u * 2 - 1) * math.pi / 2
    c = abs(math.cos(th)) ** 0.55
    s = math.copysign(abs(math.sin(th)) ** 0.9, th)
    sy = SIDE_Y[0] + (SIDE_Y[1] - SIDE_Y[0]) * v
    sz = SIDE_Z[0] + (SIDE_Z[1] - SIDE_Z[0]) * v
    return Vector((cr(COWL_W, v) * s, sy + (cr(COWL_FY, v) - sy) * c, sz + (cr(COWL_FZ, v) - sz) * c))


def _cowl_samples():
    pts = []
    for i in range(241):
        for j in range(121):
            u, v = i / 240, j / 120
            pts.append((cowl(u, v), u, v))
    return pts


COWL_SAMPLES = _cowl_samples()


def on_cowl(x, z):
    """The point of the front panel's outer face at (x, z), and its outward normal."""
    best = min(COWL_SAMPLES, key=lambda s: (s[0].x - x) ** 2 + (s[0].z - z) ** 2 if s[0].y > 0.85 else 9)
    _, u, v = best
    p = cowl(u, v)
    du = cowl(min(u + 1e-3, 1), v) - cowl(max(u - 1e-3, 0), v)
    dv = cowl(u, min(v + 1e-3, 1)) - cowl(u, max(v - 1e-3, 0))
    n = du.cross(dv).normalized()
    if n.y < 0:
        n = -n
    return p, n


TOP_ROW = [cowl(i / 400, 1.0) for i in range(401)]


def cowl_edge_y(x):
    """y of the front panel's top edge (where the windscreen stands) at x."""
    return min(TOP_ROW, key=lambda p: abs(p.x - x)).y


def build_body():
    parts = []

    # Rear body: the plan (rounded rear corners) meets the side profile (the curved front edge of the passenger
    # opening, the shoulder under the hood), then the bench well and the wheel arches are cut out of it.
    plan = rounded_rect(-HALF, HALF, REAR, -0.30, 0.11, steps=3, corners=(1, 1, 0, 0))
    a = extrude('rear_plan', plan, 'Z', 0.24, 0.875, PAINT)
    side = [(-0.30, 0.20), (-0.30, FLOOR + 0.04)] + [(p.x, p.y) for p in spline(
        [(-0.30, FLOOR + 0.04), (-0.335, 0.52), (-0.43, 0.70), (-0.58, 0.82), (-0.74, 0.872)], per=3)[1:]]
    side += [(-1.26, 0.875), (-1.315, 0.86), (REAR - 0.012, 0.80), (REAR - 0.016, 0.60), (REAR, 0.32),
             (REAR + 0.04, 0.22)]
    b = extrude('rear_side', side, 'X', -1.0, 1.0, PAINT)
    rear = boolean(a, b, 'INTERSECT')
    rear.name = 'rear_body'
    well = box('bench_well', (2 * (HALF - 0.04), 0.9, 2.0), (0, -0.345, SEAT_TOP - 0.12 + 1.0), TRIM)
    boolean(rear, well, transfer=True)
    for sx in (-1, 1):
        arch = lathe('arch', [(0, -0.16), (0.236, -0.16), (0.236, 0.16), (0, 0.16)], TRIM, segs=12, axis='X',
                     at=(sx * (TRACK / 2 + 0.02), YR, TYRE_R))
        boolean(rear, arch, transfer=True)
    bevel(rear, 0.018, 1, angle=40)
    parts.append(rear)

    # Floor tub under the driver and the passengers' feet: the door sills, the footboard.
    tub_plan = [(0.645, -0.31), (0.64, 0.05), (0.62, 0.30), (0.585, 0.50), (0.52, 0.665),
                (-0.52, 0.665), (-0.585, 0.50), (-0.62, 0.30), (-0.64, 0.05), (-0.645, -0.31)]
    tub = extrude('tub', tub_plan, 'Z', 0.20, FLOOR - 0.005, PAINT)
    bevel(tub, 0.02, 1, angle=40)
    parts.append(tub)
    mat_plan = [(x * 0.93, y if y < 0 else y - 0.02) for x, y in tub_plan]
    parts.append(extrude('floor_mat', mat_plan, 'Z', FLOOR - 0.006, FLOOR, RUBBER))

    # Front panel: a shell, paint outside, black inside.
    c = surface('cowl', cowl, 14, 6, PAINT)
    face_out(c, (0, 0.75, 0.75))
    parts.append(solidify(c, 0.016, -1.0, inner=TRIM))

    # Dash across the top of the panel, and the toe board closing it off from the footwell.
    top = [cowl(i / 18, 1.0) for i in range(19)]
    dash = mesh('dash', [Vector((p.x, p.y, p.z + 0.004)) for p in top], [tuple(range(19))], [TRIM], smooth=False)
    face_out(dash, (0, 0.95, 0.5))
    parts.append(solidify(dash, 0.03))
    toe = surface('toe', lambda u, v: Vector(((u * 2 - 1) * (0.47 + 0.08 * v), 0.665 + 0.2 * v, FLOOR + 0.6 * v)),
                  1, 1, TRIM)
    face_out(toe, (0, 0.3, 0.9))
    parts.append(solidify(toe, 0.012))
    parts.append(box('binnacle', (0.2, 0.09, 0.07), (0, 0.93, 1.08), TRIM, bev=0.02, segs=1))
    parts.append(lathe('dial', [(0, 0.0), (0.035, 0.0), (0.038, -0.004)], LENS, segs=10, axis='Y',
                       at=(0, 0.884, 1.085)))

    # Headlamp, indicators and a plain chrome badge on the panel.
    p, n = on_cowl(0, 0.80)
    head = lathe('headlamp_ring', [(0.07, 0.0), (0.095, 0.006), (0.09, 0.03), (0.075, 0.024), (0.07, 0.0)], CHROME,
                 segs=12, axis='Y')
    lens = lathe('headlamp_lens', [(0, 0.038), (0.05, 0.033), (0.075, 0.015), (0.076, 0.0), (0, 0.0)], HEADLAMP,
                 segs=12, axis='Y')
    for o in (head, lens):
        o.data.transform(Matrix.Translation(p - n * 0.006) @ Vector((0, 1, 0)).rotation_difference(n).to_matrix().to_4x4())
        parts.append(o)
    for sx in (-1, 1):
        p, n = on_cowl(sx * 0.44, 0.95)
        ind = box('indicator', (0.085, 0.05, 0.045), (0, 0, 0), AMBER, bev=0.015, segs=1)
        ind.data.transform(Matrix.Translation(p + n * 0.012) @ Vector((0, 1, 0)).rotation_difference(n).to_matrix().to_4x4())
        parts.append(ind)
    p, n = on_cowl(0, 0.64)
    badge = box('badge', (0.2, 0.012, 0.035), (0, 0, 0), CHROME)
    badge.data.transform(Matrix.Translation(p + n * 0.004) @ Vector((0, 1, 0)).rotation_difference(n).to_matrix().to_4x4())
    parts.append(badge)

    # Front guard: a chrome hoop round the nose at knee height, on two stays.
    hoop = []
    for i in range(9):
        a = math.radians(-78 + 156 * i / 8)
        hoop.append((0.50 * math.sin(a), 0.86 + 0.42 * math.cos(a), 0.54 - 0.03 * math.cos(a)))
    parts.append(tube('front_guard', hoop, 0.017, CHROME, sides=6))
    for sx in (-1, 1):
        p, n = on_cowl(sx * 0.22, 0.52)
        q = Vector((sx * 0.22, 0.86 + 0.42 * math.cos(math.asin(0.44)), 0.52))
        parts.append(tube('guard_stay', [p - n * 0.01, q], 0.012, CHROME, sides=6))

    # Windscreen in a black frame, a wiper at rest, and the green band with the windscreen sticker.
    WS = 0.54
    def screen(u, v, lift=0.0):
        x = (u * 2 - 1) * WS
        base = Vector((x, cowl_edge_y(x), 1.05))
        ty = cowl_edge_y(x) - 0.10
        topp = Vector((x * 0.985, ty, min(1.625, roof_top(x * 0.985, ty) - 0.03)))  # up under the roof's curve
        p = base + (topp - base) * v
        return p + Vector((0, math.cos(0.17), math.sin(0.17))) * lift
    glass = surface('windscreen', screen, 8, 1, GLASS)
    face_out(glass, (0, 0.5, 1.3))
    parts.append(solidify(glass, 0.005, 0.0))
    band = surface('band', lambda u, v: screen(u, 0.84 + 0.13 * v, 0.004), 8, 1, BAND)
    face_out(band, (0, 0.5, 1.3))
    parts.append(band)
    frame = [screen(i / 4, 0) for i in range(5)] + [screen(1 - i / 4, 1) for i in range(5)]
    parts.append(tube('screen_frame', frame, 0.014, TRIM, sides=5, closed=True))
    parts.append(tube('wiper', [screen(0.80, 0.05, 0.016), screen(0.33, 0.11, 0.016)], 0.006, TRIM, sides=6))
    parts.append(tube('wiper_arm', [screen(0.82, 0.0, 0.01), screen(0.80, 0.05, 0.016)], 0.008, TRIM, sides=6))

    # Pillars: up the windscreen sides and the rear frame hoop at the hood's front edge. Nothing between: that's
    # where everybody steps in.
    for sx in (-1, 1):
        x = sx * (WS + 0.012)
        b0 = Vector((x, cowl_edge_y(x) - 0.01, 1.03))
        rise = roof_top(abs(x) + 0.02, b0.y - 0.12) - 0.02 - b0.z  # up into the roof, not out through its top
        parts.append(tube('a_pillar', [b0, b0 + Vector((0, -0.10, rise - 0.02)), b0 + Vector((sx * 0.02, -0.12, rise))],
                          0.017, STEEL, sides=6))
        parts.append(tube('c_pillar', [(sx * 0.66, -0.80, 0.86), (sx * 0.64, -0.81, roof_top(0.64, -0.81) - 0.02)],
                          0.018, STEEL, sides=6))
        # mirror on a stalk off the windscreen pillar
        root = Vector((sx * (WS + 0.02), cowl_edge_y(WS) - 0.03, 1.22))
        tip = root + Vector((sx * 0.11, 0.02, 0.09))
        parts.append(tube('mirror_stalk', fillet([root, root + Vector((sx * 0.065, 0.01, 0.0)), tip], 0.04, 2), 0.007,
                          CHROME, sides=5))
        # a cup whose back faces forward and whose glass looks back at the driver
        c = tip + Vector((0, 0.02, 0))
        shell = lathe('mirror', [(0, -0.025), (0.05, -0.02), (0.058, 0.0), (0.056, 0.006), (0, 0.006)], TRIM,
                      segs=10, axis='Y', at=c, flip=True)
        face = lathe('mirror_glass', [(0, 0.0), (0.05, 0.0)], CHROME, segs=10, axis='Y', at=c - Vector((0, 0.0065, 0)))
        face_out(face, c + Vector((0, 0.05, 0)))
        parts += [shell, face]
    # the passengers' grab handle, a chrome hoop on the back of the driver's backrest
    parts.append(tube('grab_bar', fillet([(-0.30, 0.10, SEAT_TOP + 0.08), (-0.30, 0.05, SEAT_TOP + 0.40),
                                          (0.30, 0.05, SEAT_TOP + 0.40), (0.30, 0.10, SEAT_TOP + 0.08)], 0.07, 2),
                      0.013, CHROME, sides=6))

    # Roof: black rexine stretched over hoops, humped (roof_top), sagging a little between the hoops. Its front
    # sweeps back round the windscreen's corners and its back corners are rounded like the hood's, so seen from
    # above it is an oval too. The rows crowd towards the edges, where it curves the most.
    def roof(u, v):
        k = math.sin((u * 2 - 1) * math.pi / 2)
        x = k * ROOF_HX
        yf = ROOF_FRONT - 0.13 * k ** 2
        yb = ROOF_BACK + 0.07 * k ** 4
        y = yb + (yf - yb) * (0.5 - 0.5 * math.cos(math.pi * v))  # rows crowd to the ends, where it curves down
        hoops = [yb, -0.80, 0.05, yf]
        sag = 0.0
        for h0, h1 in zip(hoops, hoops[1:]):
            if h0 <= y <= h1:
                sag = 0.01 * math.sin(math.pi * (y - h0) / (h1 - h0))
        return Vector((x, y, roof_top(x, y) - sag * max(0.0, 1 - abs(x) / HALF) ** 0.5))
    r = surface('roof', roof, 10, 7, REXINE)
    face_out(r, (0, 0, 0))
    solidify(r, ROOF_T)
    parts.append(bevel(r, 0.02, 1, angle=50))

    # Rear hood: rexine walls round the back of the passengers, a clear window cut into the back.
    hr = 0.10
    path = [(-HALF - 0.005, -0.80), (-HALF - 0.005, REAR + hr)]
    for s in range(1, 4):
        a = math.radians(180 + 90 * s / 4)
        path.append((-HALF - 0.005 + hr + hr * math.cos(a), REAR - 0.005 + hr + hr * math.sin(a)))
    path += [(-HALF + hr, REAR - 0.005), (HALF - hr, REAR - 0.005)]
    for s in range(1, 4):
        a = math.radians(270 + 90 * s / 4)
        path.append((HALF + 0.005 - hr + hr * math.cos(a), REAR - 0.005 + hr + hr * math.sin(a)))
    path += [(HALF + 0.005, REAR + hr), (HALF + 0.005, -0.80)]
    hood = mesh('hood', [(x, y, z) for x, y in path for z in (0.84, roof_top(x, y) - 0.02)],
                [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(len(path) - 1)], [REXINE])
    face_out(hood, (0, -1.0, 1.2))
    solidify(hood, 0.012)
    win = box('window_cut', (0.68, 0.2, 0.28), (0, REAR, 1.32), REXINE)
    boolean(hood, win, transfer=False)
    parts.append(hood)
    parts.append(box('rear_window', (0.70, 0.004, 0.30), (0, REAR + 0.004, 1.32), GLASS))
    frame = [(-0.35, REAR - 0.012, 1.17), (0.35, REAR - 0.012, 1.17), (0.35, REAR - 0.012, 1.47),
             (-0.35, REAR - 0.012, 1.47)]
    parts.append(tube('window_frame', fillet(frame + [frame[0], frame[1]], 0.03, 2)[1:-1], 0.008, TRIM, sides=4,
                      closed=True))

    # Side curtains rolled up under the curve of the roof's edge (keke.ts KEKE.roof.curtain).
    for sx in (-1, 1):
        ys = [-0.78 + (0.86 + 0.78) * i / 3 for i in range(4)]
        parts.append(tube('curtain_roll', [(sx * 0.58, y, roof_under(0.58, y) - 0.036) for y in ys], 0.034, CANVAS,
                          sides=8))

    # Seats: bench for three over the engine, the driver's seat on its box in front.
    parts.append(box('bench', (2 * (HALF - 0.05), 0.47, 0.13), (0, -0.535, SEAT_TOP - 0.065), VINYL, bev=0.035, segs=1))
    back = box('bench_back', (2 * (HALF - 0.05), 0.10, 0.50), (0, 0, 0.25), VINYL, bev=0.035, segs=1,
               rot=('X', math.radians(14)))
    back.data.transform(Matrix.Translation((0, -0.80, SEAT_TOP + 0.02)))
    parts.append(back)
    parts.append(box('driver_box', (0.42, 0.30, SEAT_TOP - 0.12 - FLOOR), (0, 0.31, (SEAT_TOP - 0.12 + FLOOR) / 2), TRIM,
                     bev=0.02, segs=1))
    parts.append(box('driver_seat', (0.60, 0.38, 0.12), (0, 0.32, SEAT_TOP - 0.06 + 0.005), VINYL, bev=0.035, segs=1))
    dback = box('driver_back', (0.56, 0.08, 0.28), (0, 0, 0.14), VINYL, bev=0.03, segs=1, rot=('X', math.radians(10)))
    dback.data.transform(Matrix.Translation((0, 0.11, SEAT_TOP + 0.06)))
    parts.append(dback)
    for sx in (-1, 1):
        parts.append(tube('driver_back_stay', [(sx * 0.2, 0.17, SEAT_TOP - 0.06), (sx * 0.2, 0.09, SEAT_TOP + 0.12)],
                          0.01, STEEL, sides=4))

    # Handlebar on its column, black grips, levers.
    parts.append(tube('steering_column', [(0, 0.95, 0.88), (0, 0.86, 1.0), (0, 0.80, 1.04)], 0.022, STEEL, sides=6))
    bar = fillet([(-0.36, 0.70, BAR_Z - 0.04), (-0.22, 0.77, BAR_Z), (0.22, 0.77, BAR_Z), (0.36, 0.70, BAR_Z - 0.04)],
                 0.08, 2)
    parts.append(tube('handlebar', bar, 0.012, CHROME, sides=5))
    for sx in (-1, 1):
        g0 = Vector((sx * 0.36, 0.70, BAR_Z - 0.04))
        d = (g0 - Vector((sx * 0.22, 0.77, BAR_Z))).normalized()
        parts.append(tube('grip', [g0 - d * 0.01, g0 + d * 0.11], 0.017, RUBBER, sides=8))
        parts.append(tube('lever', [(sx * 0.27, 0.77, BAR_Z + 0.005), (sx * 0.30, 0.83, BAR_Z), (sx * 0.38, 0.79, BAR_Z - 0.01)], 0.005,
                          CHROME, sides=4))

    # Front fork (single-sided leading link on the left, as on a Vespa) and the mudguard.
    fx = -0.088  # clear of the tyre's 52 mm half-width
    pivot = Vector((fx, YF - 0.11, TYRE_R + 0.07))
    parts.append(tube('fork_leg', [(fx, YF - 0.07, 0.72), (fx, YF - 0.10, 0.45), pivot], 0.027, STEEL, sides=8))
    parts.append(tube('fork_link', [pivot, (fx, YF, TYRE_R)], 0.02, STEEL, sides=6))
    parts.append(tube('shock', [(fx - 0.025, YF - 0.04, TYRE_R + 0.03), (fx - 0.025, YF - 0.06, 0.46)], 0.016, CHROME,
                      sides=6))
    parts.append(tube('shock_spring', [(fx - 0.025, YF - 0.045, TYRE_R + 0.09), (fx - 0.025, YF - 0.058, 0.40)], 0.024,
                      TRIM, sides=8))
    parts.append(lathe('front_drum', [(0, -0.012), (0.07, -0.012), (0.075, 0.0), (0.07, 0.02), (0, 0.02)], STEEL, segs=8,
                       axis='X', at=(-0.06, YF, TYRE_R), flip=True))
    def guard(u, v):
        a = math.radians(-8 + 160 * u)
        phi = (v * 2 - 1) * 1.1
        R = TYRE_R + 0.04 - 0.035 * (1 - math.cos(phi))
        return Vector((0.072 * math.sin(phi) / math.sin(1.1), YF + R * math.cos(a), TYRE_R + R * math.sin(a)))
    g = surface('mudguard', guard, 8, 2, PAINT)
    face_out(g, (0, YF, TYRE_R))
    parts.append(solidify(g, 0.006, -1.0, inner=TRIM))

    # Under the floor: chassis, the engine between the rear wheels, swing arms, the silencer.
    parts.append(box('chassis', (0.9, 1.9, 0.05), (0, -0.33, 0.215), STEEL))
    parts.append(box('engine', (0.46, 0.42, 0.16), (0.03, -0.78, 0.20), STEEL, bev=0.02, segs=1))
    for sx in (-1, 1):
        parts.append(tube('swing_arm', [(sx * 0.2, -0.75, 0.23), (sx * 0.5, YR + 0.05, TYRE_R)], 0.028, STEEL, sides=6))
        parts.append(lathe('rear_drum', [(0, -0.02), (0.085, -0.02), (0.09, 0.0), (0.085, 0.03), (0, 0.03)], STEEL,
                           segs=8, axis='X', at=(sx * (TRACK / 2 - 0.07), YR, TYRE_R), flip=sx > 0))
        parts.append(box('mud_flap', (0.15, 0.006, 0.19), (sx * TRACK / 2, REAR + 0.035, 0.155), RUBBER))
    parts.append(tube('silencer', [(0.26, -0.92, 0.16), (0.26, -1.27, 0.16)], 0.055, STEEL, sides=10))
    parts.append(tube('tailpipe', [(0.26, -1.27, 0.16), (0.30, -1.37, 0.15)], 0.018, CHROME, sides=6))

    # Back: tail lamps, indicators, plate holder, chrome bumper, a rub strip down each side.
    for sx in (-1, 1):
        parts.append(box('tail_lamp', (0.15, 0.03, 0.10), (sx * 0.46, REAR - 0.016, 0.70), TAIL, bev=0.012, segs=1))
        parts.append(box('rear_indicator', (0.07, 0.03, 0.05), (sx * 0.46, REAR - 0.014, 0.595), AMBER, bev=0.01, segs=1))
        parts.append(box('reflector', (0.05, 0.01, 0.05), (sx * 0.57, REAR - 0.02, 0.32), RED))
        parts.append(box('rub_strip', (0.012, 0.66, 0.03), (sx * (HALF + 0.004), -0.92, 0.66), CHROME))
    parts.append(box('plate_holder', (0.40, 0.03, 0.17), (0, REAR - 0.012, 0.44), TRIM, bev=0.006, segs=1))
    parts.append(box('plate', (0.36, 0.01, 0.13), (0, REAR - 0.031, 0.44), PLATE))
    parts.append(tube('rear_bumper', fillet([(-0.62, -1.2, 0.30), (-0.6, REAR - 0.07, 0.30), (0.6, REAR - 0.07, 0.30),
                                             (0.62, -1.2, 0.30)], 0.12, 3), 0.019, CHROME, sides=6))
    return parts


def build_wheel(name, x, y, outward):
    """A 4.00-8 tyre on a painted split rim; `outward` is +1 if the face looks to +x."""
    flip = outward < 0
    tyre = lathe('tyre', [
        (RIM_R, -0.044), (0.165, -0.053), (TYRE_R, -0.03), (TYRE_R + 0.001, 0.0), (TYRE_R, 0.03), (0.165, 0.053),
        (RIM_R, 0.044), (RIM_R - 0.004, 0.0), (RIM_R, -0.044)], RUBBER, segs=16, axis='X', flip=flip)
    rim = lathe('rim', [(0, 0.05), (0.034, 0.045), (0.078, 0.035), (0.096, 0.047), (RIM_R + 0.004, 0.045),
                        (RIM_R - 0.006, -0.04), (0, -0.04)], RIM, segs=12, axis='X', flip=flip)
    parts = [tyre, rim]
    for p in parts:
        p.data.transform(Matrix.Translation((x, y, TYRE_R)))
    w = join(parts, name)
    # pivot at the hub, so the game can spin it
    w.data.transform(Matrix.Translation((-x, -y, -TYRE_R)))
    w.location = (x, y, TYRE_R)
    return w


# --- stickers: what differs from one keke to the next --------------------------------------------------------------
# The game writes the words onto these three quads from a canvas (keke.ts KEKE_STICKERS): lettering as geometry cost
# a thousand triangles a keke. Each quad's UVs run 0..1 across it; keke.ts points them at its own cell of the canvas.
STICKER = mat('sticker', srgb(0xFFFFFF), rough=0.5)
BAND_UP = Vector((0, -0.10, 0.575)).normalized()  # up the windscreen


def band_centre():
    base = Vector((0.0, cowl_edge_y(0.0), 1.05))
    return base + BAND_UP * (0.905 * Vector((0, -0.10, 0.575)).length) + Vector((0, math.cos(0.17), math.sin(0.17))) * 0.007


# (name, centre, reads along, up, width, height): sizes keke.ts's canvas cells match
STICKERS = [
    ('sticker_rear', Vector((0, REAR - 0.0075, 1.06)), Vector((1, 0, 0)), Vector((0, 0, 1)), 1.08, 0.10),
    ('sticker_band', None, Vector((-1, 0, 0)), BAND_UP, 0.80, 0.065),
    ('sticker_plate', Vector((0, REAR - 0.0375, 0.44)), Vector((1, 0, 0)), Vector((0, 0, 1)), 0.34, 0.11),
]
# Only for the preview renders (keke.ts has the same words for the game). [ho] slogans as seen on Ghanaian
# tricycles; "Mawu nyo" is Ewe for "God is good". "VR": Volta Region plates.
PREVIEW_WORDS = {'sticker_rear': ('MAWU NYO', DECAL), 'sticker_band': ('GOD IS KING', DECAL),
                 'sticker_plate': ('VR 4127-23', INK)}


def quad(name, at, right, up, w, h, m):
    R, U = right.normalized(), up.normalized()
    verts = [at - R * w / 2 - U * h / 2, at + R * w / 2 - U * h / 2, at + R * w / 2 + U * h / 2, at - R * w / 2 + U * h / 2]
    o = mesh(name, verts, [(0, 1, 2, 3)], [m], smooth=False)
    uv = o.data.uv_layers.new(name='UVMap')
    for loop, (u, v) in zip(o.data.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[loop.index].uv = (u, v)
    return o


def build_stickers():
    quads, words = [], []
    for name, at, right, up, w, h in STICKERS:
        at = band_centre() if at is None else at
        quads.append(quad(name, at, right, up, w, h, STICKER))
        body, m = PREVIEW_WORDS[name]
        words.append(text(name + '_words', body, at, right, up, h * 0.72, w * 0.94, m))
    return quads, words


# --- assembly, export, previews -----------------------------------------------------------------------------------
def join(objs, name):
    for o in objs:
        if o.modifiers:
            apply(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs,
                                   selected_editable_objects=objs):
        bpy.ops.object.join()
    o = objs[0]
    o.name = name
    o.data.name = name
    return o


def finish(o):
    """Merge duplicate materials (join keeps one slot per object) and keep hard edges hard."""
    me = o.data
    mats = list(me.materials)
    uniq = []
    for m in mats:
        if m not in uniq:
            uniq.append(m)
    if len(uniq) < len(mats):
        idx = [uniq.index(mats[p.material_index]) for p in me.polygons]
        me.materials.clear()
        for m in uniq:
            me.materials.append(m)
        for p, i in zip(me.polygons, idx):
            p.material_index = i
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(50))
    for uv in list(me.uv_layers):  # nothing but the stickers is textured
        me.uv_layers.remove(uv)
    return o


def seat_empty(name, x, y, z):
    e = bpy.data.objects.new(name, None)
    e.location = (x, y, z)
    SCN.collection.objects.link(e)
    return e


def build():
    clear()
    everything = build_body()
    steer_parts = [o for o in everything if o.name.split('.')[0] in STEER_PARTS]
    parts = [o for o in everything if o not in steer_parts]
    if '--stats' in ARGV:  # where the triangles go
        tri = lambda o: sum(len(f.vertices) - 2 for f in o.data.polygons)
        for o in sorted(parts, key=tri, reverse=True)[:25]:
            print(f'KEKE part {o.name:24s} {tri(o):6d}')
    body = finish(join(parts, 'body'))
    wheels = [finish(build_wheel('wheel_front', 0.0, YF, 1)),
              finish(build_wheel('wheel_rear_left', -TRACK / 2, YR, -1)),
              finish(build_wheel('wheel_rear_right', TRACK / 2, YR, 1))]
    steer = finish(join(steer_parts, 'steer'))
    # pivot on the steering axis, so the game can turn it
    steer.data.transform(Matrix.Translation(-Vector(STEER_FROM)))
    steer.location = STEER_FROM
    stickers, words = build_stickers()
    seats = [seat_empty('seat_driver', 0, 0.24, SEAT_TOP + 0.005), seat_empty('steer_axis_top', *STEER_TO)]
    for sx, name in ((-1, 'grip_left'), (1, 'grip_right')):  # the middle of each grip, where a hand closes
        g0 = Vector((sx * 0.36, 0.70, BAR_Z - 0.04))
        d = (g0 - Vector((sx * 0.22, 0.77, BAR_Z))).normalized()
        seats.append(seat_empty(name, *(g0 + d * 0.05)))
    # three abreast on a 1.2 m bench, 0.46 m apart (world.test.ts wants at least 0.45: one person per place)
    seats += [seat_empty(f'seat_passenger_{i}', x, -0.60, SEAT_TOP) for i, x in enumerate((-0.46, 0.0, 0.46))]
    return [body, steer] + wheels + stickers + seats, words


def turn_round(objs):
    """Front from +Y to -Y, so the glTF front is +Z."""
    R = Matrix.Rotation(math.pi, 4, 'Z')
    for o in objs:
        o.location = R @ o.location
        if o.type == 'MESH':
            o.data.transform(R)


def export(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True,
                              export_yup=True)
    tris = sum(len(p.vertices) - 2 for o in objs if o.type == 'MESH' for p in o.data.polygons)
    print(f'KEKE exported {OUT}: {tris} triangles, {os.path.getsize(OUT) // 1024} KiB')


def look(cam, at):
    d = Vector(at) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def render(objs, folder):
    os.makedirs(folder, exist_ok=True)
    for o in objs:
        if o.name.startswith('sticker_'):
            o.hide_render = True  # blank quads: the preview shows the lettering instead
    ground = box('ground', (30, 30, 0.02), (0, 0, -0.01), mat('asphalt', srgb(0x5A5853), rough=0.95))
    world = bpy.data.worlds.new('sky')
    SCN.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    nt = world.node_tree
    bg = nt.nodes.get('Background') if nt else None
    if bg is None:
        world.color = (0.5, 0.6, 0.75)
    elif os.path.exists(HDR):
        env = nt.nodes.new('ShaderNodeTexEnvironment')
        env.image = bpy.data.images.load(HDR)
        nt.links.new(env.outputs['Color'], bg.inputs['Color'])
    if bg is not None:
        bg.inputs['Strength'].default_value = 0.9
    sun =bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 4.2
    sun.data.angle = math.radians(1.5)
    sun.rotation_euler = (math.radians(42), 0, math.radians(-38))
    SCN.collection.objects.link(sun)
    for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try:
            SCN.render.engine = eng
            break
        except Exception:
            pass
    try:
        SCN.eevee.taa_render_samples = 48
        SCN.eevee.use_raytracing = True
    except Exception:
        pass
    SCN.render.resolution_x, SCN.render.resolution_y = 1280, 860
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens = 50
    SCN.collection.objects.link(cam)
    SCN.camera = cam
    # front is -Y now (turn_round has run)
    views = {
        'front': ((2.6, -4.2, 1.45), (0, -0.15, 0.78)),
        'rear': ((-2.9, 4.0, 1.6), (0, 0.1, 0.85)),
        'side': ((5.4, -0.3, 1.05), (0, 0, 0.8)),
        'inside': ((1.55, 0.35, 1.45), (-0.2, -0.45, 0.85)),
    }
    for name, (pos, at) in views.items():
        cam.location = pos
        look(cam, at)
        cam.data.lens = 28 if name == 'inside' else 50
        SCN.render.filepath = os.path.join(folder, f'keke_{name}.png')
        bpy.ops.render.render(write_still=True)
        print('KEKE rendered', SCN.render.filepath)


objs, preview_words = build()
turn_round(objs + preview_words)
for o in preview_words:
    o.hide_render = not RENDER
export(objs)
if RENDER:
    render(objs, RENDER)
