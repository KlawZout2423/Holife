import * as THREE from 'three';
import type { Rect } from './collision';

/** Half-size of the walkable area (metres). The player is clamped to ±WORLD_HALF. */
export const WORLD_HALF = 60;

/** What the rest of the game needs to know about the world: what to bump into and where it ends. */
export interface WorldInfo {
  colliders: Rect[];
  bounds: Rect;
}

/** Ground footprint of every instance, read from the mesh's own geometry and instance matrices. */
function footprints(mesh: THREE.InstancedMesh): Rect[] {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const m = new THREE.Matrix4();
  const box = new THREE.Box3();
  const out: Rect[] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    box.copy(mesh.geometry.boundingBox!).applyMatrix4(m);
    out.push({ minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z });
  }
  return out;
}

const GROUND_SIZE = 200;
const ROAD_WIDTH = 8;
const BUILDING_COUNT = 24; // 12 on each side of the road

// Small seeded random so the town layout is the same every run (fair benchmarks).
function seededRandom(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildWorld(scene: THREE.Scene): WorldInfo {
  const rand = seededRandom(20261116);

  // Ground: red laterite soil, like the Volta Region.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
    new THREE.MeshLambertMaterial({ color: 0x9a5b2e }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // One tarred road running north–south through the middle.
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_WIDTH, GROUND_SIZE),
    new THREE.MeshLambertMaterial({ color: 0x3b3b3b }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.01; // sit just above the ground to avoid flicker
  scene.add(road);

  // Centre-line dashes: one instanced mesh = one draw call.
  const dashCount = 40;
  const dashes = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.2, 2),
    new THREE.MeshBasicMaterial({ color: 0xe8e2c8 }),
    dashCount,
  );
  const m = new THREE.Matrix4();
  const lieFlat = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
  for (let i = 0; i < dashCount; i++) {
    m.makeTranslation(0, 0.02, -GROUND_SIZE / 2 + 2.5 + i * 5).multiply(lieFlat);
    dashes.setMatrixAt(i, m);
  }
  scene.add(dashes);

  // Buildings: scaled unit boxes in one instanced mesh, with a per-instance colour.
  const box = new THREE.BoxGeometry(1, 1, 1);
  box.translate(0, 0.5, 0); // pivot at the base so scaling keeps it on the ground
  const buildings = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), BUILDING_COUNT);
  const palette = [0xe9d8b4, 0xd9b48f, 0xc96f4a, 0xf2e6cf, 0xb8c4d6, 0xd6c178];
  const colour = new THREE.Color();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();

  let i = 0;
  for (const side of [-1, 1]) {
    for (let k = 0; k < BUILDING_COUNT / 2; k++) {
      const w = 6 + rand() * 6;
      const d = 6 + rand() * 4;
      const h = rand() < 0.15 ? 10 + rand() * 4 : 3 + rand() * 4; // a few taller blocks
      pos.set(side * (ROAD_WIDTH / 2 + 2 + w / 2 + rand() * 5), 0, -80 + k * 14 + rand() * 3);
      scale.set(w, h, d);
      m.compose(pos, quat, scale);
      buildings.setMatrixAt(i, m);
      buildings.setColorAt(i, colour.setHex(palette[Math.floor(rand() * palette.length)]));
      i++;
    }
  }
  scene.add(buildings);

  return {
    colliders: footprints(buildings),
    bounds: { minX: -WORLD_HALF, maxX: WORLD_HALF, minZ: -WORLD_HALF, maxZ: WORLD_HALF },
  };
}
