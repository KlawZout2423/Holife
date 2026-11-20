// Tree shapes with structure, not lumps: a trunk that forks into limbs and branches, a crown of leaf-cluster
// cards gathered round the branch tips (so sky shows through the gaps and the outline is ragged), and palms with
// a curved, ringed trunk and arching fronds whose leaflets hang down either side. The leaf pictures are painted
// here, once; the bark is a Poly Haven photo (nature.ts). [guess] every shape and size: broad shade trees like
// the mango and neem round the campus, taller trees, coconut palms.
import * as THREE from 'three';
import { seeded } from './kit.ts';

/** 'near': the full tree. 'far': the same tree for the distance, with fewer, bigger leaf cards and no twigs. */
export type Detail = 'near' | 'far';

/** A tree in its own space: ground at y = 0, trunk up the y axis, in metres for a typical (size 1) tree. */
export interface TreeShape {
  /** Trunk and branches, uv in bark-photo tiles. position, normal, uv, color (shade). */
  wood: THREE.BufferGeometry;
  /** Leaf cards or palm fronds, uv across the leaf picture. position, normal, uv, color (shade). */
  leaves: THREE.BufferGeometry;
  /** The trunk's radius at the ground. */
  trunkRadius: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const X = new THREE.Vector3(1, 0, 0);

/** Collects vertices and triangles, then hands them over as one indexed geometry. */
class Mesher {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  vertex(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, shade: readonly [number, number, number]): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.col.push(...shade);
    return this.pos.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

const grey = (v: number): [number, number, number] => [v, v, v];

/**
 * A tapering tube through `points` with `radii` at each, `sides` round, open at both ends. The bark photo wraps
 * round a whole number of times (so there is no seam) and runs along the length at `barkTile` metres a tile.
 */
function tube(m: Mesher, points: readonly THREE.Vector3[], radii: readonly number[], sides: number, barkTile: number, shade: (i: number) => number): void {
  const along = points[1].clone().sub(points[0]).normalize();
  const n1 = new THREE.Vector3().crossVectors(along, Math.abs(along.y) < 0.9 ? UP : X).normalize();
  const n2 = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const around = Math.max(1, Math.round((2 * Math.PI * radii[0]) / barkTile));
  const rings: number[][] = [];
  let length = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0) length += points[i].distanceTo(points[i - 1]);
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    along.copy(b).sub(a).normalize();
    n1.addScaledVector(along, -n1.dot(along)).normalize(); // carried along the tube, so it never twists
    n2.crossVectors(along, n1);
    const ring: number[] = [];
    for (let k = 0; k <= sides; k++) {
      const t = (k / sides) * Math.PI * 2;
      dir.copy(n1).multiplyScalar(Math.cos(t)).addScaledVector(n2, Math.sin(t));
      ring.push(m.vertex(points[i].clone().addScaledVector(dir, radii[i]), dir, (k / sides) * around, length / barkTile, grey(shade(i))));
    }
    rings.push(ring);
  }
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < sides; k++) {
      m.triangle(rings[i][k], rings[i][k + 1], rings[i + 1][k]);
      m.triangle(rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]);
    }
  }
}

/** A point at fraction t along a polyline. */
function alongLine(points: readonly THREE.Vector3[], t: number): THREE.Vector3 {
  const f = Math.min(points.length - 1.001, Math.max(0, t * (points.length - 1)));
  const i = Math.floor(f);
  return points[i].clone().lerp(points[i + 1], f - i);
}

export interface BroadleafSpec {
  seed: number;
  /** Where the trunk splits into limbs. */
  forkHeight: number;
  trunkRadius: number;
  /** Half-width and height of the crown, an egg shape whose bottom sits a little below the fork. */
  crownRadius: number;
  crownHeight: number;
  limbs: number;
  /** Leaf cards in the crown, and their typical width. */
  cards: number;
  cardSize: number;
  /** Metres of bark photo per tile. */
  barkTile: number;
}

/**
 * A broadleaf tree. The trunk leans and wanders a little, flares at the foot, and splits into `limbs` limbs that
 * bow up and out towards the crown's edge; each limb puts out two branches. The leaf cards cluster round those
 * branch tips, facing mostly outward, so the crown is a ragged mass of clumps with gaps, not a ball. Every card
 * takes its normal from the crown's egg shape (so the crown is lit like one soft mass, brighter on the sunny
 * side) and its shade from how deep in the crown it is (darker inside and underneath, as real crowns are).
 */
export function broadleaf(s: BroadleafSpec, detail: Detail = 'near'): TreeShape {
  const rand = seeded(s.seed);
  const far = detail === 'far';
  const wood = new Mesher();
  const leaves = new Mesher();
  const H = s.forkHeight;
  const r = s.trunkRadius;
  const halfH = s.crownHeight / 2;
  const centre = new THREE.Vector3(0, H - 0.15 * s.crownHeight + halfH, 0);
  const R = s.crownRadius;
  const wobble = () => (rand() - 0.5) * 0.12 * H;

  // Trunk: flared foot, a slight wander, a little narrower at the fork.
  const trunk = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(wobble() * 0.3, H * 0.35, wobble() * 0.3), new THREE.Vector3(wobble(), H * 0.72, wobble()), new THREE.Vector3(wobble(), H, wobble())];
  tube(wood, trunk, [r * 1.45, r * 1.04, r * 0.95, r * 0.86], far ? 5 : 7, s.barkTile, (i) => [0.82, 0.92, 0.95, 0.85][i]);

  // Limbs from round the fork out to the crown's edge, each with two branches.
  const tips: THREE.Vector3[] = [];
  for (let i = 0; i < s.limbs; i++) {
    const a = (i / s.limbs) * Math.PI * 2 + rand() * 0.9;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const start = alongLine(trunk, 0.86 + rand() * 0.14);
    const end = centre.clone().addScaledVector(out, R * (0.5 + rand() * 0.25)).addScaledVector(UP, halfH * (-0.15 + rand() * 0.65));
    const mid = start.clone().lerp(end, 0.5).addScaledVector(UP, 0.25 + rand() * 0.35);
    tube(wood, [start, mid, end], [r * 0.62, r * 0.42, r * 0.2], far ? 4 : 5, s.barkTile, (k) => [0.85, 0.8, 0.72][k]);
    tips.push(end, mid.clone().lerp(end, 0.4));
    for (const side of [-1, 1]) {
      const b = a + side * (0.45 + rand() * 0.55);
      const from = mid.clone().lerp(end, rand() * 0.5);
      const to = centre
        .clone()
        .addScaledVector(new THREE.Vector3(Math.cos(b), 0, Math.sin(b)), R * (0.72 + rand() * 0.2))
        .addScaledVector(UP, halfH * (-0.35 + rand() * 1.0));
      if (!far) tube(wood, [from, to], [r * 0.22, r * 0.07], 4, s.barkTile, () => 0.7); // mostly hidden in the leaves
      tips.push(to);
    }
  }
  tips.push(centre.clone().addScaledVector(UP, halfH * 0.75)); // a clump on top

  // Leaf cards round the tips, kept inside the crown's egg and out of its hollow middle.
  const scale = new THREE.Vector3(R, halfH, R);
  const grad = new THREE.Vector3(1 / (R * R), 1 / (halfH * halfH), 1 / (R * R));
  const p = new THREE.Vector3();
  const rel = new THREE.Vector3();
  const facing = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const corner = new THREE.Vector3();
  const n = new THREE.Vector3();
  const randomUnit = () => new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
  const cards = far ? Math.round(s.cards * 0.4) : s.cards;
  const cardSize = far ? s.cardSize * 1.5 : s.cardSize;
  for (let c = 0; c < cards; c++) {
    p.copy(tips[Math.floor(rand() * tips.length)]).addScaledVector(randomUnit(), rand() * cardSize * 0.8);
    rel.copy(p).sub(centre).divide(scale);
    const e = rel.length();
    const want = Math.min(0.97, Math.max(0.42, e));
    rel.multiplyScalar(want / Math.max(e, 1e-6));
    p.copy(rel).multiply(scale).add(centre);
    facing.copy(p).sub(centre).multiply(grad).normalize().addScaledVector(randomUnit(), 0.9).normalize();
    u.crossVectors(facing, randomUnit()).normalize();
    v.crossVectors(facing, u);
    const half = (cardSize * (0.75 + rand() * 0.5)) / 2;
    const young = rand() < 0.06; // a fresh, yellower flush of leaves here and there
    const speck = 0.92 + rand() * 0.16;
    const ids: number[] = [];
    for (const [cu, cv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      corner.copy(p).addScaledVector(u, (cu * 2 - 1) * half).addScaledVector(v, (cv * 2 - 1) * half);
      rel.copy(corner).sub(centre);
      n.copy(rel).multiply(grad).normalize().addScaledVector(facing, 0.3).normalize();
      const depth = rel.clone().divide(scale).length(); // 0 in the middle, 1 at the edge
      const height = Math.min(1, Math.max(0, (corner.y - (centre.y - halfH)) / (2 * halfH)));
      const t = Math.min(1, Math.max(0, (depth - 0.35) / 0.65));
      const ao = Math.min(1.08, (0.5 + 0.35 * t * t * (3 - 2 * t) + 0.22 * height) * speck);
      ids.push(leaves.vertex(corner, n, cu, cv, young ? [ao * 1.1, ao * 1.06, ao * 0.72] : grey(ao)));
    }
    leaves.triangle(ids[0], ids[1], ids[2]);
    leaves.triangle(ids[0], ids[2], ids[3]);
  }
  return { wood: wood.geometry(), leaves: leaves.geometry(), trunkRadius: r * 1.45 };
}

export interface PalmSpec {
  seed: number;
  height: number;
  trunkRadius: number;
  /** Green fronds, and how long they are; a few dead ones hang below them. */
  fronds: number;
  frondLength: number;
  /** How far the top of the trunk curves away from straight up, in metres. */
  curve: number;
  barkTile: number;
}

/**
 * A coconut palm: a slender trunk with a swollen foot that curves gently to one side, a cluster of nuts, and
 * fronds spiralling out of the top: the young ones nearly upright, the old ones arching out and down, a few dead
 * brown ones hanging against the trunk. Each frond is a strip along its midrib with the leaflets hanging down on
 * both sides (an upside-down V), the picture running from the base (v = 0) to the tip (v = 1).
 */
export function palm(s: PalmSpec, detail: Detail = 'near'): TreeShape {
  const rand = seeded(s.seed);
  const far = detail === 'far';
  const wood = new Mesher();
  const leaves = new Mesher();
  const r = s.trunkRadius;
  const steps = far ? 4 : 8;
  const bendDir = new THREE.Vector3(1, 0, 0);
  const trunk: THREE.Vector3[] = [];
  const radii: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Leans out, then turns back up towards the light: the typical bow of a coconut palm.
    const off = s.curve * (1.6 * t * t - 0.6 * t * t * t);
    trunk.push(new THREE.Vector3(bendDir.x * off, s.height * t, bendDir.z * off));
    radii.push(r * (t < 0.12 ? 1.55 - 4.5 * t : 1.0 - 0.22 * t));
  }
  tube(wood, trunk, radii, far ? 5 : 7, s.barkTile, (i) => (i === steps ? 0.75 : 0.95));
  const top = trunk[steps].clone();

  // The crown shaft, where the frond bases wrap the trunk, and the nuts under it.
  const shaft = [top.clone().addScaledVector(UP, -0.5), top.clone(), top.clone().addScaledVector(UP, 0.35)];
  tube(wood, shaft, [r * 0.85, r * 1.15, r * 0.45], far ? 4 : 6, s.barkTile, (i) => [0.7, 0.62, 0.55][i]);
  const nutPos = new THREE.OctahedronGeometry(0.13, 0).getAttribute('position');
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + rand() * 0.4;
    const at = top.clone().add(new THREE.Vector3(Math.cos(a) * r * 1.45, -0.25 - rand() * 0.25, Math.sin(a) * r * 1.45));
    const ids: number[] = [];
    for (let i = 0; i < nutPos.count; i++) {
      const local = new THREE.Vector3().fromBufferAttribute(nutPos, i);
      ids.push(wood.vertex(local.clone().add(at), local.clone().normalize(), 0.5, 0.5, [0.62, 0.55, 0.28]));
    }
    if (!far) for (let i = 0; i < ids.length; i += 3) wood.triangle(ids[i], ids[i + 1], ids[i + 2]);
  }

  const frond = (a: number, elevation: number, length: number, droop: number, shade: readonly [number, number, number]) => {
    const dir = new THREE.Vector3(Math.cos(a) * Math.cos(elevation), Math.sin(elevation), Math.sin(a) * Math.cos(elevation));
    const at = (t: number) => top.clone().addScaledVector(dir, length * t).addScaledVector(UP, -droop * (length * t) ** 2);
    const stations = far ? 3 : 6;
    const rows: number[][] = [];
    for (let i = 0; i <= stations; i++) {
      const t = i / stations;
      const c = at(t);
      const tangent = at(Math.min(1, t + 0.02)).sub(at(Math.max(0, t - 0.02))).normalize();
      const across = new THREE.Vector3().crossVectors(tangent, UP);
      if (across.lengthSq() < 1e-6) across.set(-Math.sin(a), 0, Math.cos(a));
      across.normalize();
      const lift = new THREE.Vector3().crossVectors(across, tangent).normalize(); // the frond's "up"
      // Bare stalk for the first tenth, widest a third of the way out, narrowing to the tip.
      const w = 0.95 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.06) / 0.98))) ** 0.6 * (1 - 0.25 * t);
      const hang = 0.45 * w; // the leaflets droop to either side
      const n = lift.clone().addScaledVector(UP, 0.4).normalize();
      const glow = 0.78 + 0.27 * t;
      const tone: [number, number, number] = [shade[0] * glow, shade[1] * glow, shade[2] * glow];
      rows.push([
        leaves.vertex(c.clone().addScaledVector(across, -w).addScaledVector(lift, -hang), n, 0, t, tone),
        leaves.vertex(c, n, 0.5, t, tone),
        leaves.vertex(c.clone().addScaledVector(across, w).addScaledVector(lift, -hang), n, 1, t, tone),
      ]);
    }
    for (let i = 0; i < stations; i++) {
      const [l0, m0, r0] = rows[i];
      const [l1, m1, r1] = rows[i + 1];
      leaves.triangle(l0, m0, l1);
      leaves.triangle(m0, m1, l1);
      leaves.triangle(m0, r0, m1);
      leaves.triangle(r0, r1, m1);
    }
  };
  for (let f = 0; f < s.fronds; f++) {
    const k = f / Math.max(1, s.fronds - 1); // 0 = youngest (top), 1 = oldest
    const a = f * 2.39996 + rand() * 0.3;
    const elevation = 1.2 - 1.45 * k + (rand() - 0.5) * 0.2;
    const length = s.frondLength * (0.75 + 0.25 * Math.min(1, k * 2)) * (0.9 + rand() * 0.2);
    const tone = 0.9 + rand() * 0.15;
    frond(a, elevation, length, 0.05 + 0.06 * k + rand() * 0.03, [tone, tone, tone * 0.95]);
  }
  for (let d = 0; d < 3; d++) {
    const a = rand() * Math.PI * 2;
    const droop = -1.25 - rand() * 0.2;
    if (!far) frond(a, droop, s.frondLength * 0.7, 0.02, [0.95, 0.68, 0.42]); // dead, hanging
  }
  return { wood: wood.geometry(), leaves: leaves.geometry(), trunkRadius: r * 1.55 };
}

/**
 * A clipped, rounded shrub, radius 1 round its middle: leaf cards packed over a ball and facing outward, so its
 * outline is leafy but it reads as one rounded, trimmed mass, lit like one and darker underneath and inside.
 */
export function shrub(seed: number, cards = 60): THREE.BufferGeometry {
  const rand = seeded(seed);
  const m = new Mesher();
  const randomUnit = () => {
    const z = rand() * 2 - 1;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    return new THREE.Vector3(Math.cos(a) * r, z, Math.sin(a) * r);
  };
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const corner = new THREE.Vector3();
  for (let c = 0; c < cards; c++) {
    const dir = randomUnit();
    const p = dir.clone().multiplyScalar(0.55 + rand() * 0.35);
    const facing = dir.clone().addScaledVector(randomUnit(), 0.45).normalize();
    u.crossVectors(facing, randomUnit()).normalize();
    v.crossVectors(facing, u);
    const half = 0.42 + rand() * 0.18;
    const speck = 0.92 + rand() * 0.16;
    const ids: number[] = [];
    for (const [cu, cv] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      corner.copy(p).addScaledVector(u, (cu * 2 - 1) * half).addScaledVector(v, (cv * 2 - 1) * half);
      const n = corner.clone().normalize().addScaledVector(facing, 0.3).normalize();
      const t = Math.min(1, Math.max(0, (corner.length() - 0.4) / 0.6));
      const ao = Math.min(1.08, (0.55 + 0.3 * t * t * (3 - 2 * t) + 0.2 * (corner.y + 1) * 0.5) * speck);
      ids.push(m.vertex(corner, n, cu, cv, grey(ao)));
    }
    m.triangle(ids[0], ids[1], ids[2]);
    m.triangle(ids[0], ids[2], ids[3]);
  }
  return m.geometry();
}

/** Where the top of a palm's trunk is, in its own space (the fronds hang from here). */
export function palmTop(s: PalmSpec): THREE.Vector3 {
  return new THREE.Vector3(s.curve, s.height, 0);
}

// ---------------------------------------------------------------------------------------------------------
// Leaf pictures

export type LeafKind = 'broad' | 'fine' | 'frond';

type Rgb = [number, number, number];

/**
 * Paints a leaf picture once: 'broad' is a cluster of long, glossy, dark mango-like leaves on twigs; 'fine' a
 * spray of small neem-like leaflets; 'frond' a palm frond, midrib down the middle from the base (top row, v = 0)
 * to the tip, leaflets angled towards the tip on both sides. Returns raw pixels (a DataTexture), so the colour
 * under the see-through parts can be set to the leaves' average: otherwise mipmapping blends the leaf edges
 * with black and distant trees get dark fringes. Null outside a browser (the Node tests).
 */
export function leafTexture(kind: LeafKind): THREE.DataTexture | null {
  if (typeof document === 'undefined') return null;
  const [w, h] = kind === 'frond' ? [256, 1024] : [512, 512];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const rand = seeded(kind === 'broad' ? 81 : kind === 'fine' ? 82 : 83);
  if (kind === 'frond') paintFrond(ctx, w, h, rand);
  else paintCluster(ctx, w, kind, rand);

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const sum = [0, 0, 0];
  let count = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 200) {
      sum[0] += d[i];
      sum[1] += d[i + 1];
      sum[2] += d[i + 2];
      count++;
    }
  }
  const avg = sum.map((v) => Math.round(v / Math.max(1, count)));
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) {
      d[i] = avg[0];
      d[i + 1] = avg[1];
      d[i + 2] = avg[2];
    }
  }
  const tex = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

const css = (c: Rgb, k = 1) => `rgb(${Math.round(Math.min(255, c[0] * k))},${Math.round(Math.min(255, c[1] * k))},${Math.round(Math.min(255, c[2] * k))})`;

/** One leaf from (0, 0) along +x: `len` long, `half` wide each side of the midrib, lit on one half. */
function leaf(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, len: number, half: number, color: Rgb, light: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const g = ctx.createLinearGradient(0, -half, 0, half);
  g.addColorStop(0, css(color, light * 1.12));
  g.addColorStop(0.5, css(color, light));
  g.addColorStop(1, css(color, light * 0.74));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len * 0.25, -half * 1.25, len * 0.72, -half * 0.9, len, 0);
  ctx.bezierCurveTo(len * 0.72, half * 0.9, len * 0.25, half * 1.25, 0, 0);
  ctx.fill();
  ctx.strokeStyle = css(color, light * 1.35);
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = Math.max(0.6, half * 0.12);
  ctx.beginPath();
  ctx.moveTo(len * 0.04, 0);
  ctx.lineTo(len * 0.9, 0);
  ctx.stroke();
  ctx.restore();
}

/** Twigs fanning out from near the middle, leaves along them; darker leaves first, so the front ones lie on top. */
function paintCluster(ctx: CanvasRenderingContext2D, size: number, kind: 'broad' | 'fine', rand: () => number): void {
  const broad = kind === 'broad';
  const greens: Rgb[] = broad
    ? [[46, 86, 34], [56, 98, 38], [66, 108, 42], [40, 76, 30], [78, 116, 46]]
    : [[74, 118, 42], [88, 130, 48], [64, 106, 38], [100, 140, 54], [82, 124, 40]];
  const c = size / 2;
  const reach = size * 0.46;
  const twigs = broad ? 7 : 9;
  type Leaf = { x: number; y: number; a: number; len: number; half: number; color: Rgb; light: number };
  const all: Leaf[] = [];
  ctx.lineCap = 'round';
  for (let t = 0; t < twigs; t++) {
    const a0 = (t / twigs) * Math.PI * 2 + rand() * 0.6;
    const sx = c + (rand() - 0.5) * size * 0.12;
    const sy = c + (rand() - 0.5) * size * 0.12;
    const len = reach * (0.55 + rand() * 0.35);
    const bend = (rand() - 0.5) * 0.6;
    ctx.strokeStyle = 'rgb(92,70,48)';
    ctx.lineWidth = broad ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    const steps = broad ? 7 : 14;
    for (let k = 1; k <= steps; k++) {
      const f = k / steps;
      const a = a0 + bend * f;
      const x = sx + Math.cos(a) * len * f;
      const y = sy + Math.sin(a) * len * f;
      ctx.lineTo(x, y);
      for (const side of [-1, 1]) {
        if (rand() < (broad ? 0.25 : 0.1)) continue;
        const leafLen = broad ? 70 + rand() * 50 : 22 + rand() * 14;
        const la = a + side * (0.5 + rand() * 0.6);
        // keep the whole leaf inside the card, so no leaf is cut straight by its edge
        const tipX = x + Math.cos(la) * leafLen;
        const tipY = y + Math.sin(la) * leafLen;
        if (Math.hypot(tipX - c, tipY - c) > reach) continue;
        all.push({ x, y, a: la, len: leafLen, half: broad ? leafLen * (0.13 + rand() * 0.04) : leafLen * (0.18 + rand() * 0.05), color: greens[Math.floor(rand() * greens.length)], light: 0.7 + rand() * 0.5 });
      }
    }
    // a few at the twig's end, pointing on
    const ea = a0 + bend;
    const ex = sx + Math.cos(ea) * len;
    const ey = sy + Math.sin(ea) * len;
    ctx.stroke();
    for (let k = 0; k < (broad ? 3 : 5); k++) {
      const leafLen = broad ? 60 + rand() * 40 : 20 + rand() * 12;
      const la = ea + (rand() - 0.5) * 1.4;
      if (Math.hypot(ex + Math.cos(la) * leafLen - c, ey + Math.sin(la) * leafLen - c) > reach) continue;
      all.push({ x: ex, y: ey, a: la, len: leafLen, half: leafLen * (broad ? 0.14 : 0.2), color: greens[Math.floor(rand() * greens.length)], light: 0.75 + rand() * 0.45 });
    }
  }
  all.sort((p, q) => p.light - q.light);
  for (const l of all) leaf(ctx, l.x, l.y, l.a, l.len, l.half, l.color, l.light);
}

/** A palm frond: midrib down the middle, long narrow leaflets angled towards the tip, a few torn or dry. */
function paintFrond(ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number): void {
  const mid = w / 2;
  const greens: Rgb[] = [[70, 108, 40], [82, 120, 44], [62, 98, 36], [94, 128, 50]];
  const start = h * 0.07;
  for (let y = start; y < h * 0.99; y += 7 + rand() * 3) {
    const t = y / h;
    const room = Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.06) / 0.98))) ** 0.6 * (1 - 0.25 * t);
    for (const side of [-1, 1]) {
      if (rand() < 0.07) continue; // torn away
      const reach = (w / 2 - 6) * room * (0.85 + rand() * 0.15);
      if (reach < 6) continue;
      const drop = reach * (1.1 + rand() * 0.7); // towards the tip
      const color = greens[Math.floor(rand() * greens.length)];
      const light = 0.8 + rand() * 0.4;
      const base = y + side * 2;
      ctx.fillStyle = css(color, light);
      ctx.beginPath();
      ctx.moveTo(mid, base - 3);
      ctx.quadraticCurveTo(mid + side * reach * 0.5, base + drop * 0.3, mid + side * reach, base + drop);
      ctx.quadraticCurveTo(mid + side * reach * 0.45, base + drop * 0.42, mid, base + 3);
      ctx.fill();
      if (rand() < 0.12) {
        // a dry, brown tip
        ctx.strokeStyle = 'rgb(150,120,70)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(mid + side * reach * 0.8, base + drop * 0.78);
        ctx.lineTo(mid + side * reach, base + drop);
        ctx.stroke();
      }
    }
  }
  // the midrib over the leaflet bases, thick at the base, thin at the tip
  for (let y = 0; y < h; y += 4) {
    const t = y / h;
    ctx.fillStyle = 'rgb(150,148,78)';
    const half = 5 * (1 - t) + 1;
    ctx.fillRect(mid - half, y, half * 2, 5);
  }
}
