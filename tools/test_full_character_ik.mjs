import * as fs from 'fs';
import * as THREE from 'three';
import { locomotionWeights, cycleRate, STRIDE } from '../src/character.ts';

const buffer = fs.readFileSync('public/models/male_adult_12.glb');
const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer.buffer.slice(buffer.byteOffset + 20, buffer.byteOffset + 20 + new DataView(buffer.buffer, buffer.byteOffset).getUint32(12, true)))));
const binChunkOffset = 20 + new DataView(buffer.buffer, buffer.byteOffset).getUint32(12, true);
const binBytes = new Uint8Array(buffer.buffer, buffer.byteOffset + binChunkOffset + 8);

function getAccessorData(accIndex) {
  const acc = gltf.accessors[accIndex];
  const bv = gltf.bufferViews[acc.bufferView];
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  return new Float32Array(binBytes.buffer, binBytes.byteOffset + byteOffset, acc.count * (acc.type === 'VEC4' ? 4 : (acc.type === 'VEC3' ? 3 : 1)));
}

const nodes = gltf.nodes.map(n => {
  const obj = new THREE.Bone();
  obj.name = n.name;
  if (n.translation) obj.position.set(...n.translation);
  if (n.rotation) obj.quaternion.set(...n.rotation);
  if (n.scale) obj.scale.set(...n.scale);
  return obj;
});

gltf.nodes.forEach((n, idx) => { if (n.children) n.children.forEach(cIdx => nodes[idx].add(nodes[cIdx])); });
const frame = new THREE.Group(); frame.rotation.y = Math.PI; frame.add(nodes.find(n => n.name === 'Bip01'));
frame.updateMatrixWorld(true);

const lThigh = nodes.find(n => n.name === 'Bip01 L Thigh');
const lCalf = nodes.find(n => n.name === 'Bip01 L Calf');
const lFoot = nodes.find(n => n.name === 'Bip01 L Foot');

const rThigh = nodes.find(n => n.name === 'Bip01 R Thigh');
const rCalf = nodes.find(n => n.name === 'Bip01 R Calf');
const rFoot = nodes.find(n => n.name === 'Bip01 R Foot');

const animTracks = new Map();
for (const anim of gltf.animations) {
  const tracks = [];
  for (const ch of anim.channels) {
    const node = nodes[ch.target.node];
    const sampler = anim.samplers[ch.sampler];
    tracks.push({
      node, path: ch.target.path,
      times: getAccessorData(sampler.input),
      values: getAccessorData(sampler.output)
    });
  }
  const duration = Math.max(...tracks.map(t => t.times[t.times.length - 1]));
  animTracks.set(anim.name, { tracks, duration });
}

function solveTwoBoneIK(bone0, bone1, bone2, targetWorld, weight = 1.0) {
  if (weight <= 0) return;
  const q0Orig = bone0.quaternion.clone();
  const q1Orig = bone1.quaternion.clone();
  
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  bone0.getWorldPosition(pA);
  bone1.getWorldPosition(pB);
  
  const len0 = pA.distanceTo(pB);
  const len1 = pB.distanceTo(bone2.getWorldPosition(new THREE.Vector3()));
  const maxReach = (len0 + len1) * 0.9995;
  const minReach = Math.abs(len0 - len1) * 1.0005;
  
  const toTarget = targetWorld.clone().sub(pA);
  let dist = toTarget.length();
  dist = THREE.MathUtils.clamp(dist, minReach, maxReach);
  const targetDirNorm = toTarget.clone().normalize();
  const effectiveTarget = pA.clone().addScaledVector(targetDirNorm, dist);
  
  const curAB = pB.clone().sub(pA).normalize();
  const curPole = pB.clone().sub(pA);
  let planeNormal = new THREE.Vector3().crossVectors(targetDirNorm, curPole);
  if (planeNormal.lengthSq() < 1e-6) planeNormal = new THREE.Vector3(1, 0, 0);
  else planeNormal.normalize();
  
  let bendDir = new THREE.Vector3().crossVectors(planeNormal, targetDirNorm).normalize();
  if (bendDir.dot(curPole) < 0) bendDir.negate();
  
  const cosAlpha = THREE.MathUtils.clamp((len0 * len0 + dist * dist - len1 * len1) / (2 * len0 * dist), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
  
  const desiredKnee = pA.clone().addScaledVector(targetDirNorm, len0 * cosAlpha).addScaledVector(bendDir, len0 * sinAlpha);
  const desiredAB = desiredKnee.clone().sub(pA).normalize();
  const desiredBC = effectiveTarget.clone().sub(desiredKnee).normalize();
  
  // Rotate thigh
  const q0World = new THREE.Quaternion().setFromUnitVectors(curAB, desiredAB);
  const pQ0 = new THREE.Quaternion();
  bone0.parent?.getWorldQuaternion(pQ0);
  bone0.quaternion.premultiply(pQ0.clone().invert().multiply(q0World).multiply(pQ0));
  frame.updateMatrixWorld(true);
  
  // Rotate calf
  const pB_new = new THREE.Vector3();
  const pC_new = new THREE.Vector3();
  bone1.getWorldPosition(pB_new);
  bone2.getWorldPosition(pC_new);
  const curBC_new = pC_new.clone().sub(pB_new).normalize();
  
  const q1World = new THREE.Quaternion().setFromUnitVectors(curBC_new, desiredBC);
  const pQ1 = new THREE.Quaternion();
  bone1.parent?.getWorldQuaternion(pQ1);
  bone1.quaternion.premultiply(pQ1.clone().invert().multiply(q1World).multiply(pQ1));
  
  if (weight < 1.0) {
    const targetQ0 = bone0.quaternion.clone();
    const targetQ1 = bone1.quaternion.clone();
    bone0.quaternion.copy(q0Orig).slerp(targetQ0, weight);
    bone1.quaternion.copy(q1Orig).slerp(targetQ1, weight);
  }
  frame.updateMatrixWorld(true);
}

function setPose(animName, time) {
  const anim = animTracks.get(animName);
  for (const tr of anim.tracks) {
    let idx = 0;
    while (idx < tr.times.length - 1 && tr.times[idx + 1] <= time) idx++;
    const t0 = tr.times[idx];
    const t1 = tr.times[idx + 1] ?? t0;
    const alpha = t1 > t0 ? (time - t0) / (t1 - t0) : 0;
    const nextIdx = (idx + 1) < tr.times.length ? (idx + 1) : 0;
    if (tr.path === 'translation') {
      const x = tr.values[idx*3] * (1 - alpha) + tr.values[nextIdx*3] * alpha;
      const y = tr.values[idx*3+1] * (1 - alpha) + tr.values[nextIdx*3+1] * alpha;
      const z = tr.values[idx*3+2] * (1 - alpha) + tr.values[nextIdx*3+2] * alpha;
      tr.node.position.set(x, y, z);
    } else if (tr.path === 'rotation') {
      const q0 = new THREE.Quaternion(tr.values[idx*4], tr.values[idx*4+1], tr.values[idx*4+2], tr.values[idx*4+3]);
      const q1 = new THREE.Quaternion(tr.values[nextIdx*4], tr.values[nextIdx*4+1], tr.values[nextIdx*4+2], tr.values[nextIdx*4+3]);
      tr.node.quaternion.copy(q0).slerp(q1, alpha);
    }
  }
}

const footfall = { Walk: 0.65, Run: 0.75, Sprint: 0.733 };

function simulate(withIK, speed, totalTime = 2.0, dt = 1/60) {
  let playerZ = 0;
  let phase = 0;
  const w = locomotionWeights(speed);
  const primaryClip = w.Sprint > 0.5 ? 'Sprint' : (w.Run > 0.5 ? 'Run' : 'Walk');
  const anim = animTracks.get(primaryClip);
  
  const steps = Math.floor(totalTime / dt);
  
  const plantL = { planted: false, worldPos: new THREE.Vector3(), weight: 0 };
  const plantR = { planted: false, worldPos: new THREE.Vector3(), weight: 0 };
  
  const footRecords = [];
  
  for (let s = 0; s < steps; s++) {
    const rate = cycleRate(speed, w, STRIDE);
    phase = (phase + rate * dt) % 1;
    playerZ -= speed * dt;
    
    // Evaluate clip pose
    const clipTime = ((phase + footfall[primaryClip]) % 1) * anim.duration;
    setPose(primaryClip, clipTime);
    frame.position.z = playerZ;
    frame.updateMatrixWorld(true);
    
    const pL = new THREE.Vector3();
    const pR = new THREE.Vector3();
    lFoot.getWorldPosition(pL);
    rFoot.getWorldPosition(pR);
    
    // Height relative to player base
    const touchY = 0.140;
    const isContactL = (pL.y <= touchY);
    const isContactR = (pR.y <= touchY);
    
    if (withIK) {
      // Left leg
      const pHipL = new THREE.Vector3(); lThigh.getWorldPosition(pHipL);
      if (isContactL) {
        if (!plantL.planted) {
          plantL.planted = true;
          plantL.worldPos.copy(pL);
        }
        const dHip = pHipL.distanceTo(plantL.worldPos);
        if (dHip > 0.79) {
          plantL.planted = false;
        }
      } else {
        plantL.planted = false;
      }
      const targetWeightL = plantL.planted ? 1 : 0;
      plantL.weight += (targetWeightL - plantL.weight) * Math.min(1, 30 * dt);
      if (plantL.weight > 0.01) {
        solveTwoBoneIK(lThigh, lCalf, lFoot, plantL.worldPos, plantL.weight);
      }
      
      // Right leg
      const pHipR = new THREE.Vector3(); rThigh.getWorldPosition(pHipR);
      if (isContactR) {
        if (!plantR.planted) {
          plantR.planted = true;
          plantR.worldPos.copy(pR);
        }
        if (pHipR.distanceTo(plantR.worldPos) > 0.79) {
          plantR.planted = false;
        }
      } else {
        plantR.planted = false;
      }
      const targetWeightR = plantR.planted ? 1 : 0;
      plantR.weight += (targetWeightR - plantR.weight) * Math.min(1, 30 * dt);
      if (plantR.weight > 0.01) {
        solveTwoBoneIK(rThigh, rCalf, rFoot, plantR.worldPos, plantR.weight);
      }
    }
    
    lFoot.getWorldPosition(pL);
    rFoot.getWorldPosition(pR);
    
    footRecords.push({
      t: s * dt,
      lY: pL.y,
      lZ: pL.z,
      rY: pR.y,
      rZ: pR.z,
      isContactL,
      isContactR
    });
  }
  
  // Calculate slip during stance (when feet are in ground contact):
  const slips = [];
  for (let i = 0; i < footRecords.length - 1; i++) {
    const cur = footRecords[i];
    const nxt = footRecords[i + 1];
    if (cur.isContactL && nxt.isContactL) {
      slips.push(Math.abs((nxt.lZ - cur.lZ) / dt));
    }
    if (cur.isContactR && nxt.isContactR) {
      slips.push(Math.abs((nxt.rZ - cur.rZ) / dt));
    }
  }
  const avg = slips.reduce((a, b) => a + b, 0) / (slips.length || 1);
  const peak = Math.max(...slips, 0);
  return { avg, peak, count: slips.length };
}

console.log('=== STANCE FOOT SLIP COMPARISON ===');
for (const [name, speed] of [['Walk', 1.25], ['Jog', 3.2], ['Sprint', 6.0]]) {
  const base = simulate(false, speed);
  const ik = simulate(true, speed);
  console.log(`\n${name} (${speed} m/s):`);
  console.log(`  Without IK: Avg slip = ${base.avg.toFixed(4)} m/s, Peak slip = ${base.peak.toFixed(4)} m/s`);
  console.log(`  WITH IK:    Avg slip = ${ik.avg.toFixed(4)} m/s, Peak slip = ${ik.peak.toFixed(4)} m/s (frames: ${ik.count})`);
}
