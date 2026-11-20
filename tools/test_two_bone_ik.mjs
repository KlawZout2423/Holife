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
  const obj = new THREE.Bone();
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

const lThigh = nodes.find(n => n.name === 'Bip01 L Thigh');
const lCalf = nodes.find(n => n.name === 'Bip01 L Calf');
const lFoot = nodes.find(n => n.name === 'Bip01 L Foot');

frame.updateMatrixWorld(true);

/**
 * Standard Robust 3D Two-Bone IK for Three.js Bone hierarchy
 * bone0: Thigh (hip)
 * bone1: Calf (knee)
 * bone2: Foot (ankle)
 * targetWorldPos: desired world position of bone2
 */
export function solveTwoBoneIK(bone0, bone1, bone2, targetWorldPos, poleVectorWorld = null) {
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  
  bone0.getWorldPosition(pA);
  bone1.getWorldPosition(pB);
  bone2.getWorldPosition(pC);
  
  const len0 = pA.distanceTo(pB);
  const len1 = pB.distanceTo(pC);
  const maxReach = (len0 + len1) * 0.9999;
  const minReach = Math.abs(len0 - len1) * 1.0001;
  
  const targetDir = new THREE.Vector3().subVectors(targetWorldPos, pA);
  let targetDist = targetDir.length();
  if (targetDist < 1e-4) return;
  targetDist = THREE.MathUtils.clamp(targetDist, minReach, maxReach);
  const targetDirNorm = targetDir.clone().normalize();
  
  // Current vectors
  const curAB = new THREE.Vector3().subVectors(pB, pA).normalize();
  const curBC = new THREE.Vector3().subVectors(pC, pB).normalize();
  
  // Bend normal from existing pose (pole direction)
  let bendNormal = new THREE.Vector3().crossVectors(curAB, curBC);
  if (bendNormal.lengthSq() < 1e-6) {
    bendNormal = poleVectorWorld ? new THREE.Vector3().crossVectors(curAB, poleVectorWorld).normalize() : new THREE.Vector3(1, 0, 0);
  } else {
    bendNormal.normalize();
  }
  
  // Solve angles
  // alpha: angle at pA between targetDir and new AB
  const cosAlpha = THREE.MathUtils.clamp((len0 * len0 + targetDist * targetDist - len1 * len1) / (2 * len0 * targetDist), -1, 1);
  const alpha = Math.acos(cosAlpha);
  
  // beta: angle at pB between new BA and new BC
  const cosBeta = THREE.MathUtils.clamp((len0 * len0 + len1 * len1 - targetDist * targetDist) / (2 * len0 * len1), -1, 1);
  const beta = Math.acos(cosBeta);
  
  // New desired direction of AB:
  // Rotate targetDir by alpha around bendNormal
  const newAB = targetDirNorm.clone().applyAxisAngle(bendNormal, alpha);
  // New desired direction of BC:
  // Rotate newAB by (PI - beta) around bendNormal
  const newBC = newAB.clone().applyAxisAngle(bendNormal, -(Math.PI - beta));
  
  // Now apply rotations to bone0 and bone1
  // 1. Adjust bone0 (Thigh) so that curAB rotates to newAB
  const q0World = new THREE.Quaternion().setFromUnitVectors(curAB, newAB);
  
  // Convert q0World to bone0's parent coordinate frame:
  const parentWorldQ0 = new THREE.Quaternion();
  bone0.parent.getWorldQuaternion(parentWorldQ0);
  const invParentQ0 = parentWorldQ0.clone().invert();
  
  const q0Local = invParentQ0.clone().multiply(q0World).multiply(parentWorldQ0);
  bone0.quaternion.premultiply(q0Local);
  bone0.updateMatrixWorld(true);
  
  // 2. Adjust bone1 (Calf) so that current BC direction rotates to newBC
  bone1.getWorldPosition(pB);
  bone2.getWorldPosition(pC);
  const curBC_updated = new THREE.Vector3().subVectors(pC, pB).normalize();
  
  const q1World = new THREE.Quaternion().setFromUnitVectors(curBC_updated, newBC);
  const parentWorldQ1 = new THREE.Quaternion();
  bone1.parent.getWorldQuaternion(parentWorldQ1);
  const invParentQ1 = parentWorldQ1.clone().invert();
  
  const q1Local = invParentQ1.clone().multiply(q1World).multiply(parentWorldQ1);
  bone1.quaternion.premultiply(q1Local);
  bone1.updateMatrixWorld(true);
}

const pFootInit = new THREE.Vector3();
lFoot.getWorldPosition(pFootInit);
const target = pFootInit.clone().add(new THREE.Vector3(0.01, -0.03, 0.04));
console.log('Target pos:', target);
solveTwoBoneIK(lThigh, lCalf, lFoot, target);

const pFootAfter = new THREE.Vector3();
lFoot.getWorldPosition(pFootAfter);
console.log('Foot pos after IK:', pFootAfter);
console.log('Error distance:', (pFootAfter.distanceTo(target) * 1000).toFixed(4), 'mm');
