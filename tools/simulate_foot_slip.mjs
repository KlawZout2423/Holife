import * as fs from 'fs';
import * as THREE from 'three';
import { locomotionWeights, cycleRate, STRIDE } from '../src/character.ts';
import { GAIT_SPEED } from '../src/locomotion.ts';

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

// Build node hierarchy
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

// Build animation tracks map
const animTracks = new Map();
for (const anim of gltf.animations) {
  const tracks = [];
  for (const ch of anim.channels) {
    const node = nodes[ch.target.node];
    const sampler = anim.samplers[ch.sampler];
    const times = getAccessorData(sampler.input);
    const values = getAccessorData(sampler.output);
    tracks.push({ node, path: ch.target.path, times, values });
  }
  const duration = Math.max(...tracks.map(t => t.times[t.times.length - 1]));
  animTracks.set(anim.name, { tracks, duration });
}

// Compute footfall for each clip (same as measure in character.ts)
const footfall = { Walk: 0, Run: 0, Sprint: 0 };
const v = new THREE.Vector3();

function setPose(animName, time) {
  const anim = animTracks.get(animName);
  for (const tr of anim.tracks) {
    let idx = 0;
    while (idx < tr.times.length - 1 && tr.times[idx + 1] <= time) idx++;
    const t0 = tr.times[idx];
    const t1 = tr.times[idx + 1] ?? t0;
    const alpha = t1 > t0 ? (time - t0) / (t1 - t0) : 0;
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
}

// Measure footfall
for (const c of ['Walk', 'Run', 'Sprint']) {
  const anim = animTracks.get(c);
  let best = Infinity;
  const N = 60;
  for (let i = 0; i < N; i++) {
    setPose(c, (i / N) * anim.duration);
    frame.updateMatrixWorld(true);
    lFoot.getWorldPosition(v);
    if (v.z < best) {
      best = v.z;
      footfall[c] = i / N;
    }
  }
}
console.log('Measured footfalls:', footfall);

// Now simulate character walking/running along Z axis in world:
// Character starts at world Z = 0, moves forward in -Z direction:
function simulateMovement(speed, totalTime = 2.0, dt = 1/60) {
  let playerZ = 0;
  let phase = 0;
  const w = locomotionWeights(speed);
  
  // Find which clip is active (or primary)
  const primaryClip = w.Sprint > 0.5 ? 'Sprint' : (w.Run > 0.5 ? 'Run' : 'Walk');
  const anim = animTracks.get(primaryClip);
  
  const steps = Math.floor(totalTime / dt);
  const footRecords = [];
  
  for (let s = 0; s < steps; s++) {
    const rate = cycleRate(speed, w, STRIDE);
    phase = (phase + rate * dt) % 1;
    playerZ -= speed * dt; // moves forward (-Z)
    
    // Evaluate clip pose at calculated time
    const clipTime = ((phase + footfall[primaryClip]) % 1) * anim.duration;
    setPose(primaryClip, clipTime);
    frame.position.z = playerZ;
    frame.updateMatrixWorld(true);
    
    const pL = new THREE.Vector3();
    const pR = new THREE.Vector3();
    lFoot.getWorldPosition(pL);
    rFoot.getWorldPosition(pR);
    
    footRecords.push({
      t: s * dt,
      phase,
      playerZ,
      lY: pL.y,
      lZ: pL.z, // World Z
      rY: pR.y,
      rZ: pR.z  // World Z
    });
  }
  
  // Analyze foot world speed d(worldZ)/dt during stance
  const minY = Math.min(...footRecords.map(r => Math.min(r.lY, r.rY)));
  const threshold = minY + 0.04;
  
  const slipsL = [];
  const slipsR = [];
  
  for (let i = 0; i < footRecords.length - 1; i++) {
    const cur = footRecords[i];
    const nxt = footRecords[i + 1];
    if (cur.lY <= threshold) {
      // In world space, if foot is planted, dZ should be 0!
      const vWorldZ = (nxt.lZ - cur.lZ) / dt;
      slipsL.push({ t: cur.t, vSlip: Math.abs(vWorldZ), signedV: vWorldZ, y: cur.lY });
    }
    if (cur.rY <= threshold) {
      const vWorldZ = (nxt.rZ - cur.rZ) / dt;
      slipsR.push({ t: cur.t, vSlip: Math.abs(vWorldZ), signedV: vWorldZ, y: cur.rY });
    }
  }
  
  const allSlips = [...slipsL, ...slipsR];
  const avgSlip = allSlips.reduce((a, b) => a + b.vSlip, 0) / (allSlips.length || 1);
  const peakSlip = Math.max(...allSlips.map(s => s.vSlip));
  
  console.log(`\nSpeed = ${speed} m/s (${primaryClip}):`);
  console.log(`  Stance contact threshold: ${(threshold * 100).toFixed(1)} cm`);
  console.log(`  Left stance frames: ${slipsL.length}, Right stance frames: ${slipsR.length}`);
  console.log(`  Average world foot slip during stance: ${avgSlip.toFixed(3)} m/s`);
  console.log(`  Peak world foot slip during stance: ${peakSlip.toFixed(3)} m/s`);
  
  // Show signed velocities during a stance phase:
  if (slipsL.length > 0) {
    console.log(`  Sample Left foot stance velocities (first 10):`);
    for (const s of slipsL.slice(0, 10)) {
      console.log(`    t=${s.t.toFixed(3)}s: world slip=${s.signedV.toFixed(3)} m/s (y=${(s.y*100).toFixed(1)}cm)`);
    }
  }
}

simulateMovement(1.25); // Walk
simulateMovement(3.2);  // Jog
simulateMovement(6.0);  // Sprint
