"""
Local converter for the game assets the user downloaded on 27-28 November 2026.

Nothing here downloads anything. Sources are read from HOLIFE_DOWNLOADS (default C:\\Users\\Eugene\\Downloads),
extracted only into tools/.cache/..., and only baked/budgeted outputs land in public/. Each phase can be run on its
own so a failed or unreadable source never stalls the others:

    python tools/build_27_28_assets.py extract
    python tools/build_27_28_assets.py ground
    python tools/build_27_28_assets.py props
    python tools/build_27_28_assets.py anims
    python tools/build_27_28_assets.py hdris
    python tools/build_27_28_assets.py static
    python tools/build_27_28_assets.py nov29

Blender 5.1 (already installed) reads .blend/.exr and converts models; Pillow, already used by tools/fetch_textures.py,
prepares the runtime JPEGs. Every output carries a licence note of "user's download; local prototype use only;
no redistribution claim" unless the source itself says otherwise.
"""
import json
import os
import shutil
import subprocess
import sys
import zipfile

from PIL import Image, ImageStat

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOWNLOADS = os.environ.get('HOLIFE_DOWNLOADS', r'C:\Users\Eugene\Downloads')
CACHE = os.path.join(ROOT, 'tools', '.cache', 'polyhaven_27_28')
BLENDER = os.environ.get('BLENDER', r'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe')
PUBLIC = os.path.join(ROOT, 'public')

# Source zip -> slug. The real tile size is read from the .blend's 1 m square plane, never guessed from the filename.
GROUND = [('gravelly_sand_2k', 'gravelly_sand'), ('asphalt_02_4k', 'asphalt_02')]
# Every readable Poly Haven blend pack from the 27–28 November downloads. ground() uses the first two; props uses
# the rest. The .max and RAR-in-ZIP sources are deliberately absent: there is no reader and none may be installed.
BLENDS = [
    'gravelly_sand_2k', 'asphalt_02_4k', 'rollershutter_window_01_2k', 'plastic_crate_02_2k',
    'modular_chainlink_fence_2k', 'binder_notebook_1k', 'rusted_wheel_rim_02_1k', 'covered_car_2k',
    'modular_airduct_circular_01_2k', 'street_rat_2k', 'decorative_book_set_01_1k', 'throw_pillows_01_2k',
]
ANIM_CLIPS = ['Driving.fbx', 'Honking Horn.fbx', 'Entering Car.fbx', 'Exiting Car.fbx',
              'Laying Sleeping.fbx', 'Sleeping Idle.fbx', 'driving.glb']
# The two 2K EXRs become small equirectangular reflection maps. They are opt-in materials only; the real Ho sky stays
# the background and scene.environment stays unset (a known visual regression).
HDRIS = [('pretoria_gardens_2k', 'gardens-512'), ('university_workshop_2k', 'workshop-512')]
SIZE = 1024


def extract(zip_name: str, dest: str) -> str:
    path = os.path.join(DOWNLOADS, zip_name)
    if not os.path.isfile(path):
        raise FileNotFoundError(path)
    os.makedirs(dest, exist_ok=True)
    with zipfile.ZipFile(path) as z:
        z.extractall(dest)
    return dest


def blender(name: str, script: str, *args: str) -> str:
    """Runs one of the small helper scripts below, returning Blender's stdout."""
    helper = os.path.join(CACHE, name)
    with open(helper, 'w', encoding='utf-8', newline='\n') as f:
        f.write(script)
    cmd = [BLENDER, '-b', '--factory-startup', '-P', helper]
    if args:
        cmd += ['--', *args]
    return subprocess.run(cmd, capture_output=True, text=True, check=True).stdout


MEASURE_BLEND = r'''
import bpy, json, sys
p = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.open_mainfile(filepath=p)
planes = [o for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('Plane')]
if not planes:
    raise RuntimeError(f'{p}: no plane to measure')
d = planes[0].dimensions
print('TILE_JSON', json.dumps({'source': p, 'x': round(d.x, 6), 'y': round(d.y, 6)}))
'''

EXR_TO_NORMAL = r'''
import bpy, numpy as np, sys
src, dst = sys.argv[sys.argv.index('--') + 1:]
img = bpy.data.images.load(src, check_existing=False)
img.colorspace_settings.name = 'Non-Color'
img.scale(1024, 1024)
a = np.empty(len(img.pixels), np.float32)
img.pixels.foreach_get(a)
a = np.clip(a.reshape(img.size[1], img.size[0], img.channels)[..., :3], 0, 1)
rgba = np.ones((1024, 1024, 4), np.float32)
rgba[..., :3] = a
out = bpy.data.images.new('normal', width=1024, height=1024, alpha=True, float_buffer=False)
out.colorspace_settings.name = 'Non-Color'
out.pixels.foreach_set(rgba.ravel())
out.filepath_raw = dst
out.file_format = 'PNG'
out.save()
print('NORMAL_MEAN', a.mean(axis=(0, 1)).tolist())
'''

# Save a half-float 2:1 EXR: three.js EXRLoader can read it; 512x256 is enough for rough, scoped reflections.
EXR_SHRINK = r'''
import bpy, sys
src, dst = sys.argv[sys.argv.index('--') + 1:]
img = bpy.data.images.load(src, check_existing=False)
img.scale(512, 256)
settings = bpy.context.scene.render.image_settings
settings.file_format = 'OPEN_EXR'
settings.color_depth = '16'
settings.exr_codec = 'ZIP'
img.filepath_raw = dst
img.save()
print('HDRI_JSON', '{"width": %d, "height": %d}' % tuple(img.size))
'''


def ground() -> None:
    """Two new ground photos, down to 1K like the rest of the game, with measured world-space tile sizes."""
    os.makedirs(CACHE, exist_ok=True)
    report = {}
    for slug, out_slug in GROUND:
        folder = extract(f'{slug}.blend.zip', os.path.join(CACHE, slug))
        blend = os.path.join(folder, f'{slug}.blend')
        log = blender('measure_blend.py', MEASURE_BLEND, blend)
        line = next(x for x in log.splitlines() if x.startswith('TILE_JSON'))
        tile = json.loads(line[len('TILE_JSON'):])
        assert abs(tile['x'] - tile['y']) < 1e-4, f'{slug}: not a square tile'
        report[out_slug] = tile

        source = os.path.join(folder, 'textures')
        dest = os.path.join(PUBLIC, 'textures', out_slug)
        os.makedirs(dest, exist_ok=True)
        diff = next(f for f in os.listdir(source) if f.endswith('_diff_2k.jpg') or f.endswith('_diff_4k.jpg'))
        with Image.open(os.path.join(source, diff)) as im:
            rgb = im.convert('RGB').resize((SIZE, SIZE), Image.Resampling.LANCZOS)
            rgb.save(os.path.join(dest, 'diff.jpg'), quality=90, optimize=True)
        normal = next(f for f in os.listdir(source) if f.endswith('_nor_gl_2k.exr') or f.endswith('_nor_gl_4k.exr'))
        png = os.path.join(CACHE, f'{out_slug}_nor.png')
        blender('exr_to_normal.py', EXR_TO_NORMAL, os.path.join(source, normal), png)
        with Image.open(png) as im:
            rgb = im.convert('RGB')
            mean = [round(v, 1) for v in ImageStat.Stat(rgb).mean]
            assert abs(mean[0] - 128) < 8 and abs(mean[1] - 128) < 8 and mean[2] > 215, mean
            rgb.save(os.path.join(dest, 'nor.jpg'), quality=92, optimize=True)
        print(f'{slug}: tile {tile["x"]:g} m, {SIZE}px diff/nor -> public/textures/{out_slug}/')
    with open(os.path.join(CACHE, 'ground-report.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(report, f, indent=2)


def extract_all() -> None:
    """Unpack source archives into the tool cache; nothing here ever lands in public/."""
    os.makedirs(CACHE, exist_ok=True)
    for slug in BLENDS:
        folder = extract(f'{slug}.blend.zip', os.path.join(CACHE, slug))
        print(f'extracted {slug} -> {folder}')


def props() -> None:
    """Rebuild the one-material prop atlas with the 27–28 November small props included."""
    extract_all()
    script = os.path.join(ROOT, 'tools', 'blender', 'build_props.py')
    subprocess.run([BLENDER, '--factory-startup', '-b', '--python', script, '--', ROOT], check=True)
    report = json.load(open(os.path.join(CACHE, 'props-report.json'), encoding='utf-8'))
    print(f'props: {len(report)} models in public/models/props.glb + props-atlas.png')


def anims() -> None:
    """Copy the readable animation sources locally and bake six clips onto the live Rocketbox rig."""
    cache = os.path.join(ROOT, 'tools', '.cache', 'mixamo_27_28')
    os.makedirs(cache, exist_ok=True)
    for name in ANIM_CLIPS:
        src = os.path.join(DOWNLOADS, name)
        shutil.copy2(src, os.path.join(cache, name))
        print(f'cached {name}')
    script = os.path.join(ROOT, 'tools', 'mixamo', 'bake_vehicle_anims.py')
    subprocess.run([BLENDER, '--factory-startup', '-b', '--python', script], check=True)


def hdris() -> None:
    """Shrink the two downloaded 2K EXRs to 512x256 equirect maps for opt-in materials; never replace the Ho sky."""
    os.makedirs(CACHE, exist_ok=True)
    dest_dir = os.path.join(PUBLIC, 'textures', 'env')
    os.makedirs(dest_dir, exist_ok=True)
    for slug, name in HDRIS:
        src = os.path.join(DOWNLOADS, f'{slug}.exr')
        dst = os.path.join(dest_dir, f'{name}.exr')
        log = blender('exr_shrink.py', EXR_SHRINK, src, dst)
        line = next(x for x in log.splitlines() if x.startswith('HDRI_JSON'))
        size = json.loads(line[len('HDRI_JSON'):])
        assert size['width'] == 512 and size['height'] == 256, size
        with open(dst, 'rb') as f:
            assert f.read(4) == b'\x76\x2f\x31\x01', f'{dst}: not an OpenEXR file'
        print(f'{slug}: {size["width"]}x{size["height"]} half-float EXR, {os.path.getsize(dst)} bytes -> public/textures/env/{name}.exr')


def static_models() -> None:
    """Bake the readable large vehicle/interior downloads to public/models/27-28-static.glb."""
    script = os.path.join(ROOT, 'tools', 'blender', 'build_27_28_static.py')
    subprocess.run([BLENDER, '--factory-startup', '-b', '--python', script, '--', ROOT], check=True)
    out = os.path.join(PUBLIC, 'models', '27-28-static.glb')
    print(f'static: {os.path.getsize(out)} bytes -> public/models/27-28-static.glb')


def nov29_decor() -> None:
    """Decode the 29 November Meshopt/KTX2 GLBs offline, then bake them into one plain static GLB."""
    subprocess.run(['node', os.path.join(ROOT, 'tools', 'decode_tevy_compressed_glbs.mjs')], cwd=ROOT, check=True)
    script = os.path.join(ROOT, 'tools', 'blender', 'build_29_nov_decor.py')
    subprocess.run([BLENDER, '--factory-startup', '-b', '--python', script, '--', ROOT], check=True)
    out = os.path.join(PUBLIC, 'models', '29-nov-decor.glb')
    print(f'nov29: {os.path.getsize(out)} bytes -> public/models/29-nov-decor.glb')


def main() -> None:
    phases = {
        'extract': extract_all, 'ground': ground, 'props': props,
        'anims': anims, 'hdris': hdris, 'static': static_models,
        'nov29': nov29_decor,
    }
    if len(sys.argv) != 2 or sys.argv[1] not in phases:
        raise SystemExit(f'usage: python tools/build_27_28_assets.py [{ " | ".join(phases) }]')
    phases[sys.argv[1]]()


if __name__ == '__main__':
    main()
