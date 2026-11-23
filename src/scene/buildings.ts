// The two big buildings on the boulevard, modelled by hand from the photos and the campus map. Every other
// building comes from its OpenStreetMap outline (footprints.ts); OSM has no outline for the Asogli Complex, and
// its outline of the auditorium overlaps this one, so this one wins (layout.ts, FOOTPRINTS.margin).
// [photo] G. M. Afeti Auditorium: cream walls, pale green roof, two round blue-glass stair towers and blue
//   window bands on the boulevard side, its name across the top floor. Asogli Complex: a big cream-white
//   block with a balcony on every floor along the boulevard side.
// [map] where each building stands and its shape: the F. O. Kwami Block joined on behind the auditorium,
//   the Asogli Complex round a courtyard.
// [guess] heights and every size.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { areaBox, blockers, boxes, canvasTexture, fitText, grow, lambert, roof, roundFootprint, single, type BoxSpec } from './kit.ts';
import { EAST, WEST, type Area } from './layout.ts';
import { buildAuditorium } from './auditorium.ts';
import { plasterMaterial } from './nature.ts';

const CREAM = 0xefe4c8; // [photo] auditorium, F. O. Kwami Block
const WHITE = 0xf3efe6; // [photo] Asogli Complex
const GREEN_ROOF = 0x8fcaa6; // [photo]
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
}

export function buildCampusBuildings(scene: THREE.Scene): void {
  const p: Parts = { walls: [], glass: [], windows: [], trim: [], greenRoofs: [] };
  auditorium(scene, p);
  asogli(p);
  scene.add(boxes('campus buildings', p.walls, WHITE, { solid: true, material: plasterMaterial(0xffffff) }));
  scene.add(boxes('blue glass', p.glass, BLUE_GLASS));
  scene.add(boxes('windows', p.windows, DARK_WINDOWS));
  scene.add(boxes('balconies', p.trim, WHITE));
  scene.add(single('green roofs', mergeGeometries(p.greenRoofs), lambert({ color: GREEN_ROOF, flatShading: true })));
}

/** Window heights for `n` floors: the bottom of each band. */
const floors = (n: number, first = 1.1, every = 3.6) => Array.from({ length: n }, (_, k) => first + k * every);

type Side = 'n' | 's' | 'e' | 'w';

/** A band of windows on every floor along one outside face of an area, stopping `inset` short of each corner.
 * The band is recessed `depth` m from the face so the reveal catches light from the hemisphere. */
function bands(out: BoxSpec[], a: Area, side: Side, ys: readonly number[], h: number, inset = 1, depth = 0.28): void {
  for (const y of ys) {
    if (side === 'n' || side === 's') {
      const faceZ = side === 'n' ? a.minZ : a.maxZ;
      const sign = side === 'n' ? -1 : 1;
      // Recessed glass pane
      out.push({ x: (a.minX + a.maxX) / 2, z: faceZ + sign * depth / 2, w: a.maxX - a.minX - 2 * inset, d: depth, h, y });
    } else {
      const faceX = side === 'w' ? a.minX : a.maxX;
      const sign = side === 'w' ? -1 : 1;
      out.push({ x: faceX + sign * depth / 2, z: (a.minZ + a.maxZ) / 2, w: depth, d: a.maxZ - a.minZ - 2 * inset, h, y });
    }
  }
}

/** G. M. Afeti Auditorium (map no. 3) and the F. O. Kwami Block behind it (map no. 2). */
function auditorium(scene: THREE.Scene, p: Parts): void {
  const a = WEST.auditorium;
  const h = WEST.auditoriumHeight;
  // Its walls with the door between the towers, and the inside (auditorium.ts); the boulevard face's ground-floor
  // glass goes either side of the door, so here only the floors above.
  buildAuditorium(scene, p, h);
  p.greenRoofs.push(roof(grow(a, 1.2), h, 3.5, true));
  for (const side of ['s', 'n'] as const) bands(p.glass, a, side, floors(4), 2.0);
  bands(p.glass, a, 'e', floors(4).slice(1), 2.0);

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
