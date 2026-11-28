"""Check the baked animation GLB without a browser: stdlib GLB JSON/BIN reader.

Usage: python tools/mixamo/verify_bundle.py [bundle.glb] [avatar.glb]
"""
import json, pathlib, struct, sys

REPO = pathlib.Path(__file__).resolve().parent.parent.parent
BUNDLE = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else REPO / "public/models/anim/mixamo-extra.glb"
AVATAR = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else REPO / "public/models/male_adult_12.glb"
EXPECTED = ["Sit2", "BackStep", "PickFruit", "JumpDown", "SitPose", "Bboy", "Boxing", "Dying",
            "StandPose", "Uppercut", "Taunt"]
COMPONENTS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def glb(path):
    data = path.read_bytes()
    magic, version, length = struct.unpack_from("<4sII", data)
    assert magic == b"glTF" and version == 2 and length == len(data), f"bad GLB: {path}"
    pos, j, blob = 12, None, b""
    while pos < len(data):
        size, kind = struct.unpack_from("<II", data, pos)
        pos += 8
        if kind == 0x4E4F534A:
            j = json.loads(data[pos:pos + size])
        elif kind == 0x004E4942:
            blob = data[pos:pos + size]
        pos += size
    assert j is not None, f"no JSON chunk: {path}"
    return j, blob


def accessor_first(gltf, blob, idx):
    """First value tuple of a float accessor (used to prove scale tracks are unit)."""
    acc = gltf["accessors"][idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    n = COMPONENTS[acc["type"]]
    fmt = "<" + "f" * n
    offset = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return struct.unpack_from(fmt, blob, offset)


bundle, bin_chunk = glb(BUNDLE)
avatar, _ = glb(AVATAR)
names = [a.get("name", "") for a in bundle.get("animations", [])]
assert names == EXPECTED, f"clip names: {names}"
avatar_bones = {n.get("name") for n in avatar.get("nodes", [])}
bundle_names = {n.get("name") for n in bundle.get("nodes", [])}
assert bundle_names <= avatar_bones, f"bundle has nodes absent from the avatar: {bundle_names - avatar_bones}"
channels = 0
for anim in bundle["animations"]:
    paths = {c["target"]["path"] for c in anim["channels"]}
    assert paths <= {"rotation", "translation", "scale"}, f"{anim['name']}: {paths}"
    assert anim["channels"], f"{anim['name']}: no channels"
    for ch in anim["channels"]:
        node = bundle["nodes"][ch["target"]["node"]].get("name")
        assert node in avatar_bones, f"{anim['name']}: target {node} missing from the avatar"
        if ch["target"]["path"] == "scale":
            acc = anim["samplers"][ch["sampler"]]["output"]
            assert bundle["accessors"][acc]["componentType"] == 5126
            assert all(abs(v - 1) < 1e-5 for v in accessor_first(bundle, bin_chunk, acc)), f"{anim['name']}: non-unit scale"
    channels += len(anim["channels"])
assert not bundle.get("meshes"), "animation bundle should have no meshes"
print(f"OK: {BUNDLE.name}: {len(names)} clips, {channels} channels, {len(bundle_names)} bones, no meshes")
