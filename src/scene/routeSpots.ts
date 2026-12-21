// Places along the road from campus to Mawuli School, built from Google Street View of May 2026
// (docs/reference/photos/2026): what a student riding a keke out of town passes.
//
// Poly Junction, where Poly Street ends at Sogakofe Road (the Ho–Adidome road; TOWN.sogakofeJunction). [photo] Street
// View from the middle of the junction, four ways (2-poly-junction-road/2026-05_streetview_poly-junction-t_h*):
//  - across the main road from Poly Street, a wide verge of long grass and a long grey block wall with trees behind it;
//    poster boards on legs in the grass, a yellow billboard and an empty steel billboard frame up the road towards
//    Mawuli, two purple betting billboards down it, a street light and a tall signpost opposite the T;
//  - on Poly Street's side, the red-earth forecourt of the shops, edged along the road by a low concrete lip and, up
//    towards Mawuli, a row of old tyres half sunk in the ground; two wooden power poles with a transformer at the
//    corner and a street light hung with posters by the road.
// [satellite] Esri: the wall's line, about 14 m from the main road's middle. [guess] sizes, read off the kekes and the
// boards' legs (the camera stands about 2.5 m up), and what the boards say: real adverts, in the photos, are drawn
// here as generic ones, with no brand or phone number.
//
// Built level at y = 0 (the hills are added as it is drawn) with softKit's rounded parts: no knife edges.
import * as THREE from 'three';
import { distanceToRing, pointInRing, type Ring } from '../walls.ts';
import type { Footprint } from './footprints.ts';
import { roadDistance, type RoadLine } from './grounds.ts';
import { canvasTexture, fitText, flatRing, lambert, LAYER, single } from './kit.ts';
import { APPROACH, TOWN, type Point2 } from './layout.ts';
import { blockMaterial, groundMaterial, photoMaterial, type TreeSpot } from './nature.ts';
import { OSM_ROADS } from './osmData.ts';
import { OSM_TOWN_ROADS } from './osmTown.ts';
import { StaticBatch } from './props.ts';
import { disc, Frame, post, softBox, tyre } from './softKit.ts';

/** [osm] Sogakofe Road, the Ho–Adidome road, which Poly Street meets at the T. */
const MAIN_ROAD = 519541155;

// [photo] Colours, set a little paler and less saturated than the photos, as the game's look adds saturation (look.ts).
const BLOCK = 0xd6d0c2; // the bare sandcrete wall, grey with a little brown
const BLOCK_NEW = 0xdcd8cc; // a bay laid later, a touch lighter
const KERB = 0xa9a49a; // the concrete lip, darkened by mud and rain
const STEEL = 0x8b8e8c; // billboard legs and frames, galvanised and dull
const BACK = 0x6d716f; // the back of a billboard
const POLE = 0xb6b5ae; // street light poles, grey
const RUBBER = 0x1f1f1f;

/** Poly Street's middle at z (its line, APPROACH.road; the same as approach.ts roadCentreX). */
function polyCentreX(z: number): number {
  const road = APPROACH.road;
  for (let i = 1; i < road.length; i++) {
    const [[x0, z0], [x1, z1]] = [road[i - 1], road[i]];
    if (z <= z1 || i === road.length - 1) return x0 + ((z - z0) / (z1 - z0)) * (x1 - x0);
  }
  return road[road.length - 1][0];
}

/** The middle of the junction and the main road's way towards Mawuli there (its NE arm). Null without the road. */
function junctionFrame(): Frame | null {
  const road = [...OSM_ROADS, ...OSM_TOWN_ROADS].find((r) => r.id === MAIN_ROAD);
  if (!road) return null;
  const [jx, jz] = TOWN.sogakofeJunction;
  // the main road's points either side of the T: it runs straight through, so take its direction there
  let best = -1;
  for (let i = 0; i < road.line.length; i += 2) {
    if (best < 0 || Math.hypot(road.line[i] - jx, road.line[i + 1] - jz) < Math.hypot(road.line[best] - jx, road.line[best + 1] - jz)) best = i;
  }
  const [ax, az] = [road.line[Math.max(0, best - 2)], road.line[Math.max(0, best - 2) + 1]];
  const [bx, bz] = [road.line[Math.min(road.line.length - 2, best + 2)], road.line[Math.min(road.line.length - 2, best + 2) + 1]];
  // towards Mawuli is +z here (the school is north-east of the T)
  const dir: [number, number] = bz > az ? [bx - ax, bz - az] : [ax - bx, az - bz];
  return new Frame([jx, jz], dir);
}

/** What the town needs back: ground to keep random trees off, and trees planted by hand. */
export interface SpotInfo {
  keepClear: Ring[];
  trees: TreeSpot[];
}

/**
 * Poly Junction. `u` runs up the main road towards Mawuli from the middle of the T, `n` to its left: Poly Street and
 * the shops are on the left (n > 0), the long wall on the right (n < 0).
 */
export function buildPolyJunction(scene: THREE.Scene, roads: readonly RoadLine[], buildings: readonly Footprint[]): SpotInfo {
  const f = junctionFrame();
  if (!f) return { keepClear: [], trees: [] };
  const wall = new StaticBatch();
  const steel = new StaticBatch();
  const wood = new StaticBatch();
  const rubber = new StaticBatch();
  const wallRings: number[][] = [];
  const steelRings: number[][] = [];
  const keepClear: Ring[] = [];
  const trees: TreeSpot[] = [];

  const clear = (p: Point2, margin: number) =>
    roadDistance(roads, p[0], p[1]) > margin && !buildings.some((b) => pointInRing(p[0], p[1], b.ring) || distanceToRing(p[0], p[1], b.ring) < margin);

  // --- The far side: the wall, the verge and its boards -------------------------------------------------------
  const wallN = -14; // [satellite] its line
  const [wallFrom, wallTo] = [-7, 80]; // [photo] it ends opposite the T's south corner; [satellite] on past the frame
  blockWall(f, wall, wallRings, wallN, wallFrom, wallTo, (p) => clear(p, 1.2));
  keepClear.push(f.ring([[wallFrom - 1, wallN + 1.2], [wallTo + 1, wallN + 1.2], [wallTo + 1, wallN - 1.2], [wallFrom - 1, wallN - 1.2]]));
  // [photo] trees behind it, their crowns over its top; a young one in front, by the boards
  for (const [u, n, size] of [[-2, -19, 1.2], [17, -18, 1.3], [33, -20, 1.1], [50, -18.5, 1.2], [68, -19.5, 1.0]] as const) {
    const [x, z] = f.at(u, n);
    trees.push({ x, z, kind: 'shade', size });
  }
  {
    const [x, z] = f.at(6.5, -12.4);
    trees.push({ x, z, kind: 'tall', size: 0.5 });
  }

  const boards: Board[] = [
    // [photo] up the road, on the verge: the poster boards on legs, the yellow billboard, the empty frame
    { u: 3, n: -9.2, w: 1.6, h: 1.15, lift: 1.0, legs: 2, face: [0, 0], tex: vacationClasses, name: 'vacation classes' },
    { u: 7.5, n: -10, w: 1.3, h: 1.8, lift: 1.1, legs: 2, face: [0, 0], tex: clinicPoster, name: 'clinic poster' },
    { u: 10.5, n: -7.6, w: 5.2, h: 2.9, lift: 3.6, legs: 2, face: [6, 8], tex: yellowBillboard, name: 'yellow billboard' },
    // [photo] opposite the T: small notices on one or two legs
    { u: -2, n: -9.4, w: 0.72, h: 0.52, lift: 1.25, legs: 1, face: [-2, 6], tex: () => notice('#f1ebdc', '#7a3b22', ['ROOMS', 'TO LET']), name: 'notice' },
    { u: -3.6, n: -10.6, w: 1.0, h: 0.74, lift: 0.9, legs: 2, face: [-3.6, 6], tex: () => notice('#f5f3ee', '#b3241c', ['NO', 'DUMPING']), name: 'notice' },
    { u: -6.2, n: -11.2, w: 1.2, h: 0.82, lift: 0.95, legs: 2, face: [-6.2, 6], tex: () => notice('#2f6e46', '#f4f0e2', ['PLOTS', 'FOR SALE']), name: 'notice' },
    // [photo] down the road: the two purple betting boards, end on to the traffic coming up to the T, and two small notices
    { u: -26, n: -12.6, w: 7.6, h: 3.6, lift: 2.4, legs: 2, face: [0, -12.6], tex: bettingBillboard, name: 'betting billboard' },
    { u: -33.5, n: -13.4, w: 7.0, h: 3.4, lift: 2.5, legs: 2, face: [0, -11], tex: bettingBillboard, name: 'betting billboard' },
    { u: -20, n: -9.8, w: 0.9, h: 0.6, lift: 0.8, legs: 2, face: [-20, 6], tex: () => notice('#f4f2ec', '#1f4f9e', ['CHURCH', 'THIS WAY']), name: 'notice' },
    { u: -22.6, n: -10.3, w: 1.1, h: 0.7, lift: 0.85, legs: 2, face: [-22.6, 6], tex: () => notice('#f6f0d8', '#1d6544', ['FARM', 'PRODUCE']), name: 'notice' },
  ];
  const textures = new Map<() => THREE.CanvasTexture | null, THREE.CanvasTexture | null>();
  for (const b of boards) {
    let tex = textures.get(b.tex);
    if (tex === undefined) textures.set(b.tex, (tex = b.tex()));
    billboard(scene, f, steel, steelRings, b, tex);
    keepClear.push(f.rect(b.u, b.n, b.w + 1, b.w + 1));
  }
  // [photo] the empty billboard frame further up: two legs and two cross beams, nothing on it
  emptyFrame(f, steel, steelRings, 27, -8.2, 4.6, 7.4);
  keepClear.push(f.rect(27, -8.2, 3, 6));
  // [photo] opposite the T: a street light and a tall signpost with a narrow board up top
  streetLight(f, steel, steelRings, -4.5, -12.2, 1);
  signpost(scene, f, steel, steelRings, -1, -11.8);

  // --- Poly Street's side: the shops' forecourt ------------------------------------------------------------------
  forecourt(scene, f, wall, wood, rubber, steel, steelRings, keepClear);

  const blockMesh = single('poly junction walls', merged(wall), blockMaterial(0xffffff, 1, true));
  blockMesh.userData.solidRings = wallRings;
  scene.add(blockMesh);
  const steelMesh = single('poly junction steel', merged(steel), lambert({ vertexColors: true }));
  steelMesh.userData.solidRings = steelRings;
  scene.add(steelMesh);
  if (!wood.empty) scene.add(single('poly junction power poles', merged(wood), photoMaterial('wood', 0xffffff, 1, true)));
  if (!rubber.empty) scene.add(rubber.mesh('poly junction tyres', lambert({ vertexColors: true })));
  return { keepClear, trees };
}

const merged = (b: StaticBatch): THREE.BufferGeometry => b.mesh('tmp', lambert()).geometry;

/**
 * [photo] A bare sandcrete block wall about 2.3 m high along the road at `n`, in bays between pilasters: no plaster,
 * no coping, a bay here and there laid later and a course short. `ok` drops a bay that would stand on a road or a house.
 */
function blockWall(f: Frame, w: StaticBatch, rings: number[][], n: number, from: number, to: number, ok: (p: Point2) => boolean): void {
  const bay = 3.4;
  const count = Math.round((to - from) / bay);
  const len = (to - from) / count;
  for (let i = 0; i < count; i++) {
    const [u0, u1] = [from + i * len, from + (i + 1) * len];
    if (!ok(f.at(u0, n)) || !ok(f.at(u1, n))) continue;
    const later = (i * 7) % 5 === 2; // [photo] lighter bays, laid later
    const h = (i * 11) % 7 === 3 ? 2.1 : 2.3; // and one a course short now and then
    f.put(w, softBox(len, h, 0.2, 0.025), (u0 + u1) / 2, n, 0, later ? BLOCK_NEW : BLOCK);
    f.put(w, softBox(len + 0.02, 0.18, 0.26, 0.03), (u0 + u1) / 2, n, 0, 0xc4beb0); // the footing, a little proud
    f.put(w, softBox(0.36, 2.42, 0.34, 0.035), u0, n, 0, BLOCK);
    rings.push(f.rect((u0 + u1) / 2, n, len, 0.3));
  }
  // the last pilaster
  if (ok(f.at(to, n))) f.put(w, softBox(0.36, 2.42, 0.34, 0.035), to, n, 0, BLOCK);
}

interface Board {
  u: number;
  n: number;
  /** The board, m: its width, height and how high its foot is off the ground. */
  w: number;
  h: number;
  lift: number;
  legs: 1 | 2;
  /** The (u, n) point its face turns to. */
  face: [number, number];
  tex: () => THREE.CanvasTexture | null;
  name: string;
}

/** The yaw that turns a part's own +z towards a (world x, z) direction. */
const faceYaw = (dx: number, dz: number) => Math.atan2(dx, dz);

/**
 * A board on legs, its picture on the face turned to `b.face`: square steel legs behind it, a steel rim round the
 * board, a plain grey back. Big boards get a ledge along the foot of the face, as billboards have.
 */
function billboard(scene: THREE.Scene, f: Frame, steel: StaticBatch, rings: number[][], b: Board, tex: THREE.CanvasTexture | null): void {
  const [x, z] = f.at(b.u, b.n);
  const [tx, tz] = f.at(...b.face);
  const yaw = faceYaw(tx - x, tz - z);
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  /** World (x, z) of a point `lx` along the board and `lz` out of its face. */
  const at = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
  const big = b.w > 3;
  const d = big ? 0.16 : 0.05;
  const leg = big ? 0.2 : 0.06;
  const legX = b.legs === 1 ? [0] : big ? [-b.w * 0.3, b.w * 0.3] : [-b.w / 2 + 0.1, b.w / 2 - 0.1];
  for (const lx of legX) {
    const [px, pz] = at(lx, -d / 2 - leg / 2);
    steel.placed(softBox(leg, b.lift + b.h * 0.92, leg, big ? 0.03 : 0.012), { x: px, z: pz, rotY: yaw }, STEEL);
    rings.push(squareRing(px, pz, leg + 0.1));
  }
  // the board: a rim of steel, a back, and the picture's panel just in front
  steel.placed(softBox(b.w, b.h, d, big ? 0.04 : 0.012), { x, z, y: b.lift, rotY: yaw }, BACK);
  steel.placed(softBox(b.w + 0.04, 0.05, d + 0.02, 0.015), { x, z, y: b.lift + b.h - 0.02, rotY: yaw }, STEEL);
  steel.placed(softBox(b.w + 0.04, 0.05, d + 0.02, 0.015), { x, z, y: b.lift - 0.03, rotY: yaw }, STEEL);
  if (big) {
    // the ledge a man stands on to paste up a new picture, on brackets
    const [lx, lz] = at(0, d / 2 + 0.3);
    steel.placed(softBox(b.w * 0.92, 0.05, 0.55, 0.015), { x: lx, z: lz, y: b.lift - 0.32, rotY: yaw }, STEEL);
    for (const k of [-0.4, 0, 0.4]) {
      const [kx, kz] = at(k * b.w, d / 2 + 0.25);
      steel.placed(softBox(0.06, 0.3, 0.5, 0.01), { x: kx, z: kz, y: b.lift - 0.32, rotY: yaw }, STEEL);
    }
  }
  if (!tex) return;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(b.w - 0.04, b.h - 0.04), lambert({ map: tex }));
  const [mx, mz] = at(0, d / 2 + 0.006);
  m.position.set(mx, b.lift + b.h / 2, mz);
  m.rotation.y = yaw;
  m.name = `poly junction ${b.name}`;
  scene.add(m);
}

const squareRing = (x: number, z: number, s: number): number[] => [x - s / 2, z - s / 2, x + s / 2, z - s / 2, x + s / 2, z + s / 2, x - s / 2, z + s / 2];

/** [photo] An empty billboard frame: two square legs, two cross beams, its face to the road's traffic. */
function emptyFrame(f: Frame, steel: StaticBatch, rings: number[][], u: number, n: number, w: number, h: number): void {
  for (const s of [-1, 1]) {
    f.put(steel, softBox(0.22, h, 0.22, 0.03), u, n + (s * w) / 2, 0, STEEL);
    rings.push(f.rect(u, n + (s * w) / 2, 0.32, 0.32));
  }
  for (const y of [h * 0.62, h - 0.2]) f.put(steel, softBox(w + 0.3, 0.18, 0.16, 0.025), u, n, y, STEEL, true);
}

/** A street light: a grey pole leaning its arm out over the road (towards +n when `toLeft`), a lamp on the end. */
function streetLight(f: Frame, steel: StaticBatch, rings: number[][], u: number, n: number, toLeft: 1 | -1): void {
  f.put(steel, post(8.4, 0.085, 10), u, n, 0, POLE);
  f.put(steel, softBox(0.3, 0.4, 0.3, 0.04), u, n, 0, POLE); // its foot
  f.put(steel, softBox(1.7, 0.08, 0.08, 0.02), u, n + toLeft * 0.85, 8.2, POLE, true);
  f.put(steel, softBox(0.55, 0.13, 0.24, 0.04), u, n + toLeft * 1.65, 8.1, 0x5a5d5c, true);
  rings.push(f.rect(u, n, 0.35, 0.35));
}

/** [photo] A tall signpost: a pole with a narrow board high up, read from the junction. */
function signpost(scene: THREE.Scene, f: Frame, steel: StaticBatch, rings: number[][], u: number, n: number): void {
  f.put(steel, post(5.6, 0.05, 8), u, n, 0, POLE);
  rings.push(f.rect(u, n, 0.2, 0.2));
  f.put(steel, softBox(0.62, 1.6, 0.05, 0.012), u, n + 0.06, 3.7, 0xf1f2ee);
  const tex = canvasTexture(128, 330, (ctx) => {
    ctx.fillStyle = '#f2f3ef';
    ctx.fillRect(0, 0, 128, 330);
    ctx.fillStyle = '#1f5fa8';
    ctx.fillRect(0, 0, 128, 70);
    ctx.fillRect(0, 300, 128, 30);
    fitText(ctx, 'HOTEL', 64, 36, 116, 34, '#ffffff', 1);
    ctx.save();
    ctx.translate(64, 190);
    ctx.rotate(-Math.PI / 2);
    fitText(ctx, '→ 400 m', 0, 0, 200, 40, '#1f5fa8', 1);
    ctx.restore();
  });
  if (!tex) return;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 1.54), lambert({ map: tex }));
  const [x, z] = f.at(u, n + 0.09);
  m.position.set(x, 3.7 + 0.8, z);
  m.rotation.y = faceYaw(f.lx, f.lz); // to the road
  m.name = 'poly junction signpost';
  scene.add(m);
}

/**
 * [photo] The forecourt of the shops on Poly Street's side: bare red earth out to the road, edged by a low concrete lip
 * along Poly Street and round the corner up the main road, with a row of half-sunk tyres along the main road; at the
 * corner two wooden power poles carrying a transformer, and a street light hung with posters by the road.
 */
function forecourt(scene: THREE.Scene, f: Frame, block: StaticBatch, wood: StaticBatch, rubber: StaticBatch, steel: StaticBatch, rings: number[][], keepClear: Ring[]): void {
  const half = APPROACH.roadWidth / 2;
  const polyEdge = (z: number) => polyCentreX(z) + half;
  const edgeN = 4.6; // just past the main road's own edge (it is drawn 9 m wide)
  // where Poly Street's east edge meets the main road's edge
  const corner = cornerPoint(f, polyEdge, edgeN);
  const ground: number[] = [
    polyEdge(376), 376, polyEdge(376) + 3.8, 376, polyEdge(413) + 3.8, 413,
    ...f.at(16, 15.5), ...f.at(55, 13), ...f.at(55, edgeN), ...corner,
  ];
  const earth = single('poly junction forecourt', flatRing(ground, LAYER.earth + 0.006), groundMaterial('earth', 0xffffff, 0.95));
  earth.userData.paved = [ground];
  scene.add(earth);
  keepClear.push(ground);

  // The concrete lip along Poly Street (a gap where the cars drive in to the shops), stopping short of the showroom's
  // own forecourt; and on round the corner up the main road, broken where the showroom's corner comes near.
  const lip = (a: Point2, b: Point2) => {
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const len = Math.hypot(dx, dz);
    block.placed(softBox(len, 0.24, 0.3, 0.04), { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, rotY: Math.atan2(-dz, dx) }, KERB);
  };
  for (const [z0, z1] of [[380, 394.5], [399, 411.5]]) lip([polyEdge(z0) + 0.15, z0], [polyEdge(z1) + 0.15, z1]);
  lip(f.at(0.6, edgeN + 0.15), f.at(6, edgeN + 0.15));
  lip(f.at(9.5, edgeN + 0.15), f.at(48, edgeN + 0.15));
  // [photo] old tyres, half sunk, along the main road behind the lip
  for (let u = 10.5; u < 35; u += 1.8) {
    const [x, z] = f.at(u, edgeN + 0.75);
    rubber.placed(tyre(), { x, z, y: 0.08, rotY: f.yaw() + ((u * 13) % 7 - 3) * 0.04 }, RUBBER);
    rings.push(squareRing(x, z, 0.5));
  }
  // [photo] two wooden power poles side by side, a transformer on a platform between them
  for (const u of [11.4, 13.0]) {
    f.put(wood, post(9.2, 0.13, 10), u, 7.6, 0, 0x8a7a64);
    f.put(wood, softBox(1.9, 0.11, 0.11, 0.02), u, 7.6, 8.7, 0x7d6f5c, true);
    rings.push(f.rect(u, 7.6, 0.32, 0.32));
  }
  f.put(wood, softBox(2.2, 0.1, 0.9, 0.02), 12.2, 7.6, 4.6, 0x7d6f5c);
  f.put(steel, softBox(0.75, 1.0, 0.6, 0.06), 12.2, 7.6, 4.7, 0x9fa3a2); // the transformer
  for (const k of [-0.22, 0, 0.22]) f.put(steel, post(0.32, 0.04, 6), 12.2 + k, 7.6, 5.7, 0x5c6061);
  // [photo] the street light by the road, posters pasted on it, a round yellow sign and a small white board
  streetLight(f, steel, rings, 15.2, 5.4, -1);
  f.put(steel, disc(0.3, 0.03), 15.2, 5.27, 3.0, 0xe5c13a);
  f.put(steel, softBox(0.62, 0.48, 0.03, 0.01), 15.2, 5.28, 4.3, 0xf0efea);
  for (const [y, color] of [[1.4, 0xd9cfa8], [1.95, 0xc65a3a], [2.4, 0xe9e6dc]] as const) {
    f.put(steel, softBox(0.25, 0.34, 0.02, 0.005), 15.2, 5.31, y, color); // posters, wrapped half round the pole
  }
}

/** Where a road edge `n` from the main road's middle meets Poly Street's east edge, nearest the T. */
function cornerPoint(f: Frame, polyEdge: (z: number) => number, n: number): [number, number] {
  // walk along the main road's edge from the T back towards Poly Street's side until it crosses Poly Street's edge
  let [x, z] = f.at(0, n);
  for (let u = 0; u > -20; u -= 0.05) {
    [x, z] = f.at(u, n);
    if (x <= polyEdge(z)) break;
  }
  return [x, z];
}

// --- The boards' pictures -------------------------------------------------------------------------------------
// Real adverts stand here; these are generic ones in the same colours and layout, with no brand or phone number.

/** A figure from the waist up, for a poster: a round head, a shirt with rounded shoulders. */
function figure(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, shirt: string, skin = '#5a3a26'): void {
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.moveTo(x - 0.62 * s, y + 1.5 * s);
  ctx.quadraticCurveTo(x - 0.66 * s, y + 0.62 * s, x - 0.3 * s, y + 0.52 * s);
  ctx.lineTo(x + 0.3 * s, y + 0.52 * s);
  ctx.quadraticCurveTo(x + 0.66 * s, y + 0.62 * s, x + 0.62 * s, y + 1.5 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = skin;
  ctx.fillRect(x - 0.1 * s, y + 0.3 * s, 0.2 * s, 0.26 * s);
  ctx.beginPath();
  ctx.ellipse(x, y + 0.12 * s, 0.24 * s, 0.3 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1b1410';
  ctx.beginPath();
  ctx.ellipse(x, y - 0.06 * s, 0.25 * s, 0.14 * s, 0, Math.PI, Math.PI * 2);
  ctx.fill();
}

/** [photo] Yellow, two children eating breakfast on the left, a plate on the right, a slogan across the top. */
function yellowBillboard(): THREE.CanvasTexture | null {
  return canvasTexture(1024, 572, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 1024, 572);
    g.addColorStop(0, '#f0d660');
    g.addColorStop(1, '#e2b93c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 572);
    figure(ctx, 230, 210, 190, '#e7e2d6');
    figure(ctx, 420, 250, 170, '#c84f3b', '#4d3120');
    ctx.fillStyle = '#f7f3e8';
    ctx.beginPath();
    ctx.ellipse(760, 430, 190, 70, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d98a2b';
    ctx.beginPath();
    ctx.ellipse(760, 420, 140, 45, 0, 0, Math.PI * 2);
    ctx.fill();
    fitText(ctx, 'Good mornings', 760, 110, 470, 70, '#7a2f1a', 1);
    fitText(ctx, 'start here', 760, 190, 420, 64, '#7a2f1a', 1);
  });
}

/** [photo] Deep purple, "BEST ODDS…", "BIGGEST BONUS" in green, a smiling man in a dark shirt holding up his phone. */
function bettingBillboard(): THREE.CanvasTexture | null {
  return canvasTexture(1024, 486, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 1024, 486);
    g.addColorStop(0, '#3a2a8f');
    g.addColorStop(1, '#5b3fb5');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 486);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 76px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('BEST ODDS...', 40, 90);
    ctx.font = 'bold 82px "Segoe UI", Arial, sans-serif';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#7be07a';
    ctx.strokeText('BIGGEST', 40, 190);
    ctx.font = 'bold 150px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#5fd35a';
    ctx.fillText('BONUS', 32, 318);
    ctx.font = '28px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#e6e0ff';
    ctx.fillText('18+ only. Play responsibly.', 44, 430);
    figure(ctx, 770, 120, 300, '#1e2030', '#4a2e1e');
    ctx.fillStyle = '#111';
    ctx.fillRect(842, 250, 60, 104); // the phone
    ctx.fillStyle = '#5fd35a';
    ctx.fillRect(849, 258, 46, 86);
  });
}

/** [photo] A clinic's poster: white, a woman in red, the name in a red band. [guess] the words. */
function clinicPoster(): THREE.CanvasTexture | null {
  return canvasTexture(256, 354, (ctx) => {
    ctx.fillStyle = '#f6f5f2';
    ctx.fillRect(0, 0, 256, 354);
    figure(ctx, 128, 70, 150, '#c8322b', '#5b3a27');
    ctx.fillStyle = '#c8322b';
    ctx.fillRect(0, 262, 256, 60);
    fitText(ctx, 'EYE CLINIC', 128, 292, 236, 40, '#ffffff', 1);
    fitText(ctx, 'OPEN DAILY', 128, 338, 200, 22, '#1f3f7a', 1);
  });
}

/** [photo] "VACATION CLASSES": a blue heading, red and yellow blocks of print. [guess] the subjects. */
function vacationClasses(): THREE.CanvasTexture | null {
  return canvasTexture(400, 288, (ctx) => {
    ctx.fillStyle = '#f7f6f1';
    ctx.fillRect(0, 0, 400, 288);
    fitText(ctx, 'VACATION CLASSES', 200, 34, 380, 40, '#1f4f9e', 1);
    ctx.fillStyle = '#d23a2a';
    ctx.fillRect(14, 62, 372, 46);
    fitText(ctx, 'MATHS · ENGLISH · SCIENCE', 200, 86, 350, 26, '#ffffff', 1);
    ctx.fillStyle = '#f1c740';
    ctx.fillRect(14, 120, 220, 118);
    ctx.fillStyle = '#3c6fb8';
    ctx.fillRect(246, 120, 140, 118);
    ctx.fillStyle = '#6a5a3a';
    for (let y = 136; y < 230; y += 18) ctx.fillRect(26, y, 160 + ((y * 7) % 36), 7);
    fitText(ctx, 'JHS · SHS', 200, 262, 300, 28, '#1f4f9e', 1);
  });
}

/** A small painted notice: two lines on a plain ground. */
function notice(ground: string, ink: string, lines: [string, string]): THREE.CanvasTexture | null {
  return canvasTexture(256, 180, (ctx) => {
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, 256, 180);
    fitText(ctx, lines[0], 128, 62, 230, 58, ink, 1);
    fitText(ctx, lines[1], 128, 128, 230, 50, ink, 1);
  });
}
