// The HTU main gate, guard houses, boundary wall and planted island — modelled on the reference photo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxes, canvasTexture, fitText, lambert, placed, seeded, single, type BoxSpec, type Placement } from './kit.ts';
import { GATE, GATEHOUSE, LANES, MEDIAN, OUTER_PILLAR_X, PED_OPENINGS, WALL } from './layout.ts';

const CREAM = 0xe7e1d2; // [photo] gate, guard houses
const WALL_WHITE = 0xefeae0; // [photo]
const LETTER_BLUE = '#1d5fb4'; // [photo]
const GATE_BLUE = '#2a6db8'; // [photo] gate leaves
const RAIL_BROWN = '#6e4430'; // [photo] railings on the wall

export function buildGate(scene: THREE.Scene): void {
  buildFrame(scene);
  buildLeaves(scene);
  buildGatehouses(scene);
  buildWall(scene);
  buildMedian(scene);
}

/** Pillars, beam, rounded corners, the two arches, the name sign and the lamps. */
function buildFrame(scene: THREE.Scene): void {
  const g = GATE;
  const top = g.clearHeight + g.beamHeight;

  // The pillars are the only part of the frame that reaches the ground, so the only solid part.
  const pillars: BoxSpec[] = [-OUTER_PILLAR_X, 0, OUTER_PILLAR_X].map((x) => ({ x, z: 0, w: g.pillar, d: g.pillar, h: g.clearHeight }));
  scene.add(boxes('gate pillars', pillars, CREAM, { solid: true }));

  // Beam + rounded corners under it + two shallow arches on top: one mesh, overhead, not solid.
  const parts: THREE.BufferGeometry[] = [
    new THREE.BoxGeometry(g.beamLength, g.beamHeight, g.beamDepth).translate(0, g.clearHeight + g.beamHeight / 2, 0).toNonIndexed(),
  ];
  for (const [west, east] of LANES) {
    parts.push(extrude(fillet(west, g.clearHeight, g.haunch, 1), g.beamDepth));
    parts.push(extrude(fillet(east, g.clearHeight, g.haunch, -1), g.beamDepth));
  }
  for (const cx of [-OUTER_PILLAR_X / 2, OUTER_PILLAR_X / 2]) {
    parts.push(extrude(arch(cx, top, OUTER_PILLAR_X, g.archRise, g.archBand), 0.3));
  }
  scene.add(single('gate beam and arches', mergeGeometries(parts), lambert({ color: CREAM })));

  // "HO TECHNICAL UNIVERSITY" on both faces of the beam, drawn with the browser's own fonts.
  const sign = canvasTexture(2048, 128, (ctx) => {
    ctx.fillStyle = '#e9e3d4';
    ctx.fillRect(0, 0, 2048, 128);
    fitText(ctx, 'HO TECHNICAL UNIVERSITY', 1024, 68, 1880, 100, LETTER_BLUE, 16);
  });
  if (sign) {
    const w = g.beamLength - 1.6;
    const h = g.beamHeight * 0.85;
    const y = g.clearHeight + g.beamHeight / 2;
    const front = new THREE.PlaneGeometry(w, h).translate(0, y, g.beamDepth / 2 + 0.01);
    const back = new THREE.PlaneGeometry(w, h).rotateY(Math.PI).translate(0, y, -g.beamDepth / 2 - 0.01);
    scene.add(single('gate sign', mergeGeometries([front, back]), lambert({ map: sign })));
  }

  // Floodlights on both ends of the beam.
  const lamp = mergeGeometries([
    new THREE.BoxGeometry(0.08, 0.5, 0.08).translate(0, 0.25, 0),
    new THREE.BoxGeometry(0.45, 0.22, 0.32).translate(0, 0.55, 0.05),
  ]);
  const ends: Placement[] = [-1, 1].map((s) => ({ x: s * (g.beamLength / 2 - 0.5), y: top, z: 0.1 }));
  scene.add(placed('gate lamps', lamp, ends, 0x3a3a3a));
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

/** Flat-roofed guard houses with louvred windows, one each side of the gate. */
function buildGatehouses(scene: THREE.Scene): void {
  const h = GATEHOUSE;
  const bodies: BoxSpec[] = [];
  const roofs: BoxSpec[] = [];
  const louvres: BoxSpec[] = [];
  const doors: BoxSpec[] = [];
  for (const side of [-1, 1]) {
    const cx = side * (h.innerX + h.width / 2);
    const cz = h.front - h.depth / 2;
    const towardGate = -side;
    const faceZ = h.front + 0.02;
    bodies.push({ x: cx, z: cz, w: h.width, d: h.depth, h: h.height });
    roofs.push({ x: cx, z: cz, w: h.width + 2 * h.roofOverhang, d: h.depth + 2 * h.roofOverhang, h: 0.45, y: h.height });
    for (const off of [0.1, -1.3]) louvres.push({ x: cx + towardGate * off, z: faceZ, w: 1.0, d: 0.04, h: 1.1, y: 1.1 });
    doors.push({ x: cx + towardGate * 1.6, z: faceZ, w: 0.9, d: 0.04, h: 2.1 });
  }
  scene.add(boxes('guard houses', bodies, CREAM, { solid: true }));
  scene.add(boxes('guard house roofs', roofs, 0xd9d3c3));
  scene.add(boxes('guard house louvres', louvres, 0x5b4636));
  scene.add(boxes('guard house doors', doors, 0xd9a441));
}

/** White wall with piers and brown railings, from each guard house outwards; short piers at the pedestrian gates. */
function buildWall(scene: THREE.Scene): void {
  const w = WALL;
  const from = GATEHOUSE.innerX + GATEHOUSE.width; // outer side of each guard house
  const len = w.reach - from;
  const n = Math.round(len / w.pierEvery);
  const step = len / n;
  const bases: BoxSpec[] = [];
  const piers: BoxSpec[] = [];
  const panels: BoxSpec[] = [];
  for (const side of [-1, 1]) {
    bases.push({ x: side * (from + len / 2), z: 0, w: len, d: w.thickness, h: w.base });
    for (let k = 0; k <= n; k++) {
      piers.push({ x: side * (from + k * step), z: 0, w: 0.4, d: 0.4, h: w.base + w.rail + 0.15 });
      if (k < n) panels.push({ x: side * (from + (k + 0.5) * step), z: 0, w: step - 0.4, d: 0.04, h: w.rail, y: w.base });
    }
  }
  for (const [west, east] of PED_OPENINGS) {
    const p = GATE.pedPier;
    for (const [a, b] of [[west - p, west], [east, east + p]]) piers.push({ x: (a + b) / 2, z: 0, w: b - a, d: 0.4, h: 2.4 });
  }
  scene.add(boxes('wall base', bases, WALL_WHITE, { solid: true }));
  scene.add(boxes('wall piers', piers, WALL_WHITE, { solid: true }));

  const rail = canvasTexture(128, 64, (ctx) => {
    ctx.fillStyle = RAIL_BROWN;
    ctx.fillRect(0, 58, 128, 6);
    for (let x = 3; x < 128; x += 12) {
      const top = 64 - (34 + 26 * Math.sin((Math.PI * (x + 2)) / 128)); // pickets rise to an arch in the middle
      ctx.fillRect(x, top, 5, 64 - top);
    }
  });
  const railMaterial = rail ? lambert({ map: rail, alphaTest: 0.5, side: THREE.DoubleSide }) : lambert({ color: RAIL_BROWN });
  scene.add(boxes('wall railings', panels, 0xffffff, { material: railMaterial }));
}

/** Raised planted island in front of the centre pillar. The kerb is solid; the shrubs are decoration. */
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
  scene.add(placed('island shrubs', new THREE.IcosahedronGeometry(1, 0), shrubs, greens[0]));
}

// ---- shapes ----

function extrude(shape: THREE.Shape, depth: number): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -depth / 2);
}

/** The rounded fill in the top corner of a lane, where the beam meets a pillar face. dir = +1 if the lane is east of the face. */
function fillet(faceX: number, y: number, r: number, dir: 1 | -1): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(faceX, y);
  s.lineTo(faceX + dir * r, y);
  if (dir === 1) s.absarc(faceX + r, y - r, r, Math.PI / 2, Math.PI, false);
  else s.absarc(faceX - r, y - r, r, Math.PI / 2, 0, true);
  s.lineTo(faceX, y);
  return s;
}

/** A shallow arch band standing on the beam: spans `chord`, rises `rise` above baseY. */
function arch(cx: number, baseY: number, chord: number, rise: number, band: number): THREE.Shape {
  const r = (chord * chord) / 4 / (2 * rise) + rise / 2; // circle through both feet and the top
  const cy = baseY + rise - r;
  const half = Math.asin(chord / 2 / r);
  const s = new THREE.Shape();
  s.absarc(cx, cy, r, Math.PI / 2 - half, Math.PI / 2 + half, false); // outer edge
  s.absarc(cx, cy, r - band, Math.PI / 2 + half, Math.PI / 2 - half, true); // inner edge, back again
  return s;
}
