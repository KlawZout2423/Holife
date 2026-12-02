// Small helpers for building the scene out of cheap, instanced shapes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Area, Point2 } from './layout.ts';

/** One axis-aligned box. x/z = centre on the ground, w = size along x, d = along z, h = height, y = bottom. */
export interface BoxSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  y?: number;
  color?: number;
}

/** A flat patch lying on the ground (roads, drains, lawns). */
export interface FlatSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  color?: number;
}

/** A placed copy of any geometry. */
export interface Placement {
  x: number;
  z: number;
  y?: number;
  rotY?: number;
  scale?: number | [number, number, number];
  color?: number;
}

/**
 * One place to sit (WorldInfo.seats): x, z under the sitter's hips, y the top of the seat, and yaw the player
 * group's rotation.y while seated. The group's front is local -Z, so facing (fx, fz) is atan2(-fx, -fz) and
 * facing +Z is PI.
 */
export interface Seat {
  x: number;
  z: number;
  y: number;
  yaw: number;
}

/** Hangs places to sit on a mesh; world.ts collects every mesh's `userData.seats` into WorldInfo.seats. */
export function withSeats<T extends THREE.Object3D>(obj: T, seats: readonly Seat[]): T {
  obj.userData.seats = [...((obj.userData.seats as Seat[] | undefined) ?? []), ...seats];
  return obj;
}

export interface Options {
  /** The player collides with it (only for things that reach the ground). */
  solid?: boolean;
  material?: THREE.Material;
  /** Paint/markings sit a couple of centimetres above the road; feet and wheels stay on the road below. */
  paint?: boolean;
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); // pivot at the base
const UNIT_FLAT = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

const m4 = new THREE.Matrix4();
const pos = new THREE.Vector3();
const quat = new THREE.Quaternion();
const scl = new THREE.Vector3();
const col = new THREE.Color();
const eul = new THREE.Euler();

export const lambert = (params: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial =>
  new THREE.MeshLambertMaterial({ color: 0xffffff, ...params });

function finish<T extends THREE.Object3D>(obj: T, name: string, opts: Options): T {
  obj.name = name;
  obj.userData.solid = opts.solid === true;
  // Road paint, parking bays and pitch markings are decoration: they must not lift the player 2 cm.
  obj.userData.paint = opts.paint === true || /(\b|_)(lines?|markings?|paint)(\b|_)/i.test(name);
  return obj;
}

/** Many boxes in one draw call, each with its own colour. */
export function boxes(name: string, specs: readonly BoxSpec[], color: number, opts: Options = {}): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(UNIT_BOX, opts.material ?? lambert(), specs.length);
  specs.forEach((b, i) => {
    m4.compose(pos.set(b.x, b.y ?? 0, b.z), quat.identity(), scl.set(b.w, b.h, b.d));
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, col.setHex(b.color ?? color));
  });
  return finish(mesh, name, opts);
}

/**
 * Heights of the flat layers. The campus is big, so they are a couple of centimetres apart: closer layers
 * flicker against each other when seen from the far end of the boulevard.
 */
export const LAYER = { lawn: 0.02, earth: 0.03, paving: 0.04, concrete: 0.05, tarmac: 0.06, roundabout: 0.07, lines: 0.08 };

/**
 * A flat polygon lying on the ground at height y, facing up: a ring [x0, z0, x1, z1, ...] of any winding.
 * Position and normal only, ready to merge.
 */
export function flatRing(ring: readonly number[], y: number): THREE.BufferGeometry {
  const contour: THREE.Vector2[] = [];
  for (let i = 0; i < ring.length; i += 2) contour.push(new THREE.Vector2(ring[i], ring[i + 1]));
  const pos: number[] = [];
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
    const [p, q, r] = [contour[a], contour[b], contour[c]];
    // The y part of (q - p) × (r - p) is -(this), so the triangle faces up exactly when this is negative.
    const up = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x) < 0;
    const [s, t] = up ? [q, r] : [r, q];
    pos.push(p.x, y, p.y, s.x, y, s.y, t.x, y, t.y);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/**
 * Flat patches on the ground at height y. Keep layers about a centimetre apart so they don't flicker, and where a
 * patch must overlap another at the same height, give both the same material (tests/ground.test.ts checks).
 */
export function flats(name: string, specs: readonly FlatSpec[], color: number, y: number, material?: THREE.Material): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(UNIT_FLAT, material ?? lambert(), specs.length);
  specs.forEach((f, i) => {
    m4.compose(pos.set(f.x, y, f.z), quat.identity(), scl.set(f.w, 1, f.d));
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, col.setHex(f.color ?? color));
  });
  return finish(mesh, name, {});
}

/** Copies of one geometry, each placed, turned and scaled. */
export function placed(name: string, geometry: THREE.BufferGeometry, specs: readonly Placement[], color: number, opts: Options = {}): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, opts.material ?? lambert(), specs.length);
  specs.forEach((p, i) => {
    const s = p.scale ?? 1;
    const [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s;
    m4.compose(pos.set(p.x, p.y ?? 0, p.z), quat.setFromEuler(eul.set(0, p.rotY ?? 0, 0)), scl.set(sx, sy, sz));
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, col.setHex(p.color ?? color));
  });
  return finish(mesh, name, opts);
}

/** One ordinary mesh. */
export function single(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, opts: Options = {}): THREE.Mesh {
  return finish(new THREE.Mesh(geometry, material), name, opts);
}

/** Draws on a 2D canvas and turns it into a texture. Returns null outside a browser (the Node tests). */
export function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Writes bold text centred at (cx, cy), shrinking the font until it fits maxWidth. Uses the system's own fonts. */
export function fitText(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxWidth: number, maxSize: number, color: string, spacing = 0): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.letterSpacing = `${spacing}px`;
  let size = maxSize;
  do {
    ctx.font = `bold ${size}px "Segoe UI", Arial, sans-serif`;
    size -= 2;
  } while (ctx.measureText(text).width > maxWidth && size > 8);
  ctx.fillText(text, cx, cy);
}

/** A w × h rectangle facing +z whose texture comes from one slot (u0..u1, v0..v1) of a shared atlas. */
export function atlasPlane(w: number, h: number, u0: number, v0: number, u1: number, v1: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}

/** A flat patch covering an axis-aligned area. */
export const areaFlat = (a: Area, color?: number): FlatSpec => ({
  x: (a.minX + a.maxX) / 2, z: (a.minZ + a.maxZ) / 2, w: a.maxX - a.minX, d: a.maxZ - a.minZ, color,
});

/** A box standing on an axis-aligned area. */
export const areaBox = (a: Area, h: number, y = 0, color?: number): BoxSpec => ({
  x: (a.minX + a.maxX) / 2, z: (a.minZ + a.maxZ) / 2, w: a.maxX - a.minX, d: a.maxZ - a.minZ, h, y, color,
});

/** Grows (or shrinks, if negative) an area by `by` on every side. */
export const grow = (a: Area, by: number): Area => ({ minX: a.minX - by, maxX: a.maxX + by, minZ: a.minZ - by, maxZ: a.maxZ + by });

/**
 * Two crossed boxes that stand in for a circle when blocking the player: exact at the four sides, a little
 * generous at the diagonals, much closer than the circle's bounding square.
 */
export const roundFootprint = (x: number, z: number, r: number): BoxSpec[] => [
  { x, z, w: 2 * r, d: 1.16 * r, h: 1 },
  { x, z, w: 1.16 * r, d: 2 * r, h: 1 },
];

/** Invisible solid boxes: collision only, for round or odd shapes whose own bounding box would be too big. */
export function blockers(name: string, specs: readonly BoxSpec[]): THREE.InstancedMesh {
  const mesh = boxes(name, specs, 0x000000, { solid: true });
  mesh.visible = false;
  return mesh;
}

/**
 * A roof over an area: a ridge along the longer side, sloping down to every side (hipped) or to the two
 * long sides with upright triangles at the ends (gabled). Position and normal only, ready to merge.
 */
export function roof(a: Area, baseY: number, rise: number, hipped: boolean): THREE.BufferGeometry {
  const w = a.maxX - a.minX;
  const d = a.maxZ - a.minZ;
  const cx = (a.minX + a.maxX) / 2;
  const cz = (a.minZ + a.maxZ) / 2;
  const top = baseY + rise;
  const inset = hipped ? Math.min(w, d) / 2 : 0;
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const nw = v(a.minX, baseY, a.minZ);
  const ne = v(a.maxX, baseY, a.minZ);
  const se = v(a.maxX, baseY, a.maxZ);
  const sw = v(a.minX, baseY, a.maxZ);
  const tris: THREE.Vector3[][] = [];
  if (w >= d) {
    const r0 = v(a.minX + inset, top, cz);
    const r1 = v(a.maxX - inset, top, cz);
    tris.push([nw, ne, r1], [nw, r1, r0], [sw, se, r1], [sw, r1, r0], [nw, sw, r0], [ne, se, r1]);
  } else {
    const r0 = v(cx, top, a.minZ + inset);
    const r1 = v(cx, top, a.maxZ - inset);
    tris.push([nw, sw, r1], [nw, r1, r0], [ne, se, r1], [ne, r1, r0], [nw, ne, r0], [sw, se, r1]);
  }
  // Wind every face so it faces away from the middle of the roof's base (that is, outwards).
  const mid = v(cx, baseY, cz);
  const n = new THREE.Vector3();
  const e = new THREE.Vector3();
  const out = new THREE.Vector3();
  const pos: number[] = [];
  for (const [p, q, r] of tris) {
    n.subVectors(q, p).cross(e.subVectors(r, p));
    out.set((p.x + q.x + r.x) / 3, (p.y + q.y + r.y) / 3, (p.z + q.z + r.z) / 3).sub(mid);
    const [b, c] = n.dot(out) >= 0 ? [q, r] : [r, q];
    pos.push(p.x, p.y, p.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A flat road `width` wide at height y along a line of (x, z) points, mitred at the bends so it keeps its width
 * through them. Faces up; position and normal only, ready to merge. Keep bends gentle: the mitre's point grows
 * without limit as a bend doubles back.
 */
export function roadStrip(points: readonly Point2[], width: number, y: number): THREE.BufferGeometry {
  // The unit normal of each segment, all on the same side of the road.
  const normals = points.slice(1).map(([x1, z1], k): Point2 => {
    const [x0, z0] = points[k];
    const len = Math.hypot(x1 - x0, z1 - z0);
    return [(z0 - z1) / len, (x1 - x0) / len];
  });
  // Centreline to edge at each point: half the width along the normal, or at a bend along the bisector of the
  // two normals and 1 / cos(half the turn) as far (the mitre). Both are (n0 + n1) * (width / 2) / (1 + n0 · n1).
  const across = points.map((_, k): Point2 => {
    const [ax, az] = normals[Math.max(k - 1, 0)];
    const [bx, bz] = normals[Math.min(k, normals.length - 1)];
    const s = width / 2 / (1 + ax * bx + az * bz);
    return [(ax + bx) * s, (az + bz) * s];
  });
  // Two triangles per segment, anticlockwise seen from above so they face up.
  const pos: number[] = [];
  for (let k = 1; k < points.length; k++) {
    const [px, pz] = points[k - 1];
    const [qx, qz] = points[k];
    const [ux, uz] = across[k - 1];
    const [vx, vz] = across[k];
    pos.push(px + ux, y, pz + uz, qx + vx, y, qz + vz, px - ux, y, pz - uz);
    pos.push(px - ux, y, pz - uz, qx + vx, y, qz + vz, qx - vx, y, qz - vz);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); // (0, 1, 0)
  return g;
}

/** One straight stretch of wall, from (x0, z0) to (x1, z1): along an axis, or at any angle. */
export interface WallRun {
  from: [number, number];
  to: [number, number];
}

export interface WallStyle {
  thickness: number;
  base: number; // height of the solid lower wall
  rail: number; // height of the railing on top
  pierEvery: number;
  pier: number; // pier width
  /** The lower wall and piers; white when left out. */
  color?: number;
  /** 'arched' (the front wall's, the default) or 'straight': plain bars between a top and a bottom rail. */
  pickets?: Pickets;
}

export type Pickets = 'arched' | 'straight';

const WALL_WHITE = 0xefeae0; // [photo]
const RAIL_BROWN = '#6e4430'; // [photo] railings on the walls
const railingMaterials = new Map<Pickets, THREE.Material>();

/**
 * Brown railings, one material per picket shape, shared by every wall that uses it. 'arched': pickets that rise to
 * a shallow arch in the middle of each panel. 'straight': plain bars between a top and a bottom rail.
 */
export function railings(pickets: Pickets = 'arched'): THREE.Material {
  const known = railingMaterials.get(pickets);
  if (known) return known;
  const tex = canvasTexture(128, 64, (ctx) => {
    ctx.fillStyle = RAIL_BROWN;
    ctx.fillRect(0, 58, 128, 6);
    if (pickets === 'straight') {
      ctx.fillRect(0, 2, 128, 5);
      for (let x = 3; x < 128; x += 11) ctx.fillRect(x, 2, 4, 62);
      return;
    }
    for (let x = 3; x < 128; x += 12) {
      const top = 64 - (34 + 26 * Math.sin((Math.PI * (x + 2)) / 128));
      ctx.fillRect(x, top, 5, 64 - top);
    }
  });
  const material = tex ? lambert({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide }) : lambert({ color: RAIL_BROWN });
  railingMaterials.set(pickets, material);
  return material;
}

/**
 * White walls with piers and brown railings along straight runs. The lower wall and the piers are solid.
 * Three draw calls however many runs there are along the axes, two more for any at an angle.
 */
export function railingWalls(scene: THREE.Scene, name: string, runs: readonly WallRun[], s: WallStyle): void {
  const bases: BoxSpec[] = [];
  const piers: BoxSpec[] = [];
  const panels: BoxSpec[] = [];
  const slanted: WallRun[] = [];
  for (const run of runs) {
    const { from: [x0, z0], to: [x1, z1] } = run;
    if (x0 !== x1 && z0 !== z1) {
      slanted.push(run);
      continue;
    }
    const alongX = z0 === z1;
    const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    if (len < 0.01) continue;
    const dir = alongX ? Math.sign(x1 - x0) : Math.sign(z1 - z0);
    const at = (t: number) => (alongX ? { x: x0 + dir * t, z: z0 } : { x: x0, z: z0 + dir * t });
    const n = Math.max(1, Math.round(len / s.pierEvery));
    const step = len / n;
    bases.push({ ...at(len / 2), w: alongX ? len : s.thickness, d: alongX ? s.thickness : len, h: s.base });
    for (let k = 0; k <= n; k++) {
      piers.push({ ...at(k * step), w: s.pier, d: s.pier, h: s.base + s.rail + 0.15 });
      if (k < n) {
        const span = step - s.pier;
        panels.push({ ...at((k + 0.5) * step), w: alongX ? span : 0.04, d: alongX ? 0.04 : span, h: s.rail, y: s.base });
      }
    }
  }
  scene.add(boxes(`${name} base`, bases, s.color ?? WALL_WHITE, { solid: true }));
  scene.add(boxes(`${name} piers`, piers, s.color ?? WALL_WHITE, { solid: true }));
  scene.add(boxes(`${name} railings`, panels, 0xffffff, { material: railings(s.pickets) }));
  if (slanted.length) slantedRailingWalls(scene, name, slanted, s);
}

/**
 * The same wall along runs at an angle: the boxes turned and merged, kept solid by an outline round each run
 * (userData.solidRings, walls.ts) rather than by their bounding boxes, which would block a wide square.
 */
function slantedRailingWalls(scene: THREE.Scene, name: string, runs: readonly WallRun[], s: WallStyle): void {
  const solid: THREE.BufferGeometry[] = [];
  const rails: THREE.BufferGeometry[] = [];
  const rings: number[][] = [];
  for (const { from: [x0, z0], to: [x1, z1] } of runs) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 0.01) continue;
    const [tx, tz] = [(x1 - x0) / len, (z1 - z0) / len];
    const yaw = Math.atan2(-tz, tx); // turns +x onto the run
    const piece = (w: number, h: number, d: number, along: number, y: number) =>
      new THREE.BoxGeometry(w, h, d).translate(0, y + h / 2, 0).rotateY(yaw).translate(x0 + tx * along, 0, z0 + tz * along);
    const n = Math.max(1, Math.round(len / s.pierEvery));
    const step = len / n;
    solid.push(piece(len, s.base, s.thickness, len / 2, 0));
    for (let k = 0; k <= n; k++) {
      solid.push(piece(s.pier, s.base + s.rail + 0.15, s.pier, k * step, 0));
      if (k < n) rails.push(piece(step - s.pier, s.rail, 0.04, (k + 0.5) * step, s.base));
    }
    // The base strip, out to the piers' faces and past the ends by half a pier.
    const r = s.pier / 2;
    const [nx, nz] = [-tz * r, tx * r];
    const [ax, az, bx, bz] = [x0 - tx * r, z0 - tz * r, x1 + tx * r, z1 + tz * r];
    rings.push([ax + nx, az + nz, bx + nx, bz + nz, bx - nx, bz - nz, ax - nx, az - nz]);
  }
  if (!solid.length) return;
  const walls = single(`${name} slanted`, mergeGeometries(solid), lambert({ color: s.color ?? WALL_WHITE }));
  walls.userData.solidRings = rings;
  scene.add(walls);
  scene.add(single(`${name} slanted railings`, mergeGeometries(rails), railings(s.pickets)));
}

/** Repeatable pseudo-random numbers, so the scene is identical on every run (fair benchmarks). */
export function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
