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
    const times = getAccessorData(sampler.input);
    const values = getAccessorData(sampler.output);
    tracks.push({ node, path: ch.target.path, times, values });
  }
  const duration = Math.max(...tracks.map(t => t.times[t.times.length - 1]));
  
  function getPosAt(t) {
    for (const tr of tracks) {
      let idx = 0;
      while (idx < tr.times.length - 1 && tr.times[idx + 1] <= t) idx++;
      const t0 = tr.times[idx];
      const t1 = tr.times[idx + 1] ?? t0;
      const alpha = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
      if (tr.path === 'translation') {
        const x = tr.values[idx * 3 + 0] * (1 - alpha) + (tr.values[(idx + 1) * 3 + 0] ?? 0) * alpha;
        const y = tr.values[idx * 3 + 1] * (1 - alpha) + (tr.values[(idx + 1) * 3 + 1] ?? 0) * alpha;
        const z = tr.values[idx * 3 + 2] * (1 - alpha) + (tr.values[(idx + 1) * 3 + 2] ?? 0) * alpha;
        tr.node.position.set(x, y, z);
      } else if (tr.path === 'rotation') {
        const q0 = new THREE.Quaternion(
          tr.values[idx * 4 + 0], tr.values[idx * 4 + 1], tr.values[idx * 4 + 2], tr.values[idx * 4 + 3]
        );
        const q1 = new THREE.Quaternion(
          tr.values[(idx + 1) * 4 + 0] ?? q0.x, tr.values[(idx + 1) * 4 + 1] ?? q0.y,
          tr.values[(idx + 1) * 4 + 2] ?? q0.z, tr.values[(idx + 1) * 4 + 3] ?? q0.w
        );
        tr.node.quaternion.copy(q0).slerp(q1, alpha);
      }
    }
    frame.updateMatrixWorld(true);
    const pL = new THREE.Vector3();
    const pR = new THREE.Vector3();
    lFoot.getWorldPosition(pL);
    rFoot.getWorldPosition(pR);
    return { pL, pR };
  }
  
  const start = getPosAt(0);
  const end = getPosAt(duration);
  const diffL = new THREE.Vector3().subVectors(end.pL, start.pL);
  const diffR = new THREE.Vector3().subVectors(end.pR, start.pR);
  console.log(`\n=== Clip Loop Discontinuity: ${animName} ===`);
  console.log(`Duration: ${duration.toFixed(4)}s`);
  console.log(`Left foot at t=0: (${start.pL.x.toFixed(3)}, ${start.pL.y.toFixed(3)}, ${start.pL.z.toFixed(3)})`);
  console.log(`Left foot at t=end: (${end.pL.x.toFixed(3)}, ${end.pL.y.toFixed(3)}, ${end.pL.z.toFixed(3)})`);
  console.log(`Left foot start-end gap: ${diffL.length().toFixed(4)}m (dX=${diffL.x.toFixed(3)}, dY=${diffL.y.toFixed(3)}, dZ=${diffL.z.toFixed(3)})`);
  console.log(`Right foot start-end gap: ${diffR.length().toFixed(4)}m (dX=${diffR.x.toFixed(3)}, dY=${diffR.y.toFixed(3)}, dZ=${diffR.z.toFixed(3)})`);
}
