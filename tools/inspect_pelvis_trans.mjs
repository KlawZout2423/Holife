import fs from 'node:fs';

const buf = fs.readFileSync('public/models/male_adult_12.glb');
const chunk0Length = buf.readUInt32LE(12);
const jsonText = buf.toString('utf8', 20, 20 + chunk0Length);
const gltf = JSON.parse(jsonText);

const chunk1Offset = 20 + chunk0Length;
const chunk1Length = buf.readUInt32LE(chunk1Offset);
const binBuf = buf.subarray(chunk1Offset + 8, chunk1Offset + 8 + chunk1Length);

function getAccessorValues(accessorIndex) {
  const acc = gltf.accessors[accessorIndex];
  const bv = gltf.bufferViews[acc.bufferView];
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const count = acc.count;
  let numComponents = acc.type === 'VEC3' ? 3 : (acc.type === 'VEC4' ? 4 : 1);
  return Array.from(new Float32Array(binBuf.buffer, binBuf.byteOffset + byteOffset, count * numComponents));
}

const anim = gltf.animations.find(a => a.name === 'Run');
const pelvisNode = gltf.nodes.findIndex(n => n.name === 'Bip01 Pelvis');
const transChan = anim.channels.find(c => c.target.node === pelvisNode && c.target.path === 'translation');
const sampler = anim.samplers[transChan.sampler];
const times = getAccessorValues(sampler.input);
const vals = getAccessorValues(sampler.output);

console.log(`Pelvis translation frames: ${times.length}`);
for (let i = 0; i < times.length; i++) {
  console.log(`frame ${i} (t=${times[i].toFixed(3)}s): x=${vals[i*3].toFixed(4)}, y=${vals[i*3+1].toFixed(4)}, z=${vals[i*3+2].toFixed(4)}`);
}
