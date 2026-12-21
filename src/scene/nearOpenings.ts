// The houses' windows and doors, built, round whoever is looking. The town has 43,000 windows: on the walls they are
// pictures (openings.ts), which is all anyone sees from across a street. Within REACH of the eye each picture gets the
// real thing (realOpenings.ts) over it: a plaster surround standing out of the wall, and in it the frame, the blades,
// the bars, glass with the sky on it. The same few hundred copies are moved along as the eye moves, so the whole town
// costs what its nearest houses cost. The rooms people can walk into get the insides of their windows the same way.
import * as THREE from 'three';
import { QuadBatch } from './quadBatch.ts';
import { BARS, buildCurtains, buildDoor, buildInsideWindow, buildWindow, glazingMaterial, TIMBER, WallFrame, type Hole } from './realOpenings.ts';
import { wallMaterial } from './wallKit.ts';

export type NearKind = 'louvre' | 'campus' | 'sliding' | 'shutter' | 'steel' | 'wood' | 'inside' | 'curtains';

export const NEAR_OPENINGS = {
  /** Metres from the eye to the furthest one shown. */
  reach: 34,
  /** How far the eye goes before they are looked up again. */
  step: 3,
  /** The most shown at once of one kind: the nearest. */
  most: 160,
  /** How far the surround stands out of the wall, and the picture behind (footprints.ts draws it 4 cm out). */
  out: 0.15,
  back: 0.045,
} as const;

/** The squares the spots are kept in, to find the near ones quickly. */
const CELL = 16;
const SURROUND = 0xe4dfd7;

/** Those whose every copy has its own colour. */
const TINTED: ReadonlySet<NearKind> = new Set<NearKind>(['steel', 'curtains']);

/** One window or door on a wall: the middle of its foot, the way the wall faces, and its colour if it is TINTED. */
interface Spot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  tint: number;
}

const SIZE: Record<NearKind, { w: number; h: number }> = {
  louvre: { w: 1.2, h: 1.3 },
  campus: { w: 1.2, h: 1.3 },
  sliding: { w: 1.2, h: 1.3 },
  shutter: { w: 1.2, h: 1.3 },
  steel: { w: 0.95, h: 2.15 },
  wood: { w: 0.95, h: 2.15 },
  inside: { w: 1.2, h: 1.3 },
  curtains: { w: 1.2, h: 1.3 },
};

/** One of a kind, its foot at the origin, facing +z. */
export function nearUnit(kind: NearKind): { solid: THREE.BufferGeometry; glass: THREE.BufferGeometry | null } {
  const { w, h } = SIZE[kind];
  const { out, back } = NEAR_OPENINGS;
  const wall = new WallFrame([0, 0], [1, 0], [0, 1]);
  const solid = new QuadBatch().wear({ kind: 'paint', base: -20, top: 60, seed: 0.2 });
  const glass = new QuadBatch();
  const hole: Hole = { u0: -w / 2, u1: w / 2, y0: 0, y1: h };
  const door = kind === 'steel' || kind === 'wood';
  if (kind === 'inside') buildInsideWindow(wall, solid, glass, w, h);
  if (kind === 'curtains') buildCurtains(wall, solid, w, h);
  if (kind === 'inside' || kind === 'curtains') return { solid: solid.geometry(), glass: glass.pos.length > 0 ? glass.geometry() : null };
  const band = 0.09;
  // The surround: its two sides and its head; a window's sill is on the wall already, a door needs none.
  for (const u of [-w / 2 - band, w / 2]) wall.box(solid, u, u + band, 0, h, 0, out, SURROUND, ['back', 'up', 'down']);
  wall.box(solid, -w / 2 - band, w / 2 + band, h, h + band, 0, out, SURROUND, ['back']);
  if (door) {
    // Drawn pale, as its picture is, so a steel one takes its own paint from the copy's colour.
    buildDoor(wall, solid, hole, back, kind === 'wood' ? 0x7a4a35 : 0xffffff, 0.2, kind === 'wood');
  } else {
    wall.box(solid, -w / 2 - band, w / 2 + band, -0.06, 0, 0, out + 0.03, SURROUND, ['back']);
    buildWindow(wall, solid, glass, hole, back, out, kind === 'campus' ? 'louvre' : kind, 0.3, kind === 'campus' ? BARS.white : kind === 'shutter' ? TIMBER.green : BARS.dark);
  }
  return { solid: solid.geometry(), glass: glass.pos.length > 0 ? glass.geometry() : null };
}

export class NearOpenings {
  private readonly cells = new Map<string, { kind: NearKind; spot: Spot }[]>();
  private readonly meshes = new Map<NearKind, THREE.InstancedMesh[]>();
  private at: { x: number; y: number; z: number } | null = null;
  /** How many of each kind there are in the whole town. */
  readonly count: Partial<Record<NearKind, number>> = {};

  /** A window or door whose foot's middle is at (x, y, z) on a wall facing (nx, nz). */
  add(kind: NearKind, x: number, y: number, z: number, nx: number, nz: number, tint = 0xffffff): void {
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    const cell = this.cells.get(key) ?? [];
    if (cell.length === 0) this.cells.set(key, cell);
    cell.push({ kind, spot: { x, y, z, yaw: Math.atan2(nx, nz), tint } });
    this.count[kind] = (this.count[kind] ?? 0) + 1;
  }

  addTo(scene: THREE.Scene): void {
    const solid = wallMaterial(true);
    const glass = glazingMaterial();
    const group = new THREE.Group();
    group.name = 'near windows and doors';
    for (const kind of Object.keys(this.count) as NearKind[]) {
      const unit = nearUnit(kind);
      const made: THREE.InstancedMesh[] = [];
      for (const [geometry, material] of [[unit.solid, solid], [unit.glass, glass]] as const) {
        if (!geometry) continue;
        const m = new THREE.InstancedMesh(geometry, material, NEAR_OPENINGS.most);
        m.name = `near ${kind}${geometry === unit.glass ? ': glass' : ''}`;
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if (TINTED.has(kind)) m.setColorAt(0, new THREE.Color(0xffffff));
        m.count = 0;
        m.frustumCulled = false; // they are all round the eye
        made.push(m);
        group.add(m);
      }
      this.meshes.set(kind, made);
    }
    // Looked up from the eye each picture is taken by, so nothing else in the game has to know about them.
    const first = group.children[0] as THREE.InstancedMesh | undefined;
    if (first) first.onBeforeRender = (_r, _s, camera) => this.update(camera.matrixWorld.elements[12], camera.matrixWorld.elements[13], camera.matrixWorld.elements[14]);
    scene.add(group);
  }

  /** Puts the copies on the openings nearest to the eye; they show from the next picture on. */
  update(x: number, y: number, z: number): void {
    if (this.at && Math.hypot(x - this.at.x, y - this.at.y, z - this.at.z) < NEAR_OPENINGS.step) return;
    this.at = { x, y, z };
    const near = new Map<NearKind, { d: number; spot: Spot }[]>();
    const R = NEAR_OPENINGS.reach;
    for (let i = Math.floor((x - R) / CELL); i <= Math.floor((x + R) / CELL); i++) {
      for (let j = Math.floor((z - R) / CELL); j <= Math.floor((z + R) / CELL); j++) {
        for (const { kind, spot } of this.cells.get(`${i},${j}`) ?? []) {
          const d = Math.hypot(spot.x - x, spot.y - y, spot.z - z);
          if (d > R) continue;
          const list = near.get(kind) ?? [];
          if (list.length === 0) near.set(kind, list);
          list.push({ d, spot });
        }
      }
    }
    const [m, q, p, one, up, c] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(1, 1, 1), new THREE.Vector3(0, 1, 0), new THREE.Color()];
    for (const [kind, meshes] of this.meshes) {
      const list = near.get(kind) ?? [];
      if (list.length > NEAR_OPENINGS.most) list.sort((a, b) => a.d - b.d);
      const n = Math.min(list.length, NEAR_OPENINGS.most);
      for (const mesh of meshes) {
        for (let k = 0; k < n; k++) {
          const { spot } = list[k];
          mesh.setMatrixAt(k, m.compose(p.set(spot.x, spot.y, spot.z), q.setFromAxisAngle(up, spot.yaw), one));
          if (mesh.instanceColor) mesh.setColorAt(k, c.setHex(spot.tint));
        }
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  }
}
