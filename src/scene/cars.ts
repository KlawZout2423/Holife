// Cars that read as cars, not boxes. Each body is lofted through cross-sections along its length: rounded sides
// that tuck in at the sill, a cabin narrower than the body, a raked windscreen, a curved roof, arches over the
// wheels and rounded corners. Its faces are then sorted into paint, glass (windscreen, side and rear windows,
// between black pillars), black trim (grille, intakes, underbody) and lamps (wrap-round headlights, tail lights,
// number plates); mirrors, door seams, door handles and tyres on five-spoke wheels are added. Paint and glass are
// glossy and reflect a painted sky. One draw call per material per model, however many cars.
// [guess] sizes from a Toyota Corolla (saloon), a Toyota Vitz (hatchback) and a Toyota HiAce (the trotro
// minibus); Ghana taxis are saloons with their four corners painted orange-yellow.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** [z, value] pairs listed from the front of the car (+z) to the back. */
type Profile = readonly (readonly [number, number])[];

export interface CarSpec {
  length: number;
  /** Half the body's width at its widest (mirrors stick out beyond it). */
  halfWidth: number;
  clearance: number;
  wheelRadius: number;
  tyreWidth: number;
  /** Distance between the left and right wheels' centres. */
  track: number;
  /** z of the front and rear axles. */
  axles: readonly [number, number];
  /** Height of the top of the body along the middle: bumper, bonnet, windscreen, roof, rear window, boot. */
  top: Profile;
  /** Height of the belt line: where the sides end and the windows (or the bonnet and boot) begin. */
  belt: Profile;
  /** Half-width of the top: the bonnet, and the cabin, which is narrower than the body. */
  topHalfWidth: Profile;
  /** How far in from each end the body rounds off, seen from above. */
  noseRound: number;
  tailRound: number;
  /** z where the windscreen meets the bonnet and the roof; where the rear window meets the roof and the boot. */
  windscreen: readonly [number, number];
  rearWindow?: readonly [number, number];
  /** z from the front of the first side window to the back of the last one; the black pillars between them. */
  sideGlass: readonly [number, number];
  pillars: readonly (readonly [number, number])[];
  /** A van's rear window is in its upright back, not in its top. */
  rearCapGlass?: boolean;
  /** z of the door seams; z of the door handles. */
  seams: readonly number[];
  handles: readonly number[];
  /** z of the wing mirrors. */
  mirrors: number;
}

/** [guess] A Toyota Corolla-sized saloon, 4.54 m long. */
export const SALOON: CarSpec = {
  length: 4.54, halfWidth: 0.88, clearance: 0.17, wheelRadius: 0.31, tyreWidth: 0.2, track: 1.5, axles: [1.36, -1.24],
  top: [[2.27, 0.66], [2.24, 0.76], [2.12, 0.84], [1.6, 0.9], [0.9, 0.97], [0.62, 1.12], [0.3, 1.32], [0.02, 1.43], [-0.5, 1.47], [-1.0, 1.43], [-1.3, 1.28], [-1.62, 1.07], [-1.95, 1.05], [-2.18, 1.0], [-2.27, 0.9]],
  belt: [[2.27, 0.64], [2.12, 0.8], [1.6, 0.86], [0.9, 0.94], [-1.0, 0.99], [-1.62, 1.03], [-2.18, 0.97], [-2.27, 0.88]],
  topHalfWidth: [[2.27, 0.6], [2.0, 0.76], [0.9, 0.79], [0.3, 0.68], [0.02, 0.63], [-1.0, 0.62], [-1.62, 0.76], [-2.27, 0.68]],
  noseRound: 0.4, tailRound: 0.3,
  windscreen: [0.88, 0.04], rearWindow: [-1.02, -1.6],
  sideGlass: [0.86, -1.25], pillars: [[-0.3, -0.2]],
  seams: [0.92, -0.25, -1.22], handles: [-0.08, -1.0], mirrors: 0.78,
};

/** [guess] A Toyota Vitz-sized hatchback, 3.9 m long. */
export const HATCH: CarSpec = {
  length: 3.9, halfWidth: 0.85, clearance: 0.16, wheelRadius: 0.29, tyreWidth: 0.18, track: 1.46, axles: [1.2, -1.17],
  top: [[1.95, 0.66], [1.9, 0.78], [1.75, 0.86], [1.3, 0.92], [0.85, 0.98], [0.5, 1.2], [0.15, 1.42], [-0.2, 1.49], [-1.2, 1.47], [-1.55, 1.4], [-1.75, 1.2], [-1.86, 1.05], [-1.95, 0.86]],
  belt: [[1.95, 0.64], [1.75, 0.82], [0.85, 0.95], [-1.4, 1.02], [-1.84, 1.03], [-1.95, 0.84]],
  topHalfWidth: [[1.95, 0.58], [1.7, 0.74], [0.85, 0.77], [0.2, 0.65], [-1.5, 0.63], [-1.82, 0.66], [-1.95, 0.62]],
  noseRound: 0.35, tailRound: 0.18,
  windscreen: [0.83, 0.12], rearWindow: [-1.52, -1.82],
  sideGlass: [0.82, -1.45], pillars: [[-0.25, -0.15]],
  seams: [0.87, -0.2, -1.12], handles: [-0.02, -0.9], mirrors: 0.72,
};

/** [guess] A Toyota HiAce-sized minibus (a trotro), 4.7 m long and 2 m tall, with sliding side windows. */
export const MINIBUS: CarSpec = {
  length: 4.7, halfWidth: 0.9, clearance: 0.19, wheelRadius: 0.33, tyreWidth: 0.21, track: 1.6, axles: [1.45, -1.12],
  top: [[2.35, 0.75], [2.3, 0.9], [2.15, 1.0], [1.75, 1.08], [1.55, 1.12], [1.2, 1.6], [0.88, 1.92], [0.6, 1.98], [-2.15, 1.98], [-2.3, 1.94], [-2.35, 1.82]],
  belt: [[2.35, 0.72], [2.15, 0.98], [1.55, 1.08], [-2.28, 1.12], [-2.35, 1.0]],
  topHalfWidth: [[2.35, 0.7], [2.1, 0.82], [1.55, 0.84], [0.88, 0.8], [-2.25, 0.8], [-2.35, 0.76]],
  noseRound: 0.25, tailRound: 0.08,
  windscreen: [1.53, 0.9], rearCapGlass: true,
  sideGlass: [1.5, -2.18], pillars: [[0.72, 0.62], [-0.32, -0.4], [-1.3, -1.38]],
  seams: [1.52, 0.67, -0.45], handles: [0.75, -0.3], mirrors: 1.42,
};

export type CarKind = 'saloon' | 'hatch' | 'taxi' | 'trotro';
const SPECS: Record<CarKind, CarSpec> = { saloon: SALOON, hatch: HATCH, taxi: SALOON, trotro: MINIBUS };

export type Part = 'paint' | 'glass' | 'trim' | 'metal' | 'lamp';
export const PARTS: readonly Part[] = ['paint', 'glass', 'trim', 'metal', 'lamp'];

// Interpolation along a profile, smooth through its points (Catmull-Rom), level beyond its ends.
function along(p: Profile, z: number): number {
  if (z >= p[0][0]) return p[0][1];
  if (z <= p[p.length - 1][0]) return p[p.length - 1][1];
  let i = 1;
  while (p[i][0] > z) i++;
  const [z1, v1] = p[i - 1];
  const [z2, v2] = p[i];
  const v0 = i >= 2 ? p[i - 2][1] : v1;
  const v3 = i + 1 < p.length ? p[i + 1][1] : v2;
  const t = (z1 - z) / (z1 - z2);
  // Tangents scaled down a little, so the curve does not overshoot between unevenly spaced points.
  const m1 = 0.4 * (v2 - v0);
  const m2 = 0.4 * (v3 - v1);
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * v1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * v2 + (t3 - t2) * m2;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** The facts about the body at one z: its outline (right half) and the heights the parts are cut by. */
interface Section {
  points: [number, number][]; // 11 points [x, y], bottom middle round the right side to top middle
  belt: number;
  top: number;
  bottom: number;
  halfWidth: number;
}

/** The body's cross-section at z (front +z), as 11 points round its right half. */
export function section(s: CarSpec, z: number): Section {
  const half = s.length / 2;
  const front = Math.min(1, Math.max(0, (half - z) / s.noseRound));
  const back = Math.min(1, Math.max(0, (z + half) / s.tailRound));
  const end = Math.min(front, back); // 0 at the very tip, 1 once clear of the rounding
  const round = 0.74 + 0.26 * Math.sqrt(Math.max(0, 1 - (1 - end) ** 2));
  const hw = s.halfWidth * round;
  const t = along(s.top, z);
  const b = Math.min(along(s.belt, z), t - 0.015);
  let yb = s.clearance + 0.16 * (1 - front) ** 2 + 0.12 * (1 - back) ** 2; // the bumpers lift at the ends
  for (const axle of s.axles) {
    const d = Math.abs(z - axle);
    const r = s.wheelRadius + 0.07;
    if (d < r) yb = Math.max(yb, s.wheelRadius + Math.sqrt(r * r - d * d) - 0.02); // the wheel arch
  }
  yb = Math.min(yb, b - 0.14);
  const tw = Math.min(along(s.topHalfWidth, z), hw * 0.95);
  const h = t - b;
  const sideTop = Math.min(hw * 0.94, lerp(hw * 0.94, tw, 0.04));
  const y8 = b + 0.93 * h;
  const points: [number, number][] = [
    [0, yb],
    [hw * 0.82, yb],
    [hw * 0.965, yb + 0.045],
    [hw, yb + 0.4 * (b - yb)],
    [hw * 0.99, yb + 0.78 * (b - yb)],
    [hw * 0.96, b],
    [sideTop, b + 0.05 * h + 0.008],
    [lerp(hw * 0.94, tw, 0.5), b + 0.5 * h + 0.004],
    [tw, y8],
    [tw * 0.72, Math.max(y8 + 0.002, t - 0.012)],
    [0, t],
  ];
  return { points, belt: b, top: t, bottom: yb, halfWidth: hw };
}

/** Which part a face of the body belongs to. */
const Tag = { Paint: 0, Glass: 1, Trim: 2, Lamp: 3 } as const;
type Tag = (typeof Tag)[keyof typeof Tag];

/** Grows one triangle soup with a tag and a colour per triangle. */
class Soup {
  pos: number[] = [];
  col: number[] = [];
  tags: Tag[] = [];
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, tag: Tag, color: readonly [number, number, number]): void {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let k = 0; k < 3; k++) this.col.push(...color);
    this.tags.push(tag);
  }
}

const WHITE: [number, number, number] = [1, 1, 1];
const SEAM: [number, number, number] = [0.32, 0.32, 0.32];
const BLACK: [number, number, number] = [0.045, 0.045, 0.05];
const UNDER: [number, number, number] = [0.03, 0.03, 0.03];
const HEADLAMP: [number, number, number] = [0.92, 0.93, 0.95];
const TAILLAMP: [number, number, number] = [0.62, 0.04, 0.04];
const PLATE: [number, number, number] = [0.93, 0.93, 0.9];
const TAXI_PLATE: [number, number, number] = [0.95, 0.78, 0.12];
/** [common knowledge] the orange-yellow on a Ghana taxi's corners, as a vertex colour (linear). */
const TAXI_CORNERS: [number, number, number] = [0.98, 0.42, 0.04];

/** z of the stations the body is lofted through: every 6 cm, and exactly on every edge a part is cut along. */
function stations(s: CarSpec): number[] {
  const half = s.length / 2;
  const z: number[] = [];
  for (let v = half; v > -half; v -= 0.06) z.push(v);
  z.push(-half);
  const cuts = [...s.windscreen, ...(s.rearWindow ?? []), ...s.sideGlass, ...s.pillars.flat(), half - 0.3, -half + 0.22];
  for (const c of cuts) z.push(c);
  for (const seam of s.seams) z.push(seam - 0.012, seam + 0.012);
  for (const axle of s.axles) for (let d = -0.4; d <= 0.4; d += 0.04) z.push(axle + d);
  const sorted = z.filter((v) => v <= half && v >= -half).sort((a, b) => b - a);
  return sorted.filter((v, i) => i === 0 || sorted[i - 1] - v > 0.004);
}

const inside = (z: number, a: number, b: number) => z < Math.max(a, b) && z > Math.min(a, b);

/** Builds a body as tagged, coloured triangles: the loft, then a cap at each end. */
function body(s: CarSpec, taxi: boolean): Soup {
  const soup = new Soup();
  const zs = stations(s);
  const sections = zs.map((z) => section(s, z));
  // A ring of 20 points round each section: the right half bottom to top, then the left half top to bottom.
  const ring = (k: number): THREE.Vector3[] => {
    const p = sections[k].points;
    const out = p.map(([x, y]) => new THREE.Vector3(x, y, zs[k]));
    for (let j = 9; j >= 1; j--) out.push(new THREE.Vector3(-p[j][0], p[j][1], zs[k]));
    return out;
  };
  const rings = zs.map((_, k) => ring(k));
  const half = s.length / 2;
  const corners = (z: number) => taxi && (z > s.axles[0] - 0.45 || z < s.axles[1] + 0.3);

  for (let k = 0; k + 1 < rings.length; k++) {
    const z = (zs[k] + zs[k + 1]) / 2;
    const sec = section(s, z);
    const h = sec.top - sec.belt;
    for (let j = 0; j < 20; j++) {
      const row = j < 10 ? j : 19 - j;
      let tag: Tag = Tag.Paint;
      let color: readonly [number, number, number] = WHITE;
      if (row <= 1) [tag, color] = [Tag.Trim, UNDER];
      else if (row === 6 || row === 7) {
        if (inside(z, s.sideGlass[0], s.sideGlass[1]) && h > 0.16) {
          const pillar = s.pillars.some(([a, b]) => inside(z, a, b));
          [tag, color] = pillar ? [Tag.Trim, BLACK] : [Tag.Glass, WHITE];
        }
      } else if (row === 9) {
        if (inside(z, s.windscreen[0], s.windscreen[1])) tag = Tag.Glass;
        else if (s.rearWindow && inside(z, s.rearWindow[0], s.rearWindow[1])) tag = Tag.Glass;
      }
      if (tag === Tag.Paint) {
        if (row >= 2 && row <= 5 && s.seams.some((seam) => Math.abs(z - seam) < 0.012)) color = SEAM;
        else if (row >= 2 && row <= 5 && corners(z)) color = TAXI_CORNERS;
      }
      const a = rings[k][j];
      const b = rings[k][(j + 1) % 20];
      const c = rings[k + 1][j];
      const d = rings[k + 1][(j + 1) % 20];
      soup.tri(a, c, b, tag, color);
      soup.tri(b, c, d, tag, color);
    }
  }
  cap(soup, rings[0], sections[0], 1, taxi);
  cap(soup, rings[rings.length - 1], sections[sections.length - 1], -1, taxi);
  return soup;
}

/**
 * Closes one end: a flat fan of paint (the bumper's face). The lamps, grille and plates are set into it later as
 * shapes of their own, so their edges come out straight.
 */
function cap(soup: Soup, outer: THREE.Vector3[], sec: Section, dir: 1 | -1, taxi: boolean): void {
  const centre = new THREE.Vector3(0, (sec.bottom + sec.top) / 2, outer[0].z);
  const color = taxi ? TAXI_CORNERS : WHITE;
  for (let j = 0; j < 20; j++) {
    const [a, b] = [outer[j], outer[(j + 1) % 20]];
    if (dir > 0) soup.tri(a, b, centre, Tag.Paint, color);
    else soup.tri(a, centre, b, Tag.Paint, color);
  }
}

/** One tyre (rounded, with a sidewall) on a five-spoke alloy wheel, axle along x, centre at the origin. */
function wheel(s: CarSpec): { tyre: THREE.BufferGeometry; rim: THREE.BufferGeometry } {
  const r = s.wheelRadius;
  const w = s.tyreWidth / 2;
  const rimR = r * 0.64;
  const tyreProfile = [
    [rimR, -w * 0.92], [r * 0.86, -w], [r * 0.97, -w * 0.88], [r, -w * 0.55], [r, w * 0.55], [r * 0.97, w * 0.88], [r * 0.86, w], [rimR, w * 0.92],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const tyre = new THREE.LatheGeometry(tyreProfile, 18).rotateZ(Math.PI / 2);
  const dish = [[0.001, w * 0.55], [rimR * 0.25, w * 0.6], [rimR * 0.3, w * 0.35], [rimR * 0.92, w * 0.3], [rimR, w * 0.78], [rimR * 1.02, w * 0.9]].map(([x, y]) => new THREE.Vector2(x, y));
  const parts: THREE.BufferGeometry[] = [new THREE.LatheGeometry(dish, 18).rotateZ(-Math.PI / 2)];
  for (let k = 0; k < 5; k++) {
    const spoke = new THREE.BoxGeometry(0.035, rimR * 0.72, 0.05).translate(w * 0.62, rimR * 0.5, 0);
    parts.push(spoke.rotateX((k / 5) * Math.PI * 2));
  }
  const strip = (g: THREE.BufferGeometry) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(n.attributes)) if (name !== 'position' && name !== 'normal') n.deleteAttribute(name);
    return n;
  };
  return { tyre: strip(tyre), rim: mergeGeometries(parts.map(strip)) };
}

/** The finished pieces of one model, ready for InstancedMeshes: position, normal and colour each. */
export type CarParts = Record<Part, THREE.BufferGeometry>;

/** Collects non-indexed geometry with one colour for all of it into a part. */
class Bucket {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  add(g: THREE.BufferGeometry, color: readonly [number, number, number], at?: THREE.Matrix4): void {
    const geo = at ? g.clone().applyMatrix4(at) : g;
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(...color);
    }
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

/** Builds one car model in its own space: ground at y = 0, front towards +z, centred on the origin. */
export function carParts(kind: CarKind): CarParts {
  const s = SPECS[kind];
  const taxi = kind === 'taxi';
  const soup = body(s, taxi);
  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.Float32BufferAttribute(soup.pos, 3));
  const shaded = toCreasedNormals(raw, (32 * Math.PI) / 180); // crisp creases where panels meet, smooth elsewhere
  const pos = shaded.getAttribute('position');
  const nor = shaded.getAttribute('normal');
  const buckets: Record<Part, Bucket> = { paint: new Bucket(), glass: new Bucket(), trim: new Bucket(), metal: new Bucket(), lamp: new Bucket() };
  const byTag: Record<Tag, Part> = { [Tag.Paint]: 'paint', [Tag.Glass]: 'glass', [Tag.Trim]: 'trim', [Tag.Lamp]: 'lamp' };
  soup.tags.forEach((tag, f) => {
    const b = buckets[byTag[tag]];
    for (let v = f * 3; v < f * 3 + 3; v++) {
      b.pos.push(pos.getX(v), pos.getY(v), pos.getZ(v));
      b.nor.push(nor.getX(v), nor.getY(v), nor.getZ(v));
      b.col.push(soup.col[v * 3], soup.col[v * 3 + 1], soup.col[v * 3 + 2]);
    }
  });

  // Wheels, the left ones turned round so their spokes face out.
  const { tyre, rim } = wheel(s);
  const m = new THREE.Matrix4();
  for (const axle of s.axles) {
    for (const side of [1, -1]) {
      m.makeRotationY(side > 0 ? 0 : Math.PI).setPosition(side * s.track / 2, s.wheelRadius, axle);
      buckets.trim.add(tyre, [0.035, 0.035, 0.035], m);
      buckets.metal.add(rim, [0.62, 0.63, 0.65], m);
    }
  }
  // The front and back: lamp clusters set into the corners (they show where the body curves away), a grille,
  // number plates, and on a van an upright rear window.
  const half = s.length / 2;
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d).toNonIndexed();
  for (const dir of [1, -1] as const) {
    const corner = section(s, dir * (half - 0.12));
    const end = section(s, dir * half);
    const y = corner.belt - (dir > 0 ? 0.05 : 0.08);
    for (const side of [1, -1]) {
      const at = m.makeRotationY(side * dir * 0.38).setPosition(side * corner.halfWidth * 0.72, y, dir * (half - 0.15));
      if (dir > 0) buckets.lamp.add(box(0.46, 0.15, 0.18), HEADLAMP, at);
      else if (!s.rearCapGlass) buckets.lamp.add(box(0.4, 0.14, 0.16), TAILLAMP, at);
      else buckets.lamp.add(box(0.13, 0.34, 0.06), TAILLAMP, m.makeTranslation(side * (end.halfWidth - 0.09), end.belt - 0.12, -half - 0.01));
    }
    if (dir > 0) buckets.trim.add(box(end.halfWidth * 0.9, 0.11, 0.05), BLACK, m.makeTranslation(0, (end.bottom + end.belt) / 2 + 0.03, half));
    const plateY = dir > 0 ? end.bottom + 0.07 : end.belt - 0.16;
    buckets.lamp.add(box(0.52, 0.12, 0.02), taxi ? TAXI_PLATE : PLATE, m.makeTranslation(0, plateY, dir * (half + 0.012)));
    if (dir < 0 && s.rearCapGlass) {
      const h = end.top - end.belt - 0.26;
      buckets.glass.add(box(end.halfWidth * 1.5, h, 0.02), WHITE, m.makeTranslation(0, end.belt + 0.08 + h / 2, -half - 0.006));
    }
  }
  // Wing mirrors on stalks, door handles.
  const mirror = section(s, s.mirrors);
  const mirrorGeo = new THREE.BoxGeometry(0.07, 0.11, 0.17).toNonIndexed();
  const stalk = new THREE.BoxGeometry(0.1, 0.03, 0.05).toNonIndexed();
  for (const side of [1, -1]) {
    const x = side * (mirror.halfWidth * 0.95 + 0.1);
    buckets.trim.add(mirrorGeo, BLACK, m.makeRotationY(side * 0.12).setPosition(x, mirror.belt + 0.1, s.mirrors));
    buckets.trim.add(stalk, BLACK, m.makeTranslation(x - side * 0.07, mirror.belt + 0.06, s.mirrors + 0.02));
    for (const hz of s.handles) {
      const sec = section(s, hz);
      buckets.metal.add(new THREE.BoxGeometry(0.02, 0.03, 0.14).toNonIndexed(), [0.5, 0.5, 0.52], m.makeTranslation(side * (sec.points[4][0] + 0.005), sec.belt - 0.07, hz));
    }
  }
  return { paint: buckets.paint.geometry(), glass: buckets.glass.geometry(), trim: buckets.trim.geometry(), metal: buckets.metal.geometry(), lamp: buckets.lamp.geometry() };
}

// ---------------------------------------------------------------------------------------------------------
// Materials and placing

/**
 * A sky to reflect, painted once: blue overhead fading to a pale haze at the horizon, a few clouds, a dark band of
 * trees and buildings, then the ground. Null outside a browser (the Node tests).
 */
export function skyReflection(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const [w, h] = [512, 256];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const sky = ctx.createLinearGradient(0, 0, 0, h / 2);
  sky.addColorStop(0, '#3f78c4');
  sky.addColorStop(0.7, '#9fc3e6');
  sky.addColorStop(1, '#dbe7f0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (const [x, y, rx, ry] of [[60, 70, 50, 10], [200, 50, 70, 12], [330, 80, 40, 8], [430, 60, 60, 11]]) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const ground = ctx.createLinearGradient(0, h / 2, 0, h);
  ground.addColorStop(0, '#6b6a58');
  ground.addColorStop(0.2, '#5d5a48');
  ground.addColorStop(1, '#2f2c26');
  ctx.fillStyle = ground;
  ctx.fillRect(0, h / 2, w, h / 2);
  // trees and buildings along the horizon
  for (let x = 0; x < w; x += 6) {
    const t = Math.sin(x * 0.05) * 4 + Math.sin(x * 0.13) * 3;
    ctx.fillStyle = x % 48 < 20 ? '#c9c6bc' : '#3d5a32';
    ctx.fillRect(x, h / 2 - 9 - t, 6, 11 + t);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let materials: Record<Part, THREE.MeshStandardMaterial> | undefined;

function carMaterials(): Record<Part, THREE.MeshStandardMaterial> {
  if (materials) return materials;
  const envMap = skyReflection();
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ envMap, ...p });
  materials = {
    paint: std({ vertexColors: true, roughness: 0.3, metalness: 0.25, envMapIntensity: 0.9 }),
    glass: std({ color: 0x0b1015, roughness: 0.05, metalness: 0, envMapIntensity: 1.6 }),
    trim: std({ vertexColors: true, roughness: 0.75, metalness: 0, envMapIntensity: 0.4 }),
    metal: std({ vertexColors: true, roughness: 0.32, metalness: 1, envMapIntensity: 1 }),
    lamp: std({ vertexColors: true, roughness: 0.12, metalness: 0, envMapIntensity: 1.2 }),
  };
  return materials;
}

const models = new Map<CarKind, CarParts>();

/** One car to place: where, which way its front faces (0 = +z), what it is and its paint. */
export interface CarSpot {
  x: number;
  z: number;
  yaw: number;
  kind: CarKind;
  color: number;
}

/**
 * Places cars: an InstancedMesh per material per kind of car, all in one group called `name`. Each car's paint
 * is its own colour; on a taxi, the orange-yellow corners stay orange-yellow.
 */
export function buildCars(name: string, spots: readonly CarSpot[]): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  const mats = carMaterials();
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  for (const kind of ['saloon', 'hatch', 'taxi', 'trotro'] as const) {
    const mine = spots.filter((s) => s.kind === kind);
    if (!mine.length) continue;
    const parts = models.get(kind) ?? models.set(kind, carParts(kind)).get(kind)!;
    for (const part of PARTS) {
      const mesh = new THREE.InstancedMesh(parts[part], mats[part], mine.length);
      mine.forEach((s, i) => {
        mesh.setMatrixAt(i, m.makeRotationY(s.yaw).setPosition(s.x, 0, s.z));
        if (part === 'paint') mesh.setColorAt(i, c.setHex(s.color));
      });
      mesh.name = `${name} ${kind} ${part}`;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return group;
}
