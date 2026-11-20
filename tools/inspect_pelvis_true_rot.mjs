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
  
  if (acc.type === 'SCALAR') {
    return new Float32Array(binBytes.buffer, binBytes.byteOffset + byteOffset, count);
  } else if (acc.type === 'VEC3') {
    return new Float32Array(binBytes.buffer, binBytes.byteOffset + byteOffset, count * 3);
  } else if (acc.type === 'VEC4') {
    return new Float32Array(binBytes.buffer, binBytes.byteOffset + byteOffset, count * 4);
  }
}

const pelvisNodeIndex = gltf.nodes.findIndex(n => n.name === 'Bip01 Pelvis');

function unwrapAngleDeg(angles) {
  const unwrapped = [angles[0]];
  for (let i = 1; i < angles.length; i++) {
    let diff = angles[i] - angles[i - 1];
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    unwrapped.push(unwrapped[i - 1] + diff);
  }
  return unwrapped;
}

for (const animName of ['Run', 'Sprint', 'Walk']) {
  const anim = gltf.animations.find(a => a.name === animName);
  const rotChannel = anim.channels.find(ch => ch.target.node === pelvisNodeIndex && ch.target.path === 'rotation');
  const rotSampler = anim.samplers[rotChannel.sampler];
  const rotTimes = getAccessorData(rotSampler.input);
  const rotValues = getAccessorData(rotSampler.output);
  
  const root = new THREE.Group();
  root.rotation.y = Math.PI;
  const pelvis = new THREE.Group();
  root.add(pelvis);
  
  // Track 3 vectors of pelvis across time in character space:
  // vUp: bone axis pointing along spine (local X)
  // vRight: bone axis pointing lateral (local Y)
  // vForward: bone axis pointing anterior/posterior (local Z)
  
  const forwardAngles = [];
  const rightAngles = [];
  const upAngles = [];
  
  for (let i = 0; i < rotTimes.length; i++) {
    pelvis.quaternion.set(
      rotValues[i * 4 + 0],
      rotValues[i * 4 + 1],
      rotValues[i * 4 + 2],
      rotValues[i * 4 + 3]
    );
    root.updateMatrixWorld(true);
    
    const worldQ = new THREE.Quaternion();
    pelvis.matrixWorld.decompose(new THREE.Vector3(), worldQ, new THREE.Vector3());
    
    // In character space:
    // Forward is -Z. Right is +X. Up is +Y.
    // Local Z in character space:
    const vZ = new THREE.Vector3(0, 0, 1).applyQuaternion(worldQ);
    // Local Y in character space:
    const vY = new THREE.Vector3(0, 1, 0).applyQuaternion(worldQ);
    // Local X in character space:
    const vX = new THREE.Vector3(1, 0, 0).applyQuaternion(worldQ);
    
    // vZ points ~ (0, 0, 1), which is character BACKWARD (+Z).
    // Heading of vZ in XZ plane (0 deg = +Z, 90 deg = +X):
    const yawZ = Math.atan2(vZ.x, vZ.z) * 180 / Math.PI;
    forwardAngles.push(yawZ);
    
    // Lateral tilt (hip drop): angle of vY with horizontal plane XZ:
    // vY is roughly (-1, 0, 0). Tilt = pitch above/below horizontal plane:
    const rollY = Math.asin(THREE.MathUtils.clamp(vY.y, -1, 1)) * 180 / Math.PI;
    rightAngles.push(rollY);
    
    // Anterior/posterior pelvic tilt: angle of vX (spine axis) with vertical +Y:
    const pitchX = Math.asin(THREE.MathUtils.clamp(-vX.z, -1, 1)) * 180 / Math.PI;
    upAngles.push(pitchX);
  }
  
  const unwrapYaw = unwrapAngleDeg(forwardAngles);
  const yawRange = Math.max(...unwrapYaw) - Math.min(...unwrapYaw);
  const rollRange = Math.max(...rightAngles) - Math.min(...rightAngles);
  const pitchRange = Math.max(...upAngles) - Math.min(...upAngles);
  
  console.log(`\n=== Pelvis Biomechanics in ${animName} ===`);
  console.log(`  Transverse rotation (pelvic yaw / twist): ${yawRange.toFixed(2)}° (from ${Math.min(...unwrapYaw).toFixed(2)}° to ${Math.max(...unwrapYaw).toFixed(2)}°)`);
  console.log(`  Frontal plane tilt (pelvic roll / hip drop): ${rollRange.toFixed(2)}° (from ${Math.min(...rightAngles).toFixed(2)}° to ${Math.max(...rightAngles).toFixed(2)}°)`);
  console.log(`  Sagittal plane tilt (anterior/posterior pitch): ${pitchRange.toFixed(2)}° (from ${Math.min(...upAngles).toFixed(2)}° to ${Math.max(...upAngles).toFixed(2)}°)`);
}
