// Flat faces with a colour per corner, gathered up to become one mesh: the town's houses (footprints.ts) and the shop
// fronts (shops.ts). A batch made for wallKit.ts's material also carries what each face is made of.
import * as THREE from 'three';
import { wallNumbers, type WallLook } from './wallKit.ts';

type V3 = readonly [number, number, number];

/** Faces of a box that can be left out because nobody can see them. */
export type BoxFace = '-x' | '+x' | '-y' | '+y' | '-z' | '+z';

export class QuadBatch {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly uv: number[] = [];
  /** wallKit.ts `wallLook`, four numbers a corner; empty unless the batch was given a look before anything was drawn. */
  readonly looks: number[] = [];
  private look: readonly number[] | null = null;
  private readonly c = new THREE.Color();

  /** What everything drawn from now on is made of (for wallMaterial). */
  wear(look: WallLook): this {
    if (!this.look && this.pos.length > 0) throw new Error('a wall batch needs its look before its first face');
    this.look = wallNumbers(look);
    return this;
  }

  /** A flat quad p0 p1 p2 p3 (in order round its edge) facing along (nx, ny, nz); `uv` gives each corner's (u, v). */
  quad(p: readonly number[], n: V3, color: number, uv?: readonly number[]): void {
    this.tri(p, 0, 1, 2, n, color, uv);
    this.tri(p, 0, 2, 3, n, color, uv);
  }

  /** A triangle of points i, j, k from the flat list p, wound to face along n. */
  tri(p: readonly number[], i: number, j: number, k: number, n: V3, color: number, uv?: readonly number[]): void {
    const a = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    const b = [p[j * 3], p[j * 3 + 1], p[j * 3 + 2]];
    const c = [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]];
    const cross = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ];
    const keep = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] >= 0;
    const [q, r] = keep ? [b, c] : [c, b];
    const [qi, ri] = keep ? [j, k] : [k, j];
    this.pos.push(...a, ...q, ...r);
    if (uv) this.uv.push(uv[i * 2], uv[i * 2 + 1], uv[qi * 2], uv[qi * 2 + 1], uv[ri * 2], uv[ri * 2 + 1]);
    else this.uv.push(0, 0, 0, 0, 0, 0);
    this.c.setHex(color);
    for (let v = 0; v < 3; v++) {
      this.nor.push(n[0], n[1], n[2]);
      this.col.push(this.c.r, this.c.g, this.c.b);
      if (this.look) this.looks.push(this.look[0], this.look[1], this.look[2], this.look[3]);
    }
  }

  /** A box square to the axes, without the faces in `skip`. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number, skip: readonly BoxFace[] = []): void {
    const face = (name: BoxFace, n: V3, p: readonly number[]) => {
      if (!skip.includes(name)) this.quad(p, n, color);
    };
    face('-x', [-1, 0, 0], [x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0]);
    face('+x', [1, 0, 0], [x1, y0, z0, x1, y0, z1, x1, y1, z1, x1, y1, z0]);
    face('-y', [0, -1, 0], [x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1]);
    face('+y', [0, 1, 0], [x0, y1, z0, x1, y1, z0, x1, y1, z1, x0, y1, z1]);
    face('-z', [0, 0, -1], [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0]);
    face('+z', [0, 0, 1], [x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1]);
  }

  geometry(withUv = false): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (withUv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.looks.length > 0) g.setAttribute('wallLook', new THREE.Float32BufferAttribute(this.looks, 4));
    return g;
  }
}
