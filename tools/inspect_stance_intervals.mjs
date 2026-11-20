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

const lFoot = nodes.find(n => n.name === 'Bip01 L Foot');
const rFoot = nodes.find(n => n.name === 'Bip01 R Foot');

for (const animName of ['Walk', 'Run', 'Sprint']) {
  const anim = gltf.animations.find(a => a.name === animName);
  const tracks = [];
  for (const ch of anim.channels) {
    const node = nodes[ch.target.node];
    const sampler = anim.samplers[ch.sampler];
    tracks.push({
      node,
      path: ch.target.path,
      times: getAccessorData(sampler.input),
      values: getAccessorData(sampler.output)
    });
  }
  
  function setKey(k) {
    for (const tr of tracks) {
      const idx = Math.min(k, tr.times.length - 1);
      if (tr.path === 'translation') {
        tr.node.position.set(tr.values[idx*3], tr.values[idx*3+1], tr.values[idx*3+2]);
      } else if (tr.path === 'rotation') {
        tr.node.quaternion.set(tr.values[idx*4], tr.values[idx*4+1], tr.values[idx*4+2], tr.values[idx*4+3]);
      }
    }
    frame.updateMatrixWorld(true);
  }
  
  const totalKeys = gltf.accessors[anim.samplers[0].input].count;
  const pL = new THREE.Vector3();
  const pR = new THREE.Vector3();
  
  const frames = [];
  for (let k = 0; k < totalKeys; k++) {
    setKey(k);
    lFoot.getWorldPosition(pL);
    rFoot.getWorldPosition(pR);
    frames.push({ k, normT: k / (totalKeys - 1), lY: pL.y, lZ: pL.z, rY: pR.y, rZ: pR.z });
  }
  
  const minY_L = Math.min(...frames.map(f => f.lY));
  const minY_R = Math.min(...frames.map(f => f.rY));
  const threshL = minY_L + 0.035;
  const threshR = minY_R + 0.035;
  
  const stanceL = frames.filter(f => f.lY <= threshL).map(f => ({ k: f.k, normT: f.normT.toFixed(3) }));
  const stanceR = frames.filter(f => f.rY <= threshR).map(f => ({ k: f.k, normT: f.normT.toFixed(3) }));
  
  console.log(`\n=== Stance intervals for ${animName} (${totalKeys} keys) ===`);
  console.log(`Left Foot stance keys:`, stanceL.map(s => s.k).join(', '));
  console.log(`Left Foot normalized phase intervals:`, stanceL.map(s => s.normT).join(', '));
  console.log(`Right Foot stance keys:`, stanceR.map(s => s.k).join(', '));
  console.log(`Right Foot normalized phase intervals:`, stanceR.map(s => s.normT).join(', '));
}
