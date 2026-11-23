// Inside the G. M. Afeti Auditorium: where HTU holds its congregations (the 25th, in 2024, graduated 1,632) and its
// big lectures. A glass door between the two stair towers opens into a lobby along the boulevard face; through it,
// the hall: rows of upholstered seats facing a raised stage with a high table, a lectern and the national flag, a
// maroon curtain with the university's name across it, a balcony over the back rows, and lights in the ceiling.
// [web] the congregations (htu.edu.gh); [photo] the outside (buildings.ts); [guess] everything inside: there are no
// photos of the inside to go by, so it's laid out the way Ghanaian university auditoriums usually are.
//
// buildings.ts keeps the outside (roof, glass bands, towers, name); this builds the shell's walls with their door,
// and the inside. The hall is walked into like the OSM buildings (interiors.ts): solid walls with a gap, a floor the
// ground reads (ground.ts), userData.indoors for the camera; the stage is a raised floor (userData.floor) with steps.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blockers, boxes, canvasTexture, fitText, lambert, roundFootprint, single, withSeats, type BoxSpec, type Seat } from './kit.ts';
import { WEST } from './layout.ts';

const A = WEST.auditorium;
const T = 0.3; // outside wall

/** [guess] unless marked. World coordinates: the hall is the auditorium's whole outline (layout.ts WEST.auditorium). */
export const HALL = {
  /** The glass double door in the boulevard face, between the stair towers (z0..z1), and how high it is. */
  door: { z0: -24.2, z1: -21.8, height: 3.0 },
  /** The lobby inside it runs between the towers (whose inner halves are stair rooms), behind a wall at `wall`. */
  lobby: { wall: -26.6, z0: -32.6, z1: -13.4, doorway: { z0: -24.6, z1: -21.4, height: 3.2 } },
  /** The hall proper: from the west wall to the lobby wall, end to end. */
  hall: { minX: A.minX + T, maxX: -26.6, minZ: A.minZ + T, maxZ: A.maxZ - T },
  ceiling: 13,
  /** The floor's top (a little over the paving round it). */
  floor: 0.055,
  /** The stage: from the north wall to `front`, `top` up. */
  stage: { front: -43, top: 0.9 },
  /** Two flights up to it from the hall, at the front corners: risers of `rise` m, `depth` m deep. */
  steps: { xs: [-40.5, -27.8], width: 1.6, rise: 0.3, depth: 0.5 },
  /** The seats: three blocks (5, 8, 5 across) of `seat` m each, rows `pitch` m apart, aisles between. */
  seat: 0.55,
  blocks: [5, 8, 5],
  pitch: 1.45,
  aisle: { side: 1.2, inner: 1.4 },
  /** The rows: the front one, and the first behind the cross aisle at the door. */
  rows: { front: -40, back: -20.6 },
  /** The balcony over the back rows: its front edge and the underside of its floor. */
  balcony: { front: -16, y: 4.5 },
};

/** Where a seat's back and frame stand, from under the sitter's hips (m): the row's solid strip. */
const STRIP = { front: -0.25, back: 0.32 };
const SEAT_TOP = 0.47;

/** The x of every seat in a row, across the three blocks. */
function seatXs(): { xs: number[]; blocks: { x0: number; x1: number }[] } {
  const h = HALL.hall;
  const xs: number[] = [];
  const blocks: { x0: number; x1: number }[] = [];
  let x = h.minX + HALL.aisle.side;
  HALL.blocks.forEach((n, i) => {
    if (i) x += HALL.aisle.inner;
    blocks.push({ x0: x, x1: x + n * HALL.seat });
    for (let k = 0; k < n; k++) xs.push(x + (k + 0.5) * HALL.seat);
    x += n * HALL.seat;
  });
  return { xs, blocks };
}

/** The z of every row: in front of the cross aisle at the door, and behind it to the back wall. */
function rowZs(): number[] {
  const zs: number[] = [];
  const crossFrom = HALL.lobby.doorway.z0;
  for (let z = HALL.rows.front; z + STRIP.back < crossFrom; z += HALL.pitch) zs.push(z);
  for (let z = HALL.rows.back; z + STRIP.back < HALL.hall.maxZ; z += HALL.pitch) zs.push(z);
  return zs;
}

/** Every seat in the hall: facing the stage (-z), so yaw 0. */
export function hallSeats(): Seat[] {
  const { xs } = seatXs();
  return rowZs().flatMap((z) => xs.map((x) => ({ x, y: HALL.floor + SEAT_TOP, z, yaw: 0 })));
}

// --- colours [guess] -----------------------------------------------------------------------------------------------
const CREAM = 0xefe4c8;
const WOOD = 0x8a5a33;
const DARK_WOOD = 0x4a3221;
const PANEL = 0x6b4a2f;
const UPHOLSTERY = 0x1f4fa0; // blue, like the name on the outside
const FRAME = 0x2b2f36;
const MAROON = 0x7a1f2b;
const CLOTH = 0xf4f4f0;
const CONCRETE = 0xbdb8ae;
const ALUMINIUM = 0xb8bcc2;

/** One theatre seat facing -z, its hips over (0, 0): cushion, back and a standard each side. Vertex colours. */
function seatGeometry(): THREE.BufferGeometry {
  const part = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) => {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
    const c = new THREE.Color(color);
    const n = g.getAttribute('position').count;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  const w = HALL.seat - 0.06;
  return mergeGeometries([
    part(w, 0.09, 0.46, 0, SEAT_TOP - 0.09, -0.01, UPHOLSTERY), // cushion
    part(w, 0.56, 0.07, 0, SEAT_TOP + 0.02, 0.25, UPHOLSTERY), // back
    part(w, 0.1, 0.04, 0, 0.45, 0.25, FRAME), // the shell under the back
    part(0.04, 0.66, 0.5, HALL.seat / 2 - 0.02, 0, 0.04, FRAME), // standard and armrest
    part(0.06, 0.04, 0.42, HALL.seat / 2 - 0.02, 0.66, 0.0, DARK_WOOD), // armrest top
  ])!;
}

/** A maroon stage curtain in folds, with the university's name on a blue band across it. */
function curtainTexture(): THREE.Texture | null {
  return canvasTexture(1024, 512, (ctx) => {
    for (let x = 0; x < 1024; x += 2) {
      const f = 0.72 + 0.28 * Math.cos((x / 1024) * Math.PI * 2 * 24);
      ctx.fillStyle = `rgb(${Math.round(122 * f)}, ${Math.round(31 * f)}, ${Math.round(43 * f)})`;
      ctx.fillRect(x, 0, 2, 512);
    }
    ctx.fillStyle = '#1d5fb4';
    ctx.fillRect(140, 150, 744, 70);
    fitText(ctx, 'HO TECHNICAL UNIVERSITY', 512, 186, 700, 52, '#ffffff', 4);
  });
}

/** Ghana's flag: red, gold and green, a black star in the gold. */
function flagTexture(): THREE.Texture | null {
  return canvasTexture(192, 128, (ctx) => {
    ['#ce1126', '#fcd116', '#006b3f'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, (i * 128) / 3, 192, 128 / 3 + 1);
    });
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const r = k % 2 ? 8 : 20;
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      ctx.lineTo(96 + r * Math.cos(a), 64 + r * Math.sin(a));
    }
    ctx.fill();
  });
}

/** Ceramic floor tiles, 60 cm. */
function tileTexture(): THREE.Texture | null {
  const t = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#d3cbbd';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(${90 + Math.random() * 60}, ${80 + Math.random() * 50}, 70, 0.08)`;
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
    }
    ctx.strokeStyle = 'rgba(120, 110, 96, 0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, 256, 256);
  });
  if (t) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
  }
  return t;
}

/** A flat rectangle facing up at y, its texture repeating every `tile` m. */
function floorPlane(x0: number, x1: number, z0: number, z1: number, y: number, tile: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (x1 - x0)) / tile, (uv.getY(i) * (z1 - z0)) / tile);
  return g;
}

const box = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, color?: number): BoxSpec => ({
  x: (x0 + x1) / 2,
  z: (z0 + z1) / 2,
  w: x1 - x0,
  d: z1 - z0,
  y: y0,
  h: y1 - y0,
  color,
});

/**
 * The auditorium's walls (into `parts.walls`, solid, drawn with the other campus buildings) and the ground-floor glass
 * of the boulevard face either side of the door (into `parts.glass`); and everything inside, added to the scene.
 */
export function buildAuditorium(scene: THREE.Scene, parts: { walls: BoxSpec[]; glass: BoxSpec[] }, height: number): void {
  const h = HALL.hall;
  const { door, lobby, stage, steps } = HALL;
  const ceiling = HALL.ceiling;

  // --- the shell: four walls, the boulevard one with its door; the lobby's wall and its two ends, to the ceiling ---
  const W = parts.walls;
  W.push(box(A.minX, A.maxX, A.minZ, A.minZ + T, 0, height, CREAM)); // north, behind the stage
  W.push(box(A.minX, A.maxX, A.maxZ - T, A.maxZ, 0, height, CREAM)); // south
  W.push(box(A.minX, A.minX + T, A.minZ + T, A.maxZ - T, 0, height, CREAM)); // west, against the F. O. Kwami Block
  W.push(box(A.maxX - T, A.maxX, A.minZ + T, door.z0, 0, height, CREAM)); // east, either side of the door
  W.push(box(A.maxX - T, A.maxX, door.z1, A.maxZ - T, 0, height, CREAM));
  const lw = 0.25;
  W.push(box(lobby.wall, lobby.wall + lw, A.minZ + T, lobby.doorway.z0, 0, ceiling, CREAM));
  W.push(box(lobby.wall, lobby.wall + lw, lobby.doorway.z1, A.maxZ - T, 0, ceiling, CREAM));
  W.push(box(lobby.wall + lw, A.maxX - T, lobby.z0 - lw, lobby.z0, 0, ceiling, CREAM)); // the lobby's ends: the
  W.push(box(lobby.wall + lw, A.maxX - T, lobby.z1, lobby.z1 + lw, 0, ceiling, CREAM)); // stair rooms beyond
  // Ground-floor glass on the boulevard face, either side of the door (buildings.ts draws the floors above).
  const g0 = 1.1;
  const gh = 2.0;
  parts.glass.push(box(A.maxX, A.maxX + 0.28, A.minZ + 1, door.z0 - 1.2, g0, g0 + gh));
  parts.glass.push(box(A.maxX, A.maxX + 0.28, door.z1 + 1.2, A.maxZ - 1, g0, g0 + gh));

  // Over the doorways: overhead, so not solid.
  const over: BoxSpec[] = [
    box(A.maxX - T, A.maxX, door.z0, door.z1, door.height, height, CREAM),
    box(lobby.wall, lobby.wall + lw, lobby.doorway.z0, lobby.doorway.z1, lobby.doorway.height, ceiling, CREAM),
  ];
  scene.add(boxes('auditorium lintels', over, CREAM, { material: lambert({ color: 0xffffff }) }));

  // --- floors: tiles through the lobby and hall; the stage and its steps, which people climb (userData.floor) ---
  const tiles = tileTexture();
  scene.add(single('auditorium floor', floorPlane(A.minX + T, A.maxX - T, A.minZ + T, A.maxZ - T, HALL.floor, 0.6), lambert(tiles ? { map: tiles } : { color: 0xd3cbbd })));
  const stageParts: BoxSpec[] = [box(h.minX, h.maxX, h.minZ, stage.front, 0, stage.top, WOOD)];
  for (const x of steps.xs) {
    for (let k = 1; k * steps.rise < stage.top - 1e-6; k++) {
      // the k-th step down from the stage: its top k risers under the stage's, k treads out from its front
      const z1 = stage.front + steps.depth * k;
      stageParts.push(box(x - steps.width / 2, x + steps.width / 2, stage.front, z1, 0, stage.top - k * steps.rise, WOOD));
    }
  }
  const stageMesh = boxes('auditorium stage', stageParts, WOOD);
  stageMesh.userData.floor = true;
  scene.add(stageMesh);

  // --- what stops you: the stage's front edge (but for the steps), the proscenium's legs, the furniture ---------
  const solid: BoxSpec[] = [];
  const gaps = steps.xs.map((x) => [x - steps.width / 2, x + steps.width / 2]).sort((p, q) => p[0] - q[0]);
  let from = h.minX;
  for (const [g0x, g1x] of gaps) {
    if (g0x > from) solid.push(box(from, g0x, stage.front - 0.06, stage.front + 0.06, 0, 1.0));
    from = g1x;
  }
  if (from < h.maxX) solid.push(box(from, h.maxX, stage.front - 0.06, stage.front + 0.06, 0, 1.0));
  scene.add(blockers('auditorium stage edge', solid));

  // The proscenium: a leg each side and a header across, the pelmet under it; speakers hung on the legs.
  const leg = 0.4;
  const pro: BoxSpec[] = [
    box(h.minX, h.minX + leg, stage.front - 0.3, stage.front + 0.1, 0, ceiling, CREAM),
    box(h.maxX - leg, h.maxX, stage.front - 0.3, stage.front + 0.1, 0, ceiling, CREAM),
  ];
  scene.add(boxes('auditorium proscenium', pro, CREAM, { solid: true, material: lambert({ color: 0xffffff }) }));
  const hung: BoxSpec[] = [
    box(h.minX + leg, h.maxX - leg, stage.front - 0.3, stage.front + 0.1, 8.2, ceiling, CREAM), // header
    box(h.minX + leg, h.maxX - leg, stage.front - 0.42, stage.front - 0.3, 7.4, 8.2, MAROON), // pelmet
    box(h.minX + leg, h.minX + leg + 0.5, stage.front + 0.1, stage.front + 0.5, 5.2, 6.2, 0x161616), // speakers
    box(h.maxX - leg - 0.5, h.maxX - leg, stage.front + 0.1, stage.front + 0.5, 5.2, 6.2, 0x161616),
  ];
  scene.add(boxes('auditorium proscenium header', hung, CREAM));

  // The curtain along the back of the stage, the name across it.
  const curtain = curtainTexture();
  const back = new THREE.PlaneGeometry(h.maxX - h.minX - 2 * leg, 9).translate((h.minX + h.maxX) / 2, stage.top + 4.5, h.minZ + 0.05);
  scene.add(single('auditorium curtain', back, lambert(curtain ? { map: curtain } : { color: MAROON })));

  // The high table, cloth to the floor, chairs behind it; the lectern at the front; the flag on its pole.
  const cx = (h.minX + h.maxX) / 2;
  const tz = -46.6;
  const furniture: BoxSpec[] = [box(cx - 3, cx + 3, tz - 0.45, tz + 0.45, stage.top, stage.top + 0.78, CLOTH)];
  for (let k = 0; k < 6; k++) {
    const x = cx - 2.5 + k;
    furniture.push(box(x - 0.26, x + 0.26, tz - 1.2, tz - 0.7, stage.top, stage.top + 0.48, DARK_WOOD)); // seat
    furniture.push(box(x - 0.26, x + 0.26, tz - 1.25, tz - 1.15, stage.top + 0.48, stage.top + 1.35, DARK_WOOD)); // high back
  }
  const lx = h.maxX - leg - 2.6;
  furniture.push(box(lx - 0.32, lx + 0.32, stage.front - 1.25, stage.front - 0.75, stage.top, stage.top + 1.15, DARK_WOOD)); // lectern
  furniture.push(box(lx - 0.36, lx + 0.36, stage.front - 1.3, stage.front - 0.7, stage.top + 1.15, stage.top + 1.21, DARK_WOOD));
  const fx = h.minX + leg + 1.0;
  const fz = h.minZ + 1.2;
  furniture.push(box(fx - 0.03, fx + 0.03, fz - 0.03, fz + 0.03, stage.top, stage.top + 3.2, ALUMINIUM)); // flagpole
  scene.add(boxes('auditorium stage furniture', furniture, DARK_WOOD));
  scene.add(blockers('auditorium furniture blockers', [
    box(cx - 3, cx + 3, tz - 0.45, tz + 0.45, stage.top, stage.top + 0.78),
    box(lx - 0.36, lx + 0.36, stage.front - 1.3, stage.front - 0.7, stage.top, stage.top + 1.2),
  ]));
  const flag = flagTexture();
  const cloth = new THREE.PlaneGeometry(1.5, 1.0).translate(fx + 0.78, stage.top + 2.6, fz);
  scene.add(single('auditorium flag', cloth, lambert({ ...(flag ? { map: flag } : { color: 0xfcd116 }), side: THREE.DoubleSide })));

  // --- the seats: one batch; each row's backs and frames solid, so you walk in along the row ------------------
  const seats = hallSeats();
  const seatMesh = new THREE.InstancedMesh(seatGeometry(), lambert({ vertexColors: true }), seats.length + balconySeatCount());
  const m = new THREE.Matrix4();
  seats.forEach((s, i) => seatMesh.setMatrixAt(i, m.makeTranslation(s.x, HALL.floor, s.z)));
  const { xs, blocks } = seatXs();
  // The balcony: rows on risers, over the back of the hall (not reached: the stairs are in the towers).
  const bal = HALL.balcony;
  const risers: BoxSpec[] = [box(h.minX, h.maxX, bal.front, h.maxZ, bal.y, bal.y + 0.3, CONCRETE)];
  let n = seats.length;
  for (let k = 0; k < 5; k++) {
    const z = bal.front + 0.9 + k * 1.2;
    const y = bal.y + 0.3 + k * 0.4;
    if (k) risers.push(box(h.minX, h.maxX, z - 0.65, h.maxZ, y - 0.4, y, CONCRETE));
    for (const x of xs) seatMesh.setMatrixAt(n++, m.makeTranslation(x, y, z));
  }
  seatMesh.count = n;
  seatMesh.name = 'auditorium seats';
  withSeats(seatMesh, seats);
  scene.add(seatMesh);
  scene.add(blockers('auditorium rows', rowZs().flatMap((z) => blocks.map((b) => box(b.x0, b.x1, z + STRIP.front, z + STRIP.back, 0, 1.0)))));
  risers.push(box(h.minX, h.maxX, bal.front - 0.12, bal.front, bal.y + 0.3, bal.y + 1.3, PANEL)); // its front
  scene.add(boxes('auditorium balcony', risers, CONCRETE));
  // Two columns hold the balcony up, against the side walls.
  const cols = [h.minX + 0.2, h.maxX - 0.2].map((x) => new THREE.CylinderGeometry(0.2, 0.2, bal.y, 14).translate(x, bal.y / 2, bal.front - 0.1));
  scene.add(single('auditorium columns', mergeGeometries(cols)!, lambert({ color: CREAM })));
  scene.add(blockers('auditorium column footprints', [h.minX + 0.2, h.maxX - 0.2].flatMap((x) => roundFootprint(x, bal.front - 0.1, 0.2))));

  // --- walls inside: wood panelling to head height, air conditioners, window light at the back ---------------
  const inside: BoxSpec[] = [
    box(h.minX, h.minX + 0.04, stage.front + 0.2, h.maxZ, HALL.floor, 2.4, PANEL), // west wall
    box(h.maxX - 0.04, h.maxX, stage.front + 0.2, lobby.doorway.z0, HALL.floor, 2.4, PANEL), // lobby wall, hall side
    box(h.maxX - 0.04, h.maxX, lobby.doorway.z1, h.maxZ, HALL.floor, 2.4, PANEL),
  ];
  for (let z = -38; z < -9; z += 9) {
    inside.push(box(h.minX, h.minX + 0.25, z - 0.5, z + 0.5, 3.3, 3.65, 0xf6f6f2)); // split units on the west wall
    inside.push(box(h.maxX - 0.25, h.maxX, z - 0.5, z + 0.5, 3.3, 3.65, 0xf6f6f2));
  }
  // A notice board in the lobby, opposite the door.
  inside.push(box(lobby.wall + lw, lobby.wall + lw + 0.04, -29.5, -26.5, 1.0, 2.2, 0x8c6a46));
  inside.push(box(lobby.wall + lw, lobby.wall + lw + 0.04, -19.5, -16.5, 1.0, 2.2, 0x8c6a46));
  scene.add(boxes('auditorium walls inside', inside, PANEL));
  const daylight: BoxSpec[] = [8.3, 11.9].map((y) => box(h.minX + 1, h.maxX - 1, h.maxZ - 0.02, h.maxZ, y, y + 2.0, 0xcfe3f4));
  daylight.push(box(A.maxX - T - 0.02, A.maxX - T, lobby.z0 + 0.5, door.z0 - 1.2, g0, g0 + gh, 0xcfe3f4));
  daylight.push(box(A.maxX - T - 0.02, A.maxX - T, door.z1 + 1.2, lobby.z1 - 0.5, g0, g0 + gh, 0xcfe3f4));
  scene.add(boxes('auditorium windows inside', daylight, 0xcfe3f4, { material: new THREE.MeshBasicMaterial({ color: 0xffffff }) }));

  // --- the ceiling and its lights ------------------------------------------------------------------------------
  const top = new THREE.PlaneGeometry(A.maxX - A.minX - 2 * T, A.maxZ - A.minZ - 2 * T).rotateX(Math.PI / 2).translate((A.minX + A.maxX) / 2, ceiling, (A.minZ + A.maxZ) / 2);
  // Facing down, a ceiling gets only the hemisphere light's brown ground colour: it glows a little of its own, as a
  // white ceiling in a lit hall does.
  const ceilingMaterial = lambert({ color: 0xf2f0ea, emissive: 0x77746c });
  scene.add(single('auditorium ceiling', top, ceilingMaterial));
  const lamps: BoxSpec[] = [];
  for (let z = h.minZ + 3; z < h.maxZ - 1; z += 3.5) for (const x of [-38.5, -34.15, -29.8]) lamps.push(box(x - 0.08, x + 0.08, z - 0.6, z + 0.6, ceiling - 0.05, ceiling, 0xfffbe8));
  for (let z = lobby.z0 + 2; z < lobby.z1; z += 4) lamps.push(box(-25.5, -25.3, z - 0.6, z + 0.6, 3.6, 3.65, 0xfffbe8));
  scene.add(boxes('auditorium lights', lamps, 0xfffbe8, { material: new THREE.MeshBasicMaterial({ color: 0xffffff }) }));
  // The lobby's own ceiling, under the stair landings.
  const lobbyTop = new THREE.PlaneGeometry(A.maxX - T - lobby.wall - lw, lobby.z1 - lobby.z0).rotateX(Math.PI / 2).translate((A.maxX - T + lobby.wall + lw) / 2, 3.7, (lobby.z0 + lobby.z1) / 2);
  scene.add(single('auditorium lobby ceiling', lobbyTop, ceilingMaterial));

  // --- the entrance: a landing, a canopy on two columns, the glass doors standing open --------------------------
  const ez0 = door.z0 - 1.6;
  const ez1 = door.z1 + 1.6;
  scene.add(boxes('auditorium entrance', [box(A.maxX, A.maxX + 2.6, ez0, ez1, 0, 0.15, CONCRETE), box(A.maxX, A.maxX + 3.6, ez0 - 0.5, ez1 + 0.5, 3.6, 3.85, CREAM)], CONCRETE));
  const posts = [ez0 - 0.2, ez1 + 0.2].map((z) => new THREE.CylinderGeometry(0.18, 0.18, 3.6, 12).translate(A.maxX + 3.2, 1.8, z));
  scene.add(single('auditorium canopy columns', mergeGeometries(posts)!, lambert({ color: CREAM })));
  scene.add(blockers('auditorium canopy column footprints', [ez0 - 0.2, ez1 + 0.2].flatMap((z) => roundFootprint(A.maxX + 3.2, z, 0.18))));
  const leaf = (door.z1 - door.z0) / 2;
  const leaves = [door.z0 + 0.04, door.z1 - 0.04].map((z) => new THREE.BoxGeometry(leaf - 0.05, door.height - 0.1, 0.03).translate(A.maxX - T - (leaf - 0.05) / 2, (door.height - 0.1) / 2 + HALL.floor, z));
  scene.add(single('auditorium doors', mergeGeometries(leaves)!, new THREE.MeshLambertMaterial({ color: 0x6f9fd0, transparent: true, opacity: 0.35, depthWrite: false })));
  const jambs: BoxSpec[] = [
    box(A.maxX - T, A.maxX + 0.02, door.z0 - 0.06, door.z0, 0, door.height, ALUMINIUM),
    box(A.maxX - T, A.maxX + 0.02, door.z1, door.z1 + 0.06, 0, door.height, ALUMINIUM),
    box(A.maxX - T, A.maxX + 0.02, door.z0, door.z1, door.height - 0.06, door.height, ALUMINIUM),
  ];
  scene.add(boxes('auditorium door frame', jambs, ALUMINIUM));

  // --- for the camera: indoors, under a 13 m ceiling -----------------------------------------------------------
  const holder = new THREE.Object3D();
  holder.name = 'auditorium inside';
  holder.userData.indoors = [{ ring: [A.minX, A.minZ, A.maxX, A.minZ, A.maxX, A.maxZ, A.minX, A.maxZ], floor: HALL.floor, ceiling }];
  scene.add(holder);
}

/** How many decorative seats the balcony holds (5 rows across the hall). */
function balconySeatCount(): number {
  return 5 * seatXs().xs.length;
}
