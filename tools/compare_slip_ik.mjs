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

function solveTwoBoneIK(bone0, bone1, bone2, targetWorld, rootFrame = frame) {
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  bone0.getWorldPosition(pA);
  bone1.getWorldPosition(pB);
  
  const len0 = pA.distanceTo(pB);
  const len1 = pB.distanceTo(bone2.getWorldPosition(new THREE.Vector3()));
  const maxReach = (len0 + len1) * 0.999;
  const minReach = Math.abs(len0 - len1) * 1.001;
  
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
  bone0.parent.getWorldQuaternion(pQ0);
  bone0.quaternion.premultiply(pQ0.clone().invert().multiply(q0World).multiply(pQ0));
  rootFrame.updateMatrixWorld(true);
  
  // Rotate calf
  const pB_new = new THREE.Vector3();
  const pC_new = new THREE.Vector3();
  bone1.getWorldPosition(pB_new);
  bone2.getWorldPosition(pC_new);
  const curBC_new = pC_new.clone().sub(pB_new).normalize();
  
  const q1World = new THREE.Quaternion().setFromUnitVectors(curBC_new, desiredBC);
  const pQ1 = new THREE.Quaternion();
  bone1.parent.getWorldQuaternion(pQ1);
  bone1.quaternion.premultiply(pQ1.clone().invert().multiply(q1World).multiply(pQ1));
  rootFrame.updateMatrixWorld(true);
}

const footfall = { Walk: 0.65, Run: 0.75, Sprint: 0.733 };

function runSimulation(withIK, speed, totalTime = 2.0, dt = 1/60) {
  let playerZ = 0;
  let phase = 0;
  const w = locomotionWeights(speed);
  const primaryClip = w.Sprint > 0.5 ? 'Sprint' : (w.Run > 0.5 ? 'Run' : 'Walk');
  const anim = animTracks.get(primaryClip);
  
  const steps = Math.floor(totalTime / dt);
  
  // Plant tracking
  let lPlanted = false;
  let rPlanted = false;
  const lPlantWorld = new THREE.Vector3();
  const rPlantWorld = new THREE.Vector3();
  
  const pL = new THREE.Vector3();
  const pR = new THREE.Vector3();
  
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
    
    lFoot.getWorldPosition(pL);
    rFoot.getWorldPosition(pR);
    
    // Ground height threshold: 12.5 cm in character local frame
    const groundThreshold = 0.125;
    
    // Left Foot Plant logic
    // Stance window: when foot Y is near ground and not moving high
    const lNearGround = (pL.y <= groundThreshold);
    const rNearGround = (pR.y <= groundThreshold);
    
    if (withIK) {
      // Left foot
      if (lNearGround) {
        if (!lPlanted) {
          lPlanted = true;
          lPlantWorld.copy(pL);
        }
        // Check if leg reach is exceeded:
        const hipPos = new THREE.Vector3();
        lThigh.getWorldPosition(hipPos);
        if (hipPos.distanceTo(lPlantWorld) > 0.76) {
          lPlanted = false; // lift off
        } else {
          solveTwoBoneIK(lThigh, lCalf, lFoot, lPlantWorld, frame);
        }
      } else {
        lPlanted = false;
      }
      
      // Right foot
      if (rNearGround) {
        if (!rPlanted) {
          rPlanted = true;
          rPlantWorld.copy(pR);
        }
        const hipPos = new THREE.Vector3();
        rThigh.getWorldPosition(hipPos);
        if (hipPos.distanceTo(rPlantWorld) > 0.76) {
          rPlanted = false; // lift off
        } else {
          solveTwoBoneIK(rThigh, rCalf, rFoot, rPlantWorld, frame);
        }
      } else {
        rPlanted = false;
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
      lPlanted,
      rPlanted,
      lNearGround,
      rNearGround
    });
  }
  
  // Calculate slip during genuine stance:
  // When the foot is planted (or should be planted during stance)
  const slips = [];
  for (let i = 0; i < footRecords.length - 1; i++) {
    const cur = footRecords[i];
    const nxt = footRecords[i + 1];
    // Left foot: genuine stance when both frames are in ground contact
    if (cur.lNearGround && nxt.lNearGround) {
      const vZ = Math.abs((nxt.lZ - cur.lZ) / dt);
      slips.push(vZ);
      if (vZ > 3.0) {
        console.log(`[High Slip L] t=${cur.t.toFixed(3)}: curZ=${cur.lZ.toFixed(3)}, nxtZ=${nxt.lZ.toFixed(3)}, vZ=${vZ.toFixed(3)} m/s, curY=${(cur.lY*100).toFixed(1)}cm, nxtY=${(nxt.lY*100).toFixed(1)}cm, curPlanted=${cur.lPlanted}, nxtPlanted=${nxt.lPlanted}`);
      }
    }
    // Right foot
    if (cur.rNearGround && nxt.rNearGround) {
      const vZ = Math.abs((nxt.rZ - cur.rZ) / dt);
      slips.push(vZ);
    }
  }
  
  const avgSlip = slips.reduce((a, b) => a + b, 0) / (slips.length || 1);
  const peakSlip = Math.max(...slips, 0);
  return { avgSlip, peakSlip, count: slips.length };
}

console.log('=== Jog (3.2 m/s) ===');
const jogBase = runSimulation(false, 3.2);
const jogIK = runSimulation(true, 3.2);
console.log(`Baseline: Avg slip = ${jogBase.avgSlip.toFixed(3)} m/s, Peak slip = ${jogBase.peakSlip.toFixed(3)} m/s`);
console.log(`With IK:  Avg slip = ${jogIK.avgSlip.toFixed(3)} m/s, Peak slip = ${jogIK.peakSlip.toFixed(3)} m/s`);

console.log('\n=== Sprint (6.0 m/s) ===');
const sprintBase = runSimulation(false, 6.0);
const sprintIK = runSimulation(true, 6.0);
console.log(`Baseline: Avg slip = ${sprintBase.avgSlip.toFixed(3)} m/s, Peak slip = ${sprintBase.peakSlip.toFixed(3)} m/s`);
console.log(`With IK:  Avg slip = ${sprintIK.avgSlip.toFixed(3)} m/s, Peak slip = ${sprintIK.peakSlip.toFixed(3)} m/s`);

console.log('\n=== Walk (1.25 m/s) ===');
const walkBase = runSimulation(false, 1.25);
const walkIK = runSimulation(true, 1.25);
console.log(`Baseline: Avg slip = ${walkBase.avgSlip.toFixed(3)} m/s, Peak slip = ${walkBase.peakSlip.toFixed(3)} m/s`);
console.log(`With IK:  Avg slip = ${walkIK.avgSlip.toFixed(3)} m/s, Peak slip = ${walkIK.peakSlip.toFixed(3)} m/s`);
