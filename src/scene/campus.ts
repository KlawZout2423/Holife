// The front of the campus, from the gate to the taxi-rank roundabout: grounds, the boulevard, street
// lights, trees, cars and benches. The buildings are in buildings.ts.
// [photo] the aerial photo, drone shots from inside and outside the gate, ground photos of the campus.
// [map] the HTU campus map: what stands where.
// [guess] every size and distance not tagged otherwise.
import * as THREE from 'three';
import { areaBox, areaFlat, blockers, boxes, canvasTexture, flats, lambert, LAYER, placed, railingWalls, roundFootprint, seeded, single, type BoxSpec, type FlatSpec, type Placement, type WallRun } from './kit.ts';
import { BOULEVARD, EAST, ROUNDABOUT, WEST } from './layout.ts';
import { buildCampusBuildings } from './buildings.ts';

const LAWN = 0x5f8a3a;
const TARMAC = 0x3d3e40;
const PAVING = 0x9a958c; // [photo] grey concrete paving
const HEDGE = 0x8fa83a; // [photo] yellow-green clipped hedges
const KERB = 0xd8d4c8;

export function buildCampus(scene: THREE.Scene): void {
  buildGround(scene);
  buildBoulevard(scene);
  buildRoundabout(scene);
  buildCampusBuildings(scene);
  addStreetLights(scene);
  addTrees(scene);
  addCars(scene);
  addBenches(scene);
  addFlag(scene, -12.5, -4.5); // [photo] flags just inside the gate on the left
}

/** Lawns, paving, tarmac and parking lines. */
function buildGround(scene: THREE.Scene): void {
  const b = BOULEVARD;
  const r = ROUNDABOUT;
  const [north, south] = b.crossings[0]; // the first crossing, where the service roads join

  scene.add(flats('lawns', [
    { x: 10, z: -160.1, w: 240, d: 319.8 }, // the whole campus inside the wall, x -110..130
  ], LAWN, LAYER.lawn));

  scene.add(flats('paving', [
    areaFlat(EAST.path),
    areaFlat(WEST.forecourt),
    areaFlat(WEST.path),
    { x: -38.825, z: -101, w: 62.35, d: 2.2 }, // path from the second crossing, west
    { x: 38.825, z: -101, w: 62.35, d: 2.2 }, // ... and east
    areaFlat(EAST.benches, 0x9b7b58), // packed earth under the trees
    areaFlat(WEST.taxiRank, 0xb5a07f), // [map] gravel
  ], PAVING, LAYER.paving));

  scene.add(flats('tarmac', [
    { x: 0, z: r.z / 2, w: 2 * b.halfWidth, d: -r.z }, // the boulevard, up to the middle of the roundabout
    { x: 10, z: r.z, w: 240, d: r.armWidth }, // [map] the roads west and east from the roundabout
    { x: 0, z: (r.z - 320) / 2, w: r.armWidth, d: 320 + r.z }, // [map] and north into the academic core
    { x: 8.55, z: (north + south) / 2, w: 3.7, d: south - north }, // the first crossing, across the footpath to the driveway
    areaFlat(EAST.drive),
    areaFlat(EAST.serviceRoad),
    areaFlat(WEST.serviceRoad),
    areaFlat(EAST.carPark),
  ], TARMAC, LAYER.tarmac));

  // Parking bays: two rows facing an aisle down the middle of the car park.
  const p = EAST.carPark;
  const lines: FlatSpec[] = [];
  for (let x = p.minX + 0.7; x <= p.maxX - 0.2; x += 2.8) lines.push({ x, z: p.maxZ - 2.4, w: 0.1, d: 4.4 }, { x, z: p.minZ + 2.2, w: 0.1, d: 4.4 });
  scene.add(flats('parking lines', lines, 0xe9e6dc, LAYER.lines));
}

/** The median, its round shrubs and the railing walls, all broken at the crossings. */
function buildBoulevard(scene: THREE.Scene): void {
  const b = BOULEVARD;
  const median = stretches(b.medianFrom, b.end, b.crossings);
  scene.add(boxes('boulevard median', median.map(([n, s]) => ({ x: 0, z: (n + s) / 2, w: b.medianWidth, d: s - n, h: 0.3 })), KERB, { solid: true }));
  scene.add(boxes('boulevard median grass', median.map(([n, s]) => ({ x: 0, z: (n + s) / 2, w: b.medianWidth - 0.2, d: s - n - 0.2, h: 0.02, y: 0.3 })), LAWN));

  // [photo] Clipped round shrubs, evenly spaced. They stand inside the solid kerb, so they need no collision.
  const rand = seeded(11);
  const greens = [0x4a8a2c, 0x5d9631, 0x3f7d2a];
  const shrubs: Placement[] = [];
  for (const [n, s] of median) {
    for (let z = s - 2.5; z > n + 1.5; z -= 6) shrubs.push({ x: 0, y: 0.95, z, scale: [0.75, 0.8, 0.75], rotY: rand() * 6, color: greens[Math.floor(rand() * 3)] });
  }
  scene.add(placed('median shrubs', new THREE.IcosahedronGeometry(1, 1), shrubs, greens[0], { material: lambert({ flatShading: true }) }));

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
  scene.add(single('roundabout', disc(r.road, LAYER.roundabout), lambert({ color: TARMAC })));
  scene.add(single('roundabout kerb', new THREE.CylinderGeometry(r.island, r.island, 0.3, 32).translate(0, 0.15, r.z), lambert({ color: KERB })));
  scene.add(single('roundabout grass', disc(r.island - 0.2, 0.31), lambert({ color: LAWN })));

  const ring: Placement[] = [];
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    ring.push({ x: Math.cos(a) * (r.island - 0.9), z: r.z + Math.sin(a) * (r.island - 0.9), y: 0.7, scale: [1.0, 0.55, 1.0], rotY: a });
  }
  scene.add(placed('roundabout hedge', new THREE.IcosahedronGeometry(1, 1), ring, HEDGE, { material: lambert({ flatShading: true }) }));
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

/** Shade trees (solid trunk, leafy crown overhead) and a few palms. */
function addTrees(scene: THREE.Scene): void {
  const shade: [number, number][] = [
    // west: round the auditorium and over the big lawn
    [-48, -6], [-60, -10], [-58, -46], [-30, -58], [-48, -62], [-64, -64], [-20, -66], [-38, -80], [-56, -88],
    [-24, -90], [-62, -112], [-44, -116], [-22, -120], [-56, -134], [-36, -140], [-18, -146], [-60, -155],
    // east: round the Asogli Complex, over the benches, and further in
    [62, -8], [64, -30], [63, -55], [24, -66], [46, -66], [62, -78], [30, -82], [38, -90], [18, -112],
    [40, -116], [60, -120], [26, -134], [48, -140], [64, -150], [20, -150],
    // scenery past the roundabout (outside the walkable area)
    [-62, -205], [-58, -232], [-66, -262], [-30, -262], [-14, -206], [30, -232], [64, -228], [-80, -150],
    [84, -150], [-90, -60], [-84, -110], [90, -40], [96, -70],
  ];
  const greens = [0x2f5f2a, 0x3b6e2e, 0x4a7a34, 0x355f30];
  scene.add(boxes('tree trunks', shade.map(([x, z]) => ({ x, z, w: 0.5, d: 0.5, h: 3.4 })), 0x5a4030, { solid: true }));
  const crowns: Placement[] = shade.map(([x, z], i) => ({ x, z, y: 5.2, scale: [3.4 + (i % 3) * 0.5, 2.6, 3.4 + (i % 2) * 0.6], rotY: i, color: greens[i % greens.length] }));
  scene.add(placed('tree crowns', new THREE.IcosahedronGeometry(1, 1), crowns, greens[0], { material: lambert({ flatShading: true }) }));

  const palms: [number, number][] = [[-19, -3.5], [63, -14], [-20, -56], [66, -94]];
  scene.add(boxes('palm trunks', palms.map(([x, z]) => ({ x, z, w: 0.35, d: 0.35, h: 6.5 })), 0x8a7356, { solid: true }));
  const fronds: Placement[] = palms.map(([x, z], i) => ({ x, z, y: 6.6, scale: [2.6, 0.9, 2.6], rotY: i * 0.7, color: 0x3f7d2a }));
  scene.add(placed('palm crowns', new THREE.IcosahedronGeometry(1, 0), fronds, 0x3f7d2a, { material: lambert({ flatShading: true }) }));
}

/** Parked cars in the car park and taxis at the rank: solid body, darker cabin on top. */
function addCars(scene: THREE.Scene): void {
  const p = EAST.carPark;
  const front = p.maxZ - 2.4; // row by the wall
  const back = p.minZ + 2.2; // row by the Asogli Complex
  const bay = (k: number) => p.minX + 2.1 + k * 2.8;
  const t = WEST.taxiRank;
  const cars: [number, number, number][] = [
    [bay(0), front, 0xb8bcc2], [bay(1), front, 0x2d2f33], [bay(3), front, 0xa8312b], [bay(5), front, 0xf2f2f2],
    [bay(0), back, 0x2b5c9e], [bay(2), back, 0xe8e8e8], [bay(3), back, 0x9a9ea4], [bay(4), back, 0x6b1f22], [bay(6), back, 0xf2f2f2],
    [t.minX + 3, t.maxZ - 5, 0xd9b43a], [t.minX + 6, t.maxZ - 5, 0xd9b43a], [t.minX + 9, t.maxZ - 5, 0xd9b43a], // taxis
  ];
  scene.add(boxes('cars', cars.map(([x, z, color]) => ({ x, z, w: 1.8, d: 4.4, h: 0.8, y: 0.25, color })), 0xffffff, { solid: true }));
  scene.add(boxes('car cabins', cars.map(([x, z]) => ({ x, z: z - 0.2, w: 1.6, d: 2.3, h: 0.6, y: 1.05 })), 0x2b3540));
}

/** [photo] White concrete benches and blue tables under the trees, where students sit between classes. */
function addBenches(scene: THREE.Scene): void {
  const concrete: BoxSpec[] = [];
  for (const [x, z] of [[28, -80], [33, -79.5], [40, -81], [27.5, -90.5], [35, -91]]) {
    concrete.push({ x, z, w: 1.8, d: 0.45, h: 0.45 }, { x, z: z - 0.2, w: 1.8, d: 0.08, h: 0.45, y: 0.45 });
  }
  const blue: BoxSpec[] = [];
  for (const [x, z] of [[34, -84.5], [29, -86], [39, -87.5]]) {
    blue.push({ x, z, w: 1.6, d: 0.8, h: 0.75 }, { x, z: z - 0.75, w: 1.6, d: 0.3, h: 0.45 }, { x, z: z + 0.75, w: 1.6, d: 0.3, h: 0.45 });
  }
  scene.add(boxes('benches', concrete, 0xe9e6dc, { solid: true }));
  scene.add(boxes('picnic tables', blue, 0x2f62b0, { solid: true }));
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
