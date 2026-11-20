import * as fs from 'fs';
import * as THREE from 'three';

const buffer = fs.readFileSync('public/models/male_adult_12.glb');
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

function testIK(signA, signB) {
  // Reset
  lThigh.quaternion.set(...gltf.nodes.find(n => n.name === 'Bip01 L Thigh').rotation);
  lCalf.quaternion.set(...gltf.nodes.find(n => n.name === 'Bip01 L Calf').rotation);
  frame.updateMatrixWorld(true);
  
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  lThigh.getWorldPosition(pA);
  lCalf.getWorldPosition(pB);
  lFoot.getWorldPosition(pC);
  
  const target = pC.clone().add(new THREE.Vector3(0.02, -0.04, 0.05));
  
  const len0 = pA.distanceTo(pB);
  const len1 = pB.distanceTo(pC);
  const targetDir = new THREE.Vector3().subVectors(target, pA);
  const targetDist = THREE.MathUtils.clamp(targetDir.length(), Math.abs(len0-len1)*1.001, (len0+len1)*0.999);
  targetDir.normalize();
  
  const curAB = new THREE.Vector3().subVectors(pB, pA).normalize();
  const curBC = new THREE.Vector3().subVectors(pC, pB).normalize();
  let bendNormal = new THREE.Vector3().crossVectors(curAB, curBC).normalize();
  
  const cosAlpha = THREE.MathUtils.clamp((len0*len0 + targetDist*targetDist - len1*len1)/(2*len0*targetDist), -1, 1);
  const alpha = Math.acos(cosAlpha);
  
  const cosBeta = THREE.MathUtils.clamp((len0*len0 + len1*len1 - targetDist*targetDist)/(2*len0*len1), -1, 1);
  const beta = Math.acos(cosBeta);
  
  const newAB = targetDir.clone().applyAxisAngle(bendNormal, signA * alpha);
  const newBC = newAB.clone().applyAxisAngle(bendNormal, signB * (Math.PI - beta));
  
  // Apply rotation to bone0
  const q0World = new THREE.Quaternion().setFromUnitVectors(curAB, newAB);
  const pQ0 = new THREE.Quaternion();
  lThigh.parent.getWorldQuaternion(pQ0);
  const q0Local = pQ0.clone().invert().multiply(q0World).multiply(pQ0);
  lThigh.quaternion.premultiply(q0Local);
  lThigh.updateMatrixWorld(true);
  
  // Apply rotation to bone1
  lCalf.getWorldPosition(pB);
  lFoot.getWorldPosition(pC);
  const curBC_new = new THREE.Vector3().subVectors(pC, pB).normalize();
  const q1World = new THREE.Quaternion().setFromUnitVectors(curBC_new, newBC);
  const pQ1 = new THREE.Quaternion();
  lCalf.parent.getWorldQuaternion(pQ1);
  const q1Local = pQ1.clone().invert().multiply(q1World).multiply(pQ1);
  lCalf.quaternion.premultiply(q1Local);
  lCalf.updateMatrixWorld(true);
  
  const pEnd = new THREE.Vector3();
  lFoot.getWorldPosition(pEnd);
  console.log(`signA: ${signA}, signB: ${signB} => error: ${(pEnd.distanceTo(target)*1000).toFixed(3)} mm`);
}

testIK(1, 1);
testIK(1, -1);
testIK(-1, 1);
testIK(-1, -1);
