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
  
  let numComponents = 1;
  if (acc.type === 'VEC2') numComponents = 2;
  else if (acc.type === 'VEC3') numComponents = 3;
  else if (acc.type === 'VEC4') numComponents = 4;
  else if (acc.type === 'MAT4') numComponents = 16;
  
  if (acc.componentType === 5126) { // FLOAT
    const floatArray = new Float32Array(binBuf.buffer, binBuf.byteOffset + byteOffset, count * numComponents);
    return Array.from(floatArray);
  }
  return [];
}

console.log('=== RAW GLTF TRACK INSPECTION ===\n');

for (const clipName of ['Run', 'Sprint', 'Walk']) {
  const anim = gltf.animations.find(a => a.name === clipName);
  console.log(`\n=================== CLIP: ${clipName} (Duration: ${anim.samplers[0] ? (gltf.accessors[anim.samplers[0].input].max[0] - gltf.accessors[anim.samplers[0].input].min[0]).toFixed(3) : '?'}s) ===================`);
  
  const targetBones = [
    'Bip01 Pelvis',
    'Bip01 Spine',
    'Bip01 Spine1',
    'Bip01 Spine2',
    'Bip01 L Thigh',
    'Bip01 L Calf',
    'Bip01 L Foot',
    'Bip01 L UpperArm',
    'Bip01'
  ];

  for (const boneName of targetBones) {
    const nodeIdx = gltf.nodes.findIndex(n => n.name === boneName);
    if (nodeIdx < 0) {
      console.log(`Bone ${boneName}: NOT FOUND in gltf.nodes`);
      continue;
    }

    const rotChan = anim.channels.find(c => c.target.node === nodeIdx && c.target.path === 'rotation');
    const transChan = anim.channels.find(c => c.target.node === nodeIdx && c.target.path === 'translation');

    if (rotChan) {
      const sampler = anim.samplers[rotChan.sampler];
      const times = getAccessorValues(sampler.input);
      const quatVals = getAccessorValues(sampler.output);
      
      const eulers = [];
      const q = new THREE.Quaternion();
      const eul = new THREE.Euler(0, 0, 0, 'YXZ');
      
      for (let i = 0; i < quatVals.length; i += 4) {
        q.set(quatVals[i], quatVals[i+1], quatVals[i+2], quatVals[i+3]);
        eul.setFromQuaternion(q, 'YXZ');
        eulers.push({
          pitch: eul.x * (180 / Math.PI),
          yaw: eul.y * (180 / Math.PI),
          roll: eul.z * (180 / Math.PI)
        });
      }
      
      const pitches = eulers.map(e => e.pitch);
      const yaws = eulers.map(e => e.yaw);
      const rolls = eulers.map(e => e.roll);
      
      const rangePitch = Math.max(...pitches) - Math.min(...pitches);
      const rangeYaw = Math.max(...yaws) - Math.min(...yaws);
      const rangeRoll = Math.max(...rolls) - Math.min(...rolls);
      
      console.log(`[${boneName}] ROTATION (${eulers.length} keys):`);
      console.log(`   Yaw (Y-axis / transverse): min=${Math.min(...yaws).toFixed(1)}°, max=${Math.max(...yaws).toFixed(1)}°, RANGE = ${rangeYaw.toFixed(1)}°`);
      console.log(`   Pitch (X-axis / flexion): min=${Math.min(...pitches).toFixed(1)}°, max=${Math.max(...pitches).toFixed(1)}°, RANGE = ${rangePitch.toFixed(1)}°`);
      console.log(`   Roll (Z-axis / tilt):     min=${Math.min(...rolls).toFixed(1)}°, max=${Math.max(...rolls).toFixed(1)}°, RANGE = ${rangeRoll.toFixed(1)}°`);
    } else {
      console.log(`[${boneName}] NO rotation channel in clip!`);
    }

    if (transChan) {
      const sampler = anim.samplers[transChan.sampler];
      const transVals = getAccessorValues(sampler.output);
      const xs = [], ys = [], zs = [];
      for (let i = 0; i < transVals.length; i += 3) {
        xs.push(transVals[i]);
        ys.push(transVals[i+1]);
        zs.push(transVals[i+2]);
      }
      console.log(`   TRANSLATION: dX=${(Math.max(...xs)-Math.min(...xs)).toFixed(3)}, dY=${(Math.max(...ys)-Math.min(...ys)).toFixed(3)}, dZ=${(Math.max(...zs)-Math.min(...zs)).toFixed(3)}`);
    }
  }
}
