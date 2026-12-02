// Real props from Poly Haven (CC0), each one a thing really there in Ho (tools/fetch_models.py says what and why):
// plastic chairs, yellow water gallons, enamel pots, gas cylinders, drinks crates, wooden stools, and baskets
// and basins of onions, sweet potatoes, citrus and avocados. The user's 27–28 November downloads join them as the
// second crate, shop shutter, exercise books, wheel rim, covered car, airduct, rat, magazines and cushions. Things
// no library has are made in Blender (tools/blender/ghana_models.py): the coal pot, the polytank, tomatoes, scotch
// bonnets, garden eggs and yam. tools/blender/build_props.py cuts them down (60 to 900 triangles each) and gives
// them one colour atlas, so however many there are they bake into a few chunked meshes: one draw call per 48 m
// square near the camera, nothing from further off.
// Builders say where things go while the town is built; the models arrive later and are baked in then. Collision
// and seats stay with the builders (invisible boxes), so the Node tests and a slow download change nothing.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { lambert } from './kit.ts';
import { registerScopedEnvironment, type ScopedEnvironment } from './scopedEnvironments.ts';
import { ChunkedBatch } from './props.ts';

export type PropName =
  | 'chair' | 'gallon' | 'pot' | 'gas' | 'crate' | 'stool' | 'basket'
  | 'onion' | 'sweetPotato' | 'citrus' | 'avocado'
  | 'coalPot' | 'polytank' | 'tomato' | 'pepper' | 'gardenEgg' | 'yam'
  // The user's 27–28 November downloads; sizes are build_props.py's measured report, not guesses.
  | 'crate2' | 'shutter' | 'binder' | 'rim' | 'coveredCar' | 'airduct'
  | 'rat' | 'bookHardcover' | 'bookSoftcover' | 'magazine' | 'pillows' | 'fence';

/**
 * Each prop's mesh in props.glb, its real size (x across, y up, z deep, metres) and the turn that makes it face
 * the game's way: a seat's sitter faces -z (kit.ts Seat). [measured] build_props.py's report.
 */
export const PROP_MODELS: Record<PropName, { mesh: string; size: [number, number, number]; turn?: number }> = {
  chair: { mesh: 'plastic_monobloc_chair_01', size: [0.645, 0.882, 0.628], turn: Math.PI },
  gallon: { mesh: 'plastic_jerrycan', size: [0.268, 0.319, 0.337] },
  pot: { mesh: 'pot_enamel_01', size: [0.263, 0.182, 0.183] },
  gas: { mesh: 'small_lpg_tank', size: [0.41, 0.643, 0.414] },
  crate: { mesh: 'plastic_crate_01', size: [0.299, 0.264, 0.527] },
  stool: { mesh: 'wooden_stool_01', size: [0.412, 0.436, 0.438] },
  basket: { mesh: 'wicker_basket_01', size: [0.382, 0.119, 0.292] },
  onion: { mesh: 'yellow_onion', size: [0.074, 0.089, 0.07] },
  sweetPotato: { mesh: 'sweet_potato', size: [0.059, 0.099, 0.064] },
  citrus: { mesh: 'lemon', size: [0.07, 0.093, 0.07] },
  avocado: { mesh: 'food_avocado_01', size: [0.09, 0.143, 0.096] },
  // Made in Blender, as no library has them (tools/blender/ghana_models.py): plain colours from the atlas's palette.
  coalPot: { mesh: 'coal_pot', size: [0.3, 0.318, 0.305] },
  polytank: { mesh: 'polytank', size: [1.08, 1.3, 1.14] },
  tomato: { mesh: 'tomato', size: [0.07, 0.059, 0.07] },
  pepper: { mesh: 'pepper', size: [0.049, 0.047, 0.046] }, // yellow-orange scotch bonnet; tint red for red ones
  gardenEgg: { mesh: 'garden_egg', size: [0.052, 0.062, 0.049] },
  yam: { mesh: 'yam', size: [0.42, 0.114, 0.119] }, // lying along x
  // [measured] tools/.cache/polyhaven_27_28/props-report.json. The fence carries the atlas's only cut-out alpha.
  crate2: { mesh: 'crate2', size: [0.505, 0.2528, 0.405] },
  shutter: { mesh: 'shutter', size: [2.1, 1.8507, 0.3001] },
  binder: { mesh: 'binder', size: [0.3656, 0.0181, 0.199] },
  rim: { mesh: 'rim', size: [0.3355, 0.3362, 0.118] },
  coveredCar: { mesh: 'coveredCar', size: [1.7736, 1.4296, 4.356] },
  airduct: { mesh: 'airduct', size: [1.851, 0.7555, 0.8509] },
  rat: { mesh: 'rat', size: [0.0314, 0.0337, 0.1485] },
  bookHardcover: { mesh: 'bookHardcover', size: [0.0419, 0.2276, 0.1538] },
  bookSoftcover: { mesh: 'bookSoftcover', size: [0.0372, 0.2232, 0.1485] },
  magazine: { mesh: 'magazine', size: [0.0079, 0.2699, 0.2105] },
  pillows: { mesh: 'pillows', size: [0.9374, 0.4541, 0.4514] },
  fence: { mesh: 'fence', size: [4.0384, 2.5208, 1.1007] },
};

/** The 12 models from the user's 27–28 November downloads, for the asset ledger and its tests. */
export const NEW_27_28_PROPS = [
  'crate2', 'shutter', 'binder', 'rim', 'coveredCar', 'airduct',
  'rat', 'bookHardcover', 'bookSoftcover', 'magazine', 'pillows', 'fence',
] as const satisfies readonly PropName[];

const MODELS = { url: 'models/props.glb', atlas: 'models/props-atlas.png' };

export interface PropPlacement {
  x: number;
  z: number;
  /** Bottom of the prop. */
  y?: number;
  /** Which way it faces: for a seat, the sitter's yaw. */
  rotY?: number;
  /** A turn about x before anything else (about its own base): fruit lying askew in a heap. */
  tilt?: number;
  scale?: number;
  /** Multiplies the photo's colour: white keeps it. Chairs are white plastic, so they take any colour. */
  tint?: number;
}

/** Gathers props as the town is built, then bakes them in once the models have loaded. */
export class RealProps {
  private readonly items: { name: PropName; p: PropPlacement }[] = [];

  add(name: PropName, p: PropPlacement): void {
    this.items.push({ name, p });
  }

  get count(): number {
    return this.items.length;
  }

  /** Every placement, for the tests. */
  list(): readonly { name: PropName; p: PropPlacement }[] {
    return this.items;
  }

  /** Loads the models and the atlas, then adds the props to the scene in chunks hidden beyond `hideBeyond` m. */
  addTo(scene: THREE.Scene, name: string, hideBeyond = 110, env?: ScopedEnvironment): void {
    // The placements ride on an empty object, so the tests can see them without the models.
    const holder = new THREE.Object3D();
    holder.name = `${name} (placements)`;
    holder.userData.props = this.items;
    scene.add(holder);
    if (typeof window === 'undefined' || this.items.length === 0) return;
    const atlas = new THREE.TextureLoader().load(MODELS.atlas, undefined, undefined, () => console.warn(`[props] ${MODELS.atlas} did not load`));
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.flipY = false; // glTF UVs
    atlas.anisotropy = 4;
    // The PNG keeps the chain-link's cut-out alpha; every other atlas cell is opaque. Groups in the workshop or
    // garden courtyards take their own small HDRI instead of the global sky; everything else stays cheap Lambert.
    const material = env
      ? registerScopedEnvironment(new THREE.MeshStandardMaterial({ vertexColors: true, map: atlas, alphaTest: 0.5, roughness: 0.82, metalness: 0.06, envMapIntensity: 0.35 }), env)
      : lambert({ vertexColors: true, map: atlas, alphaTest: 0.5 });
    new GLTFLoader().load(
      MODELS.url,
      (gltf) => {
        const geometry = new Map<string, THREE.BufferGeometry>();
        gltf.scene.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) geometry.set(o.name, (o as THREE.Mesh).geometry);
        });
        const chunks = new ChunkedBatch(48);
        for (const { name: prop, p } of this.items) {
          const def = PROP_MODELS[prop];
          const g = geometry.get(def.mesh);
          if (!g) continue;
          chunks.at(p.x, p.z).placed(g, { x: p.x, z: p.z, y: p.y ?? 0, rotY: (p.rotY ?? 0) + (def.turn ?? 0), tilt: p.tilt, scale: p.scale ?? 1, color: p.tint ?? 0xffffff });
        }
        chunks.addTo(scene, name, material, hideBeyond);
      },
      undefined,
      (e) => console.warn(`[props] ${MODELS.url} did not load (${e}); the street keeps its plain shapes`),
    );
  }
}
