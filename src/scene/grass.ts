// Grass you can see the blades of, round the player: tufts on every lawn, the odd weed on bare earth, none on
// roads, paths, paving or inside anything. A fixed number of tufts is laid out in a circle round the player
// and laid out again every few metres; each tuft's place comes from its 1 m square of ground, so tufts that
// stay in the circle stay put and only the edge changes, where they are shrunk to nothing anyway.
// [photo] campus lawns; [guess] density, height, colours.
import * as THREE from 'three';
import type { Rect } from '../collision.ts';
import { lambert } from './kit.ts';
import { windTime } from './nature.ts';
import type { Point2 } from './layout.ts';

/** What grows on each 1 m square of ground. */
export const GROWTH = { bare: 0, weeds: 1, lawn: 2 } as const;

/** A map of the ground in 1 m squares: lawn, bare earth with the odd weed, or nothing (roads, floors). */
export class GrassMask {
  readonly minX: number;
  readonly minZ: number;
  readonly width: number;
  readonly depth: number;
  readonly cells: Uint8Array;

  /** Covers `area`, everything starting as bare earth with weeds. */
  constructor(area: Rect) {
    this.minX = Math.floor(area.minX);
    this.minZ = Math.floor(area.minZ);
    this.width = Math.ceil(area.maxX) - this.minX;
    this.depth = Math.ceil(area.maxZ) - this.minZ;
    this.cells = new Uint8Array(this.width * this.depth).fill(GROWTH.weeds);
  }

  /** What grows at (x, z); bare outside the map. */
  at(x: number, z: number): number {
    const i = Math.floor(x) - this.minX;
    const j = Math.floor(z) - this.minZ;
    if (i < 0 || j < 0 || i >= this.width || j >= this.depth) return GROWTH.bare;
    return this.cells[j * this.width + i];
  }

  /** Sets every square whose middle is inside the ring. */
  fillRing(ring: readonly number[], value: number): void {
    let [z0, z1] = [Infinity, -Infinity];
    for (let i = 1; i < ring.length; i += 2) [z0, z1] = [Math.min(z0, ring[i]), Math.max(z1, ring[i])];
    for (let j = Math.max(0, Math.floor(z0) - this.minZ); j <= Math.min(this.depth - 1, Math.ceil(z1) - this.minZ); j++) {
      const z = this.minZ + j + 0.5;
      const xs: number[] = [];
      for (let a = 0, b = ring.length - 2; a < ring.length; b = a, a += 2) {
        const [za, zb] = [ring[a + 1], ring[b + 1]];
        if (za > z !== zb > z) xs.push(ring[a] + ((z - za) / (zb - za)) * (ring[b] - ring[a]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil(xs[k] - 0.5) - this.minX);
        const i1 = Math.min(this.width - 1, Math.floor(xs[k + 1] - 0.5) - this.minX);
        for (let i = i0; i <= i1; i++) this.cells[j * this.width + i] = value;
      }
    }
  }

  /** Sets every square that the rectangle, grown by `margin`, touches. */
  fillRect(r: Rect, value: number, margin = 0): void {
    for (let j = Math.max(0, Math.floor(r.minZ - margin) - this.minZ); j <= Math.min(this.depth - 1, Math.floor(r.maxZ + margin) - this.minZ); j++) {
      for (let i = Math.max(0, Math.floor(r.minX - margin) - this.minX); i <= Math.min(this.width - 1, Math.floor(r.maxX + margin) - this.minX); i++) {
        this.cells[j * this.width + i] = value;
      }
    }
  }

  /** Sets every square within width / 2 of the line. */
  fillLine(line: readonly Point2[], width: number, value: number): void {
    const h = width / 2;
    for (let k = 1; k < line.length; k++) {
      const [ax, az] = line[k - 1];
      const [bx, bz] = line[k];
      const [ex, ez] = [bx - ax, bz - az];
      const len2 = ex * ex + ez * ez || 1;
      for (let j = Math.max(0, Math.floor(Math.min(az, bz) - h) - this.minZ); j <= Math.min(this.depth - 1, Math.floor(Math.max(az, bz) + h) - this.minZ); j++) {
        const z = this.minZ + j + 0.5;
        for (let i = Math.max(0, Math.floor(Math.min(ax, bx) - h) - this.minX); i <= Math.min(this.width - 1, Math.floor(Math.max(ax, bx) + h) - this.minX); i++) {
          const x = this.minX + i + 0.5;
          const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2));
          if (Math.hypot(x - ax - t * ex, z - az - t * ez) <= h + 0.5) this.cells[j * this.width + i] = value;
        }
      }
    }
  }

  /** Sets every square within r of (x, z). */
  fillDisc(x: number, z: number, r: number, value: number): void {
    this.fillLine([[x, z], [x, z]], 2 * r, value);
  }
}

// ---------------------------------------------------------------------------------------------------------

/** Quick, repeatable random numbers from a square's coordinates and a counter: 0..1. */
function hash(i: number, j: number, k: number): number {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * One tuft: seven thin blades leaning out, the lawn's own shade at the foot and paler at the tip. Base at y = 0,
 * 0.16–0.38 m tall. Every blade is two triangles back to back, both lit as if facing up like the ground: a
 * double-sided material would light the back of each blade from below, by the brown ground bounce, and turn it
 * nearly black.
 */
function tuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const blades = 7;
  for (let k = 0; k < blades; k++) {
    const a = (k / blades) * Math.PI * 2 + hash(k, 1, 7) * 0.8;
    const r = 0.03 + hash(k, 2, 7) * 0.07;
    const h = 0.16 + hash(k, 3, 7) * 0.22;
    const lean = 0.05 + hash(k, 4, 7) * 0.12;
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    const [sx, sz] = [-cz * 0.03, cx * 0.03]; // half the blade's width at its foot
    const left = [cx * r - sx, 0, cz * r - sz];
    const right = [cx * r + sx, 0, cz * r + sz];
    const tip = [cx * (r + lean), h, cz * (r + lean)];
    pos.push(...left, ...right, ...tip, ...right, ...left, ...tip);
    for (let side = 0; side < 2; side++) col.push(0.8, 0.84, 0.8, 0.8, 0.84, 0.8, 1.12, 1.1, 0.98);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); // lit like the ground under it
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

const LAWN_GREENS = [0x5b8336, 0x52792f, 0x66903c, 0x74954a, 0x4b712c]; // the greens of the lawn texture
const WEED_GREENS = [0x7d8a3e, 0x8a9046, 0x6e7d38];

export class GrassField {
  readonly mesh: THREE.InstancedMesh;
  private readonly mask: GrassMask;
  private readonly radius: number;
  private cx = Infinity;
  private cz = Infinity;

  /** Up to `capacity` tufts within `radius` metres of the player. */
  constructor(scene: THREE.Scene, mask: GrassMask, radius = 22, capacity = 9000) {
    this.mask = mask;
    this.radius = radius;
    const material = lambert({ vertexColors: true });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.windTime = windTime;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float windTime;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float gPhase = instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.7;
        float gBend = transformed.y * transformed.y * 0.5;
        transformed.x += gBend * (sin(windTime * 2.1 + gPhase) + 0.4 * sin(windTime * 4.3 + gPhase * 2.0));
        transformed.z += gBend * 0.6 * cos(windTime * 1.7 + gPhase);`,
      );
    };
    material.customProgramCacheKey = () => 'grass-tufts';
    this.mesh = new THREE.InstancedMesh(tuftGeometry(), material, capacity);
    this.mesh.name = 'grass tufts';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false; // it is always round the player
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.mesh);
  }

  /** Call every frame with the player's position; lays the tufts out again once it has moved 3 m. */
  update(x: number, z: number): void {
    if (Math.hypot(x - this.cx, z - this.cz) < 3) return;
    this.cx = x;
    this.cz = z;
    const r = this.radius;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    const cap = this.mesh.instanceMatrix.count;
    let n = 0;
    for (let j = Math.floor(z - r); j <= Math.floor(z + r) && n < cap; j++) {
      for (let i = Math.floor(x - r); i <= Math.floor(x + r) && n < cap; i++) {
        const ground = this.mask.at(i + 0.5, j + 0.5);
        if (ground === GROWTH.bare) continue;
        const tufts = ground === GROWTH.lawn ? 5 : hash(i, j, 99) < 0.1 ? 1 : 0;
        for (let k = 0; k < tufts && n < cap; k++) {
          const tx = i + hash(i, j, k * 3);
          const tz = j + hash(i, j, k * 3 + 1);
          const d = Math.hypot(tx - x, tz - z);
          if (d > r) continue;
          const fade = Math.min(1, (r - d) / (r * 0.3)); // shrink to nothing at the edge of the circle
          const size = (0.7 + hash(i, j, k * 3 + 2) * 0.7) * fade * (ground === GROWTH.lawn ? 1 : 1.3);
          q.setFromEuler(e.set(0, hash(i, j, k + 50) * 6.28, 0));
          m.compose(p.set(tx, 0, tz), q, s.set(size, size * (0.8 + hash(i, j, k + 60) * 0.5), size));
          this.mesh.setMatrixAt(n, m);
          const list = ground === GROWTH.lawn ? LAWN_GREENS : WEED_GREENS;
          this.mesh.setColorAt(n, c.setHex(list[Math.floor(hash(i, j, k + 70) * list.length)]));
          n++;
        }
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

