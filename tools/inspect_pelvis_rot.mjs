import fs from 'node:fs';
import * as THREE from 'three';

const buf = fs.readFileSync('public/models/male_adult_12.glb');
const chunk0Length = buf.readUInt32LE(12);
const jsonText = buf.toString('utf8', 20, 20 + chunk0Length);
const gltf = JSON.parse(jsonText);

const chunk1Offset = 20 + chunk0Length;
const chunk1Length = buf.readUInt32LE(chunk1Offset);
const binBuf = buf.subarray(chunk1Offset + 8, chunk1Offset + 8 + chunk1Length);

function getAccessorValues(accessorIndex) {
  const acc = gltf.accessors[accessorIndex];
  const bv = gltf.bufferViews[acc.bufferView];
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const count = acc.count;
  let numComponents = acc.type === 'VEC4' ? 4 : 3;
  return Array.from(new Float32Array(binBuf.buffer, binBuf.byteOffset + byteOffset, count * numComponents));
}

const anim = gltf.animations.find(a => a.name === 'Run');
const pelvisNode = gltf.nodes.findIndex(n => n.name === 'Bip01 Pelvis');
const rotChan = anim.channels.find(c => c.target.node === pelvisNode && c.target.path === 'rotation');
const sampler = anim.samplers[rotChan.sampler];
const times = getAccessorValues(sampler.input);
const vals = getAccessorValues(sampler.output);

console.log('Pelvis rotation over time (Run):');
const q = new THREE.Quaternion();
const eul = new THREE.Euler(0, 0, 0, 'YXZ');
for (let i = 0; i < times.length; i++) {
  q.set(vals[i*4], vals[i*4+1], vals[i*4+2], vals[i*4+3]);
  eul.setFromQuaternion(q, 'YXZ');
  console.log(`frame ${i} (t=${times[i].toFixed(3)}s): yaw=${(eul.y*180/Math.PI).toFixed(2)}°, pitch=${(eul.x*180/Math.PI).toFixed(2)}°, roll=${(eul.z*180/Math.PI).toFixed(2)}°`);
}
