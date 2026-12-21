// Structural checks for the two downloaded avatars converted to crowd GLBs by
// tools/build_27_28_avatars.py. This reads the GLB JSON/BIN directly: no renderer required.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { unpackGlb } from './unpackGlb.ts';

type Accessor = { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; min?: number[]; max?: number[] };
type BufferView = { buffer?: number; byteOffset?: number; byteLength: number };
type Image = { name?: string; uri?: string; bufferView?: number; mimeType?: string };
type Primitive = { indices?: number; attributes: { POSITION: number; WEIGHTS_0?: number }; mode?: number };
type Glb = {
  buffers?: { byteLength: number; uri?: string }[];
  bufferViews?: BufferView[];
  images?: Image[];
  accessors?: Accessor[];
  meshes?: { primitives: Primitive[] }[];
  animations?: { name?: string }[];
  nodes?: { name?: string }[];
  skins?: { joints: number[] }[];
};

const CLIPS = ['Idle', 'Walk', 'Run', 'Sprint', 'Sit'];
const PROBE_BONES = ['Bip01', 'Bip01 Pelvis', 'Bip01 Spine', 'Bip01 Head', 'Bip01 L Foot', 'Bip01 R Foot', 'Bip01 L Toe0', 'Bip01 R Toe0'];

async function glb(file: string) {
  const b = await unpackGlb(fileURLToPath(new URL(`../public/models/${file}`, import.meta.url)));
  assert.equal(b.toString('ascii', 0, 4), 'glTF', `${file}: bad magic`);
  assert.equal(b.readUInt32LE(4), 2, `${file}: bad version`);
  assert.equal(b.readUInt32LE(8), b.length, `${file}: bad declared length`);
  let offset = 12;
  let jsonText: string | undefined;
  let bin: Buffer | undefined;
  while (offset + 8 <= b.length) {
    const length = b.readUInt32LE(offset);
    const kind = b.readUInt32LE(offset + 4);
    offset += 8;
    assert.equal(length % 4, 0, `${file}: unaligned chunk`);
    assert.ok(offset + length <= b.length, `${file}: truncated chunk`);
    const chunk = b.subarray(offset, offset + length);
    if (kind === 0x4e4f534a) jsonText = chunk.toString('utf8');
    if (kind === 0x004e4942) bin = Buffer.from(chunk);
    offset += length;
  }
  assert.equal(offset, b.length, `${file}: trailing bytes`);
  assert.ok(jsonText && bin, `${file}: needs JSON and BIN chunks`);
  return { json: JSON.parse(jsonText) as Glb, bin, file };
}

function triangles(g: Glb) {
  let total = 0;
  for (const mesh of g.meshes ?? []) {
    for (const p of mesh.primitives) {
      if (p.mode !== undefined && p.mode !== 4) continue;
      const a = g.accessors?.[p.indices ?? p.attributes.POSITION];
      assert.ok(a, 'missing primitive accessor');
      total += Math.floor(a.count / 3);
    }
  }
  return total;
}

function imageSize(bytes: Buffer) {
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') {
    const kind = bytes.toString('latin1', 12, 16);
    if (kind === 'VP8X') return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
    if (kind === 'VP8 ') return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') return { width: 1 + (bytes.readUInt32LE(21) & 0x3fff), height: 1 + ((bytes.readUInt32LE(21) >>> 14) & 0x3fff) };
    return undefined;
  }
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let i = 2; i + 9 < bytes.length;) {
      if (bytes[i] !== 0xff) { i++; continue; }
      const marker = bytes[i + 1];
      if (marker === 0xff) { i++; continue; }
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      if (marker === 0xda) break;
      const length = bytes.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { width: bytes.readUInt16BE(i + 7), height: bytes.readUInt16BE(i + 5) };
      }
      i += 2 + length;
    }
  }
  return null;
}

function verticalBounds(g: Glb) {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const mesh of g.meshes ?? []) {
    for (const p of mesh.primitives) {
      const a = g.accessors?.[p.attributes.POSITION];
      assert.ok(a?.min && a?.max, 'POSITION accessor needs min/max');
      minY = Math.min(minY, a.min[1]);
      maxY = Math.max(maxY, a.max[1]);
    }
  }
  return { minY, maxY };
}

/** Skin-weight quality: a smoothly bound body must have no unweighted vertices and no sharp weight seams. */
function weightStats(g: Glb, bin: Buffer) {
  const values = (i: number): ArrayLike<number> => {
    const a = g.accessors?.[i];
    const view = a && g.bufferViews?.[a.bufferView ?? -1];
    assert.ok(a && view, 'bad accessor');
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type as 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4'];
    const at = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    if (a.componentType === 5126) return new Float32Array(bin.buffer, bin.byteOffset + at, a.count * n);
    if (a.componentType === 5125) return new Uint32Array(bin.buffer, bin.byteOffset + at, a.count * n);
    if (a.componentType === 5123) return new Uint16Array(bin.buffer, bin.byteOffset + at, a.count * n);
    if (a.componentType === 5121) return new Uint8Array(bin.buffer, bin.byteOffset + at, a.count * n);
    throw new Error(`unknown componentType ${a.componentType}`);
  };
  const jumps: number[] = [];
  let unweighted = 0;
  let badSum = 0;
  let vertices = 0;
  let splitPairs = 0;
  let splitMax = 0;
  for (const mesh of g.meshes ?? []) for (const p of mesh.primitives) {
    if (p.attributes.WEIGHTS_0 === undefined) continue;
    const w = values(p.attributes.WEIGHTS_0);
    const count = g.accessors![p.attributes.WEIGHTS_0].count;
    const idx = p.indices === undefined ? null : values(p.indices);
    const vec = (i: number) => [w[i * 4], w[i * 4 + 1], w[i * 4 + 2], w[i * 4 + 3]];
    // UV/normal splits share a position but not a vertex index: a weight seam there tears under animation
    // even though every triangle edge looks smooth. Check those pairs separately (10 µm position tolerance).
    const xyz = values(p.attributes.POSITION);
    const byPosition = new Map<string, number[]>();
    for (let i = 0; i < count; i++) {
      const key = `${Math.round(xyz[i * 3] * 1e5)},${Math.round(xyz[i * 3 + 1] * 1e5)},${Math.round(xyz[i * 3 + 2] * 1e5)}`;
      const list = byPosition.get(key);
      if (list) list.push(i);
      else byPosition.set(key, [i]);
    }
    for (const list of byPosition.values()) {
      for (let k = 1; k < list.length; k++) {
        const a = vec(list[0]);
        const b = vec(list[k]);
        splitPairs++;
        splitMax = Math.max(splitMax, Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) + Math.abs(a[3] - b[3]));
      }
    }
    for (let i = 0; i < count; i++) {
      const v = vec(i);
      const sum = v[0] + v[1] + v[2] + v[3];
      if (sum < 0.5) unweighted++;
      if (Math.abs(sum - 1) > 0.02) badSum++;
      vertices++;
    }
    const tri = (i: number) => idx ? [idx[i], idx[i + 1], idx[i + 2]] : [i, i + 1, i + 2];
    for (let t = 0; t + 2 < (idx?.length ?? count); t += 3) {
      const [a, b, c] = tri(t);
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const x = vec(u), y = vec(v);
        jumps.push(Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) + Math.abs(x[3] - y[3]));
      }
    }
  }
  assert.ok(vertices > 0, 'no skinned vertices');
  assert.ok(jumps.length > 0, 'no triangles');
  jumps.sort((a, b) => a - b);
  return {
    vertices, unweighted, badSum, splitPairs, splitMax,
    mean: jumps.reduce((a, b) => a + b, 0) / jumps.length,
    p95: jumps[Math.floor(jumps.length * 0.95)],
  };
}

for (const file of ['mixamo_samanta.glb', 'mixamo_indian_suit.glb']) {
  test(`${file}: a self-contained Rocketbox crowd GLB with the five clips`, async () => {
    const { json, bin, file: name } = await glb(file);
    assert.deepEqual(json.animations?.map((a) => a.name), CLIPS, `${name}: clip names`);
    assert.ok((json.buffers?.length ?? 0) > 0, `${name}: no buffer`);
    for (const b of json.buffers ?? []) {
      assert.equal(b.uri, undefined, `${name}: external buffer URI`);
      assert.ok(b.byteLength <= bin.length, `${name}: BIN chunk too small`);
    }
    for (const im of json.images ?? []) {
      assert.equal(im.uri, undefined, `${name}: external image URI`);
      assert.ok(im.bufferView !== undefined, `${name}: image without BIN view`);
      const view = json.bufferViews?.[im.bufferView];
      assert.ok(view, `${name}: bad image view`);
      assert.equal(view.buffer ?? 0, 0, `${name}: image outside BIN`);
      const bytes = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
      const size = imageSize(bytes);
      assert.ok(size, `${name}: unknown image format ${im.mimeType}`);
      assert.ok(size.width <= 512 && size.height <= 512, `${name}: texture ${size.width}x${size.height} over 512px`);
    }
  });

  test(`${file}: Bip01 rig, low-poly standing body and feet on glTF y=0`, async () => {
    const { json, file: name } = await glb(file);
    const nodes = json.nodes ?? [];
    const names = new Set(nodes.map((n) => n.name));
    for (const bone of PROBE_BONES) assert.ok(names.has(bone), `${name}: missing ${bone}`);
    assert.ok((json.skins?.length ?? 0) > 0, `${name}: no skin`);
    for (const skin of json.skins ?? []) {
      assert.ok(skin.joints.length >= 50, `${name}: only ${skin.joints.length} joints`);
      for (const i of skin.joints) assert.ok(nodes[i]?.name?.startsWith('Bip01'), `${name}: non-Bip01 joint`);
    }
    const tris = triangles(json);
    assert.ok(tris > 8000 && tris <= 12000, `${name}: ${tris} triangles, expected >8000 and <=12000`);
    const { minY, maxY } = verticalBounds(json);
    assert.ok(minY > -0.05 && minY < 0.05, `${name}: feet at y=${minY}`);
    assert.ok(maxY > 1.7 && maxY < 1.85, `${name}: height ${maxY}`);
  });

  test(`${file}: smooth, normalized skin weights (no torn seams under the clips)`, async () => {
    const { json, bin, file: name } = await glb(file);
    const s = weightStats(json, bin);
    assert.equal(s.unweighted, 0, `${name}: unweighted vertices`);
    assert.equal(s.badSum, 0, `${name}: weights not normalized`);
    assert.ok(s.mean <= 0.1, `${name}: mean neighbour weight jump ${s.mean.toFixed(3)}`);
    assert.ok(s.p95 <= 0.4, `${name}: 95th-percentile neighbour jump ${s.p95.toFixed(3)}`);
    assert.ok(s.splitMax <= 0.02, `${name}: ${s.splitPairs} split-position pairs, worst weight jump ${s.splitMax.toFixed(3)}`);
  });
}
