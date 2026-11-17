// Campus buildings, from the photos and the campus map.
// [photo] G. M. Afeti Auditorium: cream walls, pale green roof, two round blue-glass stair towers and blue
//   window bands on the boulevard side, its name across the top floor. Asogli Complex: a big cream-white
//   block with a balcony on every floor along the boulevard side. The octagon: green roofs (aerial photo).
//   The taxi rank: a shelter with a dark timber roof on a gravel lot (photo on the campus map).
// [map] where each building stands and its shape: the F. O. Kwami Block joined on behind the auditorium,
//   the Asogli Complex round a courtyard, the octagon a cross, the academic core past the roundabout.
// [guess] heights and every size. Everything past the roundabout is scenery, outside the walkable area.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { areaBox, blockers, boxes, canvasTexture, fitText, grow, lambert, roof, roundFootprint, single, type BoxSpec } from './kit.ts';
import { EAST, WEST, type Area } from './layout.ts';

const CREAM = 0xefe4c8; // [photo] auditorium, F. O. Kwami Block
const WHITE = 0xf3efe6; // [photo] Asogli Complex
const OLD_CREAM = 0xe6dccb; // the older blocks
const GREEN_ROOF = 0x8fcaa6; // [photo]
const GREY_ROOF = 0x8d9094; // [photo] the older blocks have grey sheet roofs (drone photo)
const BLUE_GLASS = 0x4f7fc0; // [photo]
const DARK_WINDOWS = 0x3d4b5a;
const LETTER_BLUE = '#1d5fb4';

/** Collected parts, so each kind is one draw call. */
interface Parts {
  walls: BoxSpec[]; // solid
  glass: BoxSpec[]; // blue window bands
  windows: BoxSpec[]; // dark window bands
  trim: BoxSpec[]; // white balconies and parapets, overhead
  greenRoofs: THREE.BufferGeometry[];
  greyRoofs: THREE.BufferGeometry[];
}

export function buildCampusBuildings(scene: THREE.Scene): void {
  const p: Parts = { walls: [], glass: [], windows: [], trim: [], greenRoofs: [], greyRoofs: [] };
  auditorium(scene, p);
  asogli(p);
  octagon(scene, p);
  taxiShelter(scene);
  academicCore(p);
  scene.add(boxes('campus buildings', p.walls, WHITE, { solid: true }));
  scene.add(boxes('blue glass', p.glass, BLUE_GLASS));
  scene.add(boxes('windows', p.windows, DARK_WINDOWS));
  scene.add(boxes('balconies', p.trim, WHITE));
  scene.add(single('green roofs', mergeGeometries(p.greenRoofs), lambert({ color: GREEN_ROOF, flatShading: true })));
  scene.add(single('grey roofs', mergeGeometries(p.greyRoofs), lambert({ color: GREY_ROOF, flatShading: true })));
}

/** Window heights for `n` floors: the bottom of each band. */
const floors = (n: number, first = 1.1, every = 3.6) => Array.from({ length: n }, (_, k) => first + k * every);

type Side = 'n' | 's' | 'e' | 'w';

/** A band of windows on every floor along one outside face of an area, stopping `inset` short of each corner. */
function bands(out: BoxSpec[], a: Area, side: Side, ys: readonly number[], h: number, inset = 1): void {
  for (const y of ys) {
    if (side === 'n' || side === 's') {
      out.push({ x: (a.minX + a.maxX) / 2, z: side === 'n' ? a.minZ - 0.02 : a.maxZ + 0.02, w: a.maxX - a.minX - 2 * inset, d: 0.04, h, y });
    } else {
      out.push({ x: side === 'w' ? a.minX - 0.02 : a.maxX + 0.02, z: (a.minZ + a.maxZ) / 2, w: 0.04, d: a.maxZ - a.minZ - 2 * inset, h, y });
    }
  }
}

/** G. M. Afeti Auditorium (map no. 3) and the F. O. Kwami Block behind it (map no. 2). */
function auditorium(scene: THREE.Scene, p: Parts): void {
  const a = WEST.auditorium;
  const h = WEST.auditoriumHeight;
  p.walls.push(areaBox(a, h, 0, CREAM));
  p.greenRoofs.push(roof(grow(a, 1.2), h, 3.5, true));
  for (const side of ['e', 's', 'n'] as const) bands(p.glass, a, side, floors(4), 2.0);

  const k = WEST.admin;
  p.walls.push(areaBox(k, WEST.adminHeight, 0, CREAM));
  p.greenRoofs.push(roof(grow(k, 1.0), WEST.adminHeight, 3, true));
  for (const side of ['s', 'n', 'w'] as const) bands(p.glass, k, side, floors(3), 1.8);

  // The round stair towers stand half out of the boulevard face, glass panels between cream floor bands.
  const t = WEST.towers;
  const x = a.maxX;
  const tex = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#efe4c8';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#5b8fd0';
    for (let row = 0; row < 4; row++) for (let col = 0; col < 8; col++) ctx.fillRect(col * 32 + 2, row * 64 + 10, 28, 46);
  });
  if (tex) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1.5, t.height / 3.6 / 4); // panels about 1.2 m wide, one row per 3.6 m floor
  }
  const shafts = t.z.map((z) => new THREE.CylinderGeometry(t.radius, t.radius, t.height, 20, 1, true).translate(x, t.height / 2, z));
  scene.add(single('stair towers', mergeGeometries(shafts), lambert(tex ? { map: tex } : { color: 0x9fc0e6 })));
  const caps = t.z.map((z) => new THREE.CylinderGeometry(t.radius + 0.3, t.radius + 0.3, 0.5, 20).translate(x, t.height + 0.25, z));
  scene.add(single('stair tower caps', mergeGeometries(caps), lambert({ color: CREAM })));
  scene.add(blockers('stair tower footprints', t.z.flatMap((z) => roundFootprint(x, z, t.radius))));

  // [photo] The name in blue capitals across the top floor, between the towers.
  const sign = canvasTexture(1024, 80, (ctx) => {
    ctx.fillStyle = '#efe4c8';
    ctx.fillRect(0, 0, 1024, 80);
    fitText(ctx, 'G. M. AFETI AUDITORIUM', 512, 42, 990, 64, LETTER_BLUE, 6);
  });
  if (sign) {
    const plate = new THREE.PlaneGeometry(13, 1.0).rotateY(Math.PI / 2).translate(x + 0.03, h - 1.2, (t.z[0] + t.z[1]) / 2);
    scene.add(single('auditorium name', plate, lambert({ map: sign })));
  }
}

/** Asogli Complex, V-Block (map no. 4): four storeys round a courtyard, balconies facing the boulevard. */
function asogli(p: Parts): void {
  const a = EAST.asogli;
  const c = EAST.asogliCourt;
  const h = EAST.asogliHeight;
  const wings: Area[] = [
    { minX: a.minX, maxX: c.minX, minZ: a.minZ, maxZ: a.maxZ }, // west, along the boulevard
    { minX: c.maxX, maxX: a.maxX, minZ: a.minZ, maxZ: a.maxZ }, // east
    { minX: c.minX, maxX: c.maxX, minZ: c.maxZ, maxZ: a.maxZ }, // south, over the car park
    { minX: c.minX, maxX: c.maxX, minZ: a.minZ, maxZ: c.minZ }, // north
  ];
  for (const w of wings) p.walls.push(areaBox(w, h, 0, WHITE));
  for (const side of ['w', 's', 'n', 'e'] as const) bands(p.windows, a, side, floors(4, 1.0), 1.6);

  // A white slab and a solid parapet on every upper floor along the boulevard side. Overhead, so not solid.
  const len = a.maxZ - a.minZ - 1;
  const cz = (a.minZ + a.maxZ) / 2;
  for (const y of [3.5, 7.1, 10.7]) {
    p.trim.push({ x: a.minX - 0.7, z: cz, w: 1.4, d: len, h: 0.2, y });
    p.trim.push({ x: a.minX - 1.34, z: cz, w: 0.12, d: len, h: 1.0, y: y + 0.2 });
  }
}

/** Computer Science block, "the octagon" / ICT lab (map no. 8): an octagonal hall with four wings. */
function octagon(scene: THREE.Scene, p: Parts): void {
  const o = WEST.ict;
  const arms: Area[] = [
    { minX: o.x - o.arm / 2, maxX: o.x + o.arm / 2, minZ: o.z - o.width / 2, maxZ: o.z + o.width / 2 },
    { minX: o.x - o.width / 2, maxX: o.x + o.width / 2, minZ: o.z - o.arm / 2, maxZ: o.z + o.arm / 2 },
  ];
  for (const arm of arms) {
    p.walls.push(areaBox(arm, 7, 0, CREAM));
    p.greenRoofs.push(roof(grow(arm, 0.8), 7, 2.4, true));
  }
  bands(p.glass, arms[1], 's', floors(2), 1.8, 0.8); // the wing that faces the roundabout
  bands(p.glass, arms[0], 's', floors(2), 1.8, 0.8);
  bands(p.glass, arms[0], 'e', floors(2), 1.8, 0.8);

  const hall = 6.5;
  scene.add(single('octagon hall', new THREE.CylinderGeometry(hall, hall, 9, 8).rotateY(Math.PI / 8).translate(o.x, 4.5, o.z), lambert({ color: CREAM, flatShading: true })));
  scene.add(single('octagon roof', new THREE.ConeGeometry(hall + 0.8, 3.2, 8).rotateY(Math.PI / 8).translate(o.x, 9 + 1.6, o.z), lambert({ color: GREEN_ROOF, flatShading: true })));
  scene.add(blockers('octagon footprint', roundFootprint(o.x, o.z, hall)));
}

/** [map] The taxi rank: a long shelter with a dark timber roof at the back of a gravel lot. */
function taxiShelter(scene: THREE.Scene): void {
  const t = WEST.taxiRank;
  const s: Area = { minX: t.minX + 2, maxX: t.maxX - 2, minZ: t.minZ + 0.5, maxZ: t.minZ + 4.5 };
  const posts: BoxSpec[] = [];
  for (const x of [s.minX + 0.2, (s.minX + s.maxX) / 2, s.maxX - 0.2]) {
    for (const z of [s.minZ + 0.2, s.maxZ - 0.2]) posts.push({ x, z, w: 0.25, d: 0.25, h: 3 });
  }
  posts.push({ x: (s.minX + s.maxX) / 2, z: s.minZ + 1.4, w: 8, d: 0.5, h: 0.45 }); // bench
  scene.add(boxes('taxi rank shelter posts', posts, 0x5b4a3a, { solid: true }));
  scene.add(boxes('taxi rank shelter roof', [areaBox(grow(s, 0.3), 0.25, 3)], 0x6e5b48));
}

/**
 * [map] The academic core past the roundabout, and a few blocks east of the Asogli Complex: long blocks
 * with grey gabled roofs. [map, rough] places; [guess] sizes. Scenery only.
 */
const CORE: [Area, number][] = [
  [{ minX: -46, maxX: -26, minZ: -245, maxZ: -205 }, 7], // 9 Auto Bay
  [{ minX: -22, maxX: -8, minZ: -272, maxZ: -248 }, 7], // 10 Amatrol Laboratory
  [{ minX: 8, maxX: 26, minZ: -250, maxZ: -210 }, 7], // 11 Mechanical Bay
  [{ minX: 30, maxX: 52, minZ: -222, maxZ: -200 }, 9], // 12 Old Library
  [{ minX: 32, maxX: 60, minZ: -262, maxZ: -240 }, 6], // 24-26 workshops
  [{ minX: 62, maxX: 100, minZ: -198, maxZ: -186 }, 8], // 13-14 along the east road: Agric Machine Shop, Afese Block
  [{ minX: 72, maxX: 92, minZ: -100, maxZ: -84 }, 10], // 5 Non-residential Student Facilities
  [{ minX: 100, maxX: 124, minZ: -132, maxZ: -114 }, 10], // 6 Nunya Library
];

function academicCore(p: Parts): void {
  for (const [a, h] of CORE) {
    p.walls.push(areaBox(a, h, 0, OLD_CREAM));
    p.greyRoofs.push(roof(grow(a, 0.6), h, 2.5, false));
    bands(p.windows, a, 's', floors(Math.round(h / 3.5)), 1.4);
    bands(p.windows, a, a.minX > 0 ? 'w' : 'e', floors(Math.round(h / 3.5)), 1.4);
  }
}
