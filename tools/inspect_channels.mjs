import fs from 'node:fs';
import * as THREE from 'three';

// Let's inspect GLTF animation channels vs node names
const buf = fs.readFileSync('public/models/male_adult_12.glb');
const chunk0Length = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.toString('utf8', 20, 20 + chunk0Length));

const runAnim = gltf.animations.find(a => a.name === 'Run');
console.log('Total channels in Run:', runAnim.channels.length);

const targets = runAnim.channels.map(c => {
  const node = gltf.nodes[c.target.node];
  return {
    nodeId: c.target.node,
    nodeName: node?.name,
    path: c.target.path
  };
});

console.log('Channels targeting Pelvis:');
console.log(targets.filter(t => t.nodeName?.includes('Pelvis')));

console.log('Channels targeting Spine:');
console.log(targets.filter(t => t.nodeName?.includes('Spine')));

console.log('Channels targeting Thigh / Leg:');
console.log(targets.filter(t => t.nodeName?.includes('Thigh') || t.nodeName?.includes('Calf') || t.nodeName?.includes('Foot')));
