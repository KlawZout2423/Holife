# Mixamo bake tools

Converts the downloaded Mixamo FBX animations into `public/models/anim/mixamo-extra.glb`,
an animation-only bundle on the same `Bip01` rig as the Rocketbox avatars. The
browser plays the baked keyframes; no retargeting happens at runtime.

## Rebuild

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.1\blender.exe" -b --factory-startup --python tools/mixamo/bake_anims.py
python tools/mixamo/verify_bundle.py
```

`bake_anims.py` reads `in/*.fbx` and `public/models/male_adult_12.glb`. It never
writes to the avatar GLBs or to the original downloads. Optional arguments after
`--` override the avatar and output paths. The bake needs Blender 4.4+ for its
slotted-action support; 5.1 is what was used here.

## Inputs

`in/` holds copies of the 11 animation-only FBXs (including `Dying.fbx`'s stray
meshes, which the bake discards). `Jumping Down.fbx` is deliberately absent: at
109.89 MB it is a skinned duplicate of `Jumping Down (1).fbx`.

| Source | Clip name in the bundle |
| --- | --- |
| Sitting.fbx | Sit2 |
| Stepping Backward.fbx | BackStep |
| Pick Fruit.fbx | PickFruit |
| Jumping Down (1).fbx | JumpDown |
| Female Sitting Pose.fbx | SitPose |
| Bboy Hip Hop Move.fbx | Bboy |
| Boxing.fbx | Boxing |
| Dying.fbx | Dying |
| Male Standing Pose.fbx | StandPose |
| Receiving An Uppercut.fbx | Uppercut |
| Taunt.fbx | Taunt |

`retarget_mixamo.py` maps the varying `mixamorig*:` namespaces onto Rocketbox
`Bip01*` names and aligns the two very different rest poses. Pelvis height is
scaled; only horizontal travel is removed, so sitting and jumping keep their
height change. The names must stay in step with `GESTURE_ORDER` in
`src/character.ts`; `verify_bundle.py` checks the bundle against that list.

## Runtime

`loadGestures()` in `src/character.ts` keeps only the named `AnimationClip`s —
the bundle's node hierarchy is never added to the game scene, so it adds no draw
calls. It also trims each clip to its rotations and the pelvis travel
(`trimGestureTracks`): the other translations are `male_adult_12`'s bone lengths,
which would stretch the women's bodies, and the scales are all 1. The rest offsets
of three probe bones stay in `clip.userData.rig`, and `gestureRigFits` refuses any
body whose skeleton isn't Rocketbox's (the Mixamo crowd bodies, the custom player).
`CharacterBody.playGesture(name, { hold })` plays a clip once while it owns the
whole pose (with `hold`, it keeps the last pose until the body moves), then hands
the body back to locomotion/sitting. Walking off fades any gesture out. A body
only makes a clip's action the first time it plays it.

Where they play (`src/bodyEmotes.ts`):

| Clip | Used for |
| --- | --- |
| Bboy, Taunt, Boxing, Dying | Emote keys 7, 8, 9, 0: dance, taunt, shadowbox, play dead (held). Sent to the other players, whose copy of you plays them too. An avatar's own `Wave`/`Dance` clip wins where it has one. |
| Bboy, Taunt, Boxing, BackStep | Townspeople answering a body emote nearby: dance along, taunt back, square up, step back from somebody playing dead (`crowd.ts react`). |
| PickFruit | Passers-by stopping at an umbrella (produce) stall. |
| BackStep | Somebody standing at the kerb flinching from a keke going right past. |
| Uppercut | The robber reeling when you push him off (`robberyGame.ts`). |
| Sit2, SitPose, StandPose, JumpDown | Not used yet. |

`?gestures=1` still exposes the debug key (`Z`) in `src/main.ts` to cycle through
every clip. `GESTURE_SECONDS` in `bodyEmotes.ts` must match the bundle (the crowd
stands still that long); `tests/bodyEmotes.test.ts` checks it after a rebuild.

## Stage B — skinned crowd avatars

The four downloaded character FBXs are copied to `characters/in/`; the originals
in Downloads are untouched. Each is baked to a GLB with its own skin, 512px
textures, the Rocketbox `Bip01` bone names, and the five core clips
(`Idle`, `Walk`, `Run`, `Sprint`, `Sit`) retargeted from
`HoLife-rocketbox-spike/build/anims-v2`. Nothing is retargeted in the browser.

```powershell
$blender = "C:\Program Files\Blender Foundation\Blender 5.1\blender.exe"
$script = "tools/mixamo/build_avatar.py"
$anims  = "..\HoLife-rocketbox-spike\build\anims-v2"
& $blender -b --factory-startup --python $script -- "tools/mixamo/characters/in/Ch01_nonPBR.fbx" "public/models/mixamo_ch01.glb" $anims
& $blender -b --factory-startup --python $script -- "tools/mixamo/characters/in/Ch08_nonPBR.fbx" "public/models/mixamo_ch08.glb" $anims
& $blender -b --factory-startup --python $script -- "tools/mixamo/characters/in/Ch26_nonPBR.fbx" "public/models/mixamo_ch26.glb" $anims
& $blender -b --factory-startup --python $script -- "tools/mixamo/characters/in/character.fbx" "public/models/mixamo_ch41.glb" $anims
```

With no arguments the script uses `Ch01_nonPBR.fbx`, `mixamo_ch01.glb` and the
same anims folder. It prints a report for each bake: size, triangles, mesh and
material counts, bone count, and per-clip frames / mapped bones / pelvis scale /
grounding shift / removed horizontal drift. The drift values are the Rocketbox
`STRIDE` in `src/character.ts`, which `CROWD_MODELS` passes explicitly for these
four avatars.

| Source | Output | Triangles | Meshes | Bones |
| --- | --- | ---: | ---: | ---: |
| Ch01_nonPBR.fbx | mixamo_ch01.glb | 7,994 | 2 | 65 |
| Ch08_nonPBR.fbx | mixamo_ch08.glb | 7,995 | 3 | 65 |
| Ch26_nonPBR.fbx | mixamo_ch26.glb | 7,994 | 2 | 65 |
| character.fbx (Ch41) | mixamo_ch41.glb | 7,995 | 2 | 65 |

The Mixamo FBX importer leaves a 0.01 object scale and +90° X rotation on the
armature; the bake applies both to the armature data before export. Without that
the glTF root lays the skinned mesh on its back and shrinks it to 1.7 cm. The
materials are renamed `_body`→`_cloth`, `_head`→`_face`, `_opacity`→`_alpha` so
`outfits.dress()` leaves Mixamo's own skin and clothes alone.

These four URLs are appended to `CROWD_MODELS` in `src/crowdView.ts` (indices
15–18); no Rocketbox entry is replaced. In the primary view at `?debug&noaudio&seed=42`,
swapping only those six visible bodies to their Rocketbox counterparts changed
`renderer.info` by **+1 draw call, +4,400 triangles (+0.66%), +1.7 MB JS heap**
and +10 textures — inside the +6 / +25% / +25 MB gate.

## Vehicle clips and the 27/28 November avatars

`bake_vehicle_anims.py` reads the cached vehicle/sleep FBXs in
`tools/.cache/mixamo_27_28` and writes the animation-only `mixamo-drive.glb`.
`Entering Car` and `Exiting Car` are retimed from their original 5.500/5.833 s
onto **1.1 s** at 30 fps so the doorway pose happens during `SLIDE` in
`src/player.ts`. Only the key **times** are remapped: the first and last poses
are preserved, and the retimed clips now have 33 sampler keys each (the source
FBXs had 165/175 frames). The other four clips are not retimed.
`CharacterBody.playGesture` also lets an already fading clip hand over to
`Exiting Car`, carrying its weight across, so the held `Driving` pose cannot
silently swallow the exit animation or drop the body to zero weight for a frame.

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.1\blender.exe" -b --factory-startup --python tools/mixamo/bake_vehicle_anims.py
```

`tools/build_27_28_avatars.py` rebuilds `mixamo_samanta.glb` and
`mixamo_indian_suit.glb` from the read-only Downloads. The scan's weights come
from the closest clean female Rocketbox donor by inverse-distance surface vote
and are Laplacian-smoothed over its edges; the suited man's source weights are
smoothed over the existing edges. Vertices sharing a position across UV/material
splits are welded for the weight solve only, so they end with identical weights
without changing any vertex, triangle, texture or clip count.
`tests/downloadedAvatars.test.ts` checks normalized weights, bounded neighbour
weight jumps and split-position pairs as well as the existing budgets and rig.
