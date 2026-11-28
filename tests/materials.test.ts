// Every material in the built world gets what it reads: a material that takes its colour from the vertices needs
// a colour per vertex, or WebGL hands the shader black (stage 1's shops drew pure black that way: instanced boxes
// are coloured per instance, not per vertex).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorld } from '../src/world.ts';

const scene = new THREE.Scene();
buildWorld(scene);

test('a material that colours by vertex is only on geometry that has vertex colours', () => {
  const bad: string[] = [];
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (m.vertexColors && !mesh.geometry.getAttribute('color')) bad.push(`${mesh.name || mesh.type} (${m.type})`);
    }
  });
  assert.deepEqual(bad, []);
});
