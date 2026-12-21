// Mawuli School's way in from Sogakofe Road, as the 2026 pictures show it (docs/reference/photos/2026/1-mawuli): the
// gate portico over the drive, the guard booth between its two lanes, its iron gates folded open, the wall with swept
// panels along the north side of the tarred apron where the kekes wait, the lawn on the south side with its
// stone-edged flower bed, the "75" sign, the blue direction boards and the traveller's palms, and the long cream wall
// behind the grass verge down the road.
//
// [photo] Stapello GH (Jan 2026), "24 hours in Ho" (Feb), GBC News Hour (Mar), Taxman Visuals (May), MyJoyOnline
// (Oct 2025, the sharpest, straight on) and Google Street View (May 2026); [satellite] Esri: the apron and where the
// portico stands, about 22 m in from the road; [osm] the drive (270507492) and the grounds' outline (270507423), which
// the walls along the road follow; [guess] sizes, read off the cars, people and the booth's window.
//
// Built level at y = 0 (the hills are added as it is drawn) with softKit's rounded parts: no knife edges.
import * as THREE from 'three';
import { type Ring } from '../walls.ts';
import { roadDistance, type RoadLine } from './grounds.ts';
import { canvasTexture, fitText, flatRing, lambert, LAYER, single } from './kit.ts';
import { TOWN, type Point2 } from './layout.ts';
import { groundMaterial, leafyShrubs, pavementMaterial, plasterMaterial, type TreeSpot } from './nature.ts';
import { OSM_ROADS } from './osmData.ts';
import { OSM_TOWN_AREAS, OSM_TOWN_ROADS } from './osmTown.ts';
import { StaticBatch } from './props.ts';
import { column, Frame, post, softBox, stone, sweptPanel, travellersPalm } from './softKit.ts';

/** [osm] The drive in, from Sogakofe Road. */
export const MAWULI_WAY_IN = 270507492;

/** [photo][guess] The portico, m. `lane` is each lane's clear width between the column plinths. */
export const MAWULI_GATE = {
  /** [satellite][photo] along the drive from where it leaves Sogakofe Road's middle to the portico's middle */
  fromRoad: 22,
  span: 13.6, // the canopy, across the drive
  depth: 4.0, // the canopy, along it
  clear: 4.2, // ground to the underside of the canopy
  slab: 0.32,
  lane: 3.45,
} as const;

// [photo] Colours, measured off the photos (median of a patch; MyJoyOnline Oct 2025, Street View May 2026) and set a
// little paler and less saturated, because the game's look adds saturation (look.ts): the green column reads
// (114, 159, 141) in shade, hue 156, saturation 0.28; the booth wall (178, 154, 105), hue 40, saturation 0.41; the
// wall down the road (216, 209, 188).
const BUTTER = 0xf1e7c4; // the attic and canopy
const PIER = 0xe8d9a8; // the square piers and plinths, a deeper yellow
const CREAM = 0xf3eddb; // the round columns at the ends
const GREEN = 0x8cc3ad; // columns, bands and piers of the wall: a soft sea green
const DARK = 0x2a2d2e; // window glass, iron
const WALL = 0xede6d0; // the walls along the road
const WALL_FOOT = 0xd2c8ae;
const KERB = 0xb9b3a6;
const SIGN_BLUE = 0x1f4f9e;

// The portico's plan across the drive (n, from its middle, + to the left going in).
const BOOTH = 0.95; // half its width
const MID_COL = 1.3; // the green columns either side of the booth
const LANE_IN = MID_COL + 0.35; // a lane's inner edge (the plinth's outer face)
const LANE_OUT = LANE_IN + MAWULI_GATE.lane;
const END_COL = LANE_OUT + 0.35;
const END_PIER = END_COL + 0.75;
/** The middle of each lane, off the portico's middle: the drive's line runs through the lane going in. */
export const LANE_MIDDLE = (LANE_IN + LANE_OUT) / 2;

/** A point `d` m along a polyline from its start, and the polyline's direction there. */
function along(line: readonly number[], d: number): { x: number; z: number; ux: number; uz: number } {
  let left = d;
  for (let i = 2; i < line.length; i += 2) {
    const [ax, az, bx, bz] = [line[i - 2], line[i - 1], line[i], line[i + 1]];
    const len = Math.hypot(bx - ax, bz - az);
    if (left <= len || i === line.length - 2) {
      const t = Math.min(1, left / len);
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, ux: (bx - ax) / len, uz: (bz - az) / len };
    }
    left -= len;
  }
  return { x: line[0], z: line[1], ux: 1, uz: 0 };
}

/**
 * Where the portico stands: its middle (x, z), the way in through it (ux, uz) and a lane's clear width. The drive's
 * own line runs through the right-hand lane (the way in: Ghana drives on the right), so the middle is that far to the
 * left of it. Null if the drive isn't in the map.
 */
export function mawuliGatePose(): { x: number; z: number; ux: number; uz: number; width: number } | null {
  const road = [...OSM_ROADS, ...OSM_TOWN_ROADS].find((r) => r.id === MAWULI_WAY_IN);
  if (!road) return null;
  const line = [...road.line];
  // walk in from the Sogakofe Road end
  const [ex, ez] = TOWN.mawuli.entrance;
  if (Math.hypot(line[0] - ex, line[1] - ez) > Math.hypot(line[line.length - 2] - ex, line[line.length - 1] - ez)) {
    const pts: number[] = [];
    for (let i = line.length - 2; i >= 0; i -= 2) pts.push(line[i], line[i + 1]);
    line.splice(0, line.length, ...pts);
  }
  const p = along(line, MAWULI_GATE.fromRoad);
  // facing in, the left is (uz, -ux)
  return { x: p.x + p.uz * LANE_MIDDLE, z: p.z - p.ux * LANE_MIDDLE, ux: p.ux, uz: p.uz, width: MAWULI_GATE.lane };
}

/** What the town needs back: ground to keep random trees off, and trees planted by hand. */
export interface MawuliInfo {
  keepClear: Ring[];
  trees: TreeSpot[];
}

/** Builds it all. `roads` keeps the walls back from Sogakofe Road. */
export function buildMawuliEntrance(scene: THREE.Scene, roads: readonly RoadLine[]): MawuliInfo {
  const pose = mawuliGatePose();
  if (!pose) return { keepClear: [], trees: [] };
  const f = new Frame([pose.x, pose.z], [pose.ux, pose.uz]);
  const gate = new StaticBatch(); // painted render: the portico, booth and plinths
  const walls = new StaticBatch();
  const iron = new StaticBatch();
  const leaves = new StaticBatch();
  const gateRings: number[][] = [];
  const wallRings: number[][] = [];
  const keepClear: Ring[] = [];
  const trees: TreeSpot[] = [];

  buildPortico(scene, f, gate, iron, gateRings);
  const school = OSM_TOWN_AREAS.find((a) => a.id === TOWN.mawuli.id);
  if (school) buildBoundary(f, school.ring, roads, walls, wallRings, trees);
  const grounds = buildGrounds(scene, f, gate, iron, leaves, gateRings);
  keepClear.push(...grounds);

  const porch = single('mawuli gate', merged(gate), plasterMaterial(0xffffff, 1, true));
  porch.userData.solidRings = gateRings;
  scene.add(porch);
  const wall = single('mawuli walls', merged(walls), plasterMaterial(0xffffff, 1, true));
  wall.userData.solidRings = wallRings;
  scene.add(wall);
  if (!iron.empty) scene.add(iron.mesh('mawuli ironwork', lambert({ vertexColors: true })));
  if (!leaves.empty) scene.add(leaves.mesh('mawuli palms', lambert({ vertexColors: true, side: THREE.DoubleSide })));
  keepClear.push(f.rect(0, 0, MAWULI_GATE.depth + 2, 2 * END_PIER + 2));
  return { keepClear, trees };
}

const merged = (b: StaticBatch): THREE.BufferGeometry => b.mesh('tmp', lambert()).geometry;

/**
 * Only what the hills fit must level (tools/hills_bake.ts surveyTown): the portico, a roof over the drive as the main
 * gate is, and the tarred apron. Not the walls: they follow the ground down the road, as walls do.
 */
export function surveyMawuli(scene: THREE.Scene): void {
  const pose = mawuliGatePose();
  if (!pose) return;
  const f = new Frame([pose.x, pose.z], [pose.ux, pose.uz]);
  const gate = new StaticBatch();
  buildPortico(scene, f, gate, new StaticBatch(), []);
  scene.add(single('mawuli gate', merged(gate), lambert()));
  scene.add(single('mawuli apron', flatRing(apronRing(f), LAYER.tarmac - 0.004), lambert()));
}

/** [photo][satellite] The apron, a funnel from the road to the portico; on through the lanes and a little beyond. */
function apronRing(f: Frame): number[] {
  const G = MAWULI_GATE;
  const back = -G.fromRoad - 3; // under Sogakofe Road, which is drawn over it
  return f.ring([
    [back, END_PIER + 4], [-13, END_PIER + 1.3], [-4, END_PIER + 0.4], [-G.depth / 2 - 0.4, END_PIER], [G.depth / 2 + 3, END_PIER - 0.6],
    [G.depth / 2 + 9, LANE_MIDDLE + 2.6], [G.depth / 2 + 9, -LANE_MIDDLE - 2.6], [G.depth / 2 + 3, -END_PIER + 0.6],
    [-G.depth / 2 - 0.4, -END_PIER], [-8, -END_PIER - 1.0], [-15, -END_PIER - 2.6], [back, -END_PIER - 6],
  ]);
}

/** The portico: plinths, columns, piers, the booth, the canopy, its attic with the name, the arch and crest, the gates. */
function buildPortico(scene: THREE.Scene, f: Frame, g: StaticBatch, iron: StaticBatch, rings: number[][]): void {
  const G = MAWULI_GATE;
  const top = G.clear;
  const frontU = -G.depth / 2 + 0.45; // the row of columns along the front, and (mirrored) the back
  for (const su of [-1, 1]) {
    const u = su * -frontU;
    for (const sn of [-1, 1]) {
      // green columns either side of the booth, on green plinths
      const plinth = 0.7;
      f.put(g, softBox(0.7, plinth, 0.7, 0.04), u, sn * MID_COL, 0, GREEN);
      f.put(g, column(top - plinth - 0.12, 0.21), u, sn * MID_COL, plinth, GREEN);
      f.put(g, softBox(0.56, 0.12, 0.56, 0.02), u, sn * MID_COL, top - 0.12, GREEN);
      rings.push(f.rect(u, sn * MID_COL, 0.7, 0.7));
      // the round column at each end, cream, on a yellow plinth with a green foot
      const ep = 0.55;
      f.put(g, softBox(0.64, 0.12, 0.64, 0.03), u, sn * END_COL, 0, GREEN);
      f.put(g, softBox(0.6, ep - 0.12, 0.6, 0.04), u, sn * END_COL, 0.12, PIER);
      f.put(g, column(top - ep - 0.12, 0.2), u, sn * END_COL, ep, CREAM);
      f.put(g, softBox(0.54, 0.12, 0.54, 0.02), u, sn * END_COL, top - 0.12, CREAM);
      rings.push(f.rect(u, sn * END_COL, 0.64, 0.64));
      // and the square pier at the corner
      f.put(g, softBox(0.66, 0.14, 0.66, 0.03), u, sn * END_PIER, 0, GREEN);
      f.put(g, softBox(0.62, top - 0.14, 0.62, 0.05), u, sn * END_PIER, 0.14, PIER);
      rings.push(f.rect(u, sn * END_PIER, 0.66, 0.66));
    }
  }
  // The side passages for people walking in: a wall between the front and back piers with a doorway, trimmed green.
  const passU = -frontU - 0.31; // the piers' inner faces
  for (const sn of [-1, 1]) {
    const n = sn * END_PIER;
    for (const s of [-1, 1]) {
      const [u0, u1] = [s * 0.55, s * passU];
      f.put(g, softBox(Math.abs(u1 - u0), top, 0.3, 0.03), (u0 + u1) / 2, n, 0, PIER);
      f.put(g, softBox(0.08, 2.3, 0.34, 0.02), s * 0.57, n, 0, GREEN); // the door's green trim
      rings.push(f.rect((u0 + u1) / 2, n, Math.abs(u1 - u0), 0.3));
    }
    f.put(g, softBox(1.1, top - 2.3, 0.3, 0.03), 0, n, 2.3, PIER);
    f.put(g, softBox(1.22, 0.08, 0.34, 0.02), 0, n, 2.26, GREEN);
    // [photo] a black iron gate in one doorway, the other open
    if (sn > 0) ironLeaf(iron, f, -0.53, n, 1.06, 2.0, true);
  }
  // The guard booth between the lanes: render walls up to the canopy, a dark window to the road, a door at the back.
  const bd = 2.4;
  f.put(g, softBox(bd, top, 2 * BOOTH, 0.04), 0, 0, 0, PIER);
  f.put(g, softBox(bd + 0.06, 0.16, 2 * BOOTH + 0.06, 0.03), 0, 0, 0, GREEN);
  rings.push(f.rect(0, 0, bd, 2 * BOOTH));
  f.put(g, softBox(0.08, 1.27, 1.2, 0.02), -bd / 2 - 0.02, 0, 1.02, DARK); // window frame
  f.put(g, softBox(0.06, 1.1, 1.02, 0.01), -bd / 2 - 0.05, 0, 1.1, 0x3b4c55); // glass, just proud of it
  f.put(g, softBox(0.16, 0.07, 1.3, 0.02), -bd / 2 - 0.07, 0, 0.96, BUTTER); // sill
  f.put(g, softBox(0.1, 2.1, 0.9, 0.02), bd / 2 + 0.01, 0, 0, 0x2f6b52); // door
  // The canopy: a slab, its edge banded green underneath.
  f.put(g, softBox(G.depth, G.slab, G.span, 0.05), 0, 0, top, BUTTER);
  f.put(g, softBox(G.depth + 0.05, 0.08, G.span + 0.05, 0.02), 0, 0, top - 0.02, GREEN);
  // The attic over the front, which carries the name, and a low upstand round the rest of the roof.
  const attic = { u: -G.depth / 2 + 0.3, h: 1.08, w: 2 * END_PIER - 1.0 };
  const y0 = top + G.slab;
  f.put(g, softBox(0.4, attic.h, attic.w, 0.03), attic.u, 0, y0, BUTTER);
  f.put(g, softBox(0.47, 0.09, attic.w + 0.08, 0.02), attic.u, 0, y0, GREEN);
  f.put(g, softBox(0.43, 0.05, attic.w + 0.02, 0.015), attic.u, 0, y0 + 0.52, GREEN);
  // the green cornice along the top, stopping at the arch's rim
  const cw = attic.w / 2 + 0.1 - 1.45;
  for (const s of [-1, 1]) f.put(g, softBox(0.58, 0.1, cw, 0.03), attic.u, s * (1.45 + cw / 2), y0 + attic.h, GREEN);
  for (const s of [-1, 1]) f.put(g, softBox(G.depth - 0.5, 0.3, 0.16, 0.02), 0.25, s * (G.span / 2 - 0.1), y0, BUTTER);
  f.put(g, softBox(0.16, 0.3, G.span - 0.1, 0.02), G.depth / 2 - 0.1, 0, y0, BUTTER);
  // The half-round panel over the middle, with the crest: cream, rimmed green.
  const front = attic.u - 0.2; // the attic's face to the road
  const archY = y0 + 0.5;
  g.placed(archPanel(1.47, 0.3), { ...xz(f.at(front + 0.08, 0)), y: archY, rotY: f.yaw(true) }, GREEN);
  g.placed(archPanel(1.33, 0.3), { ...xz(f.at(front - 0.06, 0)), y: archY + 0.02, rotY: f.yaw(true) }, BUTTER);
  // The name and the crest, painted on.
  const facing = (u: number, n: number, y: number, w: number, h: number, tex: THREE.Texture | null, name: string) => {
    if (!tex) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lambert({ map: tex, transparent: true, alphaTest: 0.4 }));
    const [x, z] = f.at(u, n);
    m.position.set(x, y, z);
    m.rotation.y = Math.atan2(-f.ux, -f.uz); // faces back down the drive
    m.name = name;
    scene.add(m);
  };
  const row = (words: [string, string]) => canvasTexture(1024, 256, (ctx) => {
    fitText(ctx, words[0], 512, 66, 1000, 116, '#1d6544', 58);
    fitText(ctx, words[1], 512, 192, 1000, 104, '#1d6544', 46);
  });
  const half = (END_PIER - 0.5) - 1.6;
  const mid = 1.6 + half / 2;
  facing(front - 0.012, mid, y0 + attic.h / 2 + 0.03, half, 1.02, row(['MAWULI', 'FOUNDED']), 'mawuli gate name');
  facing(front - 0.012, -mid, y0 + attic.h / 2 + 0.03, half, 1.02, row(['SCHOOL', '1950']), 'mawuli gate name');
  facing(front - 0.092, 0, archY + 0.66, 1.05, 1.1, crestTexture(), 'mawuli crest');

  // [photo] The lanes' iron gates, folded back open against the plinths.
  for (const sn of [-1, 1]) {
    ironLeaf(iron, f, frontU + 0.4, sn * (LANE_IN + 0.06), 1.7, 2.0, true);
    ironLeaf(iron, f, frontU + 0.4, sn * (LANE_OUT - 0.06), 1.7, 2.0, true);
  }
}

const xz = ([x, z]: [number, number]) => ({ x, z });

/** A half-round panel of radius r, `t` thick, its flat foot on y = 0, standing in the x–y plane (extruded along +z). */
function archPanel(r: number, t: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-r, 0);
  s.absarc(0, 0, r, Math.PI, 0, true);
  s.lineTo(-r, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: t - 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 24 });
  g.deleteAttribute('uv');
  return g;
}

/**
 * One leaf of an iron gate, `w` wide and `h` tall: a frame of flat bars with round uprights. Lying along the drive
 * (`alongDrive`, folded open) from `u`, or across it, from `u` at `n`.
 */
function ironLeaf(iron: StaticBatch, f: Frame, u: number, n: number, w: number, h: number, alongDrive: boolean): void {
  const at = (a: number, b: number, y: number, g: THREE.BufferGeometry) => {
    const [uu, nn] = alongDrive ? [u + a, n + b] : [u + b, n + a];
    f.put(iron, g, uu, nn, y, DARK, !alongDrive);
  };
  for (const y of [0.12, h / 2, h - 0.06]) at(w / 2, 0, y, softBox(w, 0.06, 0.04, 0.01));
  for (const a of [0.03, w - 0.03]) at(a, 0, 0.05, softBox(0.06, h, 0.05, 0.01));
  for (let a = 0.14; a < w - 0.08; a += 0.12) at(a, 0, 0.1, post(h - 0.12, 0.011, 5));
}

/** The crest on the arch: [photo] a gold shield ringed dark green in a gold roundel. [guess] what's on the shield. */
function crestTexture(): THREE.CanvasTexture | null {
  return canvasTexture(256, 268, (ctx) => {
    ctx.fillStyle = '#d9ab38';
    ctx.strokeStyle = '#1d5e3e';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.ellipse(128, 128, 116, 116, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // the shield
    ctx.beginPath();
    ctx.moveTo(60, 58);
    ctx.lineTo(196, 58);
    ctx.lineTo(196, 140);
    ctx.quadraticCurveTo(196, 205, 128, 232);
    ctx.quadraticCurveTo(60, 205, 60, 140);
    ctx.closePath();
    ctx.fillStyle = '#2f7a4c';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#e6c25a';
    ctx.stroke();
    // a gold band across, an open book under it
    ctx.fillStyle = '#e6c25a';
    ctx.fillRect(64, 112, 128, 22);
    ctx.beginPath();
    ctx.moveTo(84, 182);
    ctx.lineTo(128, 168);
    ctx.lineTo(172, 182);
    ctx.lineTo(172, 152);
    ctx.lineTo(128, 140);
    ctx.lineTo(84, 152);
    ctx.closePath();
    ctx.fillStyle = '#f4ecd2';
    ctx.fill();
    ctx.fillStyle = '#1d5e3e';
    ctx.font = 'bold 22px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MAWULI SCHOOL', 128, 40);
  });
}

/** Where a straight line from p along d first meets the polyline (world x, z), and the segment it meets: or null. */
function hitLine(p: Point2, d: Point2, line: readonly Point2[]): { at: Point2; k: number } | null {
  let best: { at: Point2; k: number; t: number } | null = null;
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    const [ex, ez] = [b[0] - a[0], b[1] - a[1]];
    const den = d[0] * ez - d[1] * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = ((a[0] - p[0]) * ez - (a[1] - p[1]) * ex) / den;
    const s = ((a[0] - p[0]) * d[1] - (a[1] - p[1]) * d[0]) / den;
    if (t > 0 && s >= 0 && s <= 1 && (!best || t < best.t)) best = { at: [p[0] + d[0] * t, p[1] + d[1] * t], k, t };
  }
  return best;
}

/**
 * The boundary walls. North of the drive: [photo] panels with swept tops between green piers, from the portico to the
 * grounds' corner by the road and on along it. South of it: [photo] a plain cream wall with pilasters, out from the
 * portico to the grounds' outline and down Sogakofe Road behind the grass verge, with a row of young trees inside.
 */
function buildBoundary(f: Frame, ring: readonly number[], roads: readonly RoadLine[], w: StaticBatch, rings: number[][], trees: TreeSpot[]): void {
  const pts: Point2[] = [];
  for (let i = 0; i < ring.length; i += 2) pts.push([ring[i], ring[i + 1]]);
  // the outline as one open line, starting from the vertex nearest the gate
  const gate: Point2 = f.at(0, 0);
  let k0 = 0;
  for (let k = 1; k < pts.length; k++) if (Math.hypot(pts[k][0] - gate[0], pts[k][1] - gate[1]) < Math.hypot(pts[k0][0] - gate[0], pts[k0][1] - gate[1])) k0 = k;
  const loop = [...pts.slice(k0), ...pts.slice(0, k0), pts[k0]];
  const cornerL = f.at(-1.4, END_PIER + 0.2);
  const cornerR = f.at(-1.4, -END_PIER - 0.2);
  const left: Point2 = [f.lx, f.lz];
  const sideOf = (p: Point2) => (p[0] - gate[0]) * left[0] + (p[1] - gate[1]) * left[1];
  // the way round the outline that heads north (left of the way in) first, and the other way
  const fwd = sideOf(loop[1]) > sideOf(loop[loop.length - 2]);
  const northward = fwd ? loop : [...loop].reverse();
  const southward = fwd ? [...loop].reverse() : loop;
  /** Adds the outline's vertices from k on to `run` until `limit` m of it, while `keep` holds. */
  const follow = (run: Point2[], line: readonly Point2[], k: number, limit: number, keep: (p: Point2) => boolean) => {
    let total = 0;
    for (; k < line.length; k++) {
      const last = run[run.length - 1];
      const d = Math.hypot(line[k][0] - last[0], line[k][1] - last[1]);
      if (total + d > limit || !keep(line[k])) break;
      total += d;
      run.push(line[k]);
    }
  };
  // North: from the portico's corner to the outline's corner by the road, then along the road.
  const northRun: Point2[] = [cornerL];
  follow(northRun, northward, sideOf(northward[0]) > END_PIER ? 0 : 1, 50, (p) => sideOf(p) > END_PIER);
  // South: out across from the portico's corner until it meets the outline, then along it, down the road.
  const southRun: Point2[] = [cornerR];
  const hit = hitLine(cornerR, [-left[0], -left[1]], southward);
  if (hit) {
    southRun.push(hit.at);
    follow(southRun, southward, hit.k, 150, (p) => sideOf(p) < -END_PIER);
  }
  // The drive itself runs out between the walls: only the other roads keep them back.
  const others = roads.filter((r) => !(r.line.length > 1 && Math.hypot(r.line[0][0] - TOWN.mawuli.entrance[0], r.line[0][1] - TOWN.mawuli.entrance[1]) < 2) && !(Math.hypot(r.line[r.line.length - 1][0] - TOWN.mawuli.entrance[0], r.line[r.line.length - 1][1] - TOWN.mawuli.entrance[1]) < 2 && r.width < 6));
  const clearOfRoad = (p: Point2) => roadDistance(others, p[0], p[1]) > 1.0;
  sweptWall(w, northRun, rings, clearOfRoad);
  plainWall(w, southRun, rings, clearOfRoad, trees);
}

/** Splits a polyline into bays about `bay` long: the bay ends (where the piers go) in order. */
function bays(line: readonly Point2[], bay: number): Point2[][] {
  const out: Point2[][] = [];
  for (let k = 1; k < line.length; k++) {
    const [a, b] = [line[k - 1], line[k]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(len / bay));
    for (let i = 0; i < n; i++) {
      const [t0, t1] = [i / n, (i + 1) / n];
      out.push([[a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1]]);
    }
  }
  return out;
}

const yawOf = (a: Point2, b: Point2) => Math.atan2(-(b[1] - a[1]), b[0] - a[0]);

/** [photo] Swept-top panels, cream on a green foot, between square green piers about 3 m apart. */
function sweptWall(w: StaticBatch, line: readonly Point2[], rings: number[][], ok: (p: Point2) => boolean): void {
  const pier = 0.42;
  for (const [a, b] of bays(line, 3.0)) {
    if (!ok(a) || !ok(b)) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mid = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2 };
    const rotY = yawOf(a, b);
    w.placed(sweptPanel(len - pier + 0.06, 1.12, 1.62, 0.2, 3), { ...mid, rotY }, WALL);
    w.placed(softBox(len - pier + 0.04, 0.34, 0.26, 0.03), { ...mid, rotY }, GREEN);
    for (const p of [a, b]) w.placed(softBox(pier, 1.92, pier, 0.04), { x: p[0], z: p[1], rotY }, GREEN);
    rings.push(segmentRing(a, b, 0.3));
  }
}

/** [photo] A plain cream wall 2 m high with pilasters about 3.2 m apart, a coping and a dusty foot. Young trees inside. */
function plainWall(w: StaticBatch, line: readonly Point2[], rings: number[][], ok: (p: Point2) => boolean, trees: TreeSpot[]): void {
  let i = 0;
  for (const [a, b] of bays(line, 3.2)) {
    if (!ok(a) || !ok(b)) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mid = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2 };
    const rotY = yawOf(a, b);
    // [photo] by the gate the pilasters are green, as the portico's; further down they are the wall's own cream
    const pil = i < 8 ? GREEN : WALL;
    w.placed(softBox(len, 1.98, 0.22, 0.03), { ...mid, rotY }, WALL);
    w.placed(softBox(len, 0.28, 0.26, 0.03), { ...mid, rotY }, WALL_FOOT);
    w.placed(softBox(len + 0.02, 0.07, 0.3, 0.02), { ...mid, y: 1.98, rotY }, 0xf4ecd6);
    for (const p of [a, b]) w.placed(softBox(0.38, 2.16, 0.36, 0.04), { x: p[0], z: p[1], rotY }, pil);
    rings.push(segmentRing(a, b, 0.3));
    // [photo] young trees in a row just inside, one every few bays
    if (i % 3 === 1 && i > 3) {
      const [dx, dz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      trees.push({ x: mid.x + dz * 3, z: mid.z - dx * 3, kind: 'tall', size: 0.62 }); // 3 m to the left: inside
    }
    i++;
  }
}

/** The ground outline of a straight run a–b, `t` thick. */
function segmentRing(a: Point2, b: Point2, t: number): number[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [nx, nz] = [(-(b[1] - a[1]) / len) * (t / 2), ((b[0] - a[0]) / len) * (t / 2)];
  return [a[0] + nx, a[1] + nz, b[0] + nx, b[1] + nz, b[0] - nx, b[1] - nz, a[0] - nx, a[1] - nz];
}

/**
 * The ground in front: the tarred apron from Sogakofe Road to the portico (and on through its lanes), the lawn south
 * of it with a kerb, the flower bed ringed with white-painted stones, the "75" sign, the blue boards, the traveller's
 * palms. Returns the outlines to keep random trees off.
 */
function buildGrounds(scene: THREE.Scene, f: Frame, g: StaticBatch, iron: StaticBatch, leaves: StaticBatch, rings: number[][]): Ring[] {
  const G = MAWULI_GATE;
  const back = -G.fromRoad - 3; // under Sogakofe Road, which is drawn over it
  const apron = apronRing(f);
  const apronMesh = single('mawuli apron', flatRing(apron, LAYER.tarmac - 0.004), pavementMaterial('asphalt'));
  apronMesh.userData.paved = [apron];
  scene.add(apronMesh);
  // The lawn south of the apron, up to the wall, with a concrete kerb along its edge.
  const edge: [number, number][] = [[-G.depth / 2 - 0.4, -END_PIER], [-8, -END_PIER - 1.0], [-15, -END_PIER - 2.6], [back + 4, -END_PIER - 5.4]];
  const lawn = f.ring([...edge, [back + 4, -END_PIER - 16], [-1.5, -END_PIER - 14], [-1.5, -END_PIER - 0.4]]);
  scene.add(single('mawuli lawn', flatRing(lawn, LAYER.lawn), groundMaterial('grass')));
  for (let k = 1; k < edge.length; k++) {
    const [a, b] = [f.at(...edge[k - 1]), f.at(...edge[k])];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    g.placed(softBox(len, 0.14, 0.16, 0.03), { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, rotY: yawOf(a, b) }, KERB);
  }
  // [photo] The flower bed: red earth ringed with white-painted stones, crotons and ixora in it.
  const [bu, bn, ru, rn] = [-7.5, -END_PIER - 5.2, 3.6, 1.7];
  const bed: number[] = [];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    bed.push(...f.at(bu + Math.cos(a) * ru, bn + Math.sin(a) * rn));
  }
  const soil = single('mawuli flower bed', flatRing(bed, LAYER.earth + 0.01), groundMaterial('earth', 0xffffff, 0.9));
  soil.userData.paved = [bed];
  scene.add(soil);
  const perimeter = 2 * Math.PI * Math.sqrt((ru * ru + rn * rn) / 2);
  const stones = Math.round(perimeter / 0.34);
  for (let i = 0; i < stones; i++) {
    const a = (i / stones) * Math.PI * 2;
    const [x, z] = f.at(bu + Math.cos(a) * (ru + 0.1), bn + Math.sin(a) * (rn + 0.1));
    g.placed(stone(i), { x, z, rotY: i * 2.1, scale: [0.3, 0.32, 0.24] }, 0xf3f1ea);
  }
  const shrubs: { x: number; z: number; scale: number; color: number }[] = [];
  const shrubColors = [0xa8382c, 0xb7862e, 0x3e6e2f, 0x9b3d2a, 0x5b7d2c];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    const rr = i % 3 === 0 ? 0.2 : 0.62;
    const [x, z] = f.at(bu + Math.cos(a) * ru * rr, bn + Math.sin(a) * rn * rr);
    shrubs.push({ x, z, scale: 0.42 + (i % 4) * 0.06, color: shrubColors[i % shrubColors.length] });
  }
  scene.add(leafyShrubs('mawuli bed shrubs', shrubs, 0x4a7a30));
  // [photo] The "75" sign, white with the number in gold, on two legs, facing the apron.
  signOnLegs(scene, f, g, rings, -3.4, -END_PIER - 1.6, 1.3, 1.7, 0.5, 0xf6f4ee, seventyFive(), 'mawuli 75 sign');
  // [photo] The blue direction boards, two on one post; [guess] what they say.
  const [pu, pn] = [-10.5, -END_PIER - 3.6];
  f.put(iron, post(2.55, 0.045), pu, pn, 0, 0x8e9396);
  rings.push(f.rect(pu, pn, 0.12, 0.12));
  for (const [y, text] of [[2.12, 'MAWULI SCHOOL'], [1.72, 'ADMINISTRATION']] as const) {
    f.put(g, softBox(0.05, 0.34, 1.6, 0.012), pu - 0.05, pn, y, SIGN_BLUE);
    const tex = canvasTexture(512, 108, (ctx) => {
      ctx.fillStyle = '#1f4f9e';
      ctx.fillRect(0, 0, 512, 108);
      fitText(ctx, text, 256, 56, 470, 64, '#ffffff', 4);
    });
    if (tex) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.31), lambert({ map: tex }));
      const [x, z] = f.at(pu - 0.08, pn);
      m.position.set(x, y + 0.17, z);
      m.rotation.y = Math.atan2(-f.ux, -f.uz);
      m.name = 'mawuli boards';
      scene.add(m);
    }
  }
  // [photo] A poster board on two legs behind them.
  signOnLegs(scene, f, g, rings, -12.6, -END_PIER - 2.8, 0.9, 1.25, 0.8, 0xf1efe8, posterTexture(), 'mawuli poster');
  // [photo] Traveller's palms: one tall by the portico's south end, one on the lawn, one inside the wall to the north.
  const palm = (u: number, n: number, h: number, yaw: number) => {
    const [x, z] = f.at(u, n);
    leaves.placed(travellersPalm(h), { x, z, rotY: f.yaw(true) + yaw }, 0x6f9a48);
    rings.push(f.rect(u, n, 0.4, 0.4));
  };
  palm(-2.6, -END_PIER - 2.6, 5.2, 0.35);
  palm(-13, -END_PIER - 7.5, 4.2, -0.2);
  palm(1.5, END_PIER + 2.2, 4.6, 0.6);
  return [apron, lawn];
}

/** A board on two legs, `w` × `h`, its foot `lift` above the ground, a picture on its face to the apron. */
function signOnLegs(scene: THREE.Scene, f: Frame, g: StaticBatch, rings: number[][], u: number, n: number, w: number, h: number, lift: number, color: number, tex: THREE.Texture | null, name: string): void {
  for (const s of [-1, 1]) f.put(g, softBox(0.08, lift + h * 0.6, 0.08, 0.02), u, n + s * (w / 2 - 0.12), 0, 0xd9d6cf);
  f.put(g, softBox(0.09, h, w, 0.025), u, n, lift, color);
  rings.push(f.rect(u, n, 0.2, w));
  if (!tex) return;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, h - 0.06), lambert({ map: tex }));
  const [x, z] = f.at(u - 0.05, n);
  m.position.set(x, lift + h / 2, z);
  m.rotation.y = Math.atan2(-f.ux, -f.uz);
  m.name = name;
  scene.add(m);
}

/** [photo] The anniversary sign: a big gold "75" with a green edge on white. [guess] the small print. */
function seventyFive(): THREE.CanvasTexture | null {
  return canvasTexture(256, 336, (ctx) => {
    ctx.fillStyle = '#f6f4ee';
    ctx.fillRect(0, 0, 256, 336);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 190px "Segoe UI", Arial, sans-serif';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#1f6a45';
    ctx.strokeText('75', 128, 150);
    ctx.fillStyle = '#d6a632';
    ctx.fillText('75', 128, 150);
    fitText(ctx, 'MAWULI SCHOOL', 128, 262, 230, 30, '#1f6a45', 2);
    fitText(ctx, '1950 – 2025', 128, 300, 200, 26, '#1f6a45', 1);
  });
}

/** [guess] A school notice poster: a green header, blocks of print, a photo. */
function posterTexture(): THREE.CanvasTexture | null {
  return canvasTexture(200, 280, (ctx) => {
    ctx.fillStyle = '#f3f1ea';
    ctx.fillRect(0, 0, 200, 280);
    ctx.fillStyle = '#2f7a4c';
    ctx.fillRect(0, 0, 200, 58);
    fitText(ctx, 'ADMISSIONS', 100, 30, 180, 30, '#ffffff', 1);
    ctx.fillStyle = '#c9a33a';
    ctx.fillRect(18, 74, 164, 92);
    ctx.fillStyle = '#7d8a91';
    for (let y = 182; y < 262; y += 14) ctx.fillRect(18, y, 120 + ((y * 7) % 44), 6);
  });
}
