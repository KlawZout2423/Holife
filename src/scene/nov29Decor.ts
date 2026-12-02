// The nineteen unique tevy.dev GLBs downloaded on 29 November 2026, baked into one plain GLB by
// tools/blender/build_29_nov_decor.py. They are visual decoration inside places the game already has: the enterable
// shops and offices, the HTU Poly Road shelter shoulder and the existing OSM pitch. Nothing here adds a collider,
// seat, route, floor, ground height, trade item, ball or score.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { STOPS, polyCentreX } from '../busRoute.ts';
import { APPROACH } from './layout.ts';
import { OSM_PITCHES } from './osmData.ts';
import { terrainHeight } from './terrainField.ts';
import { INSIDE } from './interiors.ts';
import { SHOP_INTERIORS } from './shops.ts';

export const NOV29_URL = 'models/29-nov-decor.glb';

/** Triangle ceilings from the converter report, also checked by tests/nov29Decor.test.ts. */
export const NOV29_BUDGETS: Readonly<Record<string, number>> = {
  apartmentBlock: 16000,
  billboardTower: 7000,
  movingBoxes: 4500,
  cornerSofa: 20000,
  drainChannel: 300,
  cubiclePod: 18000,
  doubleBed: 8000,
  footballGoal: 6000,
  footballPitch: 900,
  glassShelter: 8000,
  groceryShelves: 14000,
  trafficSignal: 2000,
  newsstand: 3000,
  laserPrinter: 4000,
  produceDisplay: 12000,
  rooftopCondensers: 350,
  rooftopDish: 800,
  storefront: 1400,
  wallClock: 3200,
};

export interface Nov29Placement {
  mesh: keyof typeof NOV29_BUDGETS;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale?: number;
}

/** The road's own direction, so roadside copies stand along the tarmac rather than across it. */
const roadYaw = (z: number): number => Math.atan2(polyCentreX(z + 1) - polyCentreX(z - 1), 2);
const roadside = (x: number, z: number): Omit<Nov29Placement, 'mesh'> => ({ x, y: terrainHeight(x, z), z, rotY: roadYaw(z) });
const shopStock = (bay: number, scale: number): Omit<Nov29Placement, 'mesh'> => {
  const s = SHOP_INTERIORS[bay];
  return { x: s.stock.x, y: s.floor, z: s.stock.z, rotY: roadYaw(s.z), scale };
};
const room = (x: number, z: number, rotY: number, scale: number, y = INSIDE.floor): Omit<Nov29Placement, 'mesh'> =>
  ({ x, y, z, rotY, scale });

/** The pitch's real ring supplies both its centre and the long goal-to-goal axis; nothing here changes the OSM data. */
const pitchRing = OSM_PITCHES[0].ring;
const pitchCentre = {
  x: (pitchRing[0] + pitchRing[2] + pitchRing[4] + pitchRing[6]) / 4,
  z: (pitchRing[1] + pitchRing[3] + pitchRing[5] + pitchRing[7]) / 4,
};
const pitchDx = pitchRing[4] - pitchRing[0];
const pitchDz = pitchRing[5] - pitchRing[1];
const pitchLength = Math.hypot(pitchDx, pitchDz);
const pitchYaw = Math.atan2(pitchDx, pitchDz);
const mirageShoulderX = polyCentreX(STOPS.mirage.z) + APPROACH.roadWidth / 2 + APPROACH.shoulder;

/**
 * Visual-only copies. Street families use the mapped shoulder; the shop/office families sit on existing floors against
 * walls or stock corners; the flat pitch and one goal copy decorate the OSM ring. The roof pair uses a measured 4.3 m
 * concrete roof. Every model is scaled down enough to stay clear of doorways and existing furniture, and no copy writes
 * a collider, seat, floor, route or indoor record.
 */
export const NOV29_PLACEMENTS: readonly Nov29Placement[] = [
  { mesh: 'apartmentBlock', ...roadside(50, -1100), rotY: Math.PI },
  { mesh: 'billboardTower', ...roadside(-35, 210) },
  { mesh: 'movingBoxes', ...shopStock(0, 0.8) },
  { mesh: 'cornerSofa', ...room(172.87, -451.98, 0, 0.7) },
  { mesh: 'drainChannel', ...roadside(-12, 145) },
  { mesh: 'cubiclePod', ...room(184.03, -266.36, -0.9, 0.5) },
  { mesh: 'doubleBed', ...room(44.83, -386.54, 0.08, 0.8) },
  {
    mesh: 'footballGoal',
    x: pitchCentre.x + (pitchDx / pitchLength) * 45,
    y: terrainHeight(pitchCentre.x + (pitchDx / pitchLength) * 45, pitchCentre.z + (pitchDz / pitchLength) * 45),
    z: pitchCentre.z + (pitchDz / pitchLength) * 45,
    rotY: pitchYaw,
    scale: 0.9,
  },
  { mesh: 'footballPitch', x: pitchCentre.x, y: terrainHeight(pitchCentre.x, pitchCentre.z), z: pitchCentre.z, rotY: pitchYaw },
  {
    mesh: 'glassShelter',
    x: mirageShoulderX,
    y: terrainHeight(mirageShoulderX, STOPS.mirage.z),
    z: STOPS.mirage.z,
    rotY: roadYaw(STOPS.mirage.z),
  },
  { mesh: 'groceryShelves', ...shopStock(1, 0.7) },
  { mesh: 'trafficSignal', ...roadside(-22, 230) },
  { mesh: 'newsstand', ...roadside(-22, 170) },
  { mesh: 'laserPrinter', ...room(178.6, -262.05, -0.9, 1) },
  { mesh: 'produceDisplay', ...shopStock(2, 0.6) },
  { mesh: 'rooftopCondensers', x: 81, y: 4.3, z: -93, rotY: 0 },
  { mesh: 'rooftopDish', x: 79, y: 4.3, z: -92, rotY: 0.5 },
  { mesh: 'storefront', ...roadside(-12, 95), scale: 0.4 },
  { mesh: 'wallClock', ...room(173.17, -257.74, -0.9, 1, INSIDE.floor + 2.2) },
];

export function buildNov29Decor(scene: THREE.Scene): void {
  const holder = new THREE.Object3D();
  holder.name = '29 November downloaded decoration (visual copies)';
  holder.userData.decor = NOV29_PLACEMENTS;
  scene.add(holder);
  if (typeof window === 'undefined') return;
  new GLTFLoader().load(
    NOV29_URL,
    (gltf) => {
      const geometry = new Map<string, THREE.BufferGeometry>();
      const material = new Map<string, THREE.Material>();
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        geometry.set(o.name, mesh.geometry);
        material.set(o.name, Array.isArray(mesh.material) ? mesh.material[0] : mesh.material);
      });
      for (const p of NOV29_PLACEMENTS) {
        const g = geometry.get(p.mesh);
        const m = material.get(p.mesh);
        if (!g || !m) continue;
        const copy = new THREE.Mesh(g, m);
        copy.name = `29 Nov ${p.mesh}`;
        copy.position.set(p.x, p.y, p.z);
        copy.rotation.y = p.rotY;
        copy.scale.setScalar(p.scale ?? 1);
        copy.frustumCulled = true;
        holder.add(copy);
      }
    },
    undefined,
    (e) => console.warn(`[nov29 decor] ${NOV29_URL} did not load (${e}); the plain town scenery stays`),
  );
}
