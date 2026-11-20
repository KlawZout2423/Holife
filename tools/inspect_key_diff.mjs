import * as fs from 'fs';
import * as THREE from 'three';

const buffer = fs.readFileSync('public/models/male_adult_12.glb');
const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
const view = new DataView(arrayBuffer);

let chunk0Length = view.getUint32(12, true);
const jsonBytes = new Uint8Array(arrayBuffer, 20, chunk0Length);
const gltf = JSON.parse(new TextDecoder().decode(jsonBytes));

const binChunkOffset = 20 + chunk0Length;
const binChunkLength = view.getUint32(binChunkOffset, true);
const binBytes = new Uint8Array(arrayBuffer, binChunkOffset + 8, binChunkLength);

function getAccessorData(accIndex) {
  const acc = gltf.accessors[accIndex];
  const bv = gltf.bufferViews[acc.bufferView];
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const count = acc.count;
  if (acc.type === 'SCALAR') return new Float32Array(binBytes.buffer, binBytes.byteOffset + byteOffset, count);
  if (acc.type === 'VEC3') return new Float32Array(binBytes.buffer, binBytes.byteOffset + byteOffset, count * 3);
  if (acc.type === 'VEC4') return new Float32Array(binBytes.buffer, binBytes.byteOffset + byteOffset, count * 4);
}

const nodes = gltf.nodes.map(n => {
  const obj = new THREE.Group();
  obj.name = n.name;
  if (n.translation) obj.position.set(...n.translation);
  if (n.rotation) obj.quaternion.set(...n.rotation);
  if (n.scale) obj.scale.set(...n.scale);
  return obj;
});

gltf.nodes.forEach((n, idx) => {
  if (n.children) n.children.forEach(cIdx => nodes[idx].add(nodes[cIdx]));
});

const root = nodes.find(n => n.name === 'Bip01');
const frame = new THREE.Group();
frame.rotation.y = Math.PI;
frame.add(root);

const run = gltf.animations.find(a => a.name === 'Run');
const tracks = [];
for (const ch of run.channels) {
  const node = nodes[ch.target.node];
  const sampler = run.samplers[ch.sampler];
  tracks.push({
    node,
    path: ch.target.path,
    times: getAccessorData(sampler.input),
    values: getAccessorData(sampler.output)
  });
}

function setKey(k) {
  for (const tr of tracks) {
    if (tr.path === 'translation') {
      const idx = Math.min(k, tr.times.length - 1);
      tr.node.position.set(tr.values[idx*3], tr.values[idx*3+1], tr.values[idx*3+2]);
    } else if (tr.path === 'rotation') {
      const idx = Math.min(k, tr.times.length - 1);
      tr.node.quaternion.set(tr.values[idx*4], tr.values[idx*4+1], tr.values[idx*4+2], tr.values[idx*4+3]);
    }
  }
  frame.updateMatrixWorld(true);
}

setKey(0);
const legBones = ['Bip01', 'Bip01 Pelvis', 'Bip01 L Thigh', 'Bip01 L Calf', 'Bip01 L Foot'];
console.log('=== AT KEY 0 ===');
for (const b of legBones) {
  const obj = nodes.find(n => n.name === b);
  const p = new THREE.Vector3();
  obj.getWorldPosition(p);
  console.log(`  ${b}: world=(${p.x.toFixed(3)}, ${p.y.toFixed(3)}, ${p.z.toFixed(3)}), localPos=(${obj.position.x.toFixed(3)}, ${obj.position.y.toFixed(3)}, ${obj.position.z.toFixed(3)})`);
}

setKey(22);
console.log('=== AT KEY 22 ===');
for (const b of legBones) {
  const obj = nodes.find(n => n.name === b);
  const p = new THREE.Vector3();
  obj.getWorldPosition(p);
  console.log(`  ${b}: world=(${p.x.toFixed(3)}, ${p.y.toFixed(3)}, ${p.z.toFixed(3)}), localPos=(${obj.position.x.toFixed(3)}, ${obj.position.y.toFixed(3)}, ${obj.position.z.toFixed(3)})`);
}
