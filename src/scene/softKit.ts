// Soft-edged parts for places built by hand from photos: no knife edges and no bare flat slabs. Render and paint
// round every real corner off by a few centimetres, so the edge catches the light; posts are turned, panels have
// shaped tops, and every part takes the photographed plaster, wood or steel it is made of (nature.ts), coloured by
// its vertices so a whole street is one StaticBatch (props.ts).
//
// Build along a road with a Frame: `u` metres along it, `n` metres to its left, y up from the level town (the hills are
// added as it is drawn, hills.ts).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { alongYaw, type StaticBatch } from './props.ts';

const shapes = new Map<string, THREE.BufferGeometry>();
const shared = (key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry => {
  let g = shapes.get(key);
  if (!g) {
    g = make();
    if (g.getAttribute('uv')) g.deleteAttribute('uv'); // the photo materials are laid on in world space
    shapes.set(key, g);
  }
  return g;
};
const q = (v: number) => Math.round(v * 1000);

/** A w (x) × h (y) × d (z) box standing on y = 0, every edge and corner rounded by `r`. Shared by size. */
export function softBox(w: number, h: number, d: number, r = 0.03): THREE.BufferGeometry {
  return shared(`box ${q(w)} ${q(h)} ${q(d)} ${q(r)}`, () => new RoundedBoxGeometry(w, h, d, 1, Math.max(0.004, Math.min(r, w / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002))).translate(0, h / 2, 0));
}

/**
 * A turned column `h` tall and `radius` round, standing on y = 0: a rounded base ring, a shaft narrowing a little
 * towards the top, a necking ring and a capital that flares out under its square top. Shared by size.
 */
export function column(h: number, radius: number, segments = 20): THREE.BufferGeometry {
  return shared(`column ${q(h)} ${q(radius)} ${segments}`, () => {
    const r = radius;
    const pts = [
      [0, 0], [r * 1.28, 0], [r * 1.3, 0.05], [r * 1.24, 0.1], [r * 1.12, 0.14], [r * 1.02, 0.17], [r, 0.22],
      [r * 0.96, h * 0.55], [r * 0.9, h - 0.34], [r * 0.98, h - 0.31], [r * 0.98, h - 0.27], [r * 0.9, h - 0.25],
      [r * 1.0, h - 0.18], [r * 1.18, h - 0.11], [r * 1.3, h - 0.06], [r * 1.3, h], [0, h],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, segments);
  });
}

/** A plain round post or pipe `h` tall, its top edge rounded. */
export function post(h: number, radius: number, segments = 10): THREE.BufferGeometry {
  return shared(`post ${q(h)} ${q(radius)} ${segments}`, () => {
    const r = radius;
    const pts = [[0, 0], [r, 0], [r, h - r * 0.5], [r * 0.7, h - r * 0.1], [0, h]].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, segments);
  });
}

/**
 * A wall panel `len` long (x), `t` thick (z), its top a curve: `high` at both ends, dipping to `low` in the middle
 * (power > 1 keeps it low for longer, like the swept panels between the piers of school walls). Rounded edges.
 */
export function sweptPanel(len: number, low: number, high: number, t: number, power = 3): THREE.BufferGeometry {
  return shared(`swept ${q(len)} ${q(low)} ${q(high)} ${q(t)} ${power}`, () => {
    const b = Math.min(0.025, t / 4);
    const shape = new THREE.Shape();
    const [x0, x1] = [-len / 2 + b, len / 2 - b];
    shape.moveTo(x0, b);
    shape.lineTo(x1, b);
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const s = i / steps; // from the right end back to the left
      const x = x1 + (x0 - x1) * s;
      const y = low + (high - low) * Math.pow(Math.abs(2 * s - 1), power) - b;
      shape.lineTo(x, y);
    }
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, { depth: t - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 4 });
    g.translate(0, 0, -(t - 2 * b) / 2);
    return g;
  });
}

/** A tyre `r` to the middle of its tread, `tube` thick, standing up in the x–y plane round its hub at the origin. */
export function tyre(r = 0.31, tube = 0.11): THREE.BufferGeometry {
  return shared(`tyre ${q(r)} ${q(tube)}`, () => new THREE.TorusGeometry(r, tube, 8, 18));
}

/** A round plate `r` across its face and `t` thick, its face to ±z, centred on the origin: a round road sign. */
export function disc(r: number, t = 0.03): THREE.BufferGeometry {
  return shared(`disc ${q(r)} ${q(t)}`, () => new THREE.CylinderGeometry(r, r, t, 22).rotateX(Math.PI / 2));
}

/** A flat-ish rounded stone, ~1 across, for painted stone kerbs round flower beds. */
export function stone(seed: number): THREE.BufferGeometry {
  return shared(`stone ${seed % 6}`, () => {
    const g = new THREE.IcosahedronGeometry(0.5, 1);
    const p = g.getAttribute('position');
    let s = (seed % 6) * 977 + 13;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < p.count; i++) {
      const k = 0.85 + rand() * 0.3;
      p.setXYZ(i, p.getX(i) * k, Math.max(-0.05, p.getY(i)) * 0.55 * k + 0.03, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
  });
}

/**
 * A traveller's palm (Ravenala), the fan of paddle leaves on long stalks seen at Ho's school gates and offices: `h` to
 * the top of the fan, its leaves in one plane across x. Leaves are one-sided cards bent along their middle; draw it
 * with a DoubleSide leaf material. Shared by size.
 */
export function travellersPalm(h: number, leaves = 15): THREE.BufferGeometry {
  return shared(`ravenala ${q(h)} ${leaves}`, () => {
    const parts: THREE.BufferGeometry[] = [];
    const trunk = Math.max(0.3, h * 0.25);
    parts.push(new THREE.CylinderGeometry(0.16, 0.22, trunk, 9, 1, true).translate(0, trunk / 2, 0));
    for (let i = 0; i < leaves; i++) {
      const f = leaves === 1 ? 0.5 : i / (leaves - 1);
      const a = (-78 + 156 * f) * (Math.PI / 180); // the fan's spread from upright
      const stalk = (h - trunk) * (0.42 + 0.22 * Math.cos(a));
      const blade = (h - trunk) * 0.5;
      const torn = (i * 7) % 3 === 0 ? 0.5 : 1; // some leaves split into strips by the wind
      // stalk
      const st = new THREE.CylinderGeometry(0.035, 0.05, stalk, 5, 1, true).translate(0, stalk / 2, 0);
      // blade: a broad paddle, widest past its middle and round at the tip, folded a little along its midrib
      const pos: number[] = [];
      const idx: number[] = [];
      const rows = 8;
      for (let r = 0; r <= rows; r++) {
        const t = r / rows;
        const w = (blade * 0.2) * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.6) * torn + 0.015;
        const droop = -0.12 * t * t;
        pos.push(-w, stalk + t * blade, droop + w * 0.25, 0, stalk + t * blade, droop, w, stalk + t * blade, droop + w * 0.25);
        if (r) for (const [p0, p1] of [[0, 1], [1, 2]]) {
          const [a0, a1, b0, b1] = [(r - 1) * 3 + p0, (r - 1) * 3 + p1, r * 3 + p0, r * 3 + p1];
          idx.push(a0, b0, a1, a1, b0, b1);
        }
      }
      const bl = new THREE.BufferGeometry();
      bl.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      bl.setIndex(idx);
      bl.computeVertexNormals();
      const leaf = mergeTwo(st, bl);
      leaf.rotateZ(-a).translate(0, trunk, 0);
      parts.push(leaf);
    }
    return mergeMany(parts);
  });
}

/** Turns a geometry list into one non-indexed geometry with positions and normals only. */
export function mergeMany(parts: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const g0 of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}
const mergeTwo = (a: THREE.BufferGeometry, b: THREE.BufferGeometry) => mergeMany([a, b]);

/**
 * Where things go beside a road: from `origin`, `u` metres along `dir` (made unit) and `n` metres to its left (y up).
 * `put` adds a part to a batch: its own x axis along u (or along n with `across`), its own z the other way.
 */
export class Frame {
  readonly ux: number;
  readonly uz: number;
  /** The left of `dir`, as (x, z). */
  readonly lx: number;
  readonly lz: number;
  readonly ox: number;
  readonly oz: number;

  constructor(origin: readonly [number, number], dir: readonly [number, number]) {
    const len = Math.hypot(dir[0], dir[1]) || 1;
    [this.ux, this.uz] = [dir[0] / len, dir[1] / len];
    // y up: facing along (ux, uz), the left is (uz, -ux)
    [this.lx, this.lz] = [this.uz, -this.ux];
    [this.ox, this.oz] = origin;
  }

  at(u: number, n: number): [number, number] {
    return [this.ox + this.ux * u + this.lx * n, this.oz + this.uz * u + this.lz * n];
  }

  /** The yaw that turns a part's own +x along u (or along n, `across`). */
  yaw(across = false): number {
    return across ? alongYaw(this.lx, this.lz) : alongYaw(this.ux, this.uz);
  }

  put(batch: StaticBatch, g: THREE.BufferGeometry, u: number, n: number, y: number, color: number, across = false, extraYaw = 0): void {
    const [x, z] = this.at(u, n);
    batch.placed(g, { x, z, y, rotY: this.yaw(across) + extraYaw }, color);
  }

  /** The ground outline of a w (along u, or along n `across`) × d rectangle centred at (u, n). */
  rect(u: number, n: number, w: number, d: number, across = false): number[] {
    const [hu, hn] = across ? [d / 2, w / 2] : [w / 2, d / 2];
    const out: number[] = [];
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) out.push(...this.at(u + a * hu, n + b * hn));
    return out;
  }

  /** A ring through these (u, n) points, in world x, z. */
  ring(points: readonly (readonly [number, number])[]): number[] {
    return points.flatMap(([u, n]) => this.at(u, n));
  }
}

/**
 * A straight wall run from a to b (world x, z), `t` thick and `h` tall, rounded, from y0. Returns its ground outline.
 */
export function wallBetween(batch: StaticBatch, a: readonly [number, number], b: readonly [number, number], h: number, t: number, color: number, y0 = 0, r = 0.03): number[] {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dz);
  batch.placed(softBox(len, h, t, r), { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, y: y0, rotY: alongYaw(dx, dz) }, color);
  const [nx, nz] = [(-dz / len) * (t / 2), (dx / len) * (t / 2)];
  return [a[0] + nx, a[1] + nz, b[0] + nx, b[1] + nz, b[0] - nx, b[1] - nz, a[0] - nx, a[1] - nz];
}
