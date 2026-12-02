// The readable 27 November vehicle/interior downloads, baked by tools/blender/build_27_28_static.py into one GLB.
// They are static street life: a detailed coach and private vehicles along the Automobile Department's forecourt, and
// one farmhouse room baked behind the service centre's windows. Every mesh keeps its own one atlas material. Nothing
// here adds a collider, seat, ground height, bus route or fleet vehicle, and the garages remain visual only.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PHI, quarterToWorld } from './automobile.ts';

export const DETAILS_URL = 'models/27-28-static.glb';

/** Triangle ceilings from the converter's report, also checked by tests/downloadedDetails.test.ts. */
export const DETAIL_BUDGETS: Readonly<Record<string, number>> = {
  cityCoach: 20000,
  vwCrafter: 18000,
  workVan: 15000,
  gmcYukon: 16000,
  farmhouseSet: 28000,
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
 * campus.ts already draws with solid boxes. The long coach and the three private vehicles are nosed in along the road,
 * clear of the gate lanes (|x| >= 10.5 for z -2..56) and of the bus park. The room sits inside the HTU-JMTC service
 * centre, seen through its openings; it is a baked view, not a walkable interior.
 */
const along = (lx: number, lz: number, scale = 1): Omit<DetailPlacement, 'mesh'> => ({
  ...quarterToWorld(lx, lz), y: 0.06, rotY: PHI + Math.PI / 2, scale,
});

export const DETAIL_PLACEMENTS: readonly DetailPlacement[] = [
  { mesh: 'gmcYukon', ...along(-32.5, 40.5) }, // inside the red-wall forecourt, not out on the tarmac
  { mesh: 'cityCoach', ...along(-20, 48) },
  { mesh: 'vwCrafter', ...along(14.5, 48) },
  { mesh: 'workVan', ...along(20, 48) },
  { ...quarterToWorld(-24, 32.4), mesh: 'farmhouseSet', y: 0.04, rotY: PHI, scale: 1 },
];

/**
 * Adds the baked meshes once the GLB arrives. The placements are always on an empty in Node tests; in the browser the
 * five copies share their source geometries and one material per family, so this adds five ordinary draw calls.
 */
export function buildDownloadedDetails(scene: THREE.Scene): void {
  const holder = new THREE.Object3D();
  // Not "(placements)": tests/assets.test.ts collects prop holders by that suffix, and this holder has no props.
  holder.name = '27–28 November downloaded details (visual copies)';
  holder.userData.details = DETAIL_PLACEMENTS;
  scene.add(holder);
  if (typeof window === 'undefined') return;
  new GLTFLoader().load(
    DETAILS_URL,
    (gltf) => {
      const geometry = new Map<string, THREE.BufferGeometry>();
      const material = new Map<string, THREE.Material>();
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        geometry.set(o.name, mesh.geometry);
        material.set(o.name, Array.isArray(mesh.material) ? mesh.material[0] : mesh.material);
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
