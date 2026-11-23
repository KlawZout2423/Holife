// Outside the gate: Poly Road out to Nogora Junction (Google: "Nogorah"), Gbalave Street towards SSNIT, the
// Wudake Avenue crossroads, and the campus land between the wall and Gbalave Street.
// [osm] every road centreline, converted with toScene(); [satellite] the trees by the gate and the open lot
// on the other side; [guess] road widths where OSM gives none, the earth shoulders.
// Roads at an angle are flat ribbons and never solid; anything solid out here is an axis-aligned box.
import type * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { flatRing, flats, lambert, LAYER, roadStrip, single } from './kit.ts';
import { ACCESS_HALF_WIDTH, APPROACH, BOUNDS, STREET, type Point2 } from './layout.ts';
import { groundMaterial, pavementMaterial, type TreeSpot } from './nature.ts';
import { buildShops } from './shops.ts';
import { offsetLine } from './street.ts';
import { buildStreetVehicles } from './vehicles.ts';


const TARMAC = 0x3d3e40; // the same as the campus roads, so overlapping ribbons cannot flicker against each other
const PAVING = 0x9a958c;
const LINE_WHITE = 0xece9df;
const LINE_YELLOW = 0xf0c441;

export function buildApproach(scene: THREE.Scene): void {
  buildRoads(scene);
  buildCampusLand(scene);
  buildShops(scene);
  buildStreetVehicles(scene, roadCentreX);
}

/** Samples dashed segments along a polyline. */
function dashedRoadStrips(points: readonly Point2[], width: number, dashLen: number, gapLen: number, y: number): THREE.BufferGeometry[] {
  const cum: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const total = cum[cum.length - 1];
  const interp = (dist: number): Point2 => {
    if (dist <= 0) return points[0];
    if (dist >= total) return points[points.length - 1];
    let idx = 1;
    while (idx < cum.length && cum[idx] < dist) idx++;
    const t = (dist - cum[idx - 1]) / (cum[idx] - cum[idx - 1]);
    return [
      points[idx - 1][0] + (points[idx][0] - points[idx - 1][0]) * t,
      points[idx - 1][1] + (points[idx][1] - points[idx - 1][1]) * t,
    ];
  };

  const geoms: THREE.BufferGeometry[] = [];
  const cycle = dashLen + gapLen;
  for (let s = 1.0; s + dashLen <= total; s += cycle) {
    const p0 = interp(s);
    const p1 = interp(s + dashLen);
    geoms.push(roadStrip([p0, p1], width, y));
  }
  return geoms;
}

/**
 * x of Poly Road's centreline at z: on the gate's axis up to where the two carriageways merge, then along
 * APPROACH.road, and straight on past its last point.
 */
export function roadCentreX(z: number): number {
  const road = APPROACH.road;
  if (z <= road[0][1]) return road[0][0];
  for (let i = 1; i < road.length; i++) {
    const [x0, z0] = road[i - 1];
    const [x1, z1] = road[i];
    if (z <= z1 || i === road.length - 1) return x0 + ((z - z0) / (z1 - z0)) * (x1 - x0);
  }
  return road[road.length - 1][0];
}

/**
 * The Poly Road sidewalk's inner and outer edges, in metres from the road's centreline on the shops' side: from
 * just outside the gutter's outer lip to 2.7 m past the tarmac.
 */
export function sidewalkBand(): [number, number] {
  const d = STREET.drain;
  const half = APPROACH.roadWidth / 2;
  return [half + d.offset + d.width / 2 + d.lip, half + 2.7];
}

/** The roads named in APPROACH with their widths: Poly Road, Gbalave Street and both arms of Wudake Avenue. */
export function approachRoads(): [Point2[], number][] {
  const a = APPROACH;
  return [[a.road, a.roadWidth], [a.gbalave, a.sideRoadWidth], [a.wudakeNW, a.sideRoadWidth], [a.wudakeS, a.sideRoadWidth]];
}

function buildRoads(scene: THREE.Scene): void {
  const a = APPROACH;
  // The split section, gate to merge: one flat across the full gate width; the island stands on it. Poly Road's
  // ribbon overlaps it at the same height, so it is the same asphalt (a plain colour here flickered against it).
  scene.add(flats('approach split tarmac', [{ x: 0, z: a.splitEnd / 2, w: 2 * ACCESS_HALF_WIDTH, d: a.splitEnd }], 0xffffff, LAYER.tarmac, pavementMaterial('asphalt')));

  const roads = approachRoads();
  scene.add(single('approach roads', mergeGeometries(roads.map(([line, width]) => roadStrip(line, width, LAYER.tarmac))), pavementMaterial('asphalt')));
  scene.add(single('approach shoulders', mergeGeometries(roads.map(([line, width]) => roadStrip(line, width + 2 * a.shoulder, LAYER.earth))), groundMaterial('earth', 0xffffff, 1.15)));

  // Paths from each pedestrian gate beside the split carriageways, out to where Poly Road narrows. [guess]
  const path = { z: a.splitEnd / 2 + 0.1, w: 2.6, d: a.splitEnd - 0.2 };
  scene.add(flats('approach paths', [{ x: -8.6, ...path }, { x: 8.6, ...path }], PAVING, LAYER.paving));

  // Paved city sidewalk in front of the shops on Poly Road (-x side), behind the open gutter (street.ts), whose
  // inner lip is the kerb. Laid over the gutter it z-fought with it: both are at LAYER.paving.
  const [inner, outer] = sidewalkBand();
  const sidewalkCenter = offsetLine(a.road, (inner + outer) / 2);
  scene.add(single('approach sidewalk paving', roadStrip(sidewalkCenter, outer - inner, LAYER.paving), pavementMaterial('concrete')));

  // Authentic Ghanaian highway road markings on Poly Road:
  // 1. Broken yellow centerline along Poly Road main arm
  const centerDashes = dashedRoadStrips(a.road, 0.14, 3.5, 3.5, LAYER.lines);
  if (centerDashes.length) {
    scene.add(single('approach center line', mergeGeometries(centerDashes), lambert({ color: LINE_YELLOW })));
  }

  // 2. Solid white edge lines along both shoulders of Poly Road
  const edgeDist = a.roadWidth / 2 - 0.22;
  const leftEdge = offsetLine(a.road, edgeDist);
  const rightEdge = offsetLine(a.road, -edgeDist);
  const whiteLines: THREE.BufferGeometry[] = [
    roadStrip(leftEdge, 0.12, LAYER.lines),
    roadStrip(rightEdge, 0.12, LAYER.lines),
    // Gate split carriageway edge markings
    roadStrip([[-6.8, 4], [-6.8, a.splitEnd]], 0.12, LAYER.lines),
    roadStrip([[-0.8, 4], [-0.8, a.splitEnd]], 0.12, LAYER.lines),
    roadStrip([[0.8, 4], [0.8, a.splitEnd]], 0.12, LAYER.lines),
    roadStrip([[6.8, 4], [6.8, a.splitEnd]], 0.12, LAYER.lines),
  ];
  scene.add(single('approach white lines', mergeGeometries(whiteLines), lambert({ color: LINE_WHITE })));
}

/**
 * [osm] The university's land runs on past the wall to Gbalave Street on the +x side: a lawn from the wall up
 * to the road's shoulder. The -x side stays bare laterite: the open lot on the satellite view.
 */
function buildCampusLand(scene: THREE.Scene): void {
  scene.add(single('campus lawn outside the wall', flatRing(outsideLawnRing(), LAYER.lawn), groundMaterial('grass')));
}

/** The lawn between the wall and Gbalave Street's shoulder, as a ring [x0, z0, x1, z1, ...]. */
export function outsideLawnRing(): number[] {
  const [[ax, az], [bx, bz]] = APPROACH.gbalave;
  const slope = (bz - az) / (bx - ax);
  const angle = Math.atan(Math.abs(slope));
  const edge = (APPROACH.sideRoadWidth / 2 + APPROACH.shoulder) / Math.cos(angle); // shoulder edge, measured along z
  const nearEdgeZ = (x: number) => az + (x - ax) * slope - edge;
  const wallZ = 0.2;
  const x0 = ACCESS_HALF_WIDTH;
  const x1 = Math.min(BOUNDS.maxX, ax + (nearEdgeZ(ax) - wallZ) / -slope); // where the shoulder meets the wall line
  const ring = [x0, wallZ, x1, wallZ];
  if (nearEdgeZ(x1) > wallZ + 0.01) ring.push(x1, nearEdgeZ(x1)); // only when the world edge cut it short
  ring.push(x0, nearEdgeZ(x0));
  return ring;
}

/**
 * [satellite] Trees outside the gate: a row along the path on the +x side, plus existing outside trees,
 * and two trees on the open lot (-x side). Planted by world.ts with the rest (nature.ts).
 */
export const APPROACH_TREES: TreeSpot[] = [
  { x: -21, z: 6, kind: 'shade' }, { x: -50, z: 6, kind: 'shade' },
  { x: 12.5, z: 8, kind: 'shade' }, { x: 12.5, z: 16, kind: 'shade' }, { x: 12.5, z: 24, kind: 'shade' }, { x: 12.5, z: 32, kind: 'shade' }, { x: 12.5, z: 40, kind: 'shade' },
  { x: 22, z: 5, kind: 'tall' }, { x: 36, z: 8, kind: 'shade' }, { x: 52, z: 6, kind: 'tall' },
  // Poly Road avenue trees matching the Ghanaian street scene
  { x: -3.2, z: 138, kind: 'shade', size: 1.25 }, // Mature shade tree shading the fruit stall & sidewalk
  { x: -3.6, z: 112, kind: 'shade', size: 1.15 },
  { x: -4.0, z: 86, kind: 'shade', size: 1.1 },
  // East side / campus perimeter palms & shade trees
  { x: 9.2, z: 75, kind: 'palm', size: 1.1 },
  { x: 10.0, z: 102, kind: 'palm', size: 1.2 },
  { x: 10.8, z: 128, kind: 'palm', size: 1.15 },
  { x: 11.6, z: 152, kind: 'shade', size: 1.1 },
];
