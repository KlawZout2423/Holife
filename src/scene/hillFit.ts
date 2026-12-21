// Gets the level town ready to be drawn on the hills (hills.ts, hillShader.ts). Only corners are raised, so anything
// long and flat would stay straight between its corners and cut through a rise or bridge a dip: a road, a lawn, a
// compound wall. Here those are cut along the ground's own triangles, and every piece then lies on one of them.
// Runs once, after the world is built and everything that reads its shapes (colliders.ts, ground.ts, the lamps) has.
//
// Whatever lies on the ground must follow it to the millimetre: the layers are 1 cm apart (kit.ts LAYER) and would show
// through each other. Whatever stands may be a couple of centimetres out. What moves is left alone: it is short.
import * as THREE from 'three';
import { hillsNow, type Corner, type Hills } from './hills.ts';
import { groundMaterial } from './nature.ts';

/** Lower than this (m), it lies on the ground. */
const LYING = 0.4;
/** How far it may part from the ground between its corners (m): lying on it, and standing on it. */
const SLACK = { lying: 0.002, standing: 0.025 };
/** Things shorter than this (m) can't part from it by as much. */
const SHORT = { lying: 0.15, standing: 0.6 };
/** Instances of shapes with more triangles than this are whole objects (a stall, a lamp), not slabs and boxes: left alone. */
const SIMPLE = 24;

export interface FitReport {
  /** Triangles before and after in everything that was cut, and the ground's own. */
  before: number;
  after: number;
  ground: number;
  meshes: number;
}

/** For what loads once the town is up: the same for everything under `root`. Nothing to do in a level town. */
export function fitLate(root: THREE.Object3D): void {
  const hills = hillsNow();
  if (hills) fitToHills(root, hills);
}

export function fitToHills(scene: THREE.Object3D, hills: Hills): FitReport {
  const report: FitReport = { before: 0, after: 0, ground: 0, meshes: 0 };
  scene.updateMatrixWorld(true);
  const all: THREE.Object3D[] = [];
  scene.traverseVisible((o) => {
    all.push(o);
  });
  for (const o of all) {
    const mesh = o as THREE.Mesh;
    if (o.name === 'wires' && (o as THREE.LineSegments).isLineSegments) hangWires(o as THREE.LineSegments, hills);
    if (!mesh.isMesh || (o as THREE.SkinnedMesh).isSkinnedMesh || (o as THREE.BatchedMesh).isBatchedMesh) continue;
    if (o.name === 'ground') {
      report.ground = groundTiles(mesh, hills);
      continue;
    }
    if (o.userData.hillFitted) continue;
    if ((mesh.material as THREE.ShaderMaterial).isShaderMaterial) continue;
    if ((o as THREE.InstancedMesh).isInstancedMesh) {
      // kit.ts marks its own (boxes, flats, placed), which never move; the others are shadows, lamp light and cars
      if ('paint' in o.userData) fitInstances(o as THREE.InstancedMesh, hills, report);
      else softenPatches(o as THREE.InstancedMesh);
      continue;
    }
    const cut = cutGeometry(mesh.geometry, mesh.matrixWorld, hills);
    if (!cut) continue;
    count(report, mesh.geometry, cut);
    mesh.geometry = cut;
  }
  return report;
}

const triangles = (g: THREE.BufferGeometry) => (g.getIndex()?.count ?? g.getAttribute('position').count) / 3;

function count(report: FitReport, before: THREE.BufferGeometry, after: THREE.BufferGeometry): void {
  report.before += triangles(before);
  report.after += triangles(after);
  report.meshes++;
}

// --- the ground itself ----------------------------------------------------------------------------------------------

/** The bare earth: the one big rectangle becomes the hills' own triangles, a mesh for every starting square. */
function groundTiles(plane: THREE.Mesh, hills: Hills): number {
  const { minX, minZ, cell, cols, rows, tile } = hills.grid;
  const material = plane.material ?? groundMaterial('earth');
  const group = new THREE.Group();
  group.name = 'ground on the hills';
  let total = 0;
  const local = new Map<number, number>();
  for (let tj = 0; tj < (rows - 1) / tile; tj++) {
    for (let ti = 0; ti < (cols - 1) / tile; ti++) {
      local.clear();
      const pos: number[] = [];
      const index: number[] = [];
      for (const v of hills.triangles(ti, tj)) {
        let k = local.get(v);
        if (k === undefined) {
          k = local.size;
          local.set(v, k);
          pos.push(minX + (v % cols) * cell, 0, minZ + Math.floor(v / cols) * cell);
        }
        index.push(k);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(index);
      const mesh = new THREE.Mesh(g, material);
      mesh.name = 'ground';
      mesh.userData = plane.userData;
      group.add(mesh);
      total += index.length / 3;
    }
  }
  plane.parent?.add(group);
  plane.removeFromParent();
  return total;
}

// --- cutting --------------------------------------------------------------------------------------------------------

/**
 * A geometry with the triangles that would part from the ground cut along it; null if none would. Every attribute is
 * carried across the cuts. The triangles left whole keep their own corners.
 */
export function cutGeometry(g: THREE.BufferGeometry, toWorld: THREE.Matrix4 | null, hills: Hills): THREE.BufferGeometry | null {
  const pos = g.getAttribute('position');
  if (!pos) return null;
  const idx = g.getIndex();
  const corners = idx ? idx.count : pos.count;
  const still = !toWorld || isIdentity(toWorld);
  const turned = toWorld !== null && toWorld.determinant() < 0; // a mirrored model: its triangles run the other way round
  const n = pos.count;
  const at = new Float64Array(n * 3);
  const p = new THREE.Vector3();
  for (let v = 0; v < n; v++) {
    p.fromBufferAttribute(pos, v);
    if (!still) p.applyMatrix4(toWorld!);
    at[v * 3] = p.x;
    at[v * 3 + 1] = p.y;
    at[v * 3 + 2] = p.z;
  }
  const vertex = (k: number) => (idx ? idx.getX(k) : k);

  const index: number[] = [];
  const from: number[] = []; // for each new corner, the three it lies between...
  const share: number[] = []; // ...how much of the second and the third it is...
  const place: number[] = []; // ...and where it is in the world
  const groups: { start: number; count: number; materialIndex?: number }[] = [];
  let made = 0;
  let any = false;

  const cut = (a: number, b: number, c: number) => {
    const known = new Map<Corner, number>();
    const corner = (v: number, sb: number, sc: number): Corner => {
      const k = [at[v * 3], at[v * 3 + 1], at[v * 3 + 2], sb, sc];
      known.set(k, v);
      return k;
    };
    const id = (k: Corner): number => {
      let v = known.get(k);
      if (v === undefined) {
        v = n + made++;
        known.set(k, v);
        from.push(a, b, c);
        share.push(k[3], k[4]);
        place.push(k[0], k[1], k[2]);
      }
      return v;
    };
    hills.cut([corner(a, 0, 0), corner(b, 1, 0), corner(c, 0, 1)], (piece) => {
      const first = id(piece[0]);
      for (let k = 2; k < piece.length; k++) index.push(first, id(piece[k - 1]), id(piece[k]));
    });
  };

  const parts = g.groups.length ? g.groups : [{ start: 0, count: corners, materialIndex: undefined }];
  for (const part of parts) {
    const start = index.length;
    const end = Math.min(corners, part.start + part.count);
    for (let k = part.start; k + 2 < end; ) {
      const [a, b, c] = [vertex(k), vertex(k + 1), vertex(k + 2)];
      // The two halves of a rectangle are cut together or not at all, so no gap opens between them.
      const pair = k + 5 < end && shareSide(at, a, b, c, vertex(k + 3), vertex(k + 4), vertex(k + 5));
      const bends = (p: number, q: number, r: number) => (turned ? partsFrom(at, p, r, q, hills) : partsFrom(at, p, q, r, hills));
      const must = bends(a, b, c) || (pair && bends(vertex(k + 3), vertex(k + 4), vertex(k + 5)));
      for (let t = 0; t < (pair ? 2 : 1); t++, k += 3) {
        const [u, v, w] = [vertex(k), vertex(k + 1), vertex(k + 2)];
        if (must) cut(u, v, w);
        else index.push(u, v, w);
      }
      any ||= must;
    }
    groups.push({ start, count: index.length - start, materialIndex: part.materialIndex });
  }
  if (!any) return null;

  const out = new THREE.BufferGeometry();
  out.name = g.name;
  out.userData = g.userData;
  for (const [name, a] of Object.entries(g.attributes)) {
    const size = a.itemSize;
    const old = a as THREE.BufferAttribute;
    const array = new (old.array.constructor as new (length: number) => THREE.TypedArray)((n + made) * size);
    for (let v = 0; v < n; v++) for (let s = 0; s < size; s++) array[v * size + s] = raw(a, v, s);
    const whole = !(array instanceof Float32Array || array instanceof Float64Array);
    for (let m = 0; m < made; m++) {
      for (let s = 0; s < size; s++) {
        let value: number;
        if (name === 'position' && still && !whole) value = place[m * 3 + s];
        else {
          const [va, vb, vc] = [raw(a, from[m * 3], s), raw(a, from[m * 3 + 1], s), raw(a, from[m * 3 + 2], s)];
          value = va + (vb - va) * share[m * 2] + (vc - va) * share[m * 2 + 1];
        }
        array[(n + m) * size + s] = whole ? Math.round(value) : value;
      }
    }
    out.setAttribute(name, new THREE.BufferAttribute(array, size, old.normalized));
  }
  out.setIndex(index);
  if (g.groups.length) for (const q of groups) out.addGroup(q.start, q.count, q.materialIndex);
  return out;
}

/** A value as it is stored, not scaled to -1..1 as getComponent gives it for a normalised attribute. */
const raw = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, v: number, s: number): number =>
  (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute
    ? (a as THREE.InterleavedBufferAttribute).data.array[v * (a as THREE.InterleavedBufferAttribute).data.stride + (a as THREE.InterleavedBufferAttribute).offset + s]
    : (a as THREE.BufferAttribute).array[v * a.itemSize + s];

const isIdentity = (m: THREE.Matrix4) => m.elements.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-9);

/** Whether two triangles share two corners. */
function shareSide(at: Float64Array, a: number, b: number, c: number, d: number, e: number, f: number): boolean {
  let same = 0;
  for (const p of [a, b, c]) {
    for (const q of [d, e, f]) {
      if (p === q || (Math.abs(at[p * 3] - at[q * 3]) < 1e-4 && Math.abs(at[p * 3 + 1] - at[q * 3 + 1]) < 1e-4 && Math.abs(at[p * 3 + 2] - at[q * 3 + 2]) < 1e-4)) {
        same++;
        break;
      }
    }
  }
  return same === 2;
}

/** Whether a triangle would part from the ground somewhere between its corners by more than it may. */
function partsFrom(at: Float64Array, a: number, b: number, c: number, hills: Hills): boolean {
  const [ax, ay, az] = [at[a * 3], at[a * 3 + 1], at[a * 3 + 2]];
  const [bx, by, bz] = [at[b * 3], at[b * 3 + 1], at[b * 3 + 2]];
  const [cx, cy, cz] = [at[c * 3], at[c * 3 + 1], at[c * 3 + 2]];
  const kind = Math.max(ay, by, cy) < LYING ? 'lying' : 'standing';
  if (kind === 'lying' && (bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 0) return false; // the underside of a box: never seen
  const [x0, x1] = [Math.min(ax, bx, cx), Math.max(ax, bx, cx)];
  const [z0, z1] = [Math.min(az, bz, cz), Math.max(az, bz, cz)];
  const long = Math.max(x1 - x0, z1 - z0);
  if (long < SHORT[kind]) return false;
  const slack = SLACK[kind];
  const { low, high } = hills.range((x0 + x1) / 2, (z0 + z1) / 2, long / 2);
  if (high - low < slack) return false; // on a level plot
  const [ha, hb, hc] = [hills.at(ax, az), hills.at(bx, bz), hills.at(cx, cz)];
  // Every metre or so across it. Something very big is not worth the looking: cutting it is cheap if it is flat.
  const n = Math.min(24, Math.max(2, Math.ceil(long / 0.9)));
  if (long > 60 && kind === 'lying') return true;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= n - i; j++) {
      const [u, v] = [i / n, j / n];
      const w = 1 - u - v;
      if (Math.abs(hills.at(ax * w + bx * u + cx * v, az * w + bz * u + cz * v) - (ha * w + hb * u + hc * v)) > slack) return true;
    }
  }
  return false;
}

// --- instances ------------------------------------------------------------------------------------------------------

/**
 * Slabs and boxes drawn as many copies of one: the copies that need it become a mesh of their own, cut to fit and hung
 * under the original (so it hides and shows with it); the rest stay as they are.
 */
function fitInstances(mesh: THREE.InstancedMesh, hills: Hills, report: FitReport): void {
  const unit = mesh.geometry;
  if (triangles(unit) > SIMPLE) return;
  const pos = unit.getAttribute('position');
  const idx = unit.getIndex();
  const corners = idx ? idx.count : pos.count;
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const at = new Float64Array(pos.count * 3);
  const chosen: number[] = [];
  for (let k = 0; k < mesh.count; k++) {
    mesh.getMatrixAt(k, m);
    m.premultiply(mesh.matrixWorld);
    for (let v = 0; v < pos.count; v++) {
      p.fromBufferAttribute(pos, v).applyMatrix4(m);
      at[v * 3] = p.x;
      at[v * 3 + 1] = p.y;
      at[v * 3 + 2] = p.z;
    }
    for (let t = 0; t + 2 < corners; t += 3) {
      const [a, b, c] = idx ? [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)] : [t, t + 1, t + 2];
      if (!partsFrom(at, a, b, c, hills)) continue;
      chosen.push(k);
      break;
    }
  }
  if (!chosen.length) return;

  // Those copies as one ordinary mesh, coloured corner by corner as the copies were each coloured whole.
  const n = pos.count;
  const g = new THREE.BufferGeometry();
  const turn = new THREE.Matrix3();
  const own = unit.getAttribute('color') as THREE.BufferAttribute | undefined;
  const tint = new THREE.Color();
  for (const [name, a] of Object.entries(unit.attributes)) {
    const array = new Float32Array(chosen.length * n * a.itemSize);
    chosen.forEach((k, i) => {
      mesh.getMatrixAt(k, m);
      turn.getNormalMatrix(m);
      for (let v = 0; v < n; v++) {
        const o = (i * n + v) * a.itemSize;
        if (name === 'position' || name === 'normal') {
          p.fromBufferAttribute(a, v);
          if (name === 'position') p.applyMatrix4(m);
          else p.applyNormalMatrix(turn);
          p.toArray(array, o);
        } else for (let s = 0; s < a.itemSize; s++) array[o + s] = a.getComponent(v, s);
      }
    });
    g.setAttribute(name, new THREE.BufferAttribute(array, a.itemSize));
  }
  const material = mesh.material as THREE.Material;
  if (mesh.instanceColor) {
    const array = new Float32Array(chosen.length * n * 3);
    chosen.forEach((k, i) => {
      mesh.getColorAt(k, tint);
      for (let v = 0; v < n; v++) {
        const o = (i * n + v) * 3;
        const mixed = own && material.vertexColors;
        array[o] = tint.r * (mixed ? own.getX(v) : 1);
        array[o + 1] = tint.g * (mixed ? own.getY(v) : 1);
        array[o + 2] = tint.b * (mixed ? own.getZ(v) : 1);
      }
    });
    g.setAttribute('color', new THREE.BufferAttribute(array, 3));
  }
  const list: number[] = [];
  for (let i = 0; i < chosen.length; i++) for (let k = 0; k < corners; k++) list.push(i * n + (idx ? idx.getX(k) : k));
  g.setIndex(list);
  const fitted = cutGeometry(g, mesh.matrixWorld, hills) ?? g;
  count(report, g, fitted);
  const piece = new THREE.Mesh(fitted, mesh.instanceColor ? coloured(material) : material);
  piece.name = mesh.name;
  piece.renderOrder = mesh.renderOrder;
  piece.matrixAutoUpdate = false; // where the original is
  piece.userData.fitted = true;

  // Close the gaps they leave.
  const gone = new Set(chosen);
  let kept = 0;
  for (let k = 0; k < mesh.count; k++) {
    if (gone.has(k)) continue;
    if (kept !== k) {
      mesh.getMatrixAt(k, m);
      mesh.setMatrixAt(kept, m);
      if (mesh.instanceColor) {
        mesh.getColorAt(k, tint);
        mesh.setColorAt(kept, tint);
      }
    }
    kept++;
  }
  mesh.count = kept;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.boundingSphere = null;
  mesh.boundingBox = null;
  mesh.add(piece);
}

/** The corners of a patch of light or shadow are no farther apart than this (m), if that takes no more than so many. */
const PATCH = { step: 1.3, most: 10 };

/**
 * Shadows and pools of light lie on the ground as single squares, and some move about on it: they can't be cut to it,
 * so they get corners enough to bend with it wherever they are.
 */
function softenPatches(mesh: THREE.InstancedMesh): void {
  const g = mesh.geometry as THREE.PlaneGeometry;
  if (g.type !== 'PlaneGeometry' || g.getAttribute('position').count !== 4) return;
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  if (max.y - min.y > 1e-6) return; // upright: a glow
  let [wide, deep] = [0, 0];
  const m = new THREE.Matrix4();
  const [x, y, z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let k = 0; k < mesh.count; k++) {
    mesh.getMatrixAt(k, m);
    m.extractBasis(x, y, z);
    [wide, deep] = [Math.max(wide, x.length()), Math.max(deep, z.length())];
  }
  const parts = (size: number) => Math.min(PATCH.most, Math.max(2, Math.ceil(size / PATCH.step)));
  // some are put away at no size at all until they are wanted, and then used as they were made
  const [w, d] = [max.x - min.x, max.z - min.z];
  mesh.geometry = new THREE.PlaneGeometry(w, d, parts(w * (wide || 1)), parts(d * (deep || 1)))
    .rotateX(-Math.PI / 2)
    .translate((min.x + max.x) / 2, min.y, (min.z + max.z) / 2);
}

const colouredCopies = new WeakMap<THREE.Material, THREE.Material>();

/** The same material taking its colours from the corners. */
function coloured(material: THREE.Material): THREE.Material {
  if (material.vertexColors) return material;
  let copy = colouredCopies.get(material);
  if (!copy) {
    copy = material.clone();
    copy.vertexColors = true;
    // clone() leaves these out
    copy.onBeforeCompile = material.onBeforeCompile;
    copy.customProgramCacheKey = material.customProgramCacheKey;
    colouredCopies.set(material, copy);
  }
  return copy;
}

// --- wires ----------------------------------------------------------------------------------------------------------

/**
 * A wire hangs from its poles, not from the ground: what the ground does between them is taken off again. A wire is a
 * chain of short lines; it is held wherever it is higher than on both sides (a pole between two sagging spans) and at
 * the chain's ends.
 */
export function hangWires(wires: THREE.LineSegments, hills: Hills): void {
  const pos = wires.geometry.getAttribute('position') as THREE.BufferAttribute;
  if (wires.geometry.getIndex() || !isIdentity(wires.matrixWorld)) return;
  const X = (v: number) => pos.getX(v);
  const Y = (v: number) => pos.getY(v);
  const Z = (v: number) => pos.getZ(v);
  const lifted = new Float64Array(pos.count);
  const same = (p: number, q: number) => Math.abs(X(p) - X(q)) + Math.abs(Y(p) - Y(q)) + Math.abs(Z(p) - Z(q)) < 1e-3;
  for (let s = 0; s < pos.count; ) {
    // one span: the lines from s up to where the wire is next held
    let e = s;
    while (e + 2 < pos.count && same(e + 1, e + 2) && !(Y(e + 1) > Y(e) + 1e-4 && Y(e + 3) < Y(e + 2) - 1e-4)) e += 2;
    const [a, b] = [s, e + 1];
    const [ha, hb] = [hills.at(X(a), Z(a)), hills.at(X(b), Z(b))];
    const [dx, dz] = [X(b) - X(a), Z(b) - Z(a)];
    const l2 = dx * dx + dz * dz || 1;
    for (let v = a; v <= b; v++) {
      const t = ((X(v) - X(a)) * dx + (Z(v) - Z(a)) * dz) / l2;
      lifted[v] = ha + (hb - ha) * t - hills.at(X(v), Z(v));
    }
    s = e + 2;
  }
  for (let v = 0; v < pos.count; v++) pos.setY(v, Y(v) + lifted[v]);
  pos.needsUpdate = true;
  wires.geometry.computeBoundingSphere();
}
