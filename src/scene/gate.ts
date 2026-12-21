// The HTU main gate, guard houses, boundary wall and planted island — modelled on the gate and aerial photos.
//
// [photo] The gate is a roofed portal: a front and a back row of three pillars, a deep beam on each row
// carrying a flat roof, and on the roof two white barrel vaults, one over each lane, running front to back.
// From the road each vault end reads as an arch with a brown face inside a cream rim. Rounded haunches
// where the beams meet the pillars, curved brackets under the overhanging beam ends, floodlights on top,
// "HO TECHNICAL UNIVERSITY" in blue on the beam. The blue gates hang on the back row and fold inwards.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blockers, boxes, canvasTexture, fitText, lambert, placed, railingWalls, seeded, single, withSeats, type BoxSpec, type Placement, type Seat } from './kit.ts';
import { GATE, GATEHOUSE, LANES, MEDIAN, OUTER_PILLAR_X, PED_OPENINGS, WALL, WEST } from './layout.ts';
import { leafyShrubs } from './nature.ts';
import { RealProps } from './realProps.ts';

const CREAM = 0xe7e1d2; // [photo] gate, guard houses
const VAULT_BROWN = 0x7a5045; // [photo] the faces inside the arches
const LETTER_BLUE = '#1d5fb4'; // [photo]
const GATE_BLUE = '#2a6db8'; // [photo] gate leaves
const WALL_WHITE = 0xefeae0; // [photo]

/**
 * The east gatehouse reaches further into the courtyard than its twin so it holds a usable room. Its road-side half
 * stays solid: the campus boundary runs through the house, and only the four gate openings may be passed through.
 */
const ROOM_BACK = GATEHOUSE.front - GATEHOUSE.depth - 1.8; // -3.0

/**
 * The east gatehouse is the staffed guard room: a real doorway in its courtyard (back) wall, a desk and a chair.
 * Exported so the tests and the routine owner can find the chair by position without inventing a new seat type.
 */
export const GUARD_ROOM = {
  cx: GATEHOUSE.innerX + GATEHOUSE.width / 2,
  cz: ROOM_BACK / 2,
  back: ROOM_BACK,
  /** Middle of the 1 m doorway in the back wall, towards the pedestrian gate. */
  doorX: GATEHOUSE.innerX + 1.5,
  seat: { x: GATEHOUSE.innerX + 3.1, z: ROOM_BACK + 1.8, y: 0.46, yaw: 0 } as Seat,
};

export function buildGate(scene: THREE.Scene): void {
  buildFrame(scene);
  buildLeaves(scene);
  buildGatehouses(scene);
  buildWall(scene);
  buildMedian(scene);
}

/** Pillars, beams, roof, vaults, haunches, brackets, the name sign and the lamps. */
function buildFrame(scene: THREE.Scene): void {
  const g = GATE;
  const top = g.clearHeight + g.beamHeight;
  const rows = [0, g.canopy]; // back row on the wall line, front row towards the road
  const pillarX = [-OUTER_PILLAR_X, 0, OUTER_PILLAR_X];

  // The pillars are the only part of the frame that reaches the ground, so the only solid part.
  const pillars: BoxSpec[] = rows.flatMap((z) => pillarX.map((x) => ({ x, z, w: g.pillar, d: g.pillar, h: g.clearHeight })));
  scene.add(boxes('gate pillars', pillars, CREAM, { solid: true }));

  // Everything overhead in cream is one mesh: roof slab, beams, side beams, haunches, brackets, vault shells.
  const deep = g.canopy + g.beamDepth; // front face of the front beam to back face of the back beam
  const midZ = g.canopy / 2;
  const beamY = g.clearHeight + g.beamHeight / 2;
  const parts: THREE.BufferGeometry[] = [cube(g.beamLength, 0.35, deep, 0, top - 0.175, midZ)];
  for (const z of rows) parts.push(cube(g.beamLength, g.beamHeight, g.beamDepth, 0, beamY, z));
  for (const x of pillarX) parts.push(cube(g.pillar, g.beamHeight, g.canopy, x, beamY, midZ)); // pillar to pillar, front to back

  const face = OUTER_PILLAR_X + g.pillar / 2; // outer face of the outer pillars
  const reach = g.beamLength / 2 - face - 0.1;
  for (const z of rows) {
    for (const [west, east] of LANES) {
      parts.push(extrude(fillet(west, g.clearHeight, g.haunch, g.haunch, 1), g.beamDepth, z));
      parts.push(extrude(fillet(east, g.clearHeight, g.haunch, g.haunch, -1), g.beamDepth, z));
    }
    parts.push(extrude(fillet(face, g.clearHeight, reach, g.bracketDrop, 1), g.beamDepth, z));
    parts.push(extrude(fillet(-face, g.clearHeight, reach, g.bracketDrop, -1), g.beamDepth, z));
  }
  const vaults = [-OUTER_PILLAR_X / 2, OUTER_PILLAR_X / 2];
  for (const cx of vaults) parts.push(extrude(arch(cx, top, g.archChord, g.archRise, g.archBand), deep, midZ));
  scene.add(single('gate frame and vaults', mergeGeometries(parts), lambert({ color: CREAM })));

  // The brown faces closing both ends of each vault, set just inside the cream rim.
  const ends: THREE.BufferGeometry[] = [];
  for (const cx of vaults) {
    const shape = archFace(cx, top, g.archChord, g.archRise, g.archBand);
    ends.push(new THREE.ShapeGeometry(shape, 12).translate(0, 0, g.canopy + g.beamDepth / 2 - 0.06));
    ends.push(new THREE.ShapeGeometry(shape, 12).rotateY(Math.PI).translate(0, 0, -g.beamDepth / 2 + 0.06)); // mirrors x, so the pair swaps
  }
  scene.add(single('gate vault ends', mergeGeometries(ends), lambert({ color: VAULT_BROWN })));

  // "HO TECHNICAL UNIVERSITY" on the road face of the front beam and the campus face of the back beam.
  const sign = canvasTexture(2048, 128, (ctx) => {
    ctx.fillStyle = '#e9e3d4';
    ctx.fillRect(0, 0, 2048, 128);
    fitText(ctx, 'HO TECHNICAL UNIVERSITY', 1024, 68, 1880, 100, LETTER_BLUE, 16);
  });
  if (sign) {
    const w = g.beamLength - 1.6;
    const h = g.beamHeight * 0.85;
    const front = new THREE.PlaneGeometry(w, h).translate(0, beamY, g.canopy + g.beamDepth / 2 + 0.01);
    const back = new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(0, beamY, -g.beamDepth / 2 - 0.01);
    scene.add(single('gate sign', mergeGeometries([front, back]), lambert({ map: sign })));
  }

  // Floodlights on both ends of the front beam.
  const lamp = mergeGeometries([
    new THREE.BoxGeometry(0.08, 0.5, 0.08).translate(0, 0.25, 0),
    new THREE.BoxGeometry(0.45, 0.22, 0.32).translate(0, 0.55, 0.05),
  ]);
  const lampSpots: Placement[] = [-1, 1].map((s) => ({ x: s * (g.beamLength / 2 - 0.5), y: top, z: g.canopy + 0.1 }));
  scene.add(placed('gate lamps', lamp, lampSpots, 0x3a3a3a));
}

/** Blue barred gates, folded open into the campus: two per lane, one per pedestrian gate. */
function buildLeaves(scene: THREE.Scene): void {
  const g = GATE;
  const thick = 0.05;
  const specs: BoxSpec[] = [];

  const len = g.lane / 2 - 0.05;
  const z = -(g.pillar / 2 + len / 2);
  for (const [west, east] of LANES) {
    specs.push({ x: west + 0.05, z, w: thick, d: len, h: g.leafHeight, y: 0.05 });
    specs.push({ x: east - 0.05, z, w: thick, d: len, h: g.leafHeight, y: 0.05 });
  }
  const pedLen = g.pedWidth - 0.05;
  for (const [west, east] of PED_OPENINGS) {
    const hinge = west < 0 ? west + 0.05 : east - 0.05; // hinged on the guard-house side
    specs.push({ x: hinge, z: -(0.25 + pedLen / 2), w: thick, d: pedLen, h: g.leafHeight, y: 0.05 });
  }

  const bars = canvasTexture(64, 128, (ctx) => {
    ctx.fillStyle = GATE_BLUE;
    ctx.fillRect(0, 0, 64, 8);
    ctx.fillRect(0, 58, 64, 6);
    ctx.fillRect(0, 120, 64, 8);
    for (let x = 2; x < 64; x += 11) ctx.fillRect(x, 0, 4, 128);
  });
  if (bars) {
    bars.wrapS = THREE.RepeatWrapping;
    bars.repeat.set(4, 1);
  }
  const material = bars ? lambert({ map: bars, alphaTest: 0.5, side: THREE.DoubleSide }) : lambert({ color: GATE_BLUE });
  scene.add(boxes('gate leaves', specs, 0xffffff, { solid: true, material }));
}

/** Flat-roofed guard houses with louvred windows, one each side of the gate. The east one has a walkable room. */
function buildGatehouses(scene: THREE.Scene): void {
  const h = GATEHOUSE;
  const bodies: BoxSpec[] = [];
  const lintels: BoxSpec[] = [];
  const roofs: BoxSpec[] = [];
  const louvres: BoxSpec[] = [];
  const doors: BoxSpec[] = [];
  for (const side of [-1, 1]) {
    const cx = side * (h.innerX + h.width / 2);
    const cz = h.front - h.depth / 2;
    const towardGate = -side;
    const faceZ = h.front + 0.02;
    if (side === 1) {
      // The road-side half is still one solid block (the boundary wall runs through it). Behind it, wall strips
      // make a room entered from the courtyard by a 1 m doorway in the back wall. No new way through the wall.
      const t = 0.22;
      const back = ROOM_BACK;
      const west = h.innerX;
      const east = h.innerX + h.width;
      const left = GUARD_ROOM.doorX - 0.5;
      const right = GUARD_ROOM.doorX + 0.5;
      bodies.push(
        { x: cx, z: h.front / 2, w: h.width, d: h.front, h: h.height },
        { x: west + t / 2, z: (back + h.front) / 2, w: t, d: h.front - back, h: h.height },
        { x: east - t / 2, z: (back + h.front) / 2, w: t, d: h.front - back, h: h.height },
        { x: (west + left) / 2, z: back + t / 2, w: left - west, d: t, h: h.height },
        { x: (right + east) / 2, z: back + t / 2, w: east - right, d: t, h: h.height },
      );
      // Drawn, not solid: ground collision has no "bottom", so a solid lintel would close the doorway.
      lintels.push({ x: GUARD_ROOM.doorX, z: back + t / 2, w: 1, d: t, h: 0.6, y: h.height - 0.6 });
      roofs.push({ x: cx, z: (back + h.front) / 2, w: h.width + 2 * h.roofOverhang, d: h.front - back + 2 * h.roofOverhang, h: 0.45, y: h.height });
    } else {
      bodies.push({ x: cx, z: cz, w: h.width, d: h.depth, h: h.height });
      roofs.push({ x: cx, z: cz, w: h.width + 2 * h.roofOverhang, d: h.depth + 2 * h.roofOverhang, h: 0.45, y: h.height });
    }
    for (const off of [0.1, -1.3]) louvres.push({ x: cx + towardGate * off, z: faceZ, w: 1.0, d: 0.04, h: 1.1, y: 1.1 });
    doors.push({ x: cx + towardGate * 1.6, z: faceZ, w: 0.9, d: 0.04, h: 2.1 });
  }
  scene.add(boxes('guard houses', bodies, CREAM, { solid: true }));
  scene.add(boxes('guard house lintels', lintels, CREAM));
  scene.add(boxes('guard house roofs', roofs, 0xd9d3c3));
  scene.add(boxes('guard house louvres', louvres, 0x5b4636));
  scene.add(boxes('guard house doors', doors, 0xd9a441));

  // A desk and one chair: the chair's seat is the guard-room post. Its position is the marker (no new seat type).
  // Real models (realProps.ts) standing in invisible solid boxes.
  const { x, z, yaw } = GUARD_ROOM.seat;
  const desk = blockers('guard room desk', [{ x, z: z - 0.95, w: 1.6, d: 0.6, h: 0.75 }]);
  const chair = blockers('guard room chair', [{ x, z, w: 0.5, d: 0.5, h: 0.45 }]);
  scene.add(desk, withSeats(chair, [GUARD_ROOM.seat]));
  const real = new RealProps();
  real.fill('table', { x, z: z - 0.95, rotY: yaw, w: 1.6, h: 0.75, d: 0.6 });
  real.add('chair', { x, z, rotY: yaw, tint: 0x4f6f9c });
  real.addTo(scene, 'guard room', 60);

  // The room's outline, for world.indoors(): the camera and the seated-body path treat it as inside.
  const t = 0.22;
  const room = new THREE.Object3D();
  room.name = 'guard room outline';
  const [x0, z0, x1, z1] = [h.innerX + t, ROOM_BACK + t, h.innerX + h.width - t, -0.02];
  room.userData.indoors = [{
    ring: [x0, z0, x1, z0, x1, z1, x0, z1],
    floor: 0,
    ceiling: h.height - 0.1,
  }];
  scene.add(room);
}

/**
 * White boundary wall with piers and brown railings, from each guard house outwards: east along the front, west out
 * along Poly Road and round the campus's land there (WEST.fence); tall piers at the pedestrian gates.
 */
function buildWall(scene: THREE.Scene): void {
  const from = GATEHOUSE.innerX + GATEHOUSE.width; // outer side of each guard house
  const fence = WEST.fence;
  railingWalls(scene, 'wall', [
    { from: [from, 0], to: [WALL.reach.east, 0] },
    ...fence.slice(1).map(([x, z], k) => ({ from: fence[k], to: [x, z] as [number, number] })),
  ], WALL);

  const piers: BoxSpec[] = [];
  for (const [west, east] of PED_OPENINGS) {
    const p = GATE.pedPier;
    for (const [a, b] of [[west - p, west], [east, east + p]]) piers.push({ x: (a + b) / 2, z: 0, w: b - a, d: 0.4, h: 2.4 });
  }
  scene.add(boxes('pedestrian gate piers', piers, WALL_WHITE, { solid: true }));
}

/** Raised planted island on the approach to the gate. The kerb is solid; the shrubs are decoration. */
function buildMedian(scene: THREE.Scene): void {
  const m = MEDIAN;
  const len = m.endZ - m.startZ;
  const cz = (m.startZ + m.endZ) / 2;
  scene.add(boxes('island kerb', [{ x: 0, z: cz, w: m.width, d: len, h: 0.3 }], 0xd8d4c8, { solid: true }));
  scene.add(boxes('island soil', [{ x: 0, z: cz, w: m.width - 0.2, d: len - 0.2, h: 0.02, y: 0.3 }], 0x5a3a22));

  const rand = seeded(7);
  const greens = [0x3c7a2a, 0x4f8a2c, 0x7f9a2a, 0x2f6b2a];
  const shrubs: Placement[] = [];
  for (let z = m.startZ + 0.6; z < m.endZ - 0.4; z += 0.85) {
    shrubs.push({ x: (rand() - 0.5) * 0.5, y: 0.6 + rand() * 0.2, z, scale: 0.45 + rand() * 0.3, rotY: rand() * 6, color: greens[Math.floor(rand() * greens.length)] });
  }
  scene.add(leafyShrubs('island shrubs', shrubs, greens[0]));
}

// ---- shapes ----

/** A box as a non-indexed geometry (so it merges with the extruded shapes), centred at (x, y, z). */
function cube(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed();
}

/** A shape in the x/y plane, extruded `depth` along z and centred on z = `atZ`. */
function extrude(shape: THREE.Shape, depth: number, atZ = 0): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, atZ - depth / 2);
}

/**
 * The curved fill in a top corner, where a beam (underside at y) meets an upright face at faceX: it reaches
 * rx along the beam and ry down the face. dir = +1 if the open side is east of the face.
 * Round for the haunches over the lanes, long and shallow for the brackets under the beam ends.
 */
function fillet(faceX: number, y: number, rx: number, ry: number, dir: 1 | -1): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(faceX, y);
  s.lineTo(faceX + dir * rx, y);
  if (dir === 1) s.absellipse(faceX + rx, y - ry, rx, ry, Math.PI / 2, Math.PI, false);
  else s.absellipse(faceX - rx, y - ry, rx, ry, Math.PI / 2, 0, true);
  s.lineTo(faceX, y);
  return s;
}

/** Radius and centre height of the circle through both feet of a vault and its crown. */
function vaultCircle(baseY: number, chord: number, rise: number): { r: number; cy: number; half: number } {
  const r = (chord * chord) / 4 / (2 * rise) + rise / 2;
  return { r, cy: baseY + rise - r, half: Math.asin(chord / 2 / r) };
}

/** The cross-section of a vault shell: a curved band standing on baseY, spanning `chord`, rising `rise`. */
function arch(cx: number, baseY: number, chord: number, rise: number, band: number): THREE.Shape {
  const { r, cy, half } = vaultCircle(baseY, chord, rise);
  const s = new THREE.Shape();
  s.absarc(cx, cy, r, Math.PI / 2 - half, Math.PI / 2 + half, false); // outer edge
  s.absarc(cx, cy, r - band, Math.PI / 2 + half, Math.PI / 2 - half, true); // inner edge, back again
  return s;
}

/**
 * The face that closes a vault end: the part of the circle under the shell's inner edge that is above the
 * roof. (The inner edge dips below the roof near the feet, so it is cut where it meets the roof.)
 */
function archFace(cx: number, baseY: number, chord: number, rise: number, band: number): THREE.Shape {
  const { r, cy } = vaultCircle(baseY, chord, rise);
  const ri = r - band;
  const a = Math.acos((baseY - cy) / ri); // angle from upright where the inner edge meets the roof
  const s = new THREE.Shape();
  s.moveTo(cx + ri * Math.sin(a), baseY);
  s.absarc(cx, cy, ri, Math.PI / 2 - a, Math.PI / 2 + a, false);
  s.lineTo(cx + ri * Math.sin(a), baseY);
  return s;
}
