// The front of the campus, from the gate to the taxi-rank roundabout: grounds, the boulevard, street
// lights, trees, cars and benches. The buildings are in buildings.ts; the lawn under it all and everything
// past the roundabout is in grounds.ts and footprints.ts, from OpenStreetMap.
// [photo] the aerial photo, drone shots from inside and outside the gate, ground photos of the campus.
// [map] the HTU campus map: what stands where.
// [guess] every size and distance not tagged otherwise.
import * as THREE from 'three';
import { areaBox, areaFlat, blockers, boxes, canvasTexture, flats, lambert, LAYER, railingWalls, roundFootprint, seeded, single, withSeats, type BoxSpec, type FlatSpec, type Placement, type Seat, type WallRun } from './kit.ts';
import { BOULEVARD, EAST, ROUNDABOUT, TAXIS, WEST, type Area } from './layout.ts';
import { buildCampusBuildings, shadeFill } from './buildings.ts';
import { ASOGLI_PAVING, buildAsogli } from './asogli.ts';
import { buildCars, CAR_SIZE, type CarKind, type CarSpot } from './cars.ts';
import { AUTO_YARD_CARS } from './automobile.ts';
import { osmRoadLines, PAVERS } from './grounds.ts';
import { groundMaterial, leafyShrubs, pavementMaterial, type TreeSpot } from './nature.ts';
import { buildPaving, filletRing, type Paved } from './paving.ts';

const HEDGE = 0x8fa83a; // [photo] yellow-green clipped hedges
const KERB = 0xd8d4c8;

export function buildCampus(scene: THREE.Scene): void {
  buildGround(scene);
  buildBoulevard(scene);
  buildRoundabout(scene);
  buildCampusBuildings(scene);
  buildAsogli(scene);
  addStreetLights(scene);
  addCars(scene);
  addBenches(scene);
  addFlag(scene, -12.5, -4.5); // [photo] flags just inside the gate on the left
}

/** Paving, tarmac and parking lines. */
function buildGround(scene: THREE.Scene): void {
  const b = BOULEVARD;
  const r = ROUNDABOUT;
  const [north, south] = b.crossings[0]; // the first crossing, where the service roads join

  buildPaving(scene, campusPavers(), pavingNeighbours());
  scene.add(flats('packed earth under the trees', [areaFlat(EAST.benches)], 0xffffff, LAYER.paving, groundMaterial('earth', 0xffffff, 1.1)));

  scene.add(flats('tarmac', [
    { x: 0, z: r.z / 2, w: 2 * b.halfWidth, d: -r.z }, // the boulevard, up to the middle of the roundabout
    { x: 8.55, z: (north + south) / 2, w: 3.7, d: south - north }, // the first crossing, across the footpath to the driveway
    areaFlat(EAST.drive),
    areaFlat(EAST.carPark),
    areaFlat(EAST.asogliPark),
  ], 0xffffff, LAYER.tarmac, pavementMaterial('asphalt')));

  // Parking bays: two rows facing an aisle down the middle of the car park.
  const p = EAST.carPark;
  const lines: FlatSpec[] = [];
  for (let x = p.minX + 0.7; x <= p.maxX - 0.2; x += 2.8) lines.push({ x, z: p.maxZ - 2.4, w: 0.1, d: 4.4 }, { x, z: p.minZ + 2.2, w: 0.1, d: 4.4 });
  const ap = EAST.asogliPark;
  for (let x = ap.minX + 0.4; x <= ap.maxX - 0.2; x += 2.8) lines.push({ x, z: ap.maxZ - 2.6, w: 0.1, d: 4.4 });
  // The car park by the F. O. Kwami Block: white lines on the pavers, a row each side of the drive and one under
  // the canopy.
  const w = WEST_PARK;
  for (let k = 0; k <= w.rowBays; k++) for (const z of [w.southZ, w.northZ]) lines.push({ x: w.rowX0 + 2.8 * k, z, w: 0.1, d: 4.6 });
  for (let k = 0; k <= w.canopyBays; k++) lines.push({ x: w.canopyX, z: w.lineZ(k), w: 4.6, d: 0.1 });
  scene.add(flats('parking lines', lines, 0xe9e6dc, LAYER.lines));
}

/**
 * The car park north of the hall [satellite]: the drive runs in along its middle, a row of bays each side of it,
 * cars reversed in, noses to the drive; and a row along the F. O. Kwami Block's verandas under the shade canopy.
 * [guess] sizes; a pickup (5.33 m) fits in any row.
 */
const WEST_PARK = (() => {
  const c = WEST.canopy;
  const z0 = c.minZ + 0.3;
  return {
    rowX0: -60.6, // the first bay line of the rows by the drive
    rowBays: 7,
    bayX: (k: number) => -60.6 + 1.4 + 2.8 * k,
    southZ: 4.7, // the rows' middles: the drive runs between, z 7.4..12.4
    northZ: 15.0,
    lineZ: (k: number) => z0 + 2.8 * k, // the canopy row's bay lines
    bayZ: (k: number) => z0 + 1.4 + 2.8 * k,
    canopyX: c.minX + 2.75,
    canopyBays: 5,
  };
})();

/**
 * The crossing path from the second crossing, east of the boulevard. [guess] 2.2 m wide. [photo] none to the west: the
 * 2021 photo up the walk to the auditorium, taken from south of it, shows the lawn whole from the walk to the boulevard.
 */
const CROSS_PATHS: Area[] = [{ minX: BOULEVARD.wallX + 0.15, maxX: BOULEVARD.wallX + 0.15 + 62.35, minZ: -102.1, maxZ: -99.9 }];

/**
 * [photo] Everything paved in grey interlocking pavers at the front of the campus: the footpaths, the apron at the auditorium's
 * boulevard door and the drive curving past it ([osm]), the service roads
 * ([osm] paving_stones), the turning circle at the auditorium's porch, the drive and car park by the F. O. Kwami
 * Block; and the rest of the campus's walks and drives that OSM says are paved (grounds.ts PAVERS).
 */
export function campusPavers(): Paved[] {
  return [
    { area: EAST.path },
    { area: WEST.apron },
    { line: WEST.drive.line, width: WEST.drive.width },
    { area: WEST.path },
    ...CROSS_PATHS.map((area) => ({ area })),
    { area: WEST.serviceRoad },
    { area: EAST.serviceRoad },
    { area: WEST.backDrive },
    { area: WEST.carPark },
    { area: WEST.canopyRow },
    { area: WEST.porchApron },
    ...WEST.lawnCorners.map(([x, z, sx, sz, r]) => ({ ring: filletRing(x, z, sx, sz, r) })),
    ...ASOGLI_PAVING.map((area) => ({ area })),
    ...osmRoadLines().filter((r) => r.color === PAVERS).map((r) => ({ line: r.line, width: r.width })),
  ];
}

/** What the pavers run up to without a kerb: roads, the boulevard and its walls, the front wall, hedges, buildings. */
function pavingNeighbours(): Paved[] {
  const b = BOULEVARD;
  const [north, south] = b.crossings[0];
  const t = WEST.tower;
  const k = WEST.kwami;
  return [
    { area: { minX: -b.wallX - 0.15, maxX: b.wallX + 0.15, minZ: ROUNDABOUT.z, maxZ: 0 } }, // the boulevard and its walls
    { area: { minX: WEST.fence[1][0], maxX: 400, minZ: -0.25, maxZ: 400 } }, // the front wall, and outside it
    { area: { minX: 6.7, maxX: 10.4, minZ: north, maxZ: south } }, // the first crossing
    { area: EAST.drive },
    { area: EAST.carPark },
    { area: EAST.asogliPark },
    ...EAST.hedges.map((area) => ({ area })),
    { cx: 0, cz: ROUNDABOUT.z, r0: 0, r1: ROUNDABOUT.road },
    { area: WEST.auditorium },
    { area: WEST.auditoriumEast },
    { area: WEST.auditoriumWest },
    { area: WEST.wingJoin },
    { area: { ...WEST.porch, minZ: WEST.porch.minZ - 0.7 } },
    { area: k.long },
    { area: k.link },
    { area: k.head },
    { area: WEST.wing },
    { cx: WEST.cornerTower.x, cz: WEST.cornerTower.z, r0: 0, r1: WEST.cornerTower.radius },
    { area: EAST.asogli },
    { cx: t.x, cz: t.z, r0: 0, r1: t.radius },
    ...osmRoadLines().filter((r) => r.color !== PAVERS).map((r) => ({ line: r.line, width: r.width })),
  ];
}

/** The median, its round shrubs and the railing walls, all broken at the crossings. */
function buildBoulevard(scene: THREE.Scene): void {
  const b = BOULEVARD;
  const median = stretches(b.medianFrom, b.end, b.crossings);
  scene.add(boxes('boulevard median', median.map(([n, s]) => ({ x: 0, z: (n + s) / 2, w: b.medianWidth, d: s - n, h: 0.3 })), KERB, { solid: true }));
  scene.add(boxes('boulevard median grass', median.map(([n, s]) => ({ x: 0, z: (n + s) / 2, w: b.medianWidth - 0.2, d: s - n - 0.2, h: 0.02, y: 0.3 })), 0xffffff, { material: groundMaterial('grass') }));

  // [photo] Clipped round shrubs, evenly spaced. They stand inside the solid kerb, so they need no collision.
  const rand = seeded(11);
  const greens = [0x4a8a2c, 0x5d9631, 0x3f7d2a];
  const shrubs: Placement[] = [];
  for (const [n, s] of median) {
    for (let z = s - 2.5; z > n + 1.5; z -= 6) shrubs.push({ x: 0, y: 0.95, z, scale: [0.75, 0.8, 0.75], rotY: rand() * 6, color: greens[Math.floor(rand() * 3)] });
  }
  scene.add(leafyShrubs('median shrubs', shrubs, greens[0]));

  const runs: WallRun[] = [];
  for (const side of [-1, 1]) {
    for (const [n, s] of stretches(-0.2, b.end, b.crossings)) runs.push({ from: [side * b.wallX, s], to: [side * b.wallX, n] });
  }
  railingWalls(scene, 'boulevard walls', runs, b.wall);

  // [photo] The clipped hedge between the east footpath and the driveway.
  scene.add(boxes('hedges', EAST.hedges.map((h) => areaBox(h, 0.8)), HEDGE, { solid: true }));
}

/**
 * The parts of the stretch from `south` in to `north` (south > north) that are not inside a crossing,
 * as [north, south] pairs, nearest the gate first.
 */
export function stretches(south: number, north: number, crossings: readonly [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let s = south;
  for (const [cn, cs] of [...crossings].sort((p, q) => q[1] - p[1])) {
    if (cs < s) out.push([Math.max(cs, north), s]);
    s = Math.min(s, cn);
  }
  if (north < s) out.push([north, s]);
  return out;
}

/** [photo] A kerbed island with a hedge round its edge and a street light in the middle. */
function buildRoundabout(scene: THREE.Scene): void {
  const r = ROUNDABOUT;
  const disc = (radius: number, y: number) => new THREE.CircleGeometry(radius, 40).rotateX(-Math.PI / 2).translate(0, y, r.z);
  scene.add(single('roundabout', disc(r.road, LAYER.roundabout), pavementMaterial('asphalt')));
  scene.add(single('roundabout kerb', new THREE.CylinderGeometry(r.island, r.island, 0.3, 32).translate(0, 0.15, r.z), lambert({ color: KERB })));
  scene.add(single('roundabout grass', disc(r.island - 0.2, 0.31), groundMaterial('grass')));

  const ring: Placement[] = [];
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    ring.push({ x: Math.cos(a) * (r.island - 0.9), z: r.z + Math.sin(a) * (r.island - 0.9), y: 0.7, scale: [1.0, 0.55, 1.0], rotY: a });
  }
  scene.add(leafyShrubs('roundabout hedge', ring, HEDGE));
  scene.add(blockers('roundabout island', roundFootprint(0, r.z, r.island)));
}

/** [photo] Single-arm street lights along the west side of the boulevard, and a double one on the roundabout. */
function addStreetLights(scene: THREE.Scene): void {
  const x = -8.3;
  const zs: number[] = [];
  for (let z = -12; z >= -146; z -= 14) zs.push(z);
  const r = ROUNDABOUT;
  scene.add(boxes('street light poles', zs.map((z) => ({ x, z, w: 0.2, d: 0.2, h: 9 })), 0x8c8f93, { solid: true }));
  const fittings: BoxSpec[] = [];
  for (const z of zs) fittings.push({ x: x + 1.0, z, w: 2.0, d: 0.1, h: 0.1, y: 8.8 }, { x: x + 2.0, z, w: 0.7, d: 0.3, h: 0.12, y: 8.68 });
  fittings.push({ x: 0, z: r.z, w: 0.22, d: 0.22, h: 10 }); // inside the island, which already blocks
  for (const s of [-1, 1]) fittings.push({ x: s * 1.0, z: r.z, w: 2.0, d: 0.1, h: 0.1, y: 9.8 }, { x: s * 2.0, z: r.z, w: 0.7, d: 0.3, h: 0.12, y: 9.68 });
  scene.add(boxes('street light fittings', fittings, 0x8c8f93));
}

/**
 * Shade trees and a few palms, [guess] placed round the front campus from the photos. world.ts plants them with
 * the rest (nature.ts), leaving out any on an OSM road or too close to an OSM building.
 */
export const CAMPUS_TREES: TreeSpot[] = [
  // west: round the auditorium and further in. [photo] none on the lawns either side of the walk up to the porch,
  // nor between the hall and the boulevard: the drone shot and the 2021 photo up the walk show them open.
  ...([[-84, -14], [-64, -64], [-62, -112], [-56, -134], [-36, -140], [-18, -146], [-60, -155],
    // east: round the Asogli Complex, over the benches, and further in
    [62, -8], [64, -30], [63, -55], [36, -34], [40, -42], // two in the Asogli Complex's courtyard [62, -78], [30, -82], [38, -90], [18, -112],
    [40, -116], [60, -120], [26, -134], [48, -140], [64, -150], [20, -150],
    // just outside the front campus on either side
    [-80, -150], [84, -150], [-90, -60], [-84, -110], [90, -40], [96, -70],
  ] as [number, number][]).map(([x, z], i): TreeSpot => ({ x, z, kind: i % 5 === 3 ? 'tall' : 'shade', size: 1.1 })),
  // [photo] palms just inside the gate and along the boulevard (2021 photos); one on each lawn either side of the
  // auditorium's porch (the drone shot, and the 2021 photo up the walk)
  ...([[-13, -16], [63, -14], [66, -94], [-30, -58], [-53, -57]] as [number, number][]).map(([x, z]): TreeSpot => ({ x, z, kind: 'palm' })),
];

/**
 * Parked cars in the two car parks and taxis queuing at the rank (cars.ts models). Each stands in an invisible solid
 * box the size of its body (CAR_SIZE), so the player and the camera keep clear of it. Nose to +z is yaw 0.
 */
function addCars(scene: THREE.Scene): void {
  const p = EAST.carPark;
  const front = p.maxZ - 2.4; // row by the wall, noses to the wall
  const back = p.minZ + 2.2; // row by the Asogli Complex, reversed in, noses to the aisle
  const bay = (k: number) => p.minX + 2.1 + k * 2.8;
  // By the F. O. Kwami Block: the row under the shade canopy (addCanopy), noses out to the car park, and the rows
  // either side of the drive, noses to it.
  const w = WEST_PARK;
  const west = (k: number, kind: CarKind, color: number): CarSpot => ({ x: w.canopyX, z: w.bayZ(k), yaw: Math.PI / 2, kind, color });
  const south = (k: number, kind: CarKind, color: number): CarSpot => ({ x: w.bayX(k), z: w.southZ, yaw: 0, kind, color });
  const north = (k: number, kind: CarKind, color: number): CarSpot => ({ x: w.bayX(k), z: w.northZ, yaw: Math.PI, kind, color });
  const cars: CarSpot[] = [
    { x: bay(0), z: front, yaw: 0, kind: 'saloon', color: 0xb9bdc2 },
    { x: bay(1), z: front, yaw: 0, kind: 'suv', color: 0x15171a },
    { x: bay(3), z: front, yaw: 0, kind: 'hatch', color: 0x6e1418 },
    { x: bay(5), z: front, yaw: 0, kind: 'saloon', color: 0xeef0f2 },
    { x: bay(0), z: back, yaw: 0, kind: 'saloon', color: 0x1f3f73 },
    { x: bay(2), z: back, yaw: 0, kind: 'hatch', color: 0xeef0f2 },
    { x: bay(3), z: p.minZ + 2.75, yaw: 0, kind: 'pickup', color: 0xb9bdc2 }, // cars.ts: 5.33 m, clear of the wall
    { x: bay(4), z: back, yaw: 0, kind: 'hatch', color: 0x6c7075 },
    { x: bay(6), z: back, yaw: 0, kind: 'suv', color: 0xeef0f2 },
    west(0, 'suv', 0x6c7075),
    west(1, 'saloon', 0xeef0f2),
    west(2, 'pickup', 0xeef0f2),
    west(4, 'saloon', 0x15171a),
    south(0, 'hatch', 0xb9bdc2),
    south(1, 'suv', 0x6e1418),
    south(3, 'saloon', 0xb9bdc2),
    south(4, 'suv', 0x15171a),
    south(6, 'hatch', 0x6e1418),
    north(1, 'saloon', 0xeef0f2),
    north(2, 'pickup', 0xb9bdc2),
    north(5, 'saloon', 0x1f3f73),
    // along the Asogli Complex's face into the campus, nosed in
    ...([[0, 'saloon', 0xeef0f2], [1, 'hatch', 0x1f3f73], [3, 'suv', 0x15171a], [4, 'saloon', 0xb9bdc2], [6, 'hatch', 0x6e1418], [7, 'saloon', 0x6c7075]] as [number, CarKind, number][]).map(
      ([k, kind, color]): CarSpot => ({ x: EAST.asogliPark.minX + 1.8 + 2.8 * k, z: EAST.asogliPark.maxZ - 2.6, yaw: 0, kind, color }),
    ),
    // taxis at the rank, queuing for the roundabout
    ...TAXIS.map(([x, z], i): CarSpot => ({ x, z, yaw: Math.PI, kind: 'taxi', color: [0xe6e6e6, 0xb8bcc2, 0x8e949c][i % 3] })),
    ...AUTO_YARD_CARS,
  ];
  scene.add(buildCars('parked cars', cars));
  scene.add(blockers('cars', cars.map(({ x, z, yaw, kind }) => {
    const size = CAR_SIZE[kind];
    const across = Math.abs(Math.sin(yaw)) > 0.5; // turned a quarter: its length lies along x
    return { x, z, w: across ? size.length : size.width, d: across ? size.width : size.length, h: kind === 'suv' || kind === 'pickup' ? 1.8 : 1.45 };
  })));
  addCanopy(scene);
}

/**
 * [photo] The shade over the west row of the car park by the F. O. Kwami Block: green roofing sheet on steel posts,
 * falling to the back. Posts on the bay lines every three bays and at the end, so cars fit between; the sheet is
 * overhead, its grey underside lit like the slabs' (buildings.ts shadeFill).
 */
function addCanopy(scene: THREE.Scene): void {
  const c = WEST.canopy;
  const w = WEST_PARK;
  const zs = [0, 2, 4, w.canopyBays].map((k) => w.lineZ(k));
  const [xBack, xFront] = [c.minX + 0.15, c.maxX - 0.15];
  const [yBack, yFront] = [c.height - 0.3, c.height];
  const posts: BoxSpec[] = zs.flatMap((z) => [
    { x: xBack, z, w: 0.12, d: 0.12, h: yBack },
    { x: xFront, z, w: 0.12, d: 0.12, h: yFront },
  ]);
  scene.add(boxes('canopy posts', posts, 0x5a5f63, { solid: true }));
  const [z0, z1] = [zs[0] - 0.3, zs[zs.length - 1] + 0.3];
  const beams: BoxSpec[] = [xBack, xFront].map((x, i) => ({ x, z: (z0 + z1) / 2, w: 0.12, d: z1 - z0, h: 0.15, y: (i ? yFront : yBack) - 0.15 }));
  scene.add(boxes('canopy beams', beams, 0x5a5f63));
  const wide = c.maxX - c.minX + 0.4;
  const tilt = Math.atan2(yFront - yBack, xFront - xBack);
  const [mx, my, mz] = [(c.minX + c.maxX) / 2, (yBack + yFront) / 2, (z0 + z1) / 2];
  const sheet = new THREE.BoxGeometry(wide, 0.04, z1 - z0 + 0.6).rotateZ(tilt).translate(mx, my + 0.03, mz);
  scene.add(single('canopy roof', sheet, lambert({ color: 0x2f8a55 })));
  const under = new THREE.PlaneGeometry(wide, z1 - z0 + 0.6).rotateX(Math.PI / 2).rotateZ(tilt).translate(mx, my + 0.005, mz);
  const grey = lambert({ color: 0xc9ccc8 });
  const soffit = single('canopy underside', under, grey);
  shadeFill(soffit, grey, 0.2);
  scene.add(soffit);
}

/** [photo] White concrete benches and blue tables under the trees, where students sit between classes. */
function addBenches(scene: THREE.Scene): void {
  const concrete: BoxSpec[] = [];
  const benchSeats: Seat[] = [];
  for (const [x, z] of [[28, -80], [33, -79.5], [40, -81], [27.5, -90.5], [35, -91]]) {
    concrete.push({ x, z, w: 1.8, d: 0.45, h: 0.45 }, { x, z: z - 0.2, w: 1.8, d: 0.08, h: 0.45, y: 0.45 });
    // Three places, backs to the slab on the -z side, facing +z.
    for (const dx of [-0.5, 0, 0.5]) benchSeats.push({ x: x + dx, z: z + 0.03, y: 0.45, yaw: Math.PI });
  }
  const blue: BoxSpec[] = [];
  const tableSeats: Seat[] = [];
  for (const [x, z] of [[34, -84.5], [29, -86], [39, -87.5]]) {
    blue.push({ x, z, w: 1.6, d: 0.8, h: 0.75 }, { x, z: z - 0.75, w: 1.6, d: 0.3, h: 0.45 }, { x, z: z + 0.75, w: 1.6, d: 0.3, h: 0.45 });
    // Two places on each bench, facing the table.
    for (const dx of [-0.4, 0.4]) tableSeats.push({ x: x + dx, z: z - 0.75, y: 0.45, yaw: Math.PI }, { x: x + dx, z: z + 0.75, y: 0.45, yaw: 0 });
  }
  scene.add(withSeats(boxes('benches', concrete, 0xe9e6dc, { solid: true }), benchSeats));
  scene.add(withSeats(boxes('picnic tables', blue, 0x2f62b0, { solid: true }), tableSeats));
}

/** Flagpole with the Ghana flag. */
function addFlag(scene: THREE.Scene, x: number, z: number): void {
  scene.add(boxes('flagpole', [{ x, z, w: 0.12, d: 0.12, h: 9 }], 0xd0d0d0, { solid: true }));
  const tex = canvasTexture(300, 200, (ctx) => {
    ctx.fillStyle = '#ce1126';
    ctx.fillRect(0, 0, 300, 67);
    ctx.fillStyle = '#fcd116';
    ctx.fillRect(0, 67, 300, 66);
    ctx.fillStyle = '#006b3f';
    ctx.fillRect(0, 133, 300, 67);
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 30 : 12;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(150 + r * Math.cos(a), 100 + r * Math.sin(a));
    }
    ctx.closePath();
    ctx.fill();
  });
  const flag = new THREE.PlaneGeometry(1.8, 1.2).translate(x + 0.96, 8.2, z);
  scene.add(single('flag', flag, lambert({ map: tex, color: tex ? 0xffffff : 0xce1126, side: THREE.DoubleSide })));
}
