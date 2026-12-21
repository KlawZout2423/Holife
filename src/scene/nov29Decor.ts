// Eighteen of the nineteen unique tevy.dev GLBs downloaded on 29 November 2026, baked into one plain GLB by
// tools/blender/build_29_nov_decor.py. They furnish places the game already has: the enterable shops, an office, a
// hall and a hostel room, Poly Road, the Mawuli School bus stop and the OSM pitch. They are solid and can be sat on and
// used (NOV29_SOLID, NOV29_SEATS, NOV29_USABLE_SPOTS); nothing here adds a route, floor, ground height, ball or score.
import * as THREE from 'three';
import { createGLTFLoader } from '../assets/gltfLoader.ts';
import { fitLate } from './hillFit.ts';
import { SOGAKOFE_OUT, STOPS, polyCentreX } from '../busRoute.ts';
import { decorMaterial, localToWorld, solidRingsOf, wrapTurn, type DecorMaterialPreset, type SolidBox } from './decorMaterials.ts';
import { withSeats, type Seat } from './kit.ts';
import { APPROACH } from './layout.ts';
import { OSM_PITCHES } from './osmData.ts';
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
  /** Left and right changed over. */
  mirror?: boolean;
}

/** The road's own direction, so roadside copies stand along the tarmac rather than across it. */
const roadYaw = (z: number): number => Math.atan2(polyCentreX(z + 1) - polyCentreX(z - 1), 2);
const roadside = (x: number, z: number): Omit<Nov29Placement, 'mesh'> => ({ x, y: 0, z, rotY: roadYaw(z) });
/** Against a shop's back wall, facing its doorway: `depth` is the model's, `z` along the wall. The shops are square to x/z. */
const shopStock = (shop: number, depth: number, z = SHOP_INTERIORS[shop].z): Omit<Nov29Placement, 'mesh'> => {
  const s = SHOP_INTERIORS[shop];
  return { x: s.ring[0] - 0.04 + depth / 2, y: s.floor, z, rotY: Math.PI / 2 }; // its ring starts 5 cm in from the wall
};
const room = (x: number, z: number, rotY: number, y = INSIDE.floor): Omit<Nov29Placement, 'mesh'> => ({ x, y, z, rotY });

/** The four-desk pod stands in an office, past the middle of the room as you come in; the printer is on one of its desks. */
const POD = room(183.4, -265.86, -0.9);
/** The middle of a free patch of the pod's desktop, in the pod's own metres [x, y, z], measured on the model. */
const POD_DESK = [-0.33, 0.745, 0.15] as const;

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
/**
 * The bus shelter at the Mawuli School stop (busRoute.ts STOPS.mirage) on Sogakofe Road: off the northbound lane's
 * shoulder, square to the road. Sogakofe Road is a primary road, 9 m (grounds.ts), with the usual earth shoulder.
 */
export const MAWULI_SHELTER = mawuliShelter();
function mawuliShelter(): { x: number; z: number; rotY: number } {
  const s = STOPS.mirage;
  let k = 1;
  let best = Infinity;
  for (let i = 1; i < SOGAKOFE_OUT.length; i++) {
    const [a, b] = [SOGAKOFE_OUT[i - 1], SOGAKOFE_OUT[i]];
    const d = Math.hypot((a.x + b.x) / 2 - s.x, (a.z + b.z) / 2 - s.z);
    if (d < best) [best, k] = [d, i];
  }
  const [a, b] = [SOGAKOFE_OUT[k - 1], SOGAKOFE_OUT[k]];
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const [ux, uz] = [(b.x - a.x) / len, (b.z - a.z) / len];
  const out = 9 / 2 + APPROACH.shoulder; // heading (ux, uz), the right-hand side is (-uz, ux) (busRoute.ts offsetRight)
  return { x: s.x - uz * out, z: s.z + ux * out, rotY: Math.atan2(uz, -ux) }; // its open front looks at the road
}

/**
 * [guess] Where each stands; all at their real size but the goal and the shopfront. The street families use the mapped
 * shoulder, the furniture stands against the walls of real rooms, clear of their doors (tests/decorShapes.test.ts), the
 * flat pitch and one goal lie on the OSM ring, and the roof pair on the bank's 4.3 m concrete roof.
 */
export const NOV29_PLACEMENTS: readonly Nov29Placement[] = [
  // An open plot on the side street behind Mirage, its front to the street and clear of the junction.
  { mesh: 'apartmentBlock', ...roadside(27.2, -1093.2), rotY: 0.741 },
  // Prominent roadside billboard along the Poly Road approach between HTU Gate and Nogora Junction.
  { mesh: 'billboardTower', ...roadside(13.4, 81), rotY: roadYaw(81) - Math.PI * 0.65 },
  { mesh: 'movingBoxes', ...shopStock(2, 0.5, 139.3) }, // in the corner, beside the plain boxes shops.ts draws
  // In the corner of the hall by its door: mirrored, so its short arm runs along the door's wall.
  { mesh: 'cornerSofa', ...room(174.65, -454.23, -0.892), mirror: true },
  // A covered length of the Poly Road east gutter, with its grating: sunk until the lid is level with the kerbs.
  { mesh: 'drainChannel', x: 9.69, y: -0.245, z: 132, rotY: roadYaw(132) + Math.PI / 2 },
  { mesh: 'cubiclePod', ...POD },
  { mesh: 'doubleBed', ...room(53.53, -404.62, -0.767) }, // its head to the end wall of the hostel's last room
  {
    mesh: 'footballGoal',
    x: pitchCentre.x + (pitchDx / pitchLength) * 45,
    y: 0.04,
    z: pitchCentre.z + (pitchDz / pitchLength) * 45,
    rotY: pitchYaw,
    scale: 0.9,
  },
  { mesh: 'footballPitch', x: pitchCentre.x, y: 0.045, z: pitchCentre.z, rotY: pitchYaw },
  {
    mesh: 'glassShelter',
    x: MAWULI_SHELTER.x,
    y: 0,
    z: MAWULI_SHELTER.z,
    rotY: MAWULI_SHELTER.rotY,
  },
  { mesh: 'groceryShelves', ...shopStock(0, 1.04) },
  // No traffic light at Nogora Junction: the user's photos of 20 December 2026 show none (the one here was a guess; its
  // model was taken out of the GLB on 21 December).
  // On the Poly Road east walkway south of Nogora Junction, facing the street. (At z 145 it stood between two of the
  // junction's kiosks, in both.)
  { mesh: 'newsstand', ...roadside(13.3, 127.5), rotY: roadYaw(127.5) - Math.PI / 2 },
  { mesh: 'laserPrinter', ...localToWorld(POD.x, POD.z, POD_DESK[0], POD_DESK[2], POD.rotY), y: POD.y + POD_DESK[1], rotY: POD.rotY },
  { mesh: 'produceDisplay', ...shopStock(1, 1.3) },
  { mesh: 'rooftopCondensers', x: 81, y: 4.3, z: -93, rotY: 0 },
  { mesh: 'rooftopDish', x: 79, y: 4.3, z: -92, rotY: 0.5 },
  // A bookshop's front on the blank roadside wall of an OSM house (902664946) north of Nogora Junction; its door is
  // 2.2 m high at this scale, and people walk under its awning.
  { mesh: 'storefront', ...roadside(1.875, 214.47), rotY: 1.503, scale: 0.75 },
  { mesh: 'wallClock', ...room(180.917, -264.773, 2.243, INSIDE.floor + 2.1) }, // on the partition, over the pod
];

/** How shiny each model is; the colours are its own. */
const NOV29_MATERIALS: Readonly<Record<keyof typeof NOV29_BUDGETS, DecorMaterialPreset>> = {
  apartmentBlock: { roughness: 0.78, envMapIntensity: 0.55 },
  billboardTower: { roughness: 0.62, envMapIntensity: 0.65 },
  movingBoxes: { roughness: 0.85, envMapIntensity: 0.5 },
  cornerSofa: { roughness: 0.82, envMapIntensity: 0.55 },
  drainChannel: { roughness: 0.85, envMapIntensity: 0.4 },
  cubiclePod: { roughness: 0.7, envMapIntensity: 0.6 },
  doubleBed: { roughness: 0.78, envMapIntensity: 0.6 },
  footballGoal: { roughness: 0.55, envMapIntensity: 0.6 },
  footballPitch: { roughness: 0.9, envMapIntensity: 0.35 },
  glassShelter: { roughness: 0.45, metalness: 0.15, envMapIntensity: 0.75 },
  groceryShelves: { roughness: 0.72, envMapIntensity: 0.65 },
  newsstand: { roughness: 0.72, envMapIntensity: 0.6 },
  laserPrinter: { roughness: 0.55, envMapIntensity: 0.65 },
  produceDisplay: { roughness: 0.76, envMapIntensity: 0.65 },
  rooftopCondensers: { roughness: 0.6, envMapIntensity: 0.6 },
  rooftopDish: { roughness: 0.5, envMapIntensity: 0.7 },
  storefront: { roughness: 0.75, envMapIntensity: 0.6 },
  wallClock: { roughness: 0.55, envMapIntensity: 0.6 },
};

/** What's solid, measured on the models themselves (tests/nov29Decor.test.ts holds them to the file). */
export const NOV29_SOLID: Partial<Record<keyof typeof NOV29_BUDGETS, readonly SolidBox[]>> = {
  movingBoxes: [[-0.34, -0.24, 0.34, 0.24]],
  cornerSofa: [[-1.4, -0.95, 1.4, 0.15], [-1.4, 0.15, -0.36, 0.95]], // an L: the corner in front of it is free
  // the four desks, then the chair at each
  cubiclePod: [[-1.55, -0.83, 1.55, 0.75], [-0.98, 0.76, -0.58, 1.16], [0.62, 0.91, 1.02, 1.31], [0.51, -1.17, 0.91, -0.84], [-0.84, -1.31, -0.44, -0.91]],
  doubleBed: [[-0.88, -1.02, 0.88, 1.02]],
  groceryShelves: [[-1.15, -0.46, 1.15, 0.46]],
  produceDisplay: [[-1.12, -0.56, 1.12, 0.56]],
  newsstand: [[-1.55, -0.82, 1.55, 0.82]],
  billboardTower: [[-0.95, -0.95, 0.95, 0.95]],
  // Back pane, left pane, lit advert, bin and bench: people walk in under the roof from the front.
  glassShelter: [[-1.72, -0.72, 2.3, -0.58], [-1.8, -0.65, -1.7, 0.65], [2.12, -0.46, 2.3, 0.56], [-2.3, 0.22, -1.92, 0.82], [-1.7, -0.54, 0.25, -0.22]],
  apartmentBlock: [[-15, -8.4, 15, 8.4]],
  drainChannel: [],
  storefront: [[-5.9, -1.34, 5.9, 0.08]], // the wall and its windows; the awning reaches over the pavement
};

export type UsableSpotKind = 'bed' | 'shop-shelf' | 'printer' | 'newsstand';

export interface UsableInteriorSpot {
  readonly id: string;
  readonly kind: UsableSpotKind;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Interactive interior & street spots wired to E-key usability in interiorUseGame.ts. */
export const NOV29_USABLE_SPOTS: readonly UsableInteriorSpot[] = NOV29_PLACEMENTS.flatMap((p): UsableInteriorSpot[] => {
  if (p.mesh === 'doubleBed') {
    return [{ id: 'nov29-bed', kind: 'bed', label: 'Rest on bed (+100% Energy)', x: p.x, y: p.y, z: p.z }];
  }
  if (p.mesh === 'groceryShelves') {
    return [{ id: 'nov29-grocery', kind: 'shop-shelf', label: 'Grab provisions snack (+28% Energy · GH₵ 4)', x: p.x, y: p.y, z: p.z }];
  }
  if (p.mesh === 'produceDisplay') {
    return [{ id: 'nov29-produce', kind: 'shop-shelf', label: 'Buy fresh fruit pack (+28% Energy · GH₵ 4)', x: p.x, y: p.y, z: p.z }];
  }
  if (p.mesh === 'movingBoxes') {
    return [{ id: 'nov29-stock', kind: 'shop-shelf', label: 'Buy cold provisions (+28% Energy · GH₵ 4)', x: p.x, y: p.y, z: p.z }];
  }
  if (p.mesh === 'laserPrinter') {
    return [{ id: 'nov29-printer', kind: 'printer', label: 'Print & sell lecture handouts (+GH₵ 8 · once/day)', x: p.x, y: p.y, z: p.z }];
  }
  if (p.mesh === 'newsstand') {
    return [{ id: 'nov29-news', kind: 'newsstand', label: 'Read Ho Daily & ECG Dumsor bulletin', x: p.x, y: p.y, z: p.z }];
  }
  return [];
});

/** Where people sit on the furniture (F): [x, z, seat height, turn], in the model's own metres, measured on it. */
export const NOV29_SEATS: Partial<Record<keyof typeof NOV29_BUDGETS, readonly (readonly [number, number, number, number])[]>> = {
  cornerSofa: [[0.25, -0.1, 0.44, 0], [0.95, -0.1, 0.44, 0]],
  doubleBed: [[0, 0.72, 0.58, 0]],
  cubiclePod: [[-0.78, 0.96, 0.48, Math.PI], [0.82, 1.11, 0.48, Math.PI], [0.71, -0.97, 0.48, 0], [-0.64, -1.11, 0.48, 0]],
  glassShelter: [[-1.35, -0.36, 0.47, 0], [-0.2, -0.36, 0.47, 0]],
};

function buildNov29Seats(): Seat[] {
  return NOV29_PLACEMENTS.flatMap((p) => (NOV29_SEATS[p.mesh] ?? []).map(([lx, lz, y, turn]) => {
    const k = p.scale ?? 1;
    return { ...localToWorld(p.x, p.z, (p.mirror ? -lx : lx) * k, lz * k, p.rotY), y: p.y + y * k, yaw: wrapTurn(p.rotY + (p.mirror ? -turn : turn)) };
  }));
}

/** Solid ground footprints for every non-flat, ground-level piece so the player cannot walk through them. */
function buildNov29SolidRings(): number[][] {
  const rings: number[][] = [];
  for (const p of NOV29_PLACEMENTS) rings.push(...solidRingsOf(p, NOV29_SOLID[p.mesh] ?? []));
  return rings;
}

export function buildNov29Decor(scene: THREE.Scene): void {
  const holder = new THREE.Object3D();
  holder.name = '29 November downloaded decoration (visual copies)';
  holder.userData.decor = NOV29_PLACEMENTS;
  scene.add(holder);

  // Register solid colliders and usable seats on a sibling node picked up by world.ts ringsFromScene / seatsFromScene.
  const usable = new THREE.Object3D();
  usable.name = '29 November usable colliders & seats';
  usable.userData.solidRings = buildNov29SolidRings();
  withSeats(usable, buildNov29Seats());
  scene.add(usable);

  if (typeof window === 'undefined') return;
  createGLTFLoader().load(
    NOV29_URL,
    (gltf) => {
      const geometry = new Map<string, THREE.BufferGeometry>();
      const material = new Map<string, THREE.Material>();
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const preset = NOV29_MATERIALS[o.name as keyof typeof NOV29_BUDGETS];
        const mat = preset ? decorMaterial(mesh, preset) : (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material);
        geometry.set(o.name, mesh.geometry);
        material.set(o.name, mat);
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
        if (p.mirror) copy.scale.x *= -1;
        copy.frustumCulled = true;
        holder.add(copy);
      }
      fitLate(holder); // the football pitch is wider than the level ground under it
    },
    undefined,
    (e) => console.warn(`[nov29 decor] ${NOV29_URL} did not load (${e}); the plain town scenery stays`),
  );
}
