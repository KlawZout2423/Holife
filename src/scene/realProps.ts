// Real props from Poly Haven (CC0), each one a thing really there in Ho (tools/fetch_models.py says what and why):
// plastic chairs, yellow water gallons, enamel pots, gas cylinders, drinks crates, wooden stools, and baskets
// and basins of onions, sweet potatoes, citrus and avocados. The user's 27–28 November downloads join them as the
// second crate, shop shutter, exercise books, wheel rim, covered car, airduct, rat, magazines and cushions. Tables,
// benches, counters, provisions, drum grills, cartons, sofas, televisions and cupboards took the place of plain
// coloured boxes on 2026-12-19 (`fill`). Things no library has are made in Blender (tools/blender/ghana_models.py): the
// coal pot, the polytank, tomatoes, scotch bonnets, garden eggs, yam, the chest freezer, the loudspeaker, the bed and
// the wardrobe. tools/blender/build_props.py cuts them down (60 to 900 triangles each) and gives
// them one colour atlas, so however many there are they bake into a few chunked meshes: one draw call per 48 m
// square near the camera, nothing from further off.
// Builders say where things go while the town is built; the models arrive later and are baked in then. Collision
// and seats stay with the builders (invisible boxes), so the Node tests and a slow download change nothing.
import * as THREE from 'three';
import { createGLTFLoader } from '../assets/gltfLoader.ts';
import { lambert } from './kit.ts';
import { registerScopedEnvironment, type ScopedEnvironment } from './scopedEnvironments.ts';
import { ChunkedBatch } from './props.ts';

export type PropName =
  | 'chair' | 'gallon' | 'pot' | 'gas' | 'crate' | 'stool' | 'basket'
  | 'onion' | 'sweetPotato' | 'citrus' | 'avocado'
  | 'coalPot' | 'polytank' | 'tomato' | 'pepper' | 'gardenEgg' | 'yam'
  | 'carton' | 'table' | 'bench' | 'counter' | 'provisions' | 'cleaner' | 'drumStove' | 'sofa' | 'tv' | 'cupboard'
  | 'freezer' | 'speaker' | 'bed' | 'wardrobe' | 'monitor' | 'aircon' | 'meterBox'
  | 'toolChest' | 'tyre' | 'oilDrum' | 'plant' | 'securityLight' | 'flatTv' | 'dish' | 'sack' | 'bread'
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
  crate: { mesh: 'plastic_crate_01', size: [0.299, 0.261, 0.412] },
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
  // What stands in for plain boxes since 2026-12-19 (`fill` stretches them to the box). Their fronts are at +z.
  carton: { mesh: 'cardboard_box_01', size: [0.387, 0.342, 0.516], turn: Math.PI },
  table: { mesh: 'wooden_table_02', size: [1.134, 0.8, 0.706] },
  bench: { mesh: 'WoodenTable_01', size: [1.792, 0.549, 0.697] },
  counter: { mesh: 'WoodenTable_03', size: [1.327, 0.83, 0.574], turn: Math.PI },
  provisions: { mesh: 'long_life_food', size: [0.524, 0.238, 0.114] },
  cleaner: { mesh: 'all_purpose_cleaner', size: [0.157, 0.32, 0.117] },
  drumStove: { mesh: 'barrel_stove', size: [0.593, 0.857, 0.598], turn: Math.PI },
  sofa: { mesh: 'sofa_02', size: [1.813, 0.711, 0.816], turn: Math.PI },
  tv: { mesh: 'television_02', size: [0.405, 0.411, 0.353], turn: Math.PI },
  cupboard: { mesh: 'painted_wooden_cabinet', size: [1.194, 1.187, 0.618], turn: Math.PI },
  freezer: { mesh: 'chest_freezer', size: [1, 0.9, 0.67], turn: Math.PI },
  speaker: { mesh: 'speaker', size: [0.408, 1.006, 0.397], turn: Math.PI },
  bed: { mesh: 'bed', size: [1.5, 1.01, 2.05], turn: Math.PI },
  wardrobe: { mesh: 'wardrobe', size: [1.3, 2, 0.61], turn: Math.PI },
  monitor: { mesh: 'monitor', size: [0.5, 0.42, 0.18], turn: Math.PI },
  // On walls, their backs flat against it (shops.ts).
  aircon: { mesh: 'exterior_aircon_unit', size: [0.795, 0.921, 0.375], turn: Math.PI },
  // The Automobile Department's workshop (automobile.ts). The tyre lies flat.
  toolChest: { mesh: 'metal_tool_chest', size: [0.685, 0.413, 0.346], turn: Math.PI },
  tyre: { mesh: 'old_tyre', size: [0.605, 0.166, 0.605] },
  oilDrum: { mesh: 'barrel_03', size: [0.639, 0.931, 0.638] },
  plant: { mesh: 'potted_plant_04', size: [0.169, 0.267, 0.186] }, // an aloe in its pot: two or three times up, for a floor
  securityLight: { mesh: 'security_light', size: [0.318, 0.53, 0.414], turn: Math.PI },
  // Sketchfab, CC BY 4.0 (PROPS-CREDITS.md).
  flatTv: { mesh: 'flat_tv', size: [0.96, 0.573, 0.159], turn: Math.PI },
  dish: { mesh: 'satellite_dish', size: [0.8, 0.998, 0.866] }, // its bowl looks up and the way it faces
  sack: { mesh: 'woven_sack', size: [0.545, 0.277, 0.85] }, // lying, its length along z
  bread: { mesh: 'bread_loaf', size: [0.126, 0.05, 0.128] }, // lying across its square,
  meterBox: { mesh: 'power_box_01', size: [0.347, 0.507, 0.118], turn: Math.PI },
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

const MODELS = { url: 'models/props.glb', atlas: 'models/props-atlas.webp' };

export interface PropPlacement {
  x: number;
  z: number;
  /** Bottom of the prop. */
  y?: number;
  /** Which way it faces: for a seat, the sitter's yaw. */
  rotY?: number;
  /** A turn about x before anything else (about its own base): fruit lying askew in a heap. */
  tilt?: number;
  scale?: number | [number, number, number];
  /** Multiplies the photo's colour: white keeps it. Chairs are white plastic, so they take any colour. */
  tint?: number;
}

/** The models and their colours, loaded once and shared by every group of props. */
let models: Promise<Map<string, THREE.BufferGeometry>> | null = null;
let sharedAtlas: THREE.Texture | null = null;

function loadModels(): Promise<Map<string, THREE.BufferGeometry>> {
  return (models ??= createGLTFLoader().loadAsync(MODELS.url).then((gltf) => {
    const geometry = new Map<string, THREE.BufferGeometry>();
    gltf.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) geometry.set(o.name, (o as THREE.Mesh).geometry);
    });
    return geometry;
  }));
}

function loadAtlas(): THREE.Texture {
  if (sharedAtlas) return sharedAtlas;
  const atlas = new THREE.TextureLoader().load(MODELS.atlas, undefined, undefined, () => console.warn(`[props] ${MODELS.atlas} did not load`));
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.flipY = false; // glTF UVs
  atlas.anisotropy = 4;
  return (sharedAtlas = atlas);
}

/** Gathers props as the town is built, then bakes them in once the models have loaded. */
export class RealProps {
  private readonly items: { name: PropName; p: PropPlacement }[] = [];

  add(name: PropName, p: PropPlacement): void {
    this.items.push({ name, p });
  }

  /**
   * Fills a box `w` across, `h` high and `d` deep, standing at (x, y, z), with a model stretched to fit: what used to be
   * a plain coloured box. Something long (a counter, a row of desks) is as many of them side by side as come nearest
   * the model's own width, so nothing is pulled far out of shape. `rotY` is the way its user faces, as for a seat.
   */
  fill(name: PropName, b: { x: number; z: number; y?: number; rotY?: number; w: number; h: number; d: number; tint?: number }): void {
    const [mw, mh, md] = PROP_MODELS[name].size;
    const n = Math.max(1, Math.round(b.w / mw));
    const yaw = b.rotY ?? 0;
    for (let k = 0; k < n; k++) {
      const along = ((k + 0.5) / n - 0.5) * b.w; // along the model's own x
      this.add(name, {
        x: b.x + Math.cos(yaw) * along,
        z: b.z - Math.sin(yaw) * along,
        y: b.y,
        rotY: yaw,
        scale: [b.w / n / mw, b.h / mh, b.d / md],
        tint: b.tint,
      });
    }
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
    const atlas = loadAtlas();
    // The PNG keeps the chain-link's cut-out alpha; every other atlas cell is opaque. Groups in the workshop or
    // garden courtyards take their own small HDRI instead of the global sky; everything else stays cheap Lambert.
    const material = env
      ? registerScopedEnvironment(new THREE.MeshStandardMaterial({ vertexColors: true, map: atlas, alphaTest: 0.5, roughness: 0.82, metalness: 0.06, envMapIntensity: 0.35 }), env)
      : lambert({ vertexColors: true, map: atlas, alphaTest: 0.5 });
    loadModels().then(
      (geometry) => {
        // Indexed, and each square's storage sized before anything is copied in (props.ts StaticBatch): what the
        // models hold, about 50 bytes a triangle, not three loose corners each grown through number arrays.
        const chunks = new ChunkedBatch(48, { indexed: true });
        for (const { name: prop, p } of this.items) {
          const g = geometry.get(PROP_MODELS[prop].mesh);
          if (g) chunks.at(p.x, p.z).expect(g);
        }
        for (const { name: prop, p } of this.items) {
          const def = PROP_MODELS[prop];
          const g = geometry.get(def.mesh);
          if (!g) continue;
          chunks.at(p.x, p.z).placed(g, { x: p.x, z: p.z, y: p.y ?? 0, rotY: (p.rotY ?? 0) + (def.turn ?? 0), tilt: p.tilt, scale: p.scale ?? 1, color: p.tint ?? 0xffffff });
        }
        chunks.addTo(scene, name, material, hideBeyond);
      },
      (e) => console.warn(`[props] ${MODELS.url} did not load (${e}); the street keeps its plain shapes`),
    );
  }
}
