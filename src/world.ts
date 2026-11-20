// Builds HTU and the town round it — the gate, the front campus and the Poly Road approach by hand from photos,
// everything else from OpenStreetMap — and tells the game what it needs to know about it.
import * as THREE from 'three';
import type { Rect } from './collision.ts';
import type { Point } from './autopilot.ts';
import { collidersFromScene, ringsFromScene } from './colliders.ts';
import { Walls } from './walls.ts';
import { Occluders, occludersFromScene } from './occluders.ts';
import { buildGate } from './scene/gate.ts';
import { APPROACH_TREES, buildApproach } from './scene/approach.ts';
import { buildCampus, CAMPUS_TREES } from './scene/campus.ts';
import { buildFootprints } from './scene/footprints.ts';
import { Indoors, insetRing } from './scene/interiors.ts';
import { buildStreetLife } from './scene/street.ts';
import type { GrassMask } from './scene/grass.ts';
import { allRoads, buildGrounds, grassMask, GROUND, roadDistance, treeSpace, treeSpots } from './scene/grounds.ts';
import { lambert, placed, single, type Placement, type Seat } from './scene/kit.ts';
import { buildTrees, groundMaterial } from './scene/nature.ts';
import { BOUNDS } from './scene/layout.ts';

export type { Seat };

export interface WorldInfo {
  /** Ground footprints of everything solid and square to the scene's axes, read from the meshes themselves. */
  colliders: Rect[];
  /** Outlines of everything solid at other angles (the OSM buildings, scattered tree trunks, goalposts). */
  walls: Walls;
  /** Everything taller than the player's head that the follow camera must stay in front of. */
  occluders: Occluders;
  /** Where grass grows, for the tufts round the player (grass.ts). */
  grass: GrassMask;
  /** Where the player can walk. */
  bounds: Rect;
  /** Where the player starts. */
  spawn: Point;
  /** The ?autowalk route (loops back to the start). */
  route: Point[];
  /** Every place to sit: benches, tables, stools at the vendors, chairs and sofas indoors (kit.ts withSeats). */
  seats: Seat[];
  /**
   * Inside a building that can be walked into (anywhere within its outer outline, walls and doorway included): the
   * floor and ceiling heights there. null outdoors, and in buildings that stay solid.
   */
  indoors(x: number, z: number): { floor: number; ceiling: number } | null;
}

const SKY = 0x7bb1e8;
const FOG_COLOR = 0xbcd7f0;

/** On the -x walkway of Poly Road, by the shops, 15 m short of Nogora Junction. [guess] */
const SPAWN: Point = { x: 1.0, z: 142 };

/**
 * The campus road from the roundabout, past the academic blocks and the pitch to the halls, then along the
 * road by the Electrical Department. [osm] every point is on an OSM road (one is a midpoint, to keep legs short).
 */
const CORE: Point[] = [
  { x: 19.4, z: -177.9 },
  { x: 66.2, z: -183.5 },
  { x: 107.9, z: -188.5 },
  { x: 159.4, z: -194.1 },
  { x: 250, z: -205 },
  { x: 248.9, z: -212.1 },
  { x: 225.8, z: -241.9 },
  { x: 170, z: -311 },
  { x: 114.2, z: -380 },
  { x: 77.3, z: -369.6 },
  { x: 10.4, z: -332.2 },
];

/**
 * Along Poly Road through the gate, up the boulevard, half round the roundabout, out to the halls and back
 * (CORE), round the rest of the roundabout and back down to the first crossing, through the car park and out
 * through the east pedestrian gate, up Gbalave Street and back, then along Poly Road to Nogora Junction, an
 * arm of Wudake Avenue, and back to the start.
 */
const ROUTE: Point[] = [
  SPAWN,
  { x: 2.5, z: 100 },
  { x: -3.8, z: 52 },
  { x: -3.8, z: 4 },
  { x: -3.8, z: -80 },
  { x: -3.8, z: -153 },
  { x: -8.5, z: -165 },
  { x: -9.5, z: -174 },
  { x: 0, z: -183.5 },
  { x: 9.5, z: -174 },
  ...CORE,
  ...CORE.slice(0, -1).reverse(),
  { x: 9.5, z: -174 },
  { x: 8.5, z: -165 },
  { x: 3.8, z: -153 },
  { x: 3.8, z: -80 },
  { x: 3.8, z: -72 },
  { x: 12.9, z: -72 },
  { x: 12.9, z: -8.6 },
  { x: 24, z: -8.6 },
  { x: 14, z: -8.6 },
  { x: 12.9, z: -4 },
  { x: 8.65, z: -3.5 },
  { x: 8.65, z: 4.5 },
  { x: 8.65, z: 50 },
  { x: 20, z: 40.2 },
  { x: 45, z: 19.3 },
  { x: 20, z: 40.2 },
  { x: 2.5, z: 60 },
  { x: 6.5, z: 150 },
  { x: 7.3, z: 156.9 },
  { x: 21.5, z: 161.8 },
  { x: 7.3, z: 156.9 },
];

export function buildWorld(scene: THREE.Scene): WorldInfo {
  buildBackdrop(scene);
  buildApproach(scene);
  buildGate(scene);
  buildCampus(scene);
  // OSM buildings go round everything built by hand; then the roads and lawns, then trees in the space left.
  const roads = allRoads();
  const buildings = buildFootprints(scene, collidersFromScene(scene), (x, z) => roadDistance(roads, x, z));
  // Vendors, gutters, poles and compound walls round the houses (Prototype 006). /?nostreet leaves them out, to
  // measure what they cost in FPS.
  const noStreet = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nostreet');
  const street = noStreet ? { keepClear: [], trees: [] } : buildStreetLife(scene, buildings, roads);
  buildGrounds(scene);
  const clear = treeSpace(buildings, roads, collidersFromScene(scene), street.keepClear);
  const byHand = [...CAMPUS_TREES, ...APPROACH_TREES, ...street.trees].filter((t) => clear(t.x, t.z));
  const trunks = buildTrees(scene, [...byHand, ...treeSpots(clear, byHand)]);
  // Trunks inside the walkable world are solid (small rings, so a thousand cost nothing in the box sweep).
  const b = BOUNDS;
  const holder = new THREE.Object3D();
  holder.name = 'tree trunk outlines';
  holder.userData.solidRings = trunks.filter((r) => r[0] > b.minX - 1 && r[0] < b.maxX + 1 && r[1] > b.minZ - 1 && r[1] < b.maxZ + 1);
  scene.add(holder);
  const colliders = collidersFromScene(scene);
  const rings = ringsFromScene(scene);
  const spaces = indoorSpaces(scene);
  const indoors = new Indoors(spaces);
  return {
    colliders,
    walls: new Walls(rings),
    occluders: new Occluders(occludersFromScene(scene)),
    // No grass on floors indoors: the mask is in 1 m squares, so each outline is grown by 0.75 m to bare every
    // square it touches (the foot of a wall is bare earth anyway).
    grass: grassMask(colliders, [...rings, ...spaces.map((s) => insetRing(s.ring, -0.75))]),
    bounds: { ...BOUNDS },
    spawn: { ...SPAWN },
    route: ROUTE.map((p) => ({ ...p })),
    seats: seatsFromScene(scene),
    indoors: (x, z) => indoors.at(x, z),
  };
}

/** Every mesh's `userData.indoors`: the outlines of insides that can be walked into, with floor and ceiling heights. */
function indoorSpaces(scene: THREE.Scene): { ring: number[]; floor: number; ceiling: number }[] {
  const out: { ring: number[]; floor: number; ceiling: number }[] = [];
  scene.traverse((o) => {
    const list = o.userData.indoors as { ring: number[]; floor: number; ceiling: number }[] | undefined;
    if (list) out.push(...list);
  });
  return out;
}

/** Every mesh's `userData.seats` (kit.ts withSeats), in world space: seat builders place them directly. */
function seatsFromScene(scene: THREE.Scene): Seat[] {
  const out: Seat[] = [];
  scene.traverse((o) => {
    const seats = o.userData.seats as Seat[] | undefined;
    if (seats) for (const s of seats) out.push({ ...s });
  });
  return out;
}

/** Sky, haze, red laterite ground, and the hills that ring Ho. */
function buildBackdrop(scene: THREE.Scene): void {
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(FOG_COLOR, 85, 280);
  const [cx, cz] = [(GROUND.minX + GROUND.maxX) / 2, (GROUND.minZ + GROUND.maxZ) / 2];
  scene.add(single('ground', new THREE.PlaneGeometry(1800, 1800).rotateX(-Math.PI / 2).translate(cx, 0, cz), groundMaterial('earth')));

  // Far-off hills round the whole map, left out of the fog so they read as hazy silhouettes above it. [guess]
  const spots: [number, number, number, number][] = [];
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2 + 0.3;
    const d = 820 + ((k * 37) % 5) * 40;
    spots.push([cx + Math.cos(a) * d, cz + Math.sin(a) * d, 130 + ((k * 53) % 4) * 25, 70 + ((k * 29) % 5) * 15]);
  }
  const tints = [0x4a735d, 0x56826a, 0x3f6651];
  const hills: Placement[] = spots.map(([x, z, r, h], i) => ({ x, z, scale: [r, h, r * 0.9], rotY: i, color: tints[i % tints.length] }));
  const cone = new THREE.ConeGeometry(1, 1, 7, 1).translate(0, 0.5, 0);
  scene.add(placed('hills', cone, hills, tints[0], { material: lambert({ fog: false, flatShading: true }) }));
}
