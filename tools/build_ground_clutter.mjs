// Builds the ground clutter models in public/models/ground/ from the Poly Haven scans in source-assets/models/ground/.
//
//   node tools/build_ground_clutter.mjs
//
// Each scan is a sheet of separate pieces laid in a row (five stones; 21 Bermuda grass sprigs, 1-15 cm each). The first
// export kept each sheet as one mesh, so the game scattered whole rows: a metre-long line of five stones, a 1.7 m line of
// sprigs. Here every stone is its own mesh (simplified to a few hundred triangles; the normal map keeps the detail) and the
// grass sprigs are gathered into three round clumps, leaning out from the middle as a tuft does.
//
// The grass's colour map has no cut-out (Poly Haven ships it as a separate Alpha map: public/models/ground/bermuda_alpha.jpg,
// loaded by src/scene/groundClutter.ts). Its normals are bent up, so a blade is lit like the ground it grows from, not black
// on its back.
import { readFile } from 'node:fs/promises';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { simplifyPrimitive, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const SRC = 'source-assets/models/ground/';
const OUT = 'public/models/ground/';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

/** Mulberry32: the same clumps on every build. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every mesh node of a scan as plain arrays, in the node's own space (not its place in the row). */
function pieces(doc, simplifyTo = 0) {
  const out = new Map();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const prim = mesh.listPrimitives()[0];
    if (simplifyTo) {
      weldPrimitive(prim);
      const tris = prim.getIndices().getCount() / 3;
      if (tris > simplifyTo) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: simplifyTo / tris, error: 0.08, lockBorder: false });
    }
    out.set(node.getName(), {
      pos: Float32Array.from(prim.getAttribute('POSITION').getArray()),
      nor: Float32Array.from(prim.getAttribute('NORMAL').getArray()),
      uv: Float32Array.from(prim.getAttribute('TEXCOORD_0').getArray()),
      idx: Uint32Array.from(prim.getIndices().getArray()),
    });
  }
  return out;
}

/** A piece moved so it stands on y = 0, centred in x and z. */
function grounded(p) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.pos.length; i += 3) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p.pos[i + k]); max[k] = Math.max(max[k], p.pos[i + k]); }
  const pos = p.pos.slice();
  for (let i = 0; i < pos.length; i += 3) { pos[i] -= (min[0] + max[0]) / 2; pos[i + 1] -= min[1]; pos[i + 2] -= (min[2] + max[2]) / 2; }
  return { ...p, pos, size: max.map((v, k) => v - min[k]) };
}

/** One sprig placed in a clump: turned, leaned out from the middle by `lean` radians, and set `dist` metres out at `angle`. */
function placed(p, yaw, lean, angle, dist, scale) {
  const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)];
  // Lean outward: rotate about the horizontal axis at right angles to the way out.
  const [ox, oz] = [Math.cos(angle), Math.sin(angle)];
  const [ax, az] = [oz, -ox]; // axis × up = (ox, 0, oz): the top leans out
  const [cl, sl] = [Math.cos(lean), Math.sin(lean)];
  const turn = (x, y, z) => {
    // yaw about y
    const x1 = cy * x + sy * z, z1 = -sy * x + cy * z;
    // Rodrigues about (ax, 0, az)
    const dot = ax * x1 + az * z1;
    const cx = 0 * z1 - az * y, cyy = az * x1 - ax * z1, cz = ax * y - 0 * x1; // axis × v
    return [x1 * cl + cx * sl + ax * dot * (1 - cl), y * cl + cyy * sl, z1 * cl + cz * sl + az * dot * (1 - cl)];
  };
  const pos = new Float32Array(p.pos.length), nor = new Float32Array(p.nor.length);
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = turn(p.pos[i] * scale, p.pos[i + 1] * scale, p.pos[i + 2] * scale);
    pos[i] = x + ox * dist; pos[i + 1] = y; pos[i + 2] = z + oz * dist;
    const [nx, ny, nz] = turn(p.nor[i], p.nor[i + 1], p.nor[i + 2]);
    // Bend the normal up (and keep its sign out of it: a blade's back is lit like its front).
    const [bx, by, bz] = [nx * 0.25, 0.75 + Math.abs(ny) * 0.25, nz * 0.25];
    const len = Math.hypot(bx, by, bz);
    nor[i] = bx / len; nor[i + 1] = by / len; nor[i + 2] = bz / len;
  }
  return { pos, nor, uv: p.uv, idx: p.idx };
}

function joined(parts) {
  const verts = parts.reduce((n, p) => n + p.pos.length / 3, 0);
  const tris = parts.reduce((n, p) => n + p.idx.length, 0);
  const pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), uv = new Float32Array(verts * 2), idx = new Uint32Array(tris);
  let v = 0, t = 0;
  for (const p of parts) {
    pos.set(p.pos, v * 3); nor.set(p.nor, v * 3); uv.set(p.uv, v * 2);
    for (let i = 0; i < p.idx.length; i++) idx[t + i] = p.idx[i] + v;
    v += p.pos.length / 3; t += p.idx.length;
  }
  return { pos, nor, uv, idx };
}

async function jpeg(file, size) {
  return sharp(await readFile(file)).resize(size, size).jpeg({ quality: 86, mozjpeg: true }).toBuffer();
}

async function write(file, name, meshes, diffFile, norFile) {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const mat = doc.createMaterial(name).setDoubleSided(true).setMetallicFactor(0).setRoughnessFactor(1);
  mat.setBaseColorTexture(doc.createTexture(`${name}_diff`).setImage(await jpeg(diffFile, 512)).setMimeType('image/jpeg'));
  if (norFile) mat.setNormalTexture(doc.createTexture(`${name}_nor_gl`).setImage(await jpeg(norFile, 512)).setMimeType('image/jpeg'));
  const scene = doc.createScene(name);
  let tris = 0;
  for (const [meshName, m] of meshes) {
    const acc = (array, type) => doc.createAccessor().setArray(array).setType(type).setBuffer(buffer);
    const idx = m.pos.length / 3 < 65536 ? Uint16Array.from(m.idx) : m.idx;
    const prim = doc.createPrimitive().setMaterial(mat)
      .setAttribute('POSITION', acc(m.pos, 'VEC3'))
      .setAttribute('NORMAL', acc(m.nor, 'VEC3'))
      .setAttribute('TEXCOORD_0', acc(m.uv, 'VEC2'))
      .setIndices(acc(idx, 'SCALAR'));
    scene.addChild(doc.createNode(meshName).setMesh(doc.createMesh(meshName).addPrimitive(prim)));
    tris += m.idx.length / 3;
    console.log(`  ${meshName}: ${m.idx.length / 3} triangles`);
  }
  await io.write(file, doc);
  console.log(`${file}: ${meshes.length} meshes, ${tris} triangles`);
}

await MeshoptSimplifier.ready;

// Stones: the five scanned stones (7-15 cm), each its own mesh.
{
  const dir = `${SRC}namaqualand_stones_01/`;
  const doc = await io.read(`${dir}namaqualand_stones_01_1k.gltf`);
  const stones = [...pieces(doc, 260)].map(([name, p]) => [name.replace('namaqualand_', ''), grounded(p)]);
  await write(`${OUT}stones.glb`, 'namaqualand_stones_01', stones, `${dir}textures/namaqualand_stones_01_diff_1k.jpg`, `${dir}textures/namaqualand_stones_01_nor_gl_1k.jpg`);
}

// Grass: three clumps of Bermuda grass sprigs.
{
  const dir = `${SRC}grass_bermuda_01/`;
  const doc = await io.read(`${dir}grass_bermuda_01_1k.gltf`);
  const sprigs = new Map([...pieces(doc)].map(([name, p]) => [name.replace('grass_bermuda_01_', ''), p]));
  const CLUMPS = [
    // name, radius (m), sprigs
    ['clump_a', 0.05, ['seedling_a', 'seedling_b', 'seedling_d', 'medium_a', 'medium_c', 'medium_d', 'medium_e', 'medium_f', 'small_c', 'small_e', 'small_f', 'single_a']],
    ['clump_b', 0.09, ['seedling_c', 'medium_b', 'medium_e', 'medium_f', 'small_a', 'small_b', 'small_d', 'flattened_a', 'dead_a', 'dead_b', 'single_b']],
    ['clump_c', 0.05, ['seedling_b', 'medium_a', 'medium_d', 'medium_f', 'small_e', 'single_a', 'single_b']],
  ];
  const clumps = CLUMPS.map(([name, radius, names], c) => {
    const r = rng(20261220 + c);
    const parts = names.map((n, k) => {
      const p = sprigs.get(n);
      if (!p) throw new Error(`no sprig ${n} in the scan`);
      const angle = (k / names.length) * Math.PI * 2 + r() * 0.8;
      const dist = Math.sqrt(0.15 + 0.85 * r()) * radius;
      return placed(p, r() * Math.PI * 2, 0.08 + r() * 0.3, angle, dist, 0.9 + r() * 0.25);
    });
    return [name, joined(parts)];
  });
  await write(`${OUT}bermuda.glb`, 'grass_bermuda_01', clumps, `${dir}textures/grass_bermuda_01_diff_1k.jpg`, null);
}
