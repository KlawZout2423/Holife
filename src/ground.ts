// What people stand on. The flat layers are drawn a few centimetres apart so they don't flicker against each other
// (kit.ts LAYER: tarmac 0.06, paving 0.04, lawn 0.02, road lines 0.08, slabs over the gutters 0.09), and a person
// standing at y = 0 has their soles in the road. This reads the tops of everything low and flat in the scene once,
// after the world is built, into a half-metre grid of heights, so the player and the townspeople stand on the
// surface that is drawn under them (and step up onto a slab or a kerb).
import * as THREE from 'three';
import type { Rect } from './collision.ts';

/** Only tops this low count as ground: kerbs, slabs, steps, floors. Higher is furniture or walls. */
const HIGHEST = 0.35;
/**
 * ...except on a mesh marked `userData.floor` (a stage and its steps, the auditorium's raked seating): a floor people
 * climb onto, up to this high. The grid keeps heights in whole centimetres in a byte (2.49 m at most); the few
 * squares with a floor higher than that keep theirs in a small map beside it (GroundHeights `tall`).
 */
const FLOOR_HIGHEST = 40;
const BYTE_HIGHEST = 2.49;
const LOWEST = -0.05;
/** Grid squares, metres. */
const CELL = 0.5;

/**
 * What the ground is made of, for tyres (driving.ts TYRE_GRIP) and feet: tarmac, concrete (paving, slabs, floors),
 * bare earth (red laterite) or grass. A material says which with `userData.ground` (nature.ts groundMaterial and
 * pavementMaterial); any other flat top people stand on counts as concrete, and nothing drawn is the earth plane.
 */
export type GroundKind = 'asphalt' | 'concrete' | 'earth' | 'grass';
const KINDS: readonly GroundKind[] = ['earth', 'asphalt', 'concrete', 'earth', 'grass'];

function kindCode(mat: THREE.Material): number {
  const k = (mat.userData.ground ?? mat.userData.surface) as string | undefined;
  const i = KINDS.lastIndexOf(k as GroundKind); // (0 is kept for nothing drawn)
  return i > 0 ? i : mat.userData.surface === 'osm insides' ? 2 : 0;
}

/** One flat, upward-facing triangle at height y, and a key for what it looks like (for the flicker test). */
export interface FlatTop {
  y: number;
  look: string;
  /** False for road paint and markings: they are seen, but feet and wheels stay on the surface beneath. */
  walkable: boolean;
  contains(x: number, z: number): boolean;
}

/** What a surface looks like on screen: the same key means the same pixels, so overlapping copies can't flicker. */
function lookOf(m: THREE.Mesh, colour: string): string {
  const mat = m.material as THREE.MeshLambertMaterial;
  const key = typeof mat.customProgramCacheKey === 'function' ? mat.customProgramCacheKey() : '';
  return [mat.type, key, (mat.userData.surface as string | undefined) ?? '', mat.color?.getHexString() ?? '', mat.map?.uuid ?? '', colour].join('|');
}

/**
 * Calls `top` for every flat, upward-facing triangle between LOWEST and HIGHEST in the scene's visible, opaque
 * meshes, in world space. Skips batched meshes (trees) and instanced meshes with no flat face of their own (grass).
 */
function eachFlatTop(
  scene: THREE.Object3D,
  top: (p: number[], y: number, look: () => string, mat: THREE.Material, walkable: boolean) => void,
): void {
  scene.updateMatrixWorld(true);
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const world = new THREE.Matrix4();
  const one = new THREE.Matrix4();
  const ic = new THREE.Color();
  const vc = new THREE.Color();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.BatchedMesh).isBatchedMesh) return;
    // Vehicles are not ground: a keke's cab floor is the player's own business (player.ts floorAt).
    if (/^(parked cars|street vehicles)|keke/i.test(m.name)) return;
    let visible = true;
    for (let p: THREE.Object3D | null = m; p; p = p.parent) if (!p.visible) visible = false;
    const mat = m.material as THREE.Material;
    if (!visible || Array.isArray(m.material) || !mat.visible || mat.transparent || mat.alphaTest > 0) return;
    const g = m.geometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    const idx = g.index;
    const n = idx ? idx.count : pos.count;
    const inst = (m as unknown as THREE.InstancedMesh).isInstancedMesh ? (m as unknown as THREE.InstancedMesh) : null;
    if (inst && !hasFlatFace(g)) return;
    const col = g.getAttribute('color');
    const double = mat.side === THREE.DoubleSide;
    const highest = m.userData.floor === true ? FLOOR_HIGHEST : HIGHEST;
    const walkable = m.userData.paint !== true;
    for (let k = 0; k < (inst ? inst.count : 1); k++) {
      world.copy(m.matrixWorld);
      if (inst) world.multiply(one.fromArray(inst.instanceMatrix.array, k * 16));
      if (inst?.instanceColor) ic.fromArray(inst.instanceColor.array, k * 3);
      for (let t = 0; t + 2 < n; t += 3) {
        const a = idx ? idx.getX(t) : t;
        const b = idx ? idx.getX(t + 1) : t + 1;
        const c = idx ? idx.getX(t + 2) : t + 2;
        v[0].fromBufferAttribute(pos, a).applyMatrix4(world);
        const y = v[0].y;
        if (y > highest || y < LOWEST) continue;
        v[1].fromBufferAttribute(pos, b).applyMatrix4(world);
        v[2].fromBufferAttribute(pos, c).applyMatrix4(world);
        if (Math.abs(v[1].y - y) > 1e-4 || Math.abs(v[2].y - y) > 1e-4) continue;
        // y part of (v1 - v0) x (v2 - v0): positive when the front face looks up.
        const up = (v[1].z - v[0].z) * (v[2].x - v[0].x) - (v[1].x - v[0].x) * (v[2].z - v[0].z);
        if (Math.abs(up) < 1e-6 || (up < 0 && !double)) continue;
        top([v[0].x, v[0].z, v[1].x, v[1].z, v[2].x, v[2].z], y, () => {
          // White multiplies by nothing: it looks the same as no colour at all.
          let colour = inst?.instanceColor && ic.getHex() !== 0xffffff ? ic.getHexString() : '';
          if (col && vc.fromBufferAttribute(col as THREE.BufferAttribute, a).getHex() !== 0xffffff) colour += vc.getHexString();
          return lookOf(m, colour);
        }, mat, walkable);
      }
    }
  });
}

/** Does the geometry have a horizontal face of its own? (Instanced boxes and flats do; grass blades don't.) */
function hasFlatFace(g: THREE.BufferGeometry): boolean {
  const pos = g.getAttribute('position');
  const idx = g.index;
  const n = idx ? idx.count : pos.count;
  for (let t = 0; t + 2 < n; t += 3) {
    const [a, b, c] = [0, 1, 2].map((q) => (idx ? idx.getX(t + q) : t + q));
    const y = pos.getY(a);
    if (Math.abs(pos.getY(b) - y) < 1e-5 && Math.abs(pos.getY(c) - y) < 1e-5) return true;
  }
  return false;
}

/** Is (x, z) inside the triangle p = [ax, az, bx, bz, cx, cz] (either winding, edges included)? */
function inTriangle(p: readonly number[], x: number, z: number): boolean {
  const d1 = (x - p[2]) * (p[1] - p[3]) - (p[0] - p[2]) * (z - p[3]);
  const d2 = (x - p[4]) * (p[3] - p[5]) - (p[2] - p[4]) * (z - p[5]);
  const d3 = (x - p[0]) * (p[5] - p[1]) - (p[4] - p[0]) * (z - p[1]);
  const neg = d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9;
  const pos = d1 > 1e-9 || d2 > 1e-9 || d3 > 1e-9;
  return !(neg && pos);
}

/** The height of the ground anywhere, and what it's made of, from a grid of the scene's flat tops. */
export class GroundHeights {
  private readonly cm: Uint8Array;
  /** Squares whose top is a floor higher than a byte holds: centimetres above LOWEST, plus one. */
  private readonly tall = new Map<number, number>();
  /** KINDS index of the top surface in each square (0: nothing drawn, the earth plane). */
  private readonly kinds: Uint8Array;
  private readonly cols: number;
  private readonly rows: number;
  private readonly area: Rect;

  constructor(scene: THREE.Object3D, area: Rect) {
    this.area = area;
    this.cols = Math.ceil((area.maxX - area.minX) / CELL);
    this.rows = Math.ceil((area.maxZ - area.minZ) / CELL);
    // Centimetres above LOWEST, plus one; 0 = nothing drawn there (bare ground, y = 0).
    this.cm = new Uint8Array(this.cols * this.rows);
    this.kinds = new Uint8Array(this.cols * this.rows);
    eachFlatTop(scene, (p, y, _look, mat, walkable) => {
      if (!walkable) return;
      const kind = kindCode(mat);
      const span = Math.max(Math.abs(p[0] - p[2]), Math.abs(p[2] - p[4]), Math.abs(p[1] - p[3]), Math.abs(p[3] - p[5]));
      if (span > 400 && Math.abs(y) < 1e-3) return; // the ground plane under everything: 0 anyway
      const v = Math.round((y - LOWEST) * 100) + 1;
      const high = y > BYTE_HIGHEST;
      const i0 = Math.max(0, Math.floor((Math.min(p[0], p[2], p[4]) - area.minX) / CELL));
      const i1 = Math.min(this.cols - 1, Math.floor((Math.max(p[0], p[2], p[4]) - area.minX) / CELL));
      const j0 = Math.max(0, Math.floor((Math.min(p[1], p[3], p[5]) - area.minZ) / CELL));
      const j1 = Math.min(this.rows - 1, Math.floor((Math.max(p[1], p[3], p[5]) - area.minZ) / CELL));
      for (let j = j0; j <= j1; j++) {
        const z = area.minZ + (j + 0.5) * CELL;
        for (let i = i0; i <= i1; i++) {
          const k = j * this.cols + i;
          if ((high ? (this.tall.get(k) ?? 0) : this.cm[k]) >= v) continue;
          if (inTriangle(p, area.minX + (i + 0.5) * CELL, z)) {
            if (high) this.tall.set(k, v);
            else this.cm[k] = v;
            this.kinds[k] = kind;
          }
        }
      }
    });
  }

  /** What the top surface at (x, z) is made of. */
  kind(x: number, z: number): GroundKind {
    const i = Math.floor((x - this.area.minX) / CELL);
    const j = Math.floor((z - this.area.minZ) / CELL);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return 'earth';
    return KINDS[this.kinds[j * this.cols + i]];
  }

  /** True if any flat surface (floor, step, slab, road) was recorded at (x, z). */
  hasSurface(x: number, z: number): boolean {
    const i = Math.floor((x - this.area.minX) / CELL);
    const j = Math.floor((z - this.area.minZ) / CELL);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return false;
    const k = j * this.cols + i;
    return this.tall.has(k) || this.cm[k] !== 0;
  }

  /** Height of the walkable surface at (x, z): the top flat layer, slab or floor there; 0 where none is drawn. */
  at(x: number, z: number): number {
    const i = Math.floor((x - this.area.minX) / CELL);
    const j = Math.floor((z - this.area.minZ) / CELL);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return 0;
    const k = j * this.cols + i;
    const v = this.tall.get(k) ?? this.cm[k];
    return v === 0 ? 0 : Math.max(0, (v - 1) / 100 + LOWEST);
  }
}

/** Every flat top in the scene, indexed by 2 m square, for tests and diagnostics (slow; not used in the game). */
export function flatTops(scene: THREE.Object3D): { near(x: number, z: number): FlatTop[] } {
  const all: FlatTop[] = [];
  const grid = new Map<string, number[]>();
  eachFlatTop(scene, (p, y, look, _mat, walkable) => {
    const span = Math.max(Math.abs(p[0] - p[2]), Math.abs(p[2] - p[4]), Math.abs(p[1] - p[3]), Math.abs(p[3] - p[5]));
    if (span > 400) return; // the ground plane under everything: y = 0 anyway
    const t: FlatTop = { y, look: look(), walkable, contains: (x, z) => inTriangle(p, x, z) };
    const k = all.push(t) - 1;
    for (let gx = Math.floor(Math.min(p[0], p[2], p[4]) / 2); gx <= Math.floor(Math.max(p[0], p[2], p[4]) / 2); gx++) {
      for (let gz = Math.floor(Math.min(p[1], p[3], p[5]) / 2); gz <= Math.floor(Math.max(p[1], p[3], p[5]) / 2); gz++) {
        const key = `${gx},${gz}`;
        const list = grid.get(key);
        if (list) list.push(k);
        else grid.set(key, [k]);
      }
    }
  });
  return { near: (x, z) => (grid.get(`${Math.floor(x / 2)},${Math.floor(z / 2)}`) ?? []).map((k) => all[k]) };
}
