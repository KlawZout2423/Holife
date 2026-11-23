"""
The Poly Haven props (tools/fetch_models.py PROPS) and the Blender-made ones (ghana_models.py: coal pot, polytank,
tomato, pepper, garden egg, yam), cut down for the HD 520 and sharing one colour atlas, so the game can bake every
chair, gallon and onion in the street into a single draw call.

  "C:/Program Files/Blender Foundation/Blender 5.1/blender.exe" -b --factory-startup --python tools/blender/build_props.py -- <abs repo root>

For each model: import its 1K glTF, join its parts, decimate to the kept triangle count (keeping UV seams, so the
photo stays on), move its UVs into its own cell of a 4 x 4 atlas (512 px cells, 6 px apart so mipmaps don't bleed),
and set its origin at the middle of its base. Writes public/models/props.glb (one mesh per model, named by slug, no
materials) and public/models/props-atlas.jpg (2048 x 2048), and prints each model's size and facing.
"""
import math, os, runpy, sys

import bpy
import numpy as np

ROOT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
PROPS = runpy.run_path(os.path.join(ROOT, 'tools', 'fetch_models.py'))['PROPS']
CACHE = os.path.join(ROOT, 'tools', '.cache', 'polyhaven')
OUT_GLB = os.path.join(ROOT, 'public', 'models', 'props.glb')
OUT_ATLAS = os.path.join(ROOT, 'public', 'models', 'props-atlas.jpg')
ATLAS, GRID = 2048, 4
CELL = ATLAS // GRID
PAD = 6

# Colours changed to what Ho has, keeping each photo's light and dark: Poly Haven's jerrycan is red, but the gallons
# Ghanaians carry water in are yellow (old cooking-oil gallons, "Kufuor gallons").
RECOLOUR = {'plastic_jerrycan': (0.86, 0.62, 0.035)}  # linear yellow

bpy.ops.wm.read_factory_settings(use_empty=True)
atlas = np.zeros((ATLAS, ATLAS, 4), np.float32)
atlas[..., 3] = 1
kept = []

for k, (slug, tris, _what, _where) in enumerate(PROPS):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(CACHE, slug, f'{slug}.gltf'))
    objs = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
    # The colour map, before the materials go.
    img = None
    for o in objs:
        for slot in o.material_slots:
            if slot.material and slot.material.node_tree:
                for n in slot.material.node_tree.nodes:
                    if n.type == 'TEX_IMAGE' and n.image and '_diff_' in n.image.name.lower() + (n.image.filepath or '').lower():
                        img = n.image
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
    ob.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ob.data.materials.clear()
    start = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if start > tris:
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

    # UVs into cell k.
    cx, cy = k % GRID, k // GRID
    u0 = (cx * CELL + PAD) / ATLAS
    v0 = 1 - ((cy + 1) * CELL - PAD) / ATLAS  # UV v is up, the atlas rows go down
    span = (CELL - 2 * PAD) / ATLAS
    uv = ob.data.uv_layers.active.data
    for d in uv:
        u, v = d.uv
        d.uv = (u0 + min(max(u, 0.0), 1.0) * span, v0 + min(max(v, 0.0), 1.0) * span)
    while len(ob.data.uv_layers) > 1:
        ob.data.uv_layers.remove(ob.data.uv_layers[1])

    # Its colour map into the cell (Blender images are bottom-up, like UV v).
    src = img.copy()
    src.scale(CELL - 2 * PAD, CELL - 2 * PAD)
    px = np.empty((CELL - 2 * PAD) * (CELL - 2 * PAD) * 4, np.float32)
    src.pixels.foreach_get(px)
    px = px.reshape(CELL - 2 * PAD, CELL - 2 * PAD, 4)
    if slug in RECOLOUR:
        lin = np.where(px[..., :3] <= 0.04045, px[..., :3] / 12.92, ((px[..., :3] + 0.055) / 1.055) ** 2.4)
        lum = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        lum = lum / max(float(np.percentile(lum, 70)), 1e-4)  # the photo's typical surface becomes the new colour
        rgb = np.clip(lum[..., None] * np.array(RECOLOUR[slug], np.float32), 0, 1)
        px[..., :3] = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * rgb ** (1 / 2.4) - 0.055)
    row0 = ATLAS - (cy + 1) * CELL + PAD  # bottom-up row of the cell's lowest pixel
    col0 = cx * CELL + PAD
    atlas[row0:row0 + CELL - 2 * PAD, col0:col0 + CELL - 2 * PAD] = px
    # Bleed the edge pixels into the padding.
    r0, r1, c0, c1 = row0, row0 + CELL - 2 * PAD, col0, col0 + CELL - 2 * PAD
    atlas[r0 - PAD:r0, c0:c1] = atlas[r0:r0 + 1, c0:c1]
    atlas[r1:r1 + PAD, c0:c1] = atlas[r1 - 1:r1, c0:c1]
    atlas[r0 - PAD:r1 + PAD, c0 - PAD:c0] = atlas[r0 - PAD:r1 + PAD, c0:c0 + 1]
    atlas[r0 - PAD:r1 + PAD, c1:c1 + PAD] = atlas[r0 - PAD:r1 + PAD, c1 - 1:c1]
    bpy.data.images.remove(src)

    ob.name = slug
    ob.data.name = slug
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    size = hi - lo
    kept.append(ob)
    # Sizes in glTF terms: x across, y up, z = -Blender y.
    print(f'PROP {slug}: {start} -> {n} triangles, size x {size[0]:.3f} y {size[2]:.3f} z {size[1]:.3f}, '
          f'tall part toward glTF z {-back_y:+.3f}')

# ------------------------------------------------------------------------------- the Blender-made models
# Things no library has (ghana_models.py). They are plain colours: the cell after the photo props becomes a palette
# of 8 x 8 swatches, and every face takes the middle of its material's swatch.
MADE = runpy.run_path(os.path.join(ROOT, 'tools', 'blender', 'ghana_models.py'))['MADE']
PALETTE = len(PROPS)
assert PALETTE < GRID * GRID, 'no atlas cell left for the palette'
pcx, pcy = PALETTE % GRID, PALETTE // GRID
SW = 8
SWATCH = CELL / SW
swatches = {}


def swatch_uv(hexcolor):
    if hexcolor not in swatches:
        n = len(swatches)
        swatches[hexcolor] = (n % SW, n // SW)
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
print('palette', len(swatches), 'colours')

# Remove everything else (cameras, empties from the imports), then export.
for o in list(bpy.data.objects):
    if o not in kept:
        bpy.data.objects.remove(o)
bpy.ops.object.select_all(action='SELECT')
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, export_format='GLB', use_selection=True, export_materials='NONE',
                          export_normals=True, export_texcoords=True, export_apply=True, export_yup=True)
print('wrote', OUT_GLB)

out = bpy.data.images.new('props-atlas', ATLAS, ATLAS)
out.pixels.foreach_set(atlas.ravel())
out.filepath_raw = OUT_ATLAS
out.file_format = 'JPEG'
out.save(filepath=OUT_ATLAS, quality=88)
print('wrote', OUT_ATLAS)
