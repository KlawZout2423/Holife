"""
The Poly Haven props (tools/fetch_models.py PROPS), the Blender-made ones (ghana_models.py: coal pot, polytank,
tomato, pepper, garden egg, yam), and the user's 27–28 November downloads, cut down for the HD 520 and sharing one
colour atlas, so the game can bake every chair, gallon, notebook and crate in the street into a single draw call.

  "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe" -b --factory-startup --python tools/blender/build_props.py -- <abs repo root>

For each model: import its 1K glTF, join its parts, decimate to the kept triangle count (keeping UV seams, so the
photo stays on), move its UVs into its own cell of a 6 x 6 atlas (426 px cells, 6 px apart so mipmaps don't bleed;
things the size of a hand share a cell four at a time, SMALL), and set its origin at the middle of its base. Writes
source-assets/models/props.glb (one mesh per model, named by slug, no materials) and props-atlas.png beside it
(2560 x 2560; alpha only for the chain-link wire), and prints each model's size and facing. The PNG keeps the fence's
cut-out alpha; everything else has alpha 1 and so is unaffected by the material's alpha test. Then
`node tools/build_assets.mjs models/props` packs both into public/.
"""
import json, math, os, runpy, sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix

ROOT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
LISTS = runpy.run_path(os.path.join(ROOT, 'tools', 'fetch_models.py'))
PROPS, FOUND = LISTS['PROPS'], LISTS['FOUND']
CACHE = os.path.join(ROOT, 'tools', '.cache', 'polyhaven')
OUT_GLB = os.path.join(ROOT, 'source-assets', 'models', 'props.glb')
OUT_ATLAS = os.path.join(ROOT, 'source-assets', 'models', 'props-atlas.png')
FOUND_CACHE = os.path.join(ROOT, 'tools', '.cache', 'found_2026-12-19')
NEW_CACHE = os.path.join(ROOT, 'tools', '.cache', 'polyhaven_27_28')
ATLAS, GRID = 2560, 6
CELL = ATLAS // GRID
PAD = 6

# Things the size of a hand or a book: a quarter of a cell each, so the atlas has room for tables, sofas and cars.
SMALL = {'yellow_onion', 'sweet_potato', 'lemon', 'food_avocado_01', 'bookHardcover', 'bookSoftcover', 'magazine', 'rat',
         'pot_enamel_01', 'all_purpose_cleaner', 'power_box_01', 'binder', 'rim', 'old_tyre', 'potted_plant_04', 'bread_loaf', 'flat_tv', 'woven_sack'}


class Cells:
    """Hands out squares of the atlas: (left, top, side) in pixels, small things four to a cell."""

    def __init__(self):
        self.next = 0
        self.quarters = []

    def take(self, small=False):
        if small and self.quarters:
            return self.quarters.pop(0)
        assert self.next < GRID * GRID, 'no atlas cell left'
        x, y = self.next % GRID * CELL, self.next // GRID * CELL
        self.next += 1
        if not small:
            return x, y, CELL
        h = CELL // 2
        self.quarters = [(x + h, y, h), (x, y + h, h), (x + h, y + h, h)]
        return x, y, h


cells = Cells()


def into_cell(ob, img, name, alpha_img=None, recolour=None):
    """Moves a model's UVs into a square of the atlas and copies its colour map (and cut-out) there."""
    x, y, side = cells.take(name in SMALL)
    n = side - 2 * PAD
    u0, v0 = (x + PAD) / ATLAS, 1 - (y + side - PAD) / ATLAS  # UV v is up, the atlas rows go down
    for d in ob.data.uv_layers.active.data:
        u, v = d.uv
        d.uv = (u0 + min(max(u, 0.0), 1.0) * n / ATLAS, v0 + min(max(v, 0.0), 1.0) * n / ATLAS)
    while len(ob.data.uv_layers) > 1:
        ob.data.uv_layers.remove(ob.data.uv_layers[1])

    def pixels(image):
        small = image.copy()
        small.scale(n, n)
        px = np.empty(n * n * 4, np.float32)
        small.pixels.foreach_get(px)
        bpy.data.images.remove(small)
        return px.reshape(n, n, 4)

    px = pixels(img)
    if recolour:
        lin = np.where(px[..., :3] <= 0.04045, px[..., :3] / 12.92, ((px[..., :3] + 0.055) / 1.055) ** 2.4)
        lum = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        lum = lum / max(float(np.percentile(lum, 70)), 1e-4)  # the photo's typical surface becomes the new colour
        rgb = np.clip(lum[..., None] * np.array(recolour, np.float32), 0, 1)
        px[..., :3] = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * rgb ** (1 / 2.4) - 0.055)
    r0, c0 = ATLAS - (y + side) + PAD, x + PAD  # Blender images are bottom-up, like UV v
    r1, c1 = r0 + n, c0 + n
    atlas[r0:r1, c0:c1, :3] = px[..., :3]
    if alpha_img:
        atlas[r0:r1, c0:c1, 3] = np.clip(pixels(alpha_img)[..., 0], 0, 1)
    # Bleed the edge pixels into the padding, colour and alpha.
    atlas[r0 - PAD:r0, c0:c1] = atlas[r0:r0 + 1, c0:c1]
    atlas[r1:r1 + PAD, c0:c1] = atlas[r1 - 1:r1, c0:c1]
    atlas[r0 - PAD:r1 + PAD, c0 - PAD:c0] = atlas[r0 - PAD:r1 + PAD, c0:c0 + 1]
    atlas[r0 - PAD:r1 + PAD, c1:c1 + PAD] = atlas[r0 - PAD:r1 + PAD, c1 - 1:c1]

# A glTF's vertices are split along its seams, and cutting it down pulls those edges apart: joined again first. (The
# pictures' own seams stay: they belong to the faces' corners. Not for everything: the tool chest's thin drawers fold up.)
WELD = {'old_tyre', 'barrel_03', 'potted_plant_04', 'security_light', 'satellite_dish', 'bread_loaf'}

# Woven from strands, which cutting down tears apart: a plain shell with the weave baked on instead (weave_shell.py).
SHELL = {'wicker_basket_01'}
weave_shell = runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'weave_shell.py'))['weave_shell']

# Files with several versions of a thing in them: the one to take.
ONLY = {'exterior_aircon_unit': 'exterior_aircon_unit'}  # the other one is rusted through

# Colours changed to what Ho has, keeping each photo's light and dark: Poly Haven's jerrycan is red, but the gallons
# Ghanaians carry water in are yellow (old cooking-oil gallons, "Kufuor gallons").
RECOLOUR = {
    'plastic_jerrycan': (0.86, 0.62, 0.035),  # linear yellow
    'sofa_02': (0.15, 0.062, 0.028),  # brown leather: the photo is so dark a green that indoors it was a black shape [guess]
}

# The user's own 27–28 November downloads, local prototype use only, no redistribution claim. One atlas cell per
# model family; the triangle budget is the finished, joined mesh (build report), not the raw source.
#   name, source folder, objects to join, finished triangles
DOWNLOADED = [
    ('crate2', 'plastic_crate_02_2k', ['plastic_crate_02'], 500),
    ('shutter', 'rollershutter_window_01_2k', ['rollershutter_window_01'], 350),
    ('binder', 'binder_notebook_1k', ['binder_notebook'], 350),
    ('rim', 'rusted_wheel_rim_02_1k', ['rusted_wheel_rim_02'], 500),
    ('coveredCar', 'covered_car_2k', [
        'covered_car', 'covered_car_wheel_01', 'covered_car_wheel_02', 'covered_car_wheel_03', 'covered_car_wheel_04',
    ], 900),
    ('airduct', 'modular_airduct_circular_01_2k', [
        'modular_airduct_circular_single', 'modular_airduct_circular_bend_half',
        'modular_airduct_circular_fan', 'modular_airduct_circular_brace',
    ], 650),
    ('rat', 'street_rat_2k', ['street_rat'], 400),
    ('bookHardcover', 'decorative_book_set_01_1k', ['book_hardcover_01_cover02'], 220),
    ('bookSoftcover', 'decorative_book_set_01_1k', ['book_softcover_01_cover01'], 180),
    ('magazine', 'decorative_book_set_01_1k', ['magazine_01_cover16'], 140),
    ('pillows', 'throw_pillows_01_2k', [
        'throw_pillows_01_pillow01', 'throw_pillows_01_pillow02',
    ], 600),
    ('fence', 'modular_chainlink_fence_2k', [
        'modular_chainlink_fence', 'modular_chainlink_fence_post', 'modular_chainlink_post_middle',
    ], 700),
]

report = {}


def colour_map(objs):
    """The picture that feeds a material's base colour."""
    for o in objs:
        for slot in o.material_slots:
            for node in slot.material.node_tree.nodes if slot.material and slot.material.node_tree else []:
                if node.type != 'BSDF_PRINCIPLED' or not node.inputs['Base Color'].is_linked:
                    continue
                todo = [node.inputs['Base Color'].links[0].from_node]
                while todo:
                    n = todo.pop()
                    if n.type == 'TEX_IMAGE' and n.image:
                        return n.image
                    todo += [link.from_node for i in n.inputs for link in i.links]
    return None


def weld(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=max(ob.dimensions) * 1e-5)
    bm.to_mesh(ob.data)
    bm.free()


def quarter_turn(objs):
    """Turns each object a quarter about x, at its own origin."""
    for o in objs:
        at = Matrix.Translation(o.matrix_world.translation)
        o.matrix_world = at @ Matrix.Rotation(math.pi / 2, 4, 'X') @ at.inverted() @ o.matrix_world
    bpy.context.view_layer.update()


bpy.ops.wm.read_factory_settings(use_empty=True)
atlas = np.zeros((ATLAS, ATLAS, 4), np.float32)
atlas[..., 3] = 1
kept = []

models = [(slug, tris, os.path.join(CACHE, slug, f'{slug}.gltf'), None) for slug, tris, _what, _where in PROPS]
models += [(f[0], f[2], os.path.join(FOUND_CACHE, f[0], f'{f[0]}.glb'), f[1]) for f in FOUND]
for slug, tris, path, metres in models:
    before = set(bpy.data.objects)
    old_images = set(bpy.data.images)
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
    if slug in ONLY:
        for o in [o for o in objs if o.name != ONLY[slug]]:
            objs.remove(o)
            bpy.data.objects.remove(o)
    if slug == 'power_box_01':  # its door is modelled standing open
        door = next(o for o in objs if o.name.startswith('power_box_01_door'))
        door.rotation_mode = 'QUATERNION'
        door.rotation_quaternion = (1, 0, 0, 0)
        bpy.context.view_layer.update()
    if slug == 'old_tyre':  # modelled standing on its tread: laid flat, to pile
        quarter_turn(objs)
    if slug == 'metal_tool_chest':  # modelled with its lid up: shut, so a smaller one can stand on it
        leaf = next(o for o in objs if o.name.startswith('metal_tool_chest_hinge_lid'))  # the hinge's half on the lid: behind it
        objs.remove(leaf)
        bpy.data.objects.remove(leaf)
        quarter_turn([o for o in objs if o.name.startswith('metal_tool_chest_lid')])
    # The colour map, before the materials go.
    img = None
    for o in objs:
        for slot in o.material_slots:
            if slot.material and slot.material.node_tree:
                for n in slot.material.node_tree.nodes:
                    if n.type == 'TEX_IMAGE' and n.image and '_diff_' in n.image.name.lower() + (n.image.filepath or '').lower():
                        img = n.image
    if metres:  # Sketchfab: one material, whose pictures have no telling names; shown at its own scale
        img = colour_map(objs) or max(set(bpy.data.images) - old_images, key=lambda i: i.size[0] * i.size[1])
        print('COLOUR', slug, img.name, tuple(img.size))
    if img is None:
        raise RuntimeError(f'{slug}: no colour map found')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    for o in [o for o in bpy.data.objects if o not in before and o != ob]:
        bpy.data.objects.remove(o)
    if metres:  # its parents carry the file's own axes and size
        world = ob.matrix_world.copy()
        ob.parent = None
        ob.matrix_world = Matrix.Scale(metres, 4) @ world
    ob.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.data.materials.clear()
    start = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if slug in WELD:
        weld(ob)
    if slug in SHELL:
        ob, img = weave_shell(ob, img, 2 * (CELL - 2 * PAD))
        bpy.context.view_layer.objects.active = ob
    elif start > tris:
        m = ob.modifiers.new('decimate', 'DECIMATE')
        m.decimate_type = 'COLLAPSE'
        m.ratio = tris / start
        m.use_collapse_triangulate = True
        m.delimit = {'UV'}
        bpy.ops.object.modifier_apply(modifier=m.name)
    tri = ob.modifiers.new('triangulate', 'TRIANGULATE')
    bpy.ops.object.modifier_apply(modifier=tri.name)

    # Origin at the middle of the base (Blender is z-up here).
    vs = np.array([v.co[:] for v in ob.data.vertices])
    lo, hi = vs.min(0), vs.max(0)
    shift = np.array([-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]])
    for v in ob.data.vertices:
        v.co = (v.co[0] + shift[0], v.co[1] + shift[1], v.co[2] + shift[2])
    vs = vs + shift
    # Which way is its back? (for chairs: the side the tall part leans to). glTF -z is Blender +y.
    tall = vs[vs[:, 2] > 0.75 * vs[:, 2].max()]
    back_y = float(tall[:, 1].mean()) if len(tall) else 0.0

    into_cell(ob, img, slug, recolour=RECOLOUR.get(slug))

    ob.name = slug
    ob.data.name = slug
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    size = hi - lo
    kept.append(ob)
    # Sizes in glTF terms: x across, y up, z = -Blender y.
    print(f'PROP {slug}: {start} -> {n} triangles, size x {size[0]:.3f} y {size[2]:.3f} z {size[1]:.3f}, '
          f'tall part toward glTF z {-back_y:+.3f}')
    report[slug] = {'tris': n, 'size': [round(float(v), 4) for v in (size[0], size[2], size[1])], 'source': 'Sketchfab, CC BY 4.0' if metres else 'Poly Haven'}

# ------------------------------------------------------------------------------- the user's 27–28 November downloads
# The source .blends carry their own relative texture paths; point each new image at the extracted file before
# reading its pixels. Nothing from tools/.cache is ever copied into public/ wholesale.
for name, source, objects, tris in DOWNLOADED:
    blend = os.path.join(NEW_CACHE, source, f'{source}.blend')
    if not os.path.isfile(blend):
        raise FileNotFoundError(f'{blend}: run tools/build_27_28_assets.py extract first')
    before_imgs = set(bpy.data.images)
    with bpy.data.libraries.load(blend, link=False) as (src_data, dst_data):
        missing = [o for o in objects if o not in src_data.objects]
        if missing:
            raise RuntimeError(f'{source}: no objects {missing}')
        dst_data.objects = objects
    objs = [o for o in dst_data.objects if o and o.type == 'MESH']
    for o in objs:
        bpy.context.scene.collection.objects.link(o)
    textures = os.path.join(NEW_CACHE, source, 'textures')
    for img in set(bpy.data.images) - before_imgs:
        if img.filepath.startswith('//'):
            candidate = os.path.join(textures, os.path.basename(img.filepath.replace('\\', '/')))
            if os.path.isfile(candidate):
                img.filepath = candidate
                img.reload()
    img = None
    alpha_img = None
    for o in objs:
        for slot in o.material_slots:
            if not slot.material or not slot.material.use_nodes or not slot.material.node_tree:
                continue
            for n in slot.material.node_tree.nodes:
                if n.type != 'TEX_IMAGE' or not n.image:
                    continue
                label = (n.image.name + ' ' + n.image.filepath).lower()
                if '_diff' in label or label.endswith('diff.png'):
                    if img is None or n.image.size[0] > img.size[0]:
                        img = n.image
                if '_alpha' in label and alpha_img is None:
                    alpha_img = n.image
    if img is None:
        raise RuntimeError(f'{source}: no colour map found')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    for o in [o for o in bpy.data.objects if o in objs and o != ob]:
        bpy.data.objects.remove(o, do_unlink=True)
    ob.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.data.materials.clear()
    if ob.data.shape_keys:                 # some Poly Haven scans ship morphs; the baked prop needs none
        ob.shape_key_clear()
    for old in list(ob.modifiers):         # source modifiers would stack under decimate and change the budget
        ob.modifiers.remove(old)
    start = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if start > tris:
        m = ob.modifiers.new('decimate', 'DECIMATE')
        m.decimate_type = 'COLLAPSE'
        m.ratio = tris / start
        m.use_collapse_triangulate = True
        m.delimit = {'UV'}
        bpy.ops.object.modifier_apply(modifier=m.name)
    tri_mod = ob.modifiers.new('triangulate', 'TRIANGULATE')
    bpy.ops.object.modifier_apply(modifier=tri_mod.name)

    vs = np.array([v.co[:] for v in ob.data.vertices])
    lo, hi = vs.min(0), vs.max(0)
    shift = np.array([-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]])
    for v in ob.data.vertices:
        v.co = (v.co[0] + shift[0], v.co[1] + shift[1], v.co[2] + shift[2])
    vs = vs + shift

    into_cell(ob, img, name, alpha_img)

    ob.name = name
    ob.data.name = name
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    size = hi - lo
    kept.append(ob)
    print(f'PROP {name}: {source} {start} -> {n} triangles, size x {size[0]:.3f} y {size[2]:.3f} z {size[1]:.3f}')
    report[name] = {'tris': n, 'size': [round(float(v), 4) for v in (size[0], size[2], size[1])],
                    'source': f'user download: {source}', 'licence': "user's download; local prototype use only; no redistribution claim"}

# ------------------------------------------------------------------------------- the Blender-made models
# Things no library has (ghana_models.py). They are plain colours: the next free cell becomes a palette of 8 x 8
# swatches, and every face takes the middle of its material's swatch. (Until 2026-12-19 the palette was painted over the
# chain-link fence's own cell.)
MADE = runpy.run_path(os.path.join(ROOT, 'tools', 'blender', 'ghana_models.py'))['MADE']
pcx, pcy = (v // CELL for v in cells.take()[:2])
SW = 8
SWATCH = CELL / SW
swatches = {}


def swatch_uv(hexcolor):
    if hexcolor not in swatches:
        n = len(swatches)
        swatches[hexcolor] = (n % SW, n // SW)
    assert len(swatches) <= SW * SW, 'more colours than swatches'
    i, j = swatches[hexcolor]
    return (pcx * CELL + (i + 0.5) * SWATCH) / ATLAS, 1 - (pcy * CELL + (j + 0.5) * SWATCH) / ATLAS


for name, build in MADE:
    ob = build()
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    vs = np.array([v.co[:] for v in ob.data.vertices])
    lo, hi = vs.min(0), vs.max(0)
    for v in ob.data.vertices:
        v.co = (v.co[0] - (lo[0] + hi[0]) / 2, v.co[1] - (lo[1] + hi[1]) / 2, v.co[2] - lo[2])
    uvl = ob.data.uv_layers[0] if len(ob.data.uv_layers) else ob.data.uv_layers.new(name='UVMap')
    while len(ob.data.uv_layers) > 1:
        ob.data.uv_layers.remove([l for l in ob.data.uv_layers if l != uvl][0])
    for poly in ob.data.polygons:
        u, v = swatch_uv(int(ob.data.materials[poly.material_index]['hex']))
        for li in poly.loop_indices:
            uvl.data[li].uv = (u, v)
    tri = ob.modifiers.new('triangulate', 'TRIANGULATE')
    bpy.ops.object.modifier_apply(modifier=tri.name)
    ob.data.materials.clear()
    ob.name = name
    ob.data.name = name
    kept.append(ob)
    size = hi - lo
    n = len(ob.data.polygons)
    print(f'PROP {name}: made, {n} triangles, size x {size[0]:.3f} y {size[2]:.3f} z {size[1]:.3f}')

for hexcolor, (i, j) in swatches.items():
    rgb = [((hexcolor >> s) & 255) / 255 for s in (16, 8, 0)]  # the atlas holds sRGB values, as the photos do
    x0 = int(pcx * CELL + i * SWATCH)
    top = int(pcy * CELL + j * SWATCH)
    atlas[ATLAS - top - int(SWATCH):ATLAS - top, x0:x0 + int(SWATCH), :3] = rgb
print('palette', len(swatches), 'colours;', cells.next, 'of', GRID * GRID, 'cells used,', len(cells.quarters), 'quarters free')

# Remove everything else (cameras, empties from the imports), then export.
for o in list(bpy.data.objects):
    if o not in kept:
        bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='SELECT')
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', use_selection=True, export_materials='NONE',
                          export_normals=True, export_texcoords=True, export_apply=True, export_yup=True)
print('wrote', OUT_GLB)

out = bpy.data.images.new('props-atlas', ATLAS, ATLAS, alpha=True)
out.pixels.foreach_set(atlas.ravel())
out.filepath_raw = OUT_ATLAS
out.file_format = 'PNG'
out.save(filepath=OUT_ATLAS)
os.makedirs(NEW_CACHE, exist_ok=True)
with open(os.path.join(NEW_CACHE, 'props-report.json'), 'w', encoding='utf-8', newline='\n') as f:
    json.dump(report, f, indent=2)
print('wrote', OUT_ATLAS)
