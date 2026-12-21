// The readable 27 November vehicle/interior downloads, baked by tools/blender/build_27_28_static.py into one GLB.
// They are static street life: a detailed coach and private vehicles along the Automobile Department's forecourt, a
// scrap van in its yard, and a table and chairs in a house by Nogora Junction. Every mesh keeps its own one atlas material.
// They are solid and the table has seats; nothing here adds a ground height, bus route or fleet vehicle.
import * as THREE from 'three';
import { createGLTFLoader } from '../assets/gltfLoader.ts';
import { PHI, quarterToWorld } from './automobile.ts';
import { decorMaterial, localToWorld, solidRingsOf, wrapTurn, type DecorMaterialPreset, type SolidBox } from './decorMaterials.ts';
import { INSIDE } from './interiors.ts';
import { withSeats, type Seat } from './kit.ts';

export const DETAILS_URL = 'models/27-28-static.glb';

/** Triangle ceilings from the converter's report, also checked by tests/downloadedDetails.test.ts. */
export const DETAIL_BUDGETS: Readonly<Record<string, number>> = {
  cityCoach: 20000,
  vwCrafter: 18000,
  workVan: 15000,
  gmcYukon: 16000,
  farmhouseSet: 5000,
};

export interface DetailPlacement {
  mesh: keyof typeof DETAIL_BUDGETS;
  x: number;
  z: number;
  y: number;
  rotY: number;
  scale?: number;
}

/**
 * [guess] The forecourt along the department's road: these stand behind the red wall, beside the customers' cars that
 * campus.ts already draws with solid boxes. The long coach and the two private vehicles are nosed in along the road,
 * clear of the gate lanes (|x| >= 10.5 for z -2..56) and of the bus park.
 */
const along = (lx: number, lz: number, scale = 1): Omit<DetailPlacement, 'mesh'> => ({
  ...quarterToWorld(lx, lz), y: 0.06, rotY: PHI + Math.PI / 2, scale,
});

const HOUSE_YAW = -0.29; // that house's own turn

export const DETAIL_PLACEMENTS: readonly DetailPlacement[] = [
  { mesh: 'cityCoach', ...along(-20, 48) },
  { mesh: 'vwCrafter', ...along(14.5, 48) },
  { mesh: 'gmcYukon', ...along(20.7, 48) },
  // A wreck (the scan has no roof or wheels): beside the car rusting at the far end of the workshop yard (automobile.ts).
  { mesh: 'workVan', ...quarterToWorld(-13.2, -34.4), y: 0.02, rotY: PHI },
  // A low table and its three chairs, in the middle room of an OSM house (902664949) by the spawn, square to its walls
  // and half a metre to one side of the middle: the way through to the last room passes it.
  { mesh: 'farmhouseSet', x: 20.37, y: INSIDE.floor, z: 131.76, rotY: HOUSE_YAW + Math.PI / 2 },
];

/** How shiny each model is; the colours are its own. */
const DETAIL_MATERIALS: Readonly<Record<keyof typeof DETAIL_BUDGETS, DecorMaterialPreset>> = {
  cityCoach: { roughness: 0.38, metalness: 0.14, envMapIntensity: 0.85, doubleSide: false },
  vwCrafter: { roughness: 0.36, metalness: 0.16, envMapIntensity: 0.9, doubleSide: false },
  workVan: { roughness: 0.4, metalness: 0.16, envMapIntensity: 0.85, doubleSide: false },
  gmcYukon: { roughness: 0.3, metalness: 0.24, envMapIntensity: 0.95, doubleSide: false },
  farmhouseSet: { roughness: 0.76, envMapIntensity: 0.72, doubleSide: true },
};

/** What's solid, from the models' real sizes (tests/downloadedDetails.test.ts holds them to the file). */
export const DETAIL_SOLID: Readonly<Record<keyof typeof DETAIL_BUDGETS, readonly SolidBox[]>> = {
  cityCoach: [[-1.3, -9.1, 1.3, 9.1]],
  vwCrafter: [[-0.9, -2.8, 0.9, 2.8]],
  workVan: [[-1.0, -2.8, 1.0, 2.8]],
  gmcYukon: [[-1.05, -2.75, 1.05, 2.75]],
  // the table, then its chairs
  farmhouseSet: [[-1.16, -0.82, 0.35, 0.12], [-1.12, 0.2, -0.56, 0.8], [-0.2, 0.2, 0.38, 0.8], [0.54, -0.58, 1.12, 0.0]],
};

/** Where people sit (F): [x, z, seat height, turn] in the model's own metres, as NOV29_SEATS: one on each chair. */
export const DETAIL_SEATS: Partial<Record<keyof typeof DETAIL_BUDGETS, readonly (readonly [number, number, number, number])[]>> = {
  farmhouseSet: [[-0.85, 0.42, 0.52, 2.66], [0.1, 0.42, 0.52, -2.66], [0.8, -0.32, 0.52, -1.95]],
};

/**
 * Adds the baked meshes once the GLB arrives, plus their solid outlines and seats straight away.
 */
export function buildDownloadedDetails(scene: THREE.Scene): void {
  const holder = new THREE.Object3D();
  // Not "(placements)": tests/assets.test.ts collects prop holders by that suffix, and this holder has no props.
  holder.name = '27–28 November downloaded details (visual copies)';
  holder.userData.details = DETAIL_PLACEMENTS;
  scene.add(holder);

  const usable = new THREE.Object3D();
  usable.name = '27–28 November usable colliders & seats';
  usable.userData.solidRings = DETAIL_PLACEMENTS.flatMap((p) => solidRingsOf(p, DETAIL_SOLID[p.mesh]));
  const seats: Seat[] = DETAIL_PLACEMENTS.flatMap((p) => (DETAIL_SEATS[p.mesh] ?? []).map(([lx, lz, y, turn]) => {
    const k = p.scale ?? 1;
    return { ...localToWorld(p.x, p.z, lx * k, lz * k, p.rotY), y: p.y + y * k, yaw: wrapTurn(p.rotY + turn) };
  }));
  withSeats(usable, seats);
  scene.add(usable);

  if (typeof window === 'undefined') return;
  createGLTFLoader().load(
    DETAILS_URL,
    (gltf) => {
      const geometry = new Map<string, THREE.BufferGeometry>();
      const material = new Map<string, THREE.Material>();
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const preset = DETAIL_MATERIALS[o.name as keyof typeof DETAIL_BUDGETS];
        const mat = preset ? decorMaterial(mesh, preset) : (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material);
        geometry.set(o.name, mesh.geometry);
        material.set(o.name, mat);
      });
      for (const p of DETAIL_PLACEMENTS) {
        const g = geometry.get(p.mesh);
        const m = material.get(p.mesh);
        if (!g || !m) continue;
        const copy = new THREE.Mesh(g, m);
        copy.name = `27–28 ${p.mesh}`;
        copy.position.set(p.x, p.y, p.z);
        copy.rotation.y = p.rotY;
        copy.scale.setScalar(p.scale ?? 1);
        copy.frustumCulled = true;
        holder.add(copy);
      }
    },
    undefined,
    (e) => console.warn(`[details] ${DETAILS_URL} did not load (${e}); the plain street furniture stays`),
  );
}
