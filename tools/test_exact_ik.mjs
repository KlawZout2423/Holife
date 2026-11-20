import * as fs from 'fs';
import * as THREE from 'three';

const buffer = fs.readFileSync('public/models/male_adult_12.glb');
const gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer.buffer.slice(buffer.byteOffset + 20, buffer.byteOffset + 20 + new DataView(buffer.buffer, buffer.byteOffset).getUint32(12, true)))));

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

export function solveTwoBoneIK(bone0, bone1, bone2, targetWorld, rootFrame = frame) {
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  bone0.getWorldPosition(pA);
  bone1.getWorldPosition(pB);
  bone2.getWorldPosition(pC);
  
  const len0 = pA.distanceTo(pB);
  const len1 = pB.distanceTo(pC);
  const maxReach = (len0 + len1) * 0.9995;
  const minReach = Math.abs(len0 - len1) * 1.0005;
  
  const toTarget = targetWorld.clone().sub(pA);
  let dist = toTarget.length();
  dist = THREE.MathUtils.clamp(dist, minReach, maxReach);
  const targetDirNorm = toTarget.clone().normalize();
  const effectiveTarget = pA.clone().addScaledVector(targetDirNorm, dist);
  
  // Natural knee pole vector
  const curAB = pB.clone().sub(pA).normalize();
  const curPole = pB.clone().sub(pA);
  let planeNormal = new THREE.Vector3().crossVectors(targetDirNorm, curPole);
  if (planeNormal.lengthSq() < 1e-6) {
    planeNormal = new THREE.Vector3(1, 0, 0);
  } else {
    planeNormal.normalize();
  }
  
  let bendDir = new THREE.Vector3().crossVectors(planeNormal, targetDirNorm).normalize();
  if (bendDir.dot(curPole) < 0) bendDir.negate();
  
  const cosAlpha = THREE.MathUtils.clamp((len0 * len0 + dist * dist - len1 * len1) / (2 * len0 * dist), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));
  
  const desiredKnee = pA.clone().addScaledVector(targetDirNorm, len0 * cosAlpha).addScaledVector(bendDir, len0 * sinAlpha);
  const desiredAB = desiredKnee.clone().sub(pA).normalize();
  const desiredBC = effectiveTarget.clone().sub(desiredKnee).normalize();
  
  // Rotate bone0 (thigh)
  const q0World = new THREE.Quaternion().setFromUnitVectors(curAB, desiredAB);
  const pQ0 = new THREE.Quaternion();
  bone0.parent.getWorldQuaternion(pQ0);
  bone0.quaternion.premultiply(pQ0.clone().invert().multiply(q0World).multiply(pQ0));
  rootFrame.updateMatrixWorld(true);
  
  // Rotate bone1 (calf)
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

// Test on several realistic reachable target positions
const pFootInit = new THREE.Vector3();
lFoot.getWorldPosition(pFootInit);

const targets = [
  pFootInit.clone(),
  pFootInit.clone().add(new THREE.Vector3(0.01, -0.01, 0.05)),
  pFootInit.clone().add(new THREE.Vector3(-0.01, -0.02, 0.08)),
  pFootInit.clone().add(new THREE.Vector3(0.00, 0.02, -0.04)),
];

for (let i = 0; i < targets.length; i++) {
  // reset
  lThigh.quaternion.set(...gltf.nodes.find(n => n.name === 'Bip01 L Thigh').rotation);
  lCalf.quaternion.set(...gltf.nodes.find(n => n.name === 'Bip01 L Calf').rotation);
  frame.updateMatrixWorld(true);
  
  const t = targets[i];
  solveTwoBoneIK(lThigh, lCalf, lFoot, t, frame);
  const pEnd = new THREE.Vector3();
  lFoot.getWorldPosition(pEnd);
  
  const pA = new THREE.Vector3(); lThigh.getWorldPosition(pA);
  const len0 = pA.distanceTo(lCalf.getWorldPosition(new THREE.Vector3()));
  const len1 = lCalf.getWorldPosition(new THREE.Vector3()).distanceTo(pEnd);
  const maxReach = (len0 + len1) * 0.9995;
  const toT = t.clone().sub(pA);
  const effT = toT.length() > maxReach ? pA.clone().addScaledVector(toT.normalize(), maxReach) : t;
  
  console.log(`Target ${i}: error to target = ${(pEnd.distanceTo(t) * 1000).toFixed(4)} mm, error to reachable limit = ${(pEnd.distanceTo(effT) * 1000).toFixed(6)} mm`);
}
