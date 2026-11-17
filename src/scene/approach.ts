// Outside the gate: Poly Road out to Nogora Junction (Google: "Nogorah"), Gbalave Street towards SSNIT, the
// Wudake Avenue crossroads, and the campus land between the wall and Gbalave Street.
// [osm] every road centreline, converted with toScene(); [satellite] the trees by the gate and the open lot
// on the other side; [guess] road widths where OSM gives none, the earth shoulders.
// Roads at an angle are flat ribbons and never solid; anything solid out here is an axis-aligned box.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxes, flats, lambert, LAYER, placed, roadStrip, single, type Placement } from './kit.ts';
import { ACCESS_HALF_WIDTH, APPROACH, BOUNDS, type Point2 } from './layout.ts';
import { buildShops } from './shops.ts';

const TARMAC = 0x3d3e40; // the same as the campus roads, so overlapping ribbons cannot flicker against each other
const EARTH = 0xb07448; // packed-earth shoulders
const PAVING = 0x9a958c;
const LAWN = 0x5f8a3a;

export function buildApproach(scene: THREE.Scene): void {
  buildRoads(scene);
  buildCampusLand(scene);
  buildOutsideTrees(scene);
  buildShops(scene);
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

/** The roads named in APPROACH with their widths: Poly Road, Gbalave Street and both arms of Wudake Avenue. */
export function approachRoads(): [Point2[], number][] {
  const a = APPROACH;
  return [[a.road, a.roadWidth], [a.gbalave, a.sideRoadWidth], [a.wudakeNW, a.sideRoadWidth], [a.wudakeS, a.sideRoadWidth]];
}

function buildRoads(scene: THREE.Scene): void {
  const a = APPROACH;
  // The split section, gate to merge: one flat across the full gate width; the island stands on it.
  scene.add(flats('approach split tarmac', [{ x: 0, z: a.splitEnd / 2, w: 2 * ACCESS_HALF_WIDTH, d: a.splitEnd }], TARMAC, LAYER.tarmac));

  const roads = approachRoads();
  scene.add(single('approach roads', mergeGeometries(roads.map(([line, width]) => roadStrip(line, width, LAYER.tarmac))), lambert({ color: TARMAC })));
  scene.add(single('approach shoulders', mergeGeometries(roads.map(([line, width]) => roadStrip(line, width + 2 * a.shoulder, LAYER.paving))), lambert({ color: EARTH })));

  // Paths from each pedestrian gate beside the split carriageways, out to where Poly Road narrows. [guess]
  const path = { z: a.splitEnd / 2 + 0.1, w: 2.6, d: a.splitEnd - 0.2 };
  scene.add(flats('approach paths', [{ x: -8.6, ...path }, { x: 8.6, ...path }], PAVING, LAYER.paving));
}

/**
 * [osm] The university's land runs on past the wall to Gbalave Street on the +x side: a lawn from the wall up
 * to the road's shoulder. The -x side stays bare laterite: the open lot on the satellite view.
 */
function buildCampusLand(scene: THREE.Scene): void {
  const [[ax, az], [bx, bz]] = APPROACH.gbalave;
  const slope = (bz - az) / (bx - ax);
  const angle = Math.atan(Math.abs(slope));
  const edge = (APPROACH.sideRoadWidth / 2 + APPROACH.shoulder) / Math.cos(angle); // shoulder edge, measured along z
  const nearEdgeZ = (x: number) => az + (x - ax) * slope - edge;
  const wallZ = 0.2;
  const x0 = ACCESS_HALF_WIDTH;
  const x1 = Math.min(BOUNDS.maxX, ax + (nearEdgeZ(ax) - wallZ) / -slope); // where the shoulder meets the wall line
  const shape = new THREE.Shape();
  shape.moveTo(x0, -wallZ);
  shape.lineTo(x1, -wallZ);
  if (nearEdgeZ(x1) > wallZ + 0.01) shape.lineTo(x1, -nearEdgeZ(x1)); // only when the world edge cut it short
  shape.lineTo(x0, -nearEdgeZ(x0));
  shape.lineTo(x0, -wallZ);
  const lawn = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, LAYER.lawn, 0); // shape y = -z
  scene.add(single('campus lawn outside the wall', lawn, lambert({ color: LAWN })));
}

/**
 * [satellite] Trees outside the gate: a row along the path on the +x side, plus existing outside trees,
 * and two trees on the open lot (-x side).
 */
function buildOutsideTrees(scene: THREE.Scene): void {
  const trees: [number, number][] = [
    [-21, 6], [-50, 6],
    [12.5, 8], [12.5, 16], [12.5, 24], [12.5, 32], [12.5, 40],
    [22, 5], [36, 8], [52, 6],
  ];
  const greens = [0x2f5f2a, 0x3b6e2e, 0x4a7a34, 0x355f30];
  scene.add(boxes('approach tree trunks', trees.map(([x, z]) => ({ x, z, w: 0.5, d: 0.5, h: 3.4 })), 0x5a4030, { solid: true }));
  const crowns: Placement[] = trees.map(([x, z], i) => ({
    x, z, y: 5.2, scale: [3.4 + (i % 3) * 0.5, 2.6, 3.4 + (i % 2) * 0.6], rotY: i, color: greens[i % greens.length],
  }));
  scene.add(placed('approach tree crowns', new THREE.IcosahedronGeometry(1, 1), crowns, greens[0], { material: lambert({ flatShading: true }) }));
}
