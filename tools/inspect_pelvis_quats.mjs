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

// Find Pelvis node
const pelvisNodeIndex = gltf.nodes.findIndex(n => n.name === 'Bip01 Pelvis');
const pelvisNode = gltf.nodes[pelvisNodeIndex];
console.log('Pelvis node in GLTF:', pelvisNode);

for (const animName of ['Run', 'Sprint', 'Walk']) {
  const anim = gltf.animations.find(a => a.name === animName);
  const rotChannel = anim.channels.find(ch => ch.target.node === pelvisNodeIndex && ch.target.path === 'rotation');
  const transChannel = anim.channels.find(ch => ch.target.node === pelvisNodeIndex && ch.target.path === 'translation');
  
  const rotSampler = anim.samplers[rotChannel.sampler];
  const rotTimes = getAccessorData(rotSampler.input);
  const rotValues = getAccessorData(rotSampler.output);
  
  const transSampler = anim.samplers[transChannel.sampler];
  const transValues = getAccessorData(transSampler.output);
  
  console.log(`\n=================== ${animName} (${rotTimes.length} frames) ===================`);
  
  // In character.ts:
  // probe.rotation.y = Math.PI; (or model.rotation.y = Math.PI)
  // Let's create Three.js objects
  const root = new THREE.Group();
  root.rotation.y = Math.PI; // model rotation in character.ts
  const pelvis = new THREE.Group();
  root.add(pelvis);
  
  // Check orientation of Pelvis across frames
  // In anatomical terms:
  // Forward = character -Z (or +Z in model space)
  // Up = +Y
  // Lateral (Right) = +X
  
  const yaws = [];
  const pitches = [];
  const rolls = [];
  const transY = [];
  const transX = [];
  
  for (let i = 0; i < rotTimes.length; i++) {
    const qx = rotValues[i * 4 + 0];
    const qy = rotValues[i * 4 + 1];
    const qz = rotValues[i * 4 + 2];
    const qw = rotValues[i * 4 + 3];
    
    pelvis.quaternion.set(qx, qy, qz, qw);
    
    const tx = transValues[i * 3 + 0];
    const ty = transValues[i * 3 + 1];
    const tz = transValues[i * 3 + 2];
    pelvis.position.set(tx, ty, tz);
    
    root.updateMatrixWorld(true);
    
    // In character world frame:
    // Pelvis world matrix:
    const m = pelvis.matrixWorld;
    
    // Decompose world rotation
    const worldQ = new THREE.Quaternion();
    const worldP = new THREE.Vector3();
    const worldS = new THREE.Vector3();
    m.decompose(worldP, worldQ, worldS);
    
    // What is the forward vector of the pelvis in character space?
    // In 3ds Max Biped: the spine points out of pelvis. The hips are L/R.
    // Let's see how the local axes of pelvis point in character space:
    // Local X: pelvis axis
    // Local Y: pelvis axis
    // Local Z: pelvis axis
    const vX = new THREE.Vector3(1, 0, 0).applyQuaternion(worldQ);
    const vY = new THREE.Vector3(0, 1, 0).applyQuaternion(worldQ);
    const vZ = new THREE.Vector3(0, 0, 1).applyQuaternion(worldQ);
    
    // For Pelvis in Rocketbox Biped:
    // Local Y is along the spine (+Y up). Local X is right. Local Z is forward/back.
    // Or let's inspect the coordinates of vX, vY, vZ:
    if (i === 0) {
      console.log(`Frame 0 axes in character space:`);
      console.log(`  Local X: (${vX.x.toFixed(3)}, ${vX.y.toFixed(3)}, ${vX.z.toFixed(3)})`);
      console.log(`  Local Y: (${vY.x.toFixed(3)}, ${vY.y.toFixed(3)}, ${vY.z.toFixed(3)})`);
      console.log(`  Local Z: (${vZ.x.toFixed(3)}, ${vZ.y.toFixed(3)}, ${vZ.z.toFixed(3)})`);
    }
    
    // Yaw around vertical Y axis:
    // Which local vector corresponds to the facing direction (forward)?
    // From above, let's see which vector is close to (0, 0, -1) [game forward]:
    // Let's measure heading of whichever vector lies in horizontal plane:
    const headingX = Math.atan2(vX.x, -vX.z) * 180 / Math.PI;
    const headingZ = Math.atan2(vZ.x, -vZ.z) * 180 / Math.PI;
    const headingY = Math.atan2(vY.x, -vY.z) * 180 / Math.PI;
    
    yaws.push({ x: headingX, y: headingY, z: headingZ });
    transY.push(worldP.y);
    transX.push(worldP.x);
  }
  
  // Calculate ranges for headings
  for (const ax of ['x', 'y', 'z']) {
    const vals = yaws.map(y => y[ax]);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    console.log(`  Local ${ax.toUpperCase()} axis horizontal heading: min=${min.toFixed(2)}°, max=${max.toFixed(2)}°, range=${(max - min).toFixed(2)}°`);
  }
  
  const minY = Math.min(...transY);
  const maxY = Math.max(...transY);
  console.log(`  Pelvis vertical bounce: min=${minY.toFixed(3)}m, max=${maxY.toFixed(3)}m, range=${((maxY - minY)*100).toFixed(2)}cm`);
  
  const minX = Math.min(...transX);
  const maxX = Math.max(...transX);
  console.log(`  Pelvis lateral sway: min=${minX.toFixed(3)}m, max=${maxX.toFixed(3)}m, range=${((maxX - minX)*100).toFixed(2)}cm`);
}
