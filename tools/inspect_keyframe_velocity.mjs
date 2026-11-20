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

for (const animName of ['Run', 'Sprint', 'Walk']) {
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
  
  const totalKeys = anim.samplers[0].output ? gltf.accessors[anim.samplers[0].input].count : 0;
  console.log(`\n=================== ${animName} (${totalKeys} keys) ===================`);
  
  const pL = new THREE.Vector3();
  const pR = new THREE.Vector3();
  
  const footData = [];
  for (let k = 0; k < totalKeys; k++) {
    setKey(k);
    lFoot.getWorldPosition(pL);
    rFoot.getWorldPosition(pR);
    footData.push({ k, lY: pL.y, lZ: pL.z, rY: pR.y, rZ: pR.z });
  }
  
  // Find stance for Left Foot:
  const minY = Math.min(...footData.map(d => d.lY));
  const thresh = minY + 0.035;
  console.log(`Left foot minY = ${(minY*100).toFixed(1)}cm, threshold = ${(thresh*100).toFixed(1)}cm`);
  
  for (let k = 0; k < totalKeys - 1; k++) {
    const d0 = footData[k];
    const d1 = footData[k + 1];
    const dt = 1 / 30; // 30 fps
    // in character space, forward is -Z. When foot moves backward relative to body, dZ > 0!
    const vL = (d1.lZ - d0.lZ) / dt;
    const isStance = d0.lY <= thresh && d1.lY <= thresh;
    const tag = isStance ? '[STANCE]' : '        ';
    console.log(`  k=${String(k).padStart(2)}->${String(k+1).padStart(2)} ${tag} | L_Foot Y=${(d0.lY*100).toFixed(1)}cm, Z=${d0.lZ.toFixed(3)}m -> ${d1.lZ.toFixed(3)}m | backward vel: ${vL.toFixed(3)} m/s`);
  }
}
