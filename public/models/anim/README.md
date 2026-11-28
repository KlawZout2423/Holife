# Animation-only bundle

`mixamo-extra.glb` contains 11 baked animations retargeted from Adobe Mixamo
FBX downloads onto the Rocketbox `Bip01` rig. It has no mesh and is never added
to the game scene; only its named `AnimationClip`s are used.

Built by `tools/mixamo/bake_anims.py`. Source copies and the rebuild command are
documented in `tools/mixamo/README.md`. Mixamo assets remain subject to Adobe's
Mixamo terms; the Rocketbox avatar they animate is MIT-licensed (see
`../LICENSE-Microsoft-Rocketbox.txt`).
