import * as fs from 'fs';
import * as THREE from 'three';

// Read the GLB file directly
const buffer = fs.readFileSync('public/models/male_adult_12.glb');
const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);

// We can parse GLB chunk header to inspect JSON and binary chunks
const view = new DataView(arrayBuffer);
const magic = view.getUint32(0, true);
const version = view.getUint32(4, true);
const length = view.getUint32(8, true);

let chunk0Length = view.getUint32(12, true);
let chunk0Type = view.getUint32(16, true);
const jsonBytes = new Uint8Array(arrayBuffer, 20, chunk0Length);
const jsonStr = new TextDecoder().decode(jsonBytes);
const gltf = JSON.parse(jsonStr);

console.log('GLTF nodes:', gltf.nodes.length);
console.log('GLTF animations:', gltf.animations.map(a => a.name));

// Find Run animation
const runAnim = gltf.animations.find(a => a.name === 'Run');
console.log('\nRun animation channels count:', runAnim.channels.length);

// List channels affecting Bip01 or Pelvis
for (const ch of runAnim.channels) {
  const node = gltf.nodes[ch.target.node];
  if (node.name.includes('Pelvis') || node.name.includes('Bip01') || node.name.includes('Spine')) {
    const sampler = runAnim.samplers[ch.sampler];
    const inputAcc = gltf.accessors[sampler.input];
    const outputAcc = gltf.accessors[sampler.output];
    console.log(`Node: "${node.name}", path: "${ch.target.path}", sampler interp: "${sampler.interpolation}", keys: ${inputAcc.count}, output type: "${outputAcc.type}"`);
    if (outputAcc.min && outputAcc.max) {
      console.log(`  output min: [${outputAcc.min.map(v => v.toFixed(3))}], max: [${outputAcc.max.map(v => v.toFixed(3))}]`);
    }
  }
}
