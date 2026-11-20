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

// Build node hierarchy in Three.js
const nodes = gltf.nodes.map(n => {
  const obj = new THREE.Group();
  obj.name = n.name;
  if (n.translation) obj.position.set(...n.translation);
  if (n.rotation) obj.quaternion.set(...n.rotation);
  if (n.scale) obj.scale.set(...n.scale);
  return obj;
});

// Parent nodes
gltf.nodes.forEach((n, idx) => {
  if (n.children) {
    n.children.forEach(cIdx => nodes[idx].add(nodes[cIdx]));
  }
});

// Find root node (Bip01)
const root = nodes.find(n => n.name === 'Bip01');
const frame = new THREE.Group();
// In character.ts: probe.rotation.y = Math.PI
frame.rotation.y = Math.PI;
frame.add(root);

const lFoot = nodes.find(n => n.name === 'Bip01 L Foot');
const rFoot = nodes.find(n => n.name === 'Bip01 R Foot');
const pelvis = nodes.find(n => n.name === 'Bip01 Pelvis');

for (const animName of ['Run', 'Sprint', 'Walk']) {
  const anim = gltf.animations.find(a => a.name === animName);
  
  // Build tracks
  const tracks = [];
  for (const ch of anim.channels) {
    const node = nodes[ch.target.node];
    const sampler = anim.samplers[ch.sampler];
    const times = getAccessorData(sampler.input);
    const values = getAccessorData(sampler.output);
    tracks.push({
      node,
      path: ch.target.path,
      times,
      values
    });
  }
  
  const duration = Math.max(...tracks.map(t => t.times[t.times.length - 1]));
  const N = 60;
  console.log(`\n=================== ${animName} (duration: ${duration.toFixed(3)}s) ===================`);
  
  const samplePose = (t) => {
    for (const tr of tracks) {
      // Find keyframe interval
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
          tr.values[idx * 4 + 0],
          tr.values[idx * 4 + 1],
          tr.values[idx * 4 + 2],
          tr.values[idx * 4 + 3]
        );
        const q1 = new THREE.Quaternion(
          tr.values[(idx + 1) * 4 + 0] ?? q0.x,
          tr.values[(idx + 1) * 4 + 1] ?? q0.y,
          tr.values[(idx + 1) * 4 + 2] ?? q0.z,
          tr.values[(idx + 1) * 4 + 3] ?? q0.w
        );
        tr.node.quaternion.copy(q0).slerp(q1, alpha);
      }
    }
    frame.updateMatrixWorld(true);
  };
  
  // Sample trajectory of feet
  const traj = [];
  const pL = new THREE.Vector3();
  const pR = new THREE.Vector3();
  const pPelvis = new THREE.Vector3();
  
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * duration;
    samplePose(t);
    lFoot.getWorldPosition(pL);
    rFoot.getWorldPosition(pR);
    pelvis.getWorldPosition(pPelvis);
    
    traj.push({
      t,
      normT: i / N,
      lY: pL.y,
      lZ: pL.z, // In character space: forward is -Z, backward is +Z
      rY: pR.y,
      rZ: pR.z,
      pelvisY: pPelvis.y
    });
  }
  
  // Find minimum Y (ground contact level)
  const minY = Math.min(...traj.map(p => Math.min(p.lY, p.rY)));
  console.log(`Ground contact level minY: ${minY.toFixed(4)}m`);
  
  // Stance contact threshold (within 4 cm of ground)
  const threshold = minY + 0.04;
  
  // For each frame, compute velocity dz/dt of left foot in character space
  console.log(`\nFrame samples during stance (when foot Y <= threshold ${(threshold*100).toFixed(1)} cm):`);
  const stanceFrames = [];
  for (let i = 0; i < N; i++) {
    const curr = traj[i];
    const next = traj[i + 1];
    const dt = next.t - curr.t;
    // dz: movement in character space. Forward movement is negative dZ.
    // When foot moves backward relative to root (propelling body forward), dZ is POSITIVE!
    const lVz = (next.lZ - curr.lZ) / dt;
    const isStance = curr.lY <= threshold;
    if (isStance) {
      stanceFrames.push({ normT: curr.normT, lY: curr.lY, lZ: curr.lZ, lVz });
    }
  }
  
  const stanceVz = stanceFrames.map(f => f.lVz);
  const avgStanceVz = stanceVz.reduce((a, b) => a + b, 0) / (stanceVz.length || 1);
  const minStanceVz = Math.min(...stanceVz);
  const maxStanceVz = Math.max(...stanceVz);
  
  console.log(`Stance frames count: ${stanceFrames.length} / ${N} (${(stanceFrames.length / N * 100).toFixed(1)}% duty factor)`);
  console.log(`Foot relative backward velocity during stance:`);
  console.log(`  Average Vz: ${avgStanceVz.toFixed(3)} m/s`);
  console.log(`  Min Vz: ${minStanceVz.toFixed(3)} m/s`);
  console.log(`  Max Vz: ${maxStanceVz.toFixed(3)} m/s`);
  
  // Show stance frame by frame
  console.log(`Stance intervals (normalized cycle 0..1):`);
  for (const sf of stanceFrames) {
    console.log(`  t=${sf.normT.toFixed(3)}: footY=${(sf.lY*100).toFixed(1)}cm, footZ=${sf.lZ.toFixed(3)}m, backwardV=${sf.lVz.toFixed(3)} m/s`);
  }
}
