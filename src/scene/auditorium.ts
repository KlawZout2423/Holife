// Inside the G. M. Afeti Auditorium: where HTU holds its congregations (the 25th, in 2024, graduated 1,632) and its
// big lectures. [the user, 2026-11-25] The main way in is the porch, on the face into the campus; the ground floor
// there is "the basement" under the seats, and at the end a door comes into the auditorium on that same ground floor;
// "the chairs are slanted up from the ground floor to the last floor". So: the porch's middle door opens into a foyer
// under the top rows; a corridor runs from it along the west wall to the floor of the hall at the road end, where the
// stage is (a high table, a lectern, the national flag, a maroon curtain with the university's name across it); the
// seats climb in rows from that floor back to the top floor's level. The glass door in the face that looks at the
// gate opens through a vestibule onto the same floor.
// [web] the congregations (htu.edu.gh); [photo] the outside (buildings.ts); [guess] the sizes inside: there are no
// photos of the inside to go by.
//
// buildings.ts keeps the outside (roof, balconies, towers, name); this builds the shell's walls with their doors,
// and the inside. The hall is walked into like the OSM buildings (interiors.ts): solid walls with gaps, a floor the
// ground reads (ground.ts), userData.indoors for the camera; the stage and the rows of seats are floors people climb
// (userData.floor), the aisles stepped. The corner towards the gate is cut on a slant (layout.ts WEST.corner): those
// walls are turned boxes, kept solid by outline rings (walls.ts), and the floor, ceiling and stage stop short of them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { blockers, boxes, canvasTexture, fitText, lambert, single, withSeats, type BoxSpec, type Seat } from './kit.ts';
import { WEST, type Point2 } from './layout.ts';

const A = WEST.auditorium;
const T = 0.3; // outside wall
const [BAY, TURN, END] = [WEST.corner.bay, WEST.corner.turn, WEST.corner.end];

/** The hall's outline, going round: the slanted corner between the road end and the boulevard face. */
export const HALL_RING: number[] = [A.minX, A.minZ, A.maxX, A.minZ, A.maxX, END[1], TURN[0], TURN[1], BAY[0], A.maxZ, A.minX, A.maxZ];

/** How far east the hall's outside reaches at z: the boulevard face, or the slanted corner where it cuts in. */
export function eastEdge(z: number): number {
  if (z <= END[1]) return A.maxX;
  const [a, b] = z <= TURN[1] ? [TURN, END] : [BAY, TURN];
  return a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]);
}

/** The point `t` of the way from `a` to `b`. */
const lerp2 = (a: Point2, b: Point2, t: number): Point2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Where on the name face (0 at the turn, 1 at its end by the tower) the line z = `z` crosses it. */
const alongFace = (z: number) => (z - TURN[1]) / (END[1] - TURN[1]);

/**
 * A wall of thickness `thick` standing on the line from `a` to `b`, its outside on the line and facing right as you
 * go from a to b (the way HALL_RING goes round), from y0 to y1: a turned box, and the ring that keeps it solid.
 */
export function slantedWall(a: Point2, b: Point2, y0: number, y1: number, thick: number): { geometry: THREE.BufferGeometry; ring: number[] } {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [tx, tz] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const [nx, nz] = [-tz, tx]; // outward
  const [cx, cz] = [(a[0] + b[0]) / 2 - (nx * thick) / 2, (a[1] + b[1]) / 2 - (nz * thick) / 2];
  const geometry = new THREE.BoxGeometry(len, y1 - y0, thick).rotateY(Math.atan2(-tz, tx)).translate(cx, (y0 + y1) / 2, cz);
  const ring = [a[0], a[1], b[0], b[1], b[0] - nx * thick, b[1] - nz * thick, a[0] - nx * thick, a[1] - nz * thick];
  return { geometry, ring };
}

/**
 * [guess] unless marked. World coordinates: the hall is the auditorium's whole outline (layout.ts WEST.auditorium);
 * across it (x) everything is measured from its walls, so the building can move; along it (z) the numbers are fixed.
 */
/** The middle of the porch, on the face into the campus: the main way in is its middle door. */
const PORCH_X = (WEST.porch.minX + WEST.porch.maxX) / 2;
/**
 * [the user] "the chairs are slanted up from the ground floor to the last floor": rows of seats on risers from the
 * floor of the hall (their first at `front`) back over the foyer, the last at the top floor's level (3 x 3.6 m),
 * between the corridor's wall (`minX`) and the lobby's. Each row `pitch` deep, room to stand up in front of a seat;
 * the aisles go up three steps to a row, each a half-metre square of the ground grid (ground.ts), so none is missed.
 */
const RAKE = { front: -25.5, rows: 14, pitch: 1.5, rise: 0.77, minX: -48.6 };

export const HALL = {
  /** The glass double door in the name face (where it spans z0..z1), and how high it is. */
  door: { z0: -24.2, z1: -21.8, height: 3.0 },
  /**
   * The vestibule inside it, behind a wall at `wall` with a doorway into the hall; it runs from an end wall at z0,
   * past the round tower's inner half (its stair room), to where the name face meets that wall. The doorway opens on
   * the floor of the hall in front of the seats.
   */
  lobby: { wall: A.maxX - 2.6, z0: WEST.tower.z - WEST.tower.radius - 0.3, doorway: { z0: -24.6, z1: -21.4, height: 3.2 } },
  /** [the user] The main way in: the middle of the porch's three doors, into the foyer under the seats. */
  entrance: { x0: PORCH_X - 1.0, x1: PORCH_X + 1.0, height: 2.6 },
  /**
   * [the user] "the ground floor is the basement": a foyer behind the porch, under the top rows of seats, and a
   * corridor from it along the west wall to the end, where it comes out on the floor of the hall by the stage.
   */
  foyer: { minZ: A.minZ + T, maxZ: RAKE.front - RAKE.rows * RAKE.pitch - 0.25, ceiling: 3.3 },
  corridor: { minX: A.minX + T, maxX: -48.85, ceiling: 3.3 },
  /** The hall proper: from the west wall to the lobby wall, end to end. */
  hall: { minX: A.minX + T, maxX: A.maxX - 2.6, minZ: A.minZ + T, maxZ: A.maxZ - T },
  ceiling: 15,
  /** The floor's top (a little over the paving round it). */
  floor: 0.055,
  /** The stage at the road end: from the end wall to `front`, `top` up, short of the slanted corner at x `east`. */
  stage: { front: -13.3, top: 0.9, east: -40.2 },
  /** Two flights up to it from the floor, at the front corners: risers of `rise` m, `depth` m deep. */
  steps: { xs: [A.minX + 1.5, -41.4], width: 1.6, rise: 0.3, depth: 0.5 },
  rake: RAKE,
  /** The seats: three blocks (4, 7, 4 across) of `seat` m each, aisles beside and between them. */
  seat: 0.55,
  blocks: [4, 7, 4],
  aisle: { side: 1.15, inner: 1.2 },
};

/** Where a seat's back and frame stand, from under the sitter's hips (m): the row's solid strip. */
const STRIP = { front: -0.25, back: 0.32 };
const SEAT_TOP = 0.47;

/** Row k of the rake: its front edge (towards the stage), its back edge, and the height of its floor. */
export function rakeRow(k: number): { front: number; back: number; top: number } {
  const r = HALL.rake;
  const front = r.front - k * r.pitch;
  return { front, back: front - r.pitch, top: HALL.floor + (k + 1) * r.rise };
}

/** The x of every seat in a row, across the three blocks, and the blocks' and aisles' spans. */
function seatXs(): { xs: number[]; blocks: { x0: number; x1: number }[]; aisles: { x0: number; x1: number }[] } {
  const xs: number[] = [];
  const blocks: { x0: number; x1: number }[] = [];
  const aisles: { x0: number; x1: number }[] = [];
  let x = HALL.rake.minX;
  HALL.blocks.forEach((n, i) => {
    const w = i ? HALL.aisle.inner : HALL.aisle.side;
    aisles.push({ x0: x, x1: x + w });
    x += w;
    blocks.push({ x0: x, x1: x + n * HALL.seat });
    for (let k = 0; k < n; k++) xs.push(x + (k + 0.5) * HALL.seat);
    x += n * HALL.seat;
  });
  aisles.push({ x0: x, x1: HALL.hall.maxX });
  return { xs, blocks, aisles };
}

/**
 * Every seat in the hall: on the rake, facing the stage at the road end (+z), so yaw pi; each at the back of its
 * row, the row's legroom in front of it.
 */
export function hallSeats(): Seat[] {
  const { xs } = seatXs();
  const out: Seat[] = [];
  for (let k = 0; k < HALL.rake.rows; k++) {
    const r = rakeRow(k);
    const z = r.back + STRIP.back + 0.05;
    for (const x of xs) out.push({ x, y: r.top + SEAT_TOP, z, yaw: Math.PI });
  }
  return out;
}

// --- colours [guess] -----------------------------------------------------------------------------------------------
const CREAM = 0xf5f3ee; // [photo] the walls are white (the user's photos from the forecourt)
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

/**
 * A flat polygon (a ring [x0, z0, x1, z1, ...]) at y, facing up or down, its texture repeating every `tile` m.
 */
function flatPolygon(ring: readonly number[], y: number, up: boolean, tile = 1): THREE.BufferGeometry {
  // Shapes lie in x/y; turning x/y onto the ground maps (x, y) to (x, -y) facing up, or to (x, y) facing down.
  const s = up ? -1 : 1;
  const shape = new THREE.Shape();
  for (let i = 0; i < ring.length; i += 2) (i ? shape.lineTo(ring[i], s * ring[i + 1]) : shape.moveTo(ring[i], s * ring[i + 1]));
  const g = new THREE.ShapeGeometry(shape).rotateX(up ? -Math.PI / 2 : Math.PI / 2).translate(0, y, 0);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
  return g;
}

/** The hall's outline drawn in by `by` m: inside its walls. */
function insideRing(by: number): number[] {
  return [A.minX + by, A.minZ + by, A.maxX - by, A.minZ + by, A.maxX - by, END[1], TURN[0] - by, TURN[1], BAY[0] - by, A.maxZ - by, A.minX + by, A.maxZ - by];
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
 * The auditorium's walls (the square ones into `parts.walls`, solid, drawn with the other campus buildings; the
 * slanted ones at the corner into `parts.slanted`, kept solid by `parts.rings`) and the ground-floor glass of the
 * boulevard face (into `parts.glass`); and everything inside, added to the scene.
 */
export function buildAuditorium(scene: THREE.Scene, parts: { walls: BoxSpec[]; glass: BoxSpec[]; slanted: THREE.BufferGeometry[]; rings: number[][] }, height: number): void {
  const h = HALL.hall;
  const { door, lobby, stage, steps } = HALL;
  const ceiling = HALL.ceiling;

  // --- the shell: the stage end, the road end and the west wall, the boulevard face up to the round tower, and the
  // slanted corner with the door in it; the vestibule's wall and its end, to the ceiling ---
  const W = parts.walls;
  // The face into the campus, the porch's middle door in it: the main way in, into the foyer.
  W.push(box(A.minX, HALL.entrance.x0, A.minZ, A.minZ + T, 0, height, CREAM));
  W.push(box(HALL.entrance.x1, A.maxX, A.minZ, A.minZ + T, 0, height, CREAM));
  W.push(box(A.minX, BAY[0], A.maxZ - T, A.maxZ, 0, height, CREAM)); // south, the road end, up to the curved bay
  W.push(box(A.minX, A.minX + T, A.minZ + T, A.maxZ - T, 0, height, CREAM)); // west, the wing against its south half
  W.push(box(A.maxX - T, A.maxX, A.minZ + T, END[1], 0, height, CREAM)); // east, the boulevard face
  const [d1, d0] = [lerp2(TURN, END, alongFace(door.z1)), lerp2(TURN, END, alongFace(door.z0))];
  for (const [a, b, y0] of [[BAY, TURN, 0], [TURN, d1, 0], [d1, d0, door.height], [d0, END, 0]] as [Point2, Point2, number][]) {
    const w = slantedWall(a, b, y0, height, T);
    parts.slanted.push(w.geometry);
    if (y0 === 0) parts.rings.push(w.ring); // the piece over the door is overhead
  }
  // The vestibule's wall: from the back of the seats to its doorway; north of that the name face, coming in on its
  // slant, closes it. Its end wall, and the dead space south of it, closed off from the foyer by the seats' back wall.
  const lw = 0.25;
  const { foyer, corridor, entrance } = HALL;
  W.push(box(lobby.wall, lobby.wall + lw, foyer.maxZ, lobby.doorway.z0, 0, ceiling, CREAM));
  W.push(box(lobby.wall + lw, A.maxX - T, lobby.z0 - lw, lobby.z0, 0, ceiling, CREAM)); // the end: stair rooms beyond
  // The seats' back wall over the foyer, right across; the corridor's wall beside the seats, to the floor of the hall.
  const backWall = HALL.rake.front - HALL.rake.rows * HALL.rake.pitch;
  W.push(box(corridor.maxX, A.maxX - T, foyer.maxZ, backWall, 0, ceiling, CREAM)); // (the corridor goes through)
  W.push(box(corridor.maxX, HALL.rake.minX, foyer.maxZ, HALL.rake.front, 0, ceiling, CREAM));
  // Ground-floor glass on the boulevard face, south of the tower (buildings.ts draws the floors above).
  const g0 = 1.1;
  const gh = 2.0;
  parts.glass.push(box(A.maxX, A.maxX + 0.28, WEST.auditoriumEast.maxZ + 0.4, WEST.tower.z - WEST.tower.radius - 0.6, g0, g0 + gh));

  // Overhead, so not solid: over the vestibule's doorway, over the porch door, and where the corridor comes out.
  const over: BoxSpec[] = [
    box(lobby.wall, lobby.wall + lw, lobby.doorway.z0, lobby.doorway.z1 - 0.4, lobby.doorway.height, ceiling, CREAM),
    box(entrance.x0, entrance.x1, A.minZ, A.minZ + T, entrance.height, height, CREAM),
    box(corridor.minX, corridor.maxX, HALL.rake.front - 0.25, HALL.rake.front, 2.6, corridor.ceiling + 0.05, CREAM),
  ];
  scene.add(boxes('auditorium lintels', over, CREAM, { material: lambert({ color: 0xffffff }) }));

  // --- floors: tiles through the foyer, corridor and hall; the stage and its steps, which people climb ----------
  const tiles = tileTexture();
  scene.add(single('auditorium floor', flatPolygon(insideRing(T), HALL.floor, true, 0.6), lambert(tiles ? { map: tiles } : { color: 0xd3cbbd })));
  const stageParts: BoxSpec[] = [box(h.minX, stage.east, stage.front, h.maxZ, 0, stage.top, WOOD)];
  for (const x of steps.xs) {
    for (let k = 1; k * steps.rise < stage.top - 1e-6; k++) {
      // the k-th step down from the stage: its top k risers under the stage's, k treads out from its front
      const z0 = stage.front - steps.depth * k;
      stageParts.push(box(x - steps.width / 2, x + steps.width / 2, z0, stage.front, 0, stage.top - k * steps.rise, WOOD));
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
  if (from < stage.east) solid.push(box(from, stage.east, stage.front - 0.06, stage.front + 0.06, 0, 1.0));
  solid.push(box(stage.east - 0.06, stage.east + 0.06, stage.front, h.maxZ, 0, 1.0)); // its side towards the corner
  scene.add(blockers('auditorium stage edge', solid));

  // The proscenium: a leg each side and a header across, the pelmet under it; speakers hung on the legs.
  const leg = 0.4;
  const pro: BoxSpec[] = [
    box(h.minX, h.minX + leg, stage.front - 0.1, stage.front + 0.3, 0, ceiling, CREAM),
    box(stage.east - leg, stage.east, stage.front - 0.1, stage.front + 0.3, 0, ceiling, CREAM),
  ];
  scene.add(boxes('auditorium proscenium', pro, CREAM, { solid: true, material: lambert({ color: 0xffffff }) }));
  const hung: BoxSpec[] = [
    box(h.minX + leg, stage.east - leg, stage.front - 0.1, stage.front + 0.3, 8.2, ceiling, CREAM), // header
    box(h.minX + leg, stage.east - leg, stage.front + 0.3, stage.front + 0.42, 7.4, 8.2, MAROON), // pelmet
    box(h.minX + leg, h.minX + leg + 0.5, stage.front - 0.5, stage.front - 0.1, 5.2, 6.2, 0x161616), // speakers
    box(stage.east - leg - 0.5, stage.east - leg, stage.front - 0.5, stage.front - 0.1, 5.2, 6.2, 0x161616),
  ];
  scene.add(boxes('auditorium proscenium header', hung, CREAM));

  // The curtain along the back of the stage (the road-end wall), the name across it, facing the seats.
  const curtain = curtainTexture();
  const back = new THREE.PlaneGeometry(stage.east - h.minX - 2 * leg, 9).rotateY(Math.PI).translate((h.minX + stage.east) / 2, stage.top + 4.5, h.maxZ - 0.05);
  scene.add(single('auditorium curtain', back, lambert(curtain ? { map: curtain } : { color: MAROON })));

  // The high table, cloth to the floor, chairs behind it; the lectern at the front; the flag on its pole.
  const cx = (h.minX + stage.east) / 2;
  const tz = h.maxZ - 2.4;
  const furniture: BoxSpec[] = [box(cx - 3, cx + 3, tz - 0.45, tz + 0.45, stage.top, stage.top + 0.78, CLOTH)];
  for (let k = 0; k < 6; k++) {
    const x = cx - 2.5 + k;
    furniture.push(box(x - 0.26, x + 0.26, tz + 0.7, tz + 1.2, stage.top, stage.top + 0.48, DARK_WOOD)); // seat
    furniture.push(box(x - 0.26, x + 0.26, tz + 1.15, tz + 1.25, stage.top + 0.48, stage.top + 1.35, DARK_WOOD)); // high back
  }
  const lx = stage.east - leg - 2.6;
  furniture.push(box(lx - 0.32, lx + 0.32, stage.front + 0.75, stage.front + 1.25, stage.top, stage.top + 1.15, DARK_WOOD)); // lectern
  furniture.push(box(lx - 0.36, lx + 0.36, stage.front + 0.7, stage.front + 1.3, stage.top + 1.15, stage.top + 1.21, DARK_WOOD));
  const fx = h.minX + leg + 1.0;
  const fz = h.maxZ - 1.2;
  furniture.push(box(fx - 0.03, fx + 0.03, fz - 0.03, fz + 0.03, stage.top, stage.top + 3.2, ALUMINIUM)); // flagpole
  scene.add(boxes('auditorium stage furniture', furniture, DARK_WOOD));
  scene.add(blockers('auditorium furniture blockers', [
    box(cx - 3, cx + 3, tz - 0.45, tz + 0.45, stage.top, stage.top + 0.78),
    box(lx - 0.36, lx + 0.36, stage.front + 0.7, stage.front + 1.3, stage.top, stage.top + 1.2),
  ]));
  const flag = flagTexture();
  const cloth = new THREE.PlaneGeometry(1.5, 1.0).translate(fx + 0.78, stage.top + 2.6, fz);
  scene.add(single('auditorium flag', cloth, lambert({ ...(flag ? { map: flag } : { color: 0xfcd116 }), side: THREE.DoubleSide })));

  // --- the rake: each row a step up towards the porch, the aisles stepped three to a row; floors people climb ---
  const rk = HALL.rake;
  const { blocks, aisles } = seatXs();
  const treads: BoxSpec[] = [];
  const third = rk.pitch / 3;
  for (let k = 0; k < rk.rows; k++) {
    const r = rakeRow(k);
    for (const b of blocks) treads.push(box(b.x0, b.x1, r.back, r.front, 0, r.top, CONCRETE));
    for (const a of aisles) {
      for (let j = 1; j <= 3; j++) treads.push(box(a.x0, a.x1, r.front - j * third, r.front - (j - 1) * third, 0, r.top - rk.rise + (j * rk.rise) / 3, CONCRETE));
    }
  }
  const rake = boxes('auditorium rake', treads, CONCRETE);
  rake.userData.floor = true;
  scene.add(rake);
  // The first row's riser stops you stepping up off the floor but for the aisles: a thin edge just out on the floor,
  // clear of the front row's legroom.
  scene.add(blockers('auditorium rake front', blocks.map((b) => box(b.x0, b.x1, rk.front + 0.05, rk.front + 0.17, 0, 1.0))));

  // --- the seats: one batch, turned to face the stage; each row's backs and frames solid, so you walk in along it ---
  const seats = hallSeats();
  const seatMesh = new THREE.InstancedMesh(seatGeometry(), lambert({ vertexColors: true }), seats.length);
  const m = new THREE.Matrix4();
  const turn = new THREE.Matrix4().makeRotationY(Math.PI);
  seats.forEach((s, i) => seatMesh.setMatrixAt(i, m.makeTranslation(s.x, s.y - SEAT_TOP, s.z).multiply(turn)));
  seatMesh.name = 'auditorium seats';
  withSeats(seatMesh, seats);
  scene.add(seatMesh);
  const rows: BoxSpec[] = [];
  for (let k = 0; k < rk.rows; k++) {
    const z = rakeRow(k).back + STRIP.back + 0.05;
    for (const b of blocks) rows.push(box(b.x0, b.x1, z - STRIP.back, z - STRIP.front, 0, 1.0));
  }
  scene.add(blockers('auditorium rows', rows));

  // --- walls inside: wood panelling round the floor of the hall, air conditioners up the side walls ------------
  const inside: BoxSpec[] = [
    box(h.minX, h.minX + 0.04, rk.front, stage.front - 0.1, HALL.floor, 2.4, PANEL), // west wall, by the floor
    box(h.maxX - 0.04, h.maxX, rk.front, lobby.doorway.z0, HALL.floor, 2.4, PANEL), // vestibule wall, hall side
  ];
  for (let z = -42; z < -16; z += 8) {
    inside.push(box(rk.minX, rk.minX + 0.25, z - 0.5, z + 0.5, 12.5, 12.85, 0xf6f6f2)); // split units, high up
    inside.push(box(h.maxX - 0.25, h.maxX, z - 0.5, z + 0.5, 12.5, 12.85, 0xf6f6f2));
  }
  scene.add(boxes('auditorium walls inside', inside, PANEL));

  // --- the ceilings and their lights: the hall's high over the seats, the foyer's and corridor's low -------------
  // Facing down, a ceiling gets only the hemisphere light's brown ground colour: it glows a little of its own, as a
  // white ceiling in a lit hall does.
  const ceilingMaterial = lambert({ color: 0xf2f0ea, emissive: 0x77746c });
  const foyerRing = [A.minX + T, foyer.minZ, A.maxX - T, foyer.minZ, A.maxX - T, foyer.maxZ, A.minX + T, foyer.maxZ];
  const corridorRing = [corridor.minX, foyer.maxZ, corridor.maxX, foyer.maxZ, corridor.maxX, rk.front, corridor.minX, rk.front];
  scene.add(single('auditorium ceiling', mergeGeometries([
    flatPolygon(insideRing(T), ceiling, false),
    flatPolygon(foyerRing, foyer.ceiling, false),
    flatPolygon(corridorRing, corridor.ceiling, false),
  ])!, ceilingMaterial));
  const lamps: BoxSpec[] = [];
  for (let z = backWall + 2; z < h.maxZ - 1; z += 3.5) {
    for (const x of [3.5, 7.85, 12.2].map((d) => A.minX + d)) {
      if (x + 0.6 < eastEdge(z + 0.6) - T) lamps.push(box(x - 0.08, x + 0.08, z - 0.6, z + 0.6, ceiling - 0.05, ceiling, 0xfffbe8));
    }
  }
  for (let x = A.minX + 2.5; x < A.maxX - 1; x += 4) lamps.push(box(x - 0.5, x + 0.5, (foyer.minZ + foyer.maxZ) / 2 - 0.08, (foyer.minZ + foyer.maxZ) / 2 + 0.08, foyer.ceiling - 0.05, foyer.ceiling, 0xfffbe8));
  for (let z = foyer.maxZ + 2; z < rk.front - 1; z += 4) lamps.push(box((corridor.minX + corridor.maxX) / 2 - 0.08, (corridor.minX + corridor.maxX) / 2 + 0.08, z - 0.5, z + 0.5, corridor.ceiling - 0.05, corridor.ceiling, 0xfffbe8));
  scene.add(boxes('auditorium lights', lamps, 0xfffbe8, { material: new THREE.MeshBasicMaterial({ color: 0xffffff }) }));

  // --- the entrances: the glass doors in the name face and the porch's middle door, standing open ---------------
  const len = Math.hypot(END[0] - TURN[0], END[1] - TURN[1]);
  const [ux, uz] = [(END[0] - TURN[0]) / len, (END[1] - TURN[1]) / len]; // along the face, towards the tower
  const [nx, nz] = [-uz, ux]; // out of it
  const leaf = Math.hypot(d0[0] - d1[0], d0[1] - d1[1]) / 2 - 0.05;
  const leaves = ([[d1, 1], [d0, -1]] as [Point2, number][]).map(([p, s]) => {
    // Swung in against its jamb: from the face's inside, straight in.
    const [cx, cz] = [p[0] + ux * s * 0.06 - nx * (T + leaf / 2), p[1] + uz * s * 0.06 - nz * (T + leaf / 2)];
    return new THREE.BoxGeometry(leaf, door.height - 0.1, 0.03).rotateY(Math.atan2(nz, -nx)).translate(cx, (door.height - 0.1) / 2 + HALL.floor, cz);
  });
  // (The porch door's two leaves are glass in the auditorium's glazing: buildings.ts porch().)
  scene.add(single('auditorium doors', mergeGeometries(leaves)!, new THREE.MeshLambertMaterial({ color: 0x6f9fd0, transparent: true, opacity: 0.35, depthWrite: false })));
  const step = (p: Point2, by: number): Point2 => [p[0] + ux * by, p[1] + uz * by];
  const frame = [
    slantedWall(d1, step(d1, 0.06), 0, door.height, T + 0.02).geometry,
    slantedWall(step(d0, -0.06), d0, 0, door.height, T + 0.02).geometry,
    slantedWall(d1, d0, door.height - 0.06, door.height, T + 0.02).geometry,
    new THREE.BoxGeometry(0.06, entrance.height, T + 0.02).translate(entrance.x0 + 0.03, entrance.height / 2, A.minZ + T / 2),
    new THREE.BoxGeometry(0.06, entrance.height, T + 0.02).translate(entrance.x1 - 0.03, entrance.height / 2, A.minZ + T / 2),
    new THREE.BoxGeometry(entrance.x1 - entrance.x0, 0.06, T + 0.02).translate(PORCH_X, entrance.height - 0.03, A.minZ + T / 2),
  ];
  scene.add(single('auditorium door frame', mergeGeometries(frame)!, lambert({ color: ALUMINIUM })));

  // --- for the camera: the foyer's and corridor's low ceilings first, then the hall's ----------------------------
  const holder = new THREE.Object3D();
  holder.name = 'auditorium inside';
  holder.userData.indoors = [
    { ring: foyerRing, floor: HALL.floor, ceiling: foyer.ceiling },
    { ring: corridorRing, floor: HALL.floor, ceiling: corridor.ceiling },
    { ring: HALL_RING, floor: HALL.floor, ceiling },
  ];
  scene.add(holder);
}
