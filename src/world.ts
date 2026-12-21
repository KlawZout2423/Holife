// Builds HTU and the town round it — the gate, the front campus and the Poly Road approach by hand from photos,
// everything else from OpenStreetMap — and tells the game what it needs to know about it.
import * as THREE from 'three';
import type { Rect } from './collision.ts';
import type { Point } from './autopilot.ts';
import { collidersFromScene, ringsFromScene } from './colliders.ts';
import { Walls, type Ring } from './walls.ts';
import { Occluders, occludersFromScene } from './occluders.ts';
import { GroundHeights, type GroundKind } from './ground.ts';
import { buildGate } from './scene/gate.ts';
import { APPROACH_TREES, buildApproach } from './scene/approach.ts';
import { buildCampus, CAMPUS_TREES } from './scene/campus.ts';
import { buildAutoQuarter } from './scene/automobile.ts';
import { buildDownloadedDetails } from './scene/downloadedDetails.ts';
import { buildNov29Decor } from './scene/nov29Decor.ts';
import { buildPerimeter, perimeterTrees } from './scene/perimeter.ts';
import { buildNogora, nogoraTrees } from './scene/nogora.ts';
import { buildFootprints, type Footprint } from './scene/footprints.ts';
import { Indoors, insetRing } from './scene/interiors.ts';
import { buildStreetLife, type StreetPlan } from './scene/street.ts';
import { buildTown, planMirageSpot } from './scene/town.ts';
import type { GrassMask } from './scene/grass.ts';
import { buildGrounds, allRoads, grassMask, GROUND, roadDistance, treeSpace, treeSpots } from './scene/grounds.ts';
import { hillsNow } from './scene/hills.ts';
import { buildCampusPlinths } from './scene/campusPlinths.ts';
import { single, type Seat } from './scene/kit.ts';
import { buildTrees, groundMaterial, type TreeSpot } from './scene/nature.ts';
import { kekesIn, type KekeFleet } from './scene/keke.ts';
import { vehiclesIn, type VehicleFleet } from './scene/vehicleFleets.ts';
import { bikesIn, type BikeFleet } from './scene/bikeFleet.ts';
import type { Stall } from './scene/market.ts';
import { SHOP_TRADE_PATCHES } from './scene/shops.ts';
import { NightLights, planLamps, type LampSources, type NightGlow } from './scene/nightLights.ts';
import { BOUNDS } from './scene/layout.ts';
import { BUS_PARK_CLEAR } from './busRoute.ts';
import { buildRoadBumps } from './scene/roadBumps.ts';
import { hazeColor, type Daylight } from './scene/sky.ts';
import { buildLand } from './scene/terrain.ts';
import { buildShowroom, type ShowroomInfo } from './scene/showroom.ts';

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
  /**
   * Height of the walkable surface at (x, z): the flat layer, slab or floor drawn there (tarmac 0.06, paving 0.04,
   * lawn 0.02...), 0 on bare ground. People stand at this height, not at y = 0 (ground.ts).
   */
  ground(x: number, z: number): number;
  /** What the ground at (x, z) is made of: tarmac, concrete, earth or grass (ground.ts; tyres grip by it). */
  surface(x: number, z: number): GroundKind;
  /** The kekes (keke.ts): where each is, who's driving which, and the driving of them. Null in a world without any. */
  kekes: KekeFleet | null;
  /** The downloaded cars (vehicleFleets.ts): where each is, who's driving which, and the driving of them. */
  vehicles: VehicleFleet | null;
  /** The downloaded Ducati (bikeFleet.ts): its one seat, its moving outline and its driving. */
  bikes: BikeFleet | null;
  /** The town's lamps (nightLights.ts): street lamps, shops, stalls, porches; lit after dark. */
  lights: NightLights;
  /** The roadside vendors' stalls (market.ts), where you can buy things (trade.ts). */
  stalls: Stall[];
  /** Poly Road modern hostel & housing agency showroom. */
  showroom: ShowroomInfo;
}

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
// On Poly Road the route keeps to the centreline, clear of the kekes in the lanes (vehicles.ts), as a person
// walking up the road would.
const ROUTE: Point[] = [
  SPAWN,
  { x: 5.0, z: 125 },
  { x: 3.3, z: 100 },
  { x: 0.6, z: 62 },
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
  { x: 2.2, z: 85 },
  { x: 3.3, z: 100 },
  { x: 6.5, z: 150 },
  { x: 7.3, z: 156.9 },
  { x: 21.5, z: 161.8 },
  { x: 7.3, z: 156.9 },
];

/** How the world is built for this device: `realLights`, the lamps that are real lights after dark (settings.ts). */
export interface WorldOptions {
  realLights?: number;
}

export function buildWorld(scene: THREE.Scene, daylight: Daylight | null = null, options: WorldOptions = {}): WorldInfo {
  buildBackdrop(scene, daylight);
  buildApproach(scene);
  buildGate(scene);
  buildCampus(scene);
  buildAutoQuarter(scene); // the Automobile Department, the JMTC service centre and yard, the taxi rank, the campus wall down the west side
  buildDownloadedDetails(scene); // the baked 27–28 November coach, vans, SUV and farmhouse room: visuals only
  buildNov29Decor(scene); // the baked 29 November shop, roof, shelter and pitch copies: visuals only
  buildPerimeter(scene); // the wall along Gbalave Street, the small gate by the Nunya Library, the bush past it (Street View, May 2026)
  buildNogora(scene); // Nogora Junction and the hostel road up Wudake Avenue NW (from the 20 December 2026 photos)
  const showroom = buildShowroom(scene);
  // OSM buildings go round everything built by hand; then the roads and lawns, then trees in the space left.
  const roads = allRoads();
  const buildings = buildFootprints(scene, collidersFromScene(scene), (x, z) => roadDistance(roads, x, z));
  // The town's pitches, courts, signs and Mawuli's gate, before the compound walls, which keep off them.
  const town = buildTown(scene, buildings, roads);
  const mirage = planMirageSpot(buildings, roads);
  // Vendors, gutters, poles and compound walls round the houses (Prototype 006). /?nostreet leaves them out, to
  // measure what they cost in FPS.
  const noStreet = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nostreet');
  const street: { keepClear: Ring[]; trees: TreeSpot[]; plan?: StreetPlan } = noStreet ? { keepClear: [], trees: [] } : buildStreetLife(scene, buildings, roads, mirage ? [mirage] : []);
  buildGrounds(scene);
  const activeHills = hillsNow();
  const plinths = activeHills ? buildCampusPlinths(scene, activeHills, buildings, roads) : null;
  const bumps = buildRoadBumps(scene); // Poly Road's speed ramps and potholes
  const clear = treeSpace(buildings, roads, collidersFromScene(scene), [...street.keepClear, ...town.keepClear, ...(plinths?.rings ?? []), ...collected<number[]>(scene, 'treesOut'), BUS_PARK_CLEAR as number[]]);
  const byHand = [...CAMPUS_TREES, ...APPROACH_TREES, ...perimeterTrees(), ...nogoraTrees(), ...street.trees, ...town.trees].filter((t) => clear(t.x, t.z));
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
  const ground = new GroundHeights(scene, BOUNDS);
  // What people and wheels stand on: the flat layers, plus the ramps and potholes in them.
  const groundAt = (x: number, z: number): number => ground.at(x, z) + bumps.at(x, z);
  const walls = new Walls(rings);
  const seats = seatsFromScene(scene);
  // The kekes take their places in the built world: their outlines go into the walls (and move with them), their
  // seats are the ones in `seats`, and each is stood on the road under its wheels.
  const kekes = kekesIn(scene);
  kekes?.join(seats, walls, groundAt);
  // The downloaded cars join the same seats, walls and road as the kekes, but never change the keke contract.
  const vehicles = vehiclesIn(scene);
  vehicles?.join(seats, walls, groundAt);
  // The motor joins the same seats, walls and road. Only its moving outline is solid; it is never a static collider.
  const bikes = bikesIn(scene);
  bikes?.join(seats, walls, groundAt);
  // The lamps that light up after dark, from what was built (nightLights.ts).
  const lights = new NightLights(planLamps(lampSources(scene, buildings, street), seeded(5150)), groundAt, options.realLights);
  lights.glow(nightGlows(scene));
  scene.add(lights.group);
  return {
    colliders,
    walls,
    occluders: new Occluders(occludersFromScene(scene)),
    // No grass on floors indoors: the mask is in 1 m squares, so each outline is grown by 0.75 m to bare every
    // square it touches (the foot of a wall is bare earth anyway). Nor on paving marked `userData.paved` (modern.ts).
    grass: grassMask(colliders, [...rings, ...spaces.map((s) => insetRing(s.ring, -0.75)), ...pavedRings(scene)]),
    bounds: { ...BOUNDS },
    spawn: { ...SPAWN },
    route: ROUTE.map((p) => ({ ...p })),
    seats,
    indoors: (x, z) => indoors.at(x, z),
    ground: groundAt,
    // A pothole can be smaller than the ground's half-metre squares, so it says for itself that it's down to the earth.
    surface: (x, z) => (bumps.at(x, z) < -0.01 ? 'earth' : ground.kind(x, z)),
    kekes,
    vehicles,
    bikes,
    lights,
    // Shop counters are trade patches too: the same 2 m reach and menu, but on permanent shopfronts.
    stalls: [...(street.plan?.stalls ?? []), ...SHOP_TRADE_PATCHES],
    showroom,
  };
}

/** What lights up after dark, read off what was built: poles, shopfronts, stalls and the doors of buildings. */
/** Outlines of paving drawn as one mesh (modern.ts forecourts): `userData.paved` on any mesh in the scene. */
function pavedRings(scene: THREE.Scene): number[][] {
  const out: number[][] = [];
  scene.traverse((o) => {
    const rings = o.userData.paved as number[][] | undefined;
    if (rings) out.push(...rings);
  });
  return out;
}

function lampSources(scene: THREE.Scene, buildings: readonly Footprint[], street: { plan?: StreetPlan }): LampSources {
  /** Where each instance of a box batch (kit.ts boxes) stands, and how big it is. */
  const instances = (name: string) => {
    const mesh = scene.getObjectByName(name) as THREE.InstancedMesh | undefined;
    if (!mesh?.isInstancedMesh) return [];
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    return Array.from({ length: mesh.count }, (_, i) => {
      mesh.getMatrixAt(i, m);
      m.decompose(p, q, s);
      return { x: p.x, z: p.z, w: s.x, d: s.z };
    });
  };
  return {
    poles: street.plan?.poles ?? [],
    campusPoles: instances('street light poles'),
    shops: (scene.getObjectByName('shops')?.userData.lamps as LampSources['shops'] | undefined) ?? [],
    stalls: street.plan?.stalls ?? [],
    doors: buildings.flatMap((f) => (f.interior ? [{ ...f.interior.door, campus: !!f.campus }] : [])),
    globes: (scene.getObjectByName('path lamp globes')?.userData.lamps as { x: number; y: number; z: number }[] | undefined) ?? [],
    fixtures: collected<NonNullable<LampSources['fixtures']>[number]>(scene, 'fixtures'),
  };
}

/** Every object's `userData[key]` list, in one list (scene order). */
function collected<T>(scene: THREE.Scene, key: string): T[] {
  const out: T[] = [];
  scene.traverse((o) => {
    const list = o.userData[key] as T[] | undefined;
    if (list) out.push(...list);
  });
  return out;
}

/** The materials that light up after dark (afeti.ts): each mesh's `userData.nightGlow`. */
function nightGlows(scene: THREE.Scene): NightGlow[] {
  const out: NightGlow[] = [];
  scene.traverse((o) => {
    const g = o.userData.nightGlow as Omit<NightGlow, 'material'> | undefined;
    const m = (o as THREE.Mesh).material;
    if (g && m instanceof THREE.MeshLambertMaterial) out.push({ material: m, on: g.on, strength: g.strength });
  });
  return out;
}

/** A repeatable random sequence (the same lamps lit on every load). */
function seeded(seed: number): () => number {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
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

/**
 * Haze, red laterite ground, and the real land round Ho (terrain.ts). The fog is the sky photo's horizon colour
 * (sky.ts), the same colour the land fades into, so the town, the fog and the distant hills meet without a line.
 */
function buildBackdrop(scene: THREE.Scene, daylight: Daylight | null): void {
  // Fog: 600 m far, so the town fades out before the edge of GROUND. It starts at 120 m: nearer, it greyed the street
  // the player is standing in.
  scene.fog = new THREE.Fog(hazeColor(), 120, 600);
  // The red earth under everything: all of GROUND (out to Mawuli School and Mirage) and 200 m round it.
  const [cx, cz] = [(GROUND.minX + GROUND.maxX) / 2, (GROUND.minZ + GROUND.maxZ) / 2];
  const [gw, gd] = [GROUND.maxX - GROUND.minX + 400, GROUND.maxZ - GROUND.minZ + 400];
  scene.add(single('ground', new THREE.PlaneGeometry(gw, gd).rotateX(-Math.PI / 2).translate(cx, 0, cz), groundMaterial('earth')));
  if (!daylight) return;
  buildLand(scene, {
    sunDirection: daylight.sun.position.clone().normalize(),
    sunLight: daylight.sun.color.clone().multiplyScalar(daylight.sun.intensity),
    skyLight: daylight.sky.color.clone().multiplyScalar(daylight.sky.intensity),
    haze: hazeColor(),
  });
}
