// What the follow camera must never end up behind: every solid thing that stands higher than the player's head
// (buildings by hand and from OSM, gatehouses, walls of the auditorium...). Walls are drawn one-sided, so a
// camera behind or inside one looks straight through it. camera.ts asks firstHit() for the line from the
// player's head to where it wants to be, and stops short of the first wall that line passes below the top of.
import * as THREE from 'three';

/** An outline on the ground ([x0, z0, x1, z1, ...], closed implicitly) and how high the thing on it stands. */
export interface Occluder {
  ring: readonly number[];
  top: number;
}

const key = (ix: number, iz: number) => (ix + 32768) * 65536 + (iz + 32768);

export class Occluders {
  /** ax, az, bx, bz, top for every side of every outline. */
  private readonly segs: Float64Array;
  private readonly cells = new Map<number, number[]>();
  private readonly seen: Uint32Array;
  private readonly cell: number;
  private stamp = 0;

  constructor(list: readonly Occluder[], cell = 16) {
    this.cell = cell;
    const count = list.reduce((n, o) => n + o.ring.length / 2, 0);
    this.segs = new Float64Array(count * 5);
    this.seen = new Uint32Array(Math.max(1, count));
    let s = 0;
    for (const { ring, top } of list) {
      for (let i = 0; i < ring.length; i += 2) {
        const j = (i + 2) % ring.length;
        const [ax, az, bx, bz] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
        this.segs.set([ax, az, bx, bz, top], s * 5);
        for (let ix = Math.floor(Math.min(ax, bx) / cell); ix <= Math.floor(Math.max(ax, bx) / cell); ix++) {
          for (let iz = Math.floor(Math.min(az, bz) / cell); iz <= Math.floor(Math.max(az, bz) / cell); iz++) {
            const k = key(ix, iz);
            const l = this.cells.get(k);
            if (l) l.push(s);
            else this.cells.set(k, [s]);
          }
        }
        s++;
      }
    }
  }

  /**
   * How far along the line from a to b (0 at a, 1 at b) it first passes through a side of an outline below
   * that outline's top; 1 if nothing is in the way.
   */
  firstHit(a: THREE.Vector3, b: THREE.Vector3): number {
    const c = this.cell;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    let best = 1;
    if (++this.stamp === 0xffffffff) {
      this.seen.fill(0);
      this.stamp = 1;
    }
    for (let ix = Math.floor(Math.min(a.x, b.x) / c); ix <= Math.floor(Math.max(a.x, b.x) / c); ix++) {
      for (let iz = Math.floor(Math.min(a.z, b.z) / c); iz <= Math.floor(Math.max(a.z, b.z) / c); iz++) {
        const list = this.cells.get(key(ix, iz));
        if (!list) continue;
        for (const s of list) {
          if (this.seen[s] === this.stamp) continue;
          this.seen[s] = this.stamp;
          const o = s * 5;
          const ex = this.segs[o + 2] - this.segs[o];
          const ez = this.segs[o + 3] - this.segs[o + 1];
          const den = dx * ez - dz * ex;
          if (Math.abs(den) < 1e-12) continue; // parallel
          const wx = this.segs[o] - a.x;
          const wz = this.segs[o + 1] - a.z;
          const t = (wx * ez - wz * ex) / den; // along a -> b
          const u = (wx * dz - wz * dx) / den; // along the side
          if (t < 0 || t >= best || u < 0 || u > 1) continue;
          if (a.y + t * (b.y - a.y) < this.segs[o + 4]) best = t;
        }
      }
    }
    return best;
  }
}

const box = new THREE.Box3();
const m = new THREE.Matrix4();

/**
 * Everything under `root` the camera should stay in front of: the outlines in `userData.occluders`, and every
 * solid box at least `minArea` m² on the ground and `minTop` m high (so posts, trunks and low walls are left out).
 */
export function occludersFromScene(root: THREE.Object3D, minArea = 1, minTop = 1.2): Occluder[] {
  root.updateMatrixWorld(true);
  const out: Occluder[] = [];
  const add = (b: THREE.Box3) => {
    if ((b.max.x - b.min.x) * (b.max.z - b.min.z) < minArea || b.max.y < minTop) return;
    out.push({ ring: [b.min.x, b.min.z, b.max.x, b.min.z, b.max.x, b.max.z, b.min.x, b.max.z], top: b.max.y });
  };
  root.traverse((obj) => {
    const extra = obj.userData.occluders as Occluder[] | undefined;
    if (extra) out.push(...extra);
    if (obj.userData.solid !== true || !(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const local = mesh.geometry.boundingBox!;
    if ((obj as THREE.InstancedMesh).isInstancedMesh) {
      const inst = obj as THREE.InstancedMesh;
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, m);
        add(box.copy(local).applyMatrix4(m.premultiply(inst.matrixWorld)));
      }
    } else {
      add(box.copy(local).applyMatrix4(mesh.matrixWorld));
    }
  });
  return out;
}
