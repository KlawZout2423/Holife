// Outside the gate: Poly Road out to Nogora Junction (Google: "Nogorah"), Gbalave Street towards SSNIT, the
// Wudake Avenue crossroads, and the campus land between the wall and Gbalave Street.
// [osm] every road centreline, converted with toScene(); [satellite] the trees by the gate and the open lot
// on the other side; [guess] road widths where OSM gives none, the earth shoulders.
// Roads at an angle are flat ribbons and never solid; anything solid out here is an axis-aligned box.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blockers, boxes, flatRing, flats, lambert, LAYER, roadStrip, single, withSeats, type BoxSpec } from './kit.ts';
import { ACCESS_HALF_WIDTH, APPROACH, BOUNDS, EAST, LANES, MIRAGE, STREET, UHAS, WEST, type Point2 } from './layout.ts';
import { containerMaterial, groundMaterial, pavementMaterial, paversMaterial, plasterMaterial, type TreeSpot } from './nature.ts';
import { GBALAVE_EAST_LINE, slopedRoadStrip, terrainHeight } from './terrainField.ts';
import { PROP_MODELS, RealProps } from './realProps.ts';
import { buildShops } from './shops.ts';
import { offsetLine } from './street.ts';
import { buildStreetVehicles } from './vehicles.ts';


const PAVING = 0x9a958c;
const LINE_WHITE = 0xece9df;
const LINE_YELLOW = 0xf0c441;

export function buildApproach(scene: THREE.Scene): void {
  buildRoads(scene);
  buildGateRoute(scene);
  buildMirage(scene);
  buildCampusLand(scene);
  buildShops(scene);
  buildStreetVehicles(scene, roadCentreX);
  buildUHASRoad(scene);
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

  // Split Gbalave Street at (238.8, -114.6): flat west of the junction (campus wall), sloped east of it.
  const flatGbalave: Point2[] = a.gbalave.slice(0, 6);
  const flatRoads: [Point2[], number][] = [
    [a.road, a.roadWidth],
    [flatGbalave, a.sideRoadWidth],
    [a.wudakeNW, a.sideRoadWidth],
    [a.wudakeS, a.sideRoadWidth],
    [MIRAGE.road, MIRAGE.roadWidth],
  ];
  const tarmacGeos = flatRoads.map(([line, width]) => roadStrip(line, width, LAYER.tarmac));
  tarmacGeos.push(slopedRoadStrip(GBALAVE_EAST_LINE, a.sideRoadWidth, LAYER.tarmac, terrainHeight));
  const shoulderGeos = flatRoads.map(([line, width]) => roadStrip(line, width + 2 * a.shoulder, LAYER.earth));
  shoulderGeos.push(slopedRoadStrip(GBALAVE_EAST_LINE, a.sideRoadWidth + 2 * a.shoulder, LAYER.earth, terrainHeight));
  scene.add(single('approach roads', mergeGeometries(tarmacGeos), pavementMaterial('asphalt')));
  scene.add(single('approach shoulders', mergeGeometries(shoulderGeos), groundMaterial('earth', 0xffffff, 1.15)));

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
 * The campus half of the route to Mirage: flat arrows and small boards on the paths that already lead out through
 * the main gate. Nothing here is solid — the wall still decides where the campus ends, and the player walks or
 * drives through a real gate opening before the existing Mirage signs take over on Poly Road.
 */
function buildGateRoute(scene: THREE.Scene): void {
  const y = LAYER.lines + 0.06;
  const laneX = LANES.map(([west, east]) => (west + east) / 2);
  const pathX = [(WEST.path.minX + WEST.path.maxX) / 2, (EAST.path.minX + EAST.path.maxX) / 2];
  const arrows: THREE.BufferGeometry[] = [];

  const chevron = (x: number, z: number): void => {
    arrows.push(roadStrip([[x, z - 2.4], [x, z + 1.2]], 0.24, y));
    arrows.push(roadStrip([[x - 0.85, z + 0.4], [x, z + 2]], 0.24, y));
    arrows.push(roadStrip([[x + 0.85, z + 0.4], [x, z + 2]], 0.24, y));
  };
  for (const x of laneX) for (const z of [-18, -48, -86]) chevron(x, z);
  for (const x of pathX) {
    for (const z of [-22, -50, -88]) chevron(x, z); // inside, toward the gate
    for (const z of [16, 36]) chevron(x, z); // outside, toward Poly Road
  }
  // Transparent (at full opacity) so the ground grid doesn't mistake these thin paint strips for a step.
  scene.add(single('gate route arrows', mergeGeometries(arrows), lambert({ color: LINE_WHITE, transparent: true, opacity: 1 })));

  const boards: BoxSpec[] = [];
  const posts: BoxSpec[] = [];
  const label = (text: string, x: number, z: number, w: number, h: number): void => {
    const bottom = 2.05;
    boards.push({ x, z, w, d: 0.16, h, y: bottom });
    for (const side of [-1, 1]) posts.push({ x: x + side * w * 0.38, z, w: 0.14, d: 0.14, h: bottom, y: 0 });
    const tex = canvasTextureSign(text, 0x2f7d4f, 0xffffff);
    if (tex) {
      const plane = new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(x, bottom + h / 2, z - 0.09);
      scene.add(single('gate route text', plane, new THREE.MeshBasicMaterial({ map: tex })));
    }
  };
  label('GATE / MIRAGE ↑', pathX[1], -12, 3.2, 0.72);
  label('GATE / MIRAGE ↑', pathX[0], -44, 3.2, 0.72);
  label('MIRAGE ↑', pathX[1], 24, 2.8, 0.7);
  scene.add(boxes('gate route posts', posts, 0x6b6b6b));
  scene.add(boxes('gate route boards', boards, 0xf4f0e8));
}

/**
 * [osm] The university's land runs on past the wall to Gbalave Street on the +x side: a lawn from the wall up
 * to the road's shoulder. On the -x side the campus wall runs out along Poly Road itself (layout.ts WEST.fence), and
 * grounds.ts lays the lawn behind it.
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
 * [satellite] Trees by the gate: a row along the path on the +x side, plus existing outside trees, and on the
 * campus lawn west of the gate the big tree by the wall along Poly Road and two more. Planted by world.ts with the
 * rest (nature.ts).
 */
export const APPROACH_TREES: TreeSpot[] = [
  { x: -21, z: 6, kind: 'shade' }, { x: -22, z: 43, kind: 'shade', size: 1.3 }, { x: -46, z: 58, kind: 'shade' }, { x: -88, z: 22, kind: 'tall' },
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
  // [guess] Shade trees along the extended Poly Road to Mirage and the UHAS branch
  { x: 26, z: 560, kind: 'shade', size: 1.2 }, { x: 14, z: 640, kind: 'shade', size: 1.0 },
  { x: 28, z: 720, kind: 'shade', size: 1.15 }, { x: 16, z: 800, kind: 'shade', size: 1.25 },
  { x: 30, z: 880, kind: 'shade', size: 1.0 }, { x: 18, z: 960, kind: 'shade', size: 1.1 },
  { x: 32, z: 1040, kind: 'shade', size: 1.2 }, { x: 20, z: 1120, kind: 'shade', size: 1.0 },
  // Palms flanking the UHAS approach road, [guess] in the university style
  { x: 55, z: 1235, kind: 'palm', size: 1.1 }, { x: 85, z: 1265, kind: 'palm', size: 1.2 },
  { x: 115, z: 1295, kind: 'palm', size: 1.1 }, { x: 145, z: 1325, kind: 'palm', size: 1.15 },
  { x: 175, z: 1350, kind: 'palm', size: 1.2 }, { x: 205, z: 1372, kind: 'palm', size: 1.1 },
];

/**
 * The UHAS branch road: tarmac with packed-earth shoulders from the Poly Road junction to the UHAS main gate,
 * and a landmark gate (two pillars and a sign) at the campus end. The road itself is also in allRoads()
 * (grounds.ts) so trees, grass and the minimap know about it; this draws the visible surface.
 */
function buildUHASRoad(scene: THREE.Scene): void {
  const line = UHAS.branchRoad;
  const width = UHAS.branchWidth;
  scene.add(single('uhas road', roadStrip(line, width, LAYER.tarmac), pavementMaterial('asphalt')));
  scene.add(single('uhas road shoulders', roadStrip(line, width + 2 * APPROACH.shoulder, LAYER.earth), groundMaterial('earth', 0xffffff, 1.15)));

  // Landmark gate at the UHAS end: two pillars, a low wall either side and a sign board facing the road.
  const [gx, gz] = UHAS.branchRoad[1];
  // Direction the road arrives (pointing from junction to gate), as a yaw (+z = 0)
  const [jx, jz] = UHAS.branchRoad[0];
  const yaw = Math.atan2(gx - jx, gz - jz);
  const side = { x: Math.cos(yaw), z: -Math.sin(yaw) }; // unit across the road
  const pillars: THREE.BufferGeometry[] = [];
  const walls: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const px = gx + side.x * (width / 2 + 1.6) * s - Math.sin(yaw) * 2;
    const pz = gz + side.z * (width / 2 + 1.6) * s - Math.cos(yaw) * 2;
    pillars.push(new THREE.BoxGeometry(1.2, 5.5, 1.2).rotateY(-yaw).translate(px, 2.75, pz));
    const wx = px + side.x * 4 * s;
    const wz = pz + side.z * 4 * s;
    walls.push(new THREE.BoxGeometry(7, 2.4, 0.3).rotateY(-yaw).translate(wx, 1.2, wz));
  }
  // Pillars: white with the UHAS blue cap; walls: white
  const pillarMat = lambert({ color: 0xf4f0e8 });
  const wallMat = lambert({ color: 0xefeae0 });
  scene.add(single('uhas gate pillars', mergeGeometries(pillars), pillarMat));
  scene.add(single('uhas gate walls', mergeGeometries(walls), wallMat));
  // Sign across the top of the pillars
  const sign = canvasTextureSign('UNIVERSITY OF HEALTH AND ALLIED SCIENCES', 0x1d5fb4, 0xffffff);
  if (sign) {
    const board = new THREE.PlaneGeometry(9, 1.2).rotateY(-yaw + Math.PI).translate(gx - Math.sin(yaw) * 1.2, 5.0, gz - Math.cos(yaw) * 1.2);
    scene.add(single('uhas gate sign', board, new THREE.MeshBasicMaterial({ map: sign })));
  }
}

/**
 * Mirage: the Ho bypass junction on the real Poly Road. The road data is untouched; this draws a compact
 * roundabout over the existing centreline, painted arrows along the road, and an east-side stop, shelter and
 * shop/pub-like landmark. Only ground-standing posts and the landmark body are solid; the island is paint.
 */
function buildMirage(scene: THREE.Scene): void {
  const a = APPROACH;
  const { x: mx, z: mz } = MIRAGE;
  const shoulder = MIRAGE.roadWidth / 2 + a.shoulder;
  const [r0, r1] = MIRAGE.road;
  const mirageRoadX = (z: number) => r0[0] + ((z - r0[1]) / (r1[1] - r0[1])) * (r1[0] - r0[0]);
  const eastX = (z: number) => roadCentreX(z) + a.roadWidth / 2 + a.shoulder + 1;
  const mirageEastX = (z: number) => mirageRoadX(z) + shoulder + 1;

  const disc = (r: number, y: number): THREE.BufferGeometry => {
    const ring: number[] = [];
    const steps = 48;
    for (let i = 0; i < steps; i++) {
      const t = (i * Math.PI * 2) / steps;
      ring.push(mx + Math.cos(t) * r, mz + Math.sin(t) * r);
    }
    return flatRing(ring, y);
  };

  // Each paint layer sits a centimetre above the last so it covers the old centre dashes without flickering.
  const yTarmac = LAYER.lines + 0.01;
  const yBorder = yTarmac + 0.01;
  const yIsland = yBorder + 0.01;
  const yGiveWay = yIsland + 0.01;
  const yArrow = yGiveWay + 0.01;

  scene.add(single('mirage roundabout tarmac', disc(10.5, yTarmac), pavementMaterial('asphalt')));
  scene.add(single('mirage island border', disc(5, yBorder), lambert({ color: LINE_WHITE })));
  scene.add(single('mirage island', disc(4.2, yIsland), lambert({ color: 0x4f9a63 })));
  scene.add(flats('mirage markings', [
    { x: mx - 1.5, z: mz + 11.4, w: 0.35, d: 1.5, color: LINE_WHITE },
    { x: mx + 1.5, z: mz + 11.4, w: 0.35, d: 1.5, color: LINE_WHITE },
    { x: mx - 1.5, z: mz - 11.4, w: 0.35, d: 1.5, color: LINE_WHITE },
    { x: mx + 1.5, z: mz - 11.4, w: 0.35, d: 1.5, color: LINE_WHITE },
  ], LINE_WHITE, yGiveWay));

  // Painted direction chevrons along Poly Road and on the back-campus road to Mirage.
  const arrows: THREE.BufferGeometry[] = [];
  for (const z of [90, 210, 330, 450]) {
    const x = roadCentreX(z);
    arrows.push(roadStrip([[x - 1.15, z - 1.3], [x, z + 0.7]], 0.3, yArrow));
    arrows.push(roadStrip([[x + 1.15, z - 1.3], [x, z + 0.7]], 0.3, yArrow));
  }
  for (const z of [-800, -950, -1100]) {
    const x = mirageRoadX(z);
    arrows.push(roadStrip([[x - 1.15, z + 1.3], [x, z - 0.7]], 0.3, yArrow));
    arrows.push(roadStrip([[x + 1.15, z + 1.3], [x, z - 0.7]], 0.3, yArrow));
  }
  const jx = a.junction.x;
  const jz = a.junction.z;
  arrows.push(roadStrip([[jx - 4.5, jz + 1.2], [jx - 1.4, jz + 1.2]], 0.3, yArrow));
  arrows.push(roadStrip([[jx - 1.4, jz + 1.2], [jx + 0.4, jz - 1.4]], 0.3, yArrow));
  scene.add(single('mirage arrows', mergeGeometries(arrows), lambert({ color: LINE_WHITE })));

  // Direction boards on the east shoulder. Text is optional outside a browser; posts and boards are not.
  const boards: BoxSpec[] = [];
  const label = (text: string, z: number, w: number, h: number, bg: number, x = eastX(z)) => {
    const y = 2.35;
    boards.push({ x, z, w: 0.18, d: w, h, y });
    scene.add(boxes('mirage direction posts', [
      { x, z: z - w * 0.38, w: 0.16, d: 0.16, h: y, y: 0 },
      { x, z: z + w * 0.38, w: 0.16, d: 0.16, h: y, y: 0 },
    ], 0x6b6b6b, { solid: true }));
    const tex = canvasTextureSign(text, bg, 0xffffff);
    if (tex) {
      const plane = new THREE.PlaneGeometry(w, h).rotateY(-Math.PI / 2).translate(x - 0.11, y + h / 2, z);
      scene.add(single('mirage direction text', plane, new THREE.MeshBasicMaterial({ map: tex })));
    }
  };
  label('UHAS ↑', 90, 3.4, 0.9, 0x1d5fb4);
  label('HO LIVING ↑', 270, 3.2, 0.8, 0x2f7d4f);
  label('HTU / GATE ↓', 460, 3.2, 0.8, 0x8a5a2b);
  label('HTU / BACK GATE ↑', mz + 10, 3.4, 0.72, 0x8a5a2b, mirageEastX(mz + 10));
  label('MIRAGE · VORADEP', mz - 10, 3.4, 0.72, 0x1d5fb4, mirageEastX(mz - 10));
  scene.add(boxes('mirage direction boards', boards, 0xf4f0e8));

  // Stop board and shelter: beyond the shoulder, clear of the street pole planned at z≈504.
  const stopZ = mz - 15;
  const stopX = mx + shoulder + 6.5;
  scene.add(boxes('mirage stop board', [
    { x: stopX, z: stopZ, w: 0.2, d: 3.8, h: 1.2, y: 1.8, color: 0xd98b16 },
  ], 0xd98b16));
  scene.add(boxes('mirage stop board posts', [
    { x: stopX, z: stopZ - 1.4, w: 0.16, d: 0.16, h: 1.8, y: 0 },
    { x: stopX, z: stopZ + 1.4, w: 0.16, d: 0.16, h: 1.8, y: 0 },
  ], 0x6b6b6b, { solid: true }));
  const stopTex = canvasTextureSign('MIRAGE STOP', 0xd98b16, 0x1a1a1a);
  if (stopTex) {
    const plane = new THREE.PlaneGeometry(3.6, 1).rotateY(-Math.PI / 2).translate(stopX - 0.12, 2.4, stopZ);
    scene.add(single('mirage stop text', plane, new THREE.MeshBasicMaterial({ map: stopTex })));
  }

  const shelterZ = mz - 11;
  const shelterX = mx + shoulder + 9.5;
  // The photo pavers under the bench: a visual pad, still non-solid, so the earth shoulder stays walkable.
  scene.add(flats('mirage shelter paving', [{ x: shelterX, z: shelterZ, w: 5.2, d: 4.4 }], 0xffffff, LAYER.paving + 0.01, paversMaterial()));
  scene.add(boxes('mirage shelter', [
    { x: shelterX, z: shelterZ, w: 5.2, d: 4.4, h: 0.18, y: 2.6, color: 0x2f6d43 },
    { x: shelterX, z: shelterZ - 1.2, w: 4.6, d: 0.45, h: 0.12, y: 0.55, color: 0x9c8460 },
  ], 0xffffff, { material: containerMaterial() }));
  scene.add(boxes('mirage shelter posts', [
    { x: shelterX - 2.2, z: shelterZ - 1.8, w: 0.16, d: 0.16, h: 2.6, y: 0 },
    { x: shelterX + 2.2, z: shelterZ - 1.8, w: 0.16, d: 0.16, h: 2.6, y: 0 },
    { x: shelterX - 2.2, z: shelterZ + 1.8, w: 0.16, d: 0.16, h: 2.6, y: 0 },
    { x: shelterX + 2.2, z: shelterZ + 1.8, w: 0.16, d: 0.16, h: 2.6, y: 0 },
  ], 0x6b6b6b, { solid: true }));

  // A small shop/pub-like landmark, visual only: no doors, interiors, trade entries or NPCs.
  const pubX = mx + shoulder + 14;
  const pubZ = mz + 20;
  scene.add(boxes('mirage landmark', [
    { x: pubX, z: pubZ, w: 7.5, d: 9, h: 3.2, y: 0, color: 0xd7c5a7 },
  ], 0xffffff, { solid: true, material: plasterMaterial() }));
  scene.add(boxes('mirage landmark roof', [
    { x: pubX, z: pubZ, w: 7.9, d: 9.4, h: 0.22, y: 3.2, color: 0x8b5a2b },
  ], 0xffffff));
  scene.add(boxes('mirage landmark awning', [
    { x: pubX - 3.8, z: pubZ, w: 0.18, d: 6, h: 0.85, y: 2.35, color: 0x7a3e2e },
  ], 0xffffff, { material: containerMaterial() }));
  const pubTex = canvasTextureSign('MIRAGE', 0x7a3e2e, 0xffffff);
  if (pubTex) {
    const plane = new THREE.PlaneGeometry(5.8, 0.72).rotateY(-Math.PI / 2).translate(pubX - 3.92, 2.35, pubZ);
    scene.add(single('mirage landmark sign', plane, new THREE.MeshBasicMaterial({ map: pubTex })));
  }

  // Real props from props.glb, placed east of the shoulder. Seats keep their support and seat marker with the
  // builder (as everywhere else), while the prop meshes themselves stay visual.
  const chairAt = { x: shelterX - 1.4, z: shelterZ + 0.7 };
  const stoolAt = { x: shelterX + 1.5, z: shelterZ + 0.5 };
  const seatSupports = blockers('mirage prop seats', [
    { ...chairAt, w: 0.5, d: 0.5, h: 0.45, y: 0 },
    { ...stoolAt, w: 0.42, d: 0.42, h: PROP_MODELS.stool.size[1], y: 0 },
  ]);
  withSeats(seatSupports, [
    { ...chairAt, y: 0.45, yaw: Math.PI },
    { ...stoolAt, y: PROP_MODELS.stool.size[1], yaw: Math.PI },
  ]);
  scene.add(seatSupports);

  const props = new RealProps();
  props.add('chair', { ...chairAt, y: 0.05, rotY: Math.PI });
  props.add('stool', { ...stoolAt, y: 0.05 });
  props.add('crate', { x: stopX + 0.9, z: stopZ + 1.2, y: 0.04 });
  props.add('gallon', { x: shelterX - 1.8, z: shelterZ - 1.4, y: 0.04 });
  props.add('basket', { x: pubX - 3.1, z: pubZ - 4, y: 0.04 });
  props.addTo(scene, 'mirage props');
}

/** A canvas-texture sign board: text centred on a coloured plate. Returns null outside a browser. */
function canvasTextureSign(text: string, bg: number, fg: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = `#${bg.toString(16).padStart(6, '0')}`;
  ctx.fillRect(0, 0, 1024, 128);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = 56;
  do {
    ctx.font = `bold ${size}px "Segoe UI", Arial, sans-serif`;
    size -= 2;
  } while (ctx.measureText(text).width > 1000 && size > 18);
  ctx.fillStyle = `#${fg.toString(16).padStart(6, '0')}`;
  ctx.fillText(text, 512, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
