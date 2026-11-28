// The campus boundary along Gbalave Street (the +x side of the campus), from Google Street View of May 2026: the
// low railing wall from the front wall's corner past the Nunya Library, the small gate in it ("Poly small gate":
// the user, 2026-11-26, "the small gate is around the Nunya Library"), the gatehouse just inside, the red earth
// worn across the verge to it, the billboards and lay-by at the corner, the teak trees on the verge, and past the
// wall's end the bush that stands thick along the road and closes the campus off as well as any wall.
//
// [photo] what things look like and in what order (Street View, May 2026, every 10 m along the street);
// [osm] the street's line (APPROACH.gbalave) and the paved walk the gate path joins; [guess] sizes.
// Everything is measured from Gbalave Street's centreline, so it follows the street's bends.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, fitText, flatRing, lambert, LAYER, railings, railingWalls, roadStrip, seeded, single, type Placement, type WallRun, type WallStyle } from './kit.ts';
import { APPROACH, WALL, type Point2 } from './layout.ts';
import { groundShape, leafyShrubs, pavementMaterial, plasterMaterial, type TreeSpot } from './nature.ts';

export const PERIMETER = {
  /** [photo] kerb, a grass verge of about 6 m, then the wall: its line, this far off the street's centreline. */
  wallOffset: 9.5,
  /**
   * [photo] A low wall, lower than the front wall: a weathered cream plastered base, square piers, plain brown bars
   * between a top and a bottom rail. [guess] sizes (no one stands right by it in the pictures).
   */
  wall: { thickness: 0.22, base: 0.6, rail: 0.65, pierEvery: 2.8, pier: 0.34, color: 0xc9c2ac, pickets: 'straight' } as WallStyle,
  /**
   * [photo] The wall (a dark fence further on, behind the trees) runs from the corner to about here, where the
   * street reaches x 239; beyond it the verge is thick bush. Index into APPROACH.gbalave of the last point it reaches.
   */
  wallEndsAt: 5,
  /** [photo] The small gate: where it is, the opening, its two taller piers. Seen from both sides in Street View. */
  smallGate: { near: [162, -91] as Point2, opening: 2.4, pier: 0.6, pierHeight: 2.3 },
  /**
   * [photo] The gatehouse just inside the gate: a small cream hut with a door. [guess] on the east side of the way in
   * (-aside along the wall), since the path bends west towards the library.
   */
  gatehouse: { inside: 5.6, aside: -2.8, w: 2.8, d: 2.4, h: 2.6 },
  /** [osm] The paved walk past the Nunya Library (way 1339060848) that the path from the gate joins. */
  pathTo: [158.4, -121.5] as Point2,
  pathWidth: 2,
  /** [photo] Red earth worn across the verge from the road to the gate: this wide at the road, at the gate. */
  apron: { road: 6, gate: 3.2 },
  /**
   * [photo] Billboards on blue steel posts on the verge at the corner, in front of the wall, facing the street; s is
   * how far along the wall from the corner their middles are. A blank grey hoarding, a blue mobile money one, a
   * purple one for a phone network. [guess] sizes, from the cars and kekes parked under them.
   */
  boards: [
    { s: 10.5, w: 9, look: 'blank' },
    { s: 23.5, w: 9, look: 'money' },
    { s: 45.5, w: 8, look: 'network' },
  ] as { s: number; w: number; look: BoardLook }[],
  board: { out: 1.6, bottom: 1.9, h: 3.0 },
  /** [photo] Bare red earth between the road and the wall under the billboards, where cars and kekes pull in. */
  layBy: { from: 0, to: 52 },
  /** [photo] Teak trees along the verge, between the lay-by and the wall's end; this far off the centreline. */
  trees: { from: 58, every: 10, offset: 7.2 },
  /** Other trees keep this far off the wall's line (and treeSpace's 1.2 m more), so the verge trees can stand. */
  treesOffWall: 0.8,
  /**
   * [photo] Past the wall: bush two to three metres high, from just behind the kerb, as far as the campus's corner
   * where the street bends away ([osm] the campus outline leaves it at x ~501). Solid: no one walks through it.
   */
  bush: { near: 7.2, far: 16.5, toX: 500 },
};

export type BoardLook = 'blank' | 'money' | 'network';

const G = APPROACH.gbalave;
const CREAM = 0xd8cfb6; // [photo] the gatehouse, weathered like the wall
const BLUE_POST = 0x2f6fb0; // [photo]

/** The unit direction of a run and its normal on the campus side (the side the Asogli Complex is on). */
function frame(a: Point2, b: Point2): { t: Point2; n: Point2; len: number } {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const t: Point2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  return { t, n: [t[1], -t[0]], len };
}

/** A polyline moved `d` metres to its campus side, corners mitred. */
export function offsetLine(points: readonly Point2[], d: number): Point2[] {
  return points.map((p, k) => {
    const before = k > 0 ? frame(points[k - 1], p).n : null;
    const after = k < points.length - 1 ? frame(p, points[k + 1]).n : null;
    if (!before || !after) {
      const n = (before ?? after)!;
      return [p[0] + n[0] * d, p[1] + n[1] * d];
    }
    const m: Point2 = [before[0] + after[0], before[1] + after[1]];
    const ml = Math.hypot(m[0], m[1]);
    const scale = d / ((m[0] / ml) * before[0] + (m[1] / ml) * before[1]);
    return [p[0] + (m[0] / ml) * scale, p[1] + (m[1] / ml) * scale];
  });
}

/** A polyline as cumulative distances, with lookups by distance along it. */
class Path {
  readonly points: Point2[];
  readonly at0: number[] = [0];
  constructor(points: readonly Point2[]) {
    this.points = [...points];
    for (let k = 1; k < points.length; k++) this.at0.push(this.at0[k - 1] + frame(points[k - 1], points[k]).len);
  }
  get length(): number {
    return this.at0[this.at0.length - 1];
  }
  /** The point `s` metres along, and the direction and campus-side normal there. */
  at(s: number): { p: Point2; t: Point2; n: Point2 } {
    let k = 1;
    while (k < this.points.length - 1 && this.at0[k] < s) k++;
    const f = frame(this.points[k - 1], this.points[k]);
    const u = s - this.at0[k - 1];
    return { p: [this.points[k - 1][0] + f.t[0] * u, this.points[k - 1][1] + f.t[1] * u], t: f.t, n: f.n };
  }
  /** How far along the point nearest (x, z) is. */
  project([x, z]: Point2): number {
    let best = { d: Infinity, s: 0 };
    for (let k = 1; k < this.points.length; k++) {
      const [a, b] = [this.points[k - 1], this.points[k]];
      const f = frame(a, b);
      const u = Math.max(0, Math.min(f.len, (x - a[0]) * f.t[0] + (z - a[1]) * f.t[1]));
      const d = Math.hypot(a[0] + f.t[0] * u - x, a[1] + f.t[1] * u - z);
      if (d < best.d) best = { d, s: this.at0[k - 1] + u };
    }
    return best.s;
  }
  /** The stretch from s0 to s1 as straight runs, one per bend. */
  runs(s0: number, s1: number): WallRun[] {
    const cuts = [s0, ...this.at0.filter((s) => s > s0 && s < s1), s1];
    return cuts.slice(1).map((s, k) => ({ from: this.at(cuts[k]).p, to: this.at(s).p }));
  }
}

/** Where a point `d` off the street's centreline sits, `s` along the wall: the wall's frame turned onto the street. */
const off = (w: { p: Point2; n: Point2 }, by: number): Point2 => [w.p[0] - w.n[0] * by, w.p[1] - w.n[1] * by];

/**
 * The wall's line: from the front wall's east end (layout.ts WALL.reach.east, on z = 0) along the street, the
 * wall's offset off its centreline, to the last point it reaches.
 */
export function wallPath(): Path {
  const line = offsetLine(G.slice(0, PERIMETER.wallEndsAt + 1), PERIMETER.wallOffset);
  // Start at the corner: drop the points before the line crosses z = 0 (outside the front wall) and begin there.
  let k = 0;
  while (k < line.length - 1 && line[k + 1][1] > 0) k++;
  return new Path([[WALL.reach.east, 0], ...line.slice(k + 1)]);
}

/** Where the small gate is along the wall, and the pieces of wall either side of its piers. */
export function smallGate(): { s: number; p: Point2; t: Point2; n: Point2; runs: WallRun[] } {
  const path = wallPath();
  const g = PERIMETER.smallGate;
  const s = path.project(g.near);
  const half = g.opening / 2 + g.pier;
  return { s, ...path.at(s), runs: [...path.runs(0, s - half), ...path.runs(s + half, path.length)] };
}

/** The way through the small gate, from the street's centreline to the paved walk: for trees, people and the crowd. */
export function perimeterPaths(): { line: Point2[]; width: number }[] {
  const g = smallGate();
  const road: Point2 = [g.p[0] - g.n[0] * PERIMETER.wallOffset, g.p[1] - g.n[1] * PERIMETER.wallOffset];
  const inside: Point2 = [g.p[0] + g.n[0] * 2, g.p[1] + g.n[1] * 2];
  return [{ line: [road, g.p, inside, PERIMETER.pathTo], width: PERIMETER.pathWidth }];
}

/** A box turned to lie along (tx, tz), its foot at (x, y, z), and its outline on the ground. */
function turnedBox(x: number, z: number, t: Point2, w: number, d: number, h: number, y = 0): { geo: THREE.BufferGeometry; ring: number[] } {
  const yaw = Math.atan2(-t[1], t[0]);
  const geo = new THREE.BoxGeometry(w, h, d).translate(0, y + h / 2, 0).rotateY(yaw).translate(x, 0, z);
  const [hx, hz] = [w / 2, d / 2];
  const n: Point2 = [t[1], -t[0]];
  const ring = [
    [x - t[0] * hx - n[0] * hz, z - t[1] * hx - n[1] * hz],
    [x + t[0] * hx - n[0] * hz, z + t[1] * hx - n[1] * hz],
    [x + t[0] * hx + n[0] * hz, z + t[1] * hx + n[1] * hz],
    [x - t[0] * hx + n[0] * hz, z - t[1] * hx + n[1] * hz],
  ].flat();
  return { geo, ring };
}

/** A band between two offsets of the street's centreline, from s0 to s1 along `path`, as a ring. */
function band(path: Path, s0: number, s1: number, near: number, far: number): number[] {
  const steps = Math.max(1, Math.ceil((s1 - s0) / 4));
  const outer: number[] = [];
  const inner: number[] = [];
  for (let k = 0; k <= steps; k++) {
    const w = path.at(s0 + ((s1 - s0) * k) / steps);
    const [a, b] = [off(w, PERIMETER.wallOffset - near), off(w, PERIMETER.wallOffset - far)];
    outer.push(a[0], a[1]);
    inner.unshift(b[0], b[1]);
  }
  return [...outer, ...inner];
}

/** Everything along Gbalave Street. */
export function buildPerimeter(scene: THREE.Scene): void {
  const P = PERIMETER;
  const path = wallPath();
  const gate = smallGate();
  const treesOut: number[][] = [];
  const solidRings: number[][] = [];

  // The wall, either side of the gate. [photo] The verge's trees stand close to it, so other trees are kept only
  // 0.8 m off it (world.ts treeSpace adds 1.2 m to that).
  railingWalls(scene, 'Gbalave Street wall', gate.runs, P.wall);
  for (const r of gate.runs) {
    const f = frame(r.from, r.to);
    const [nx, nz] = [f.n[0] * P.treesOffWall, f.n[1] * P.treesOffWall];
    treesOut.push([r.from[0] + nx, r.from[1] + nz, r.to[0] + nx, r.to[1] + nz, r.to[0] - nx, r.to[1] - nz, r.from[0] - nx, r.from[1] - nz]);
  }

  // The gate: two taller piers with caps, the two leaves swung open against them on the campus side.
  const g = P.smallGate;
  const solid: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const along = side * (g.opening / 2 + g.pier / 2);
    const [x, z] = [gate.p[0] + gate.t[0] * along, gate.p[1] + gate.t[1] * along];
    const pier = turnedBox(x, z, gate.t, g.pier, g.pier, g.pierHeight);
    solid.push(pier.geo, turnedBox(x, z, gate.t, g.pier + 0.14, g.pier + 0.14, 0.12, g.pierHeight).geo);
    solidRings.push(pier.ring);
    // A leaf as wide as half the opening, hinged at the pier's inner face, standing out into the campus.
    const leafW = g.opening / 2;
    const hinge: Point2 = [gate.p[0] + gate.t[0] * side * (g.opening / 2), gate.p[1] + gate.t[1] * side * (g.opening / 2)];
    const mid: Point2 = [hinge[0] + gate.n[0] * (leafW / 2 + 0.05), hinge[1] + gate.n[1] * (leafW / 2 + 0.05)];
    leaves.push(turnedBox(mid[0], mid[1], gate.n, leafW, 0.04, 1.6, 0.08).geo);
  }
  const piers = single('small gate piers', mergeGeometries(solid), lambert({ color: P.wall.color }));
  piers.userData.solidRings = solidRings.splice(0);
  scene.add(piers);
  scene.add(single('small gate leaves', mergeGeometries(leaves), railings('straight')));

  // Red earth across the verge to the gate, and a little way in.
  const w0 = { p: gate.p, n: gate.n };
  const roadSide = (by: number, along: number): number[] => {
    const q = off(w0, P.wallOffset - by);
    return [q[0] + gate.t[0] * along, q[1] + gate.t[1] * along];
  };
  const apron = [
    ...roadSide(APPROACH.sideRoadWidth / 2 + 0.3, -P.apron.road / 2),
    ...roadSide(APPROACH.sideRoadWidth / 2 + 0.3, P.apron.road / 2),
    ...roadSide(P.wallOffset, P.apron.gate / 2),
    ...roadSide(P.wallOffset + 2.5, P.apron.gate / 2),
    ...roadSide(P.wallOffset + 2.5, -P.apron.gate / 2),
    ...roadSide(P.wallOffset, -P.apron.gate / 2),
  ];
  // The lay-by under the billboards: earth from the road's shoulder to the wall.
  const layBy = band(path, P.layBy.from, P.layBy.to, APPROACH.sideRoadWidth / 2 + APPROACH.shoulder, P.wallOffset - 0.2);
  const earth = groundShape('Gbalave Street earth', mergeGeometries([flatRing(apron, LAYER.earth), flatRing(layBy, LAYER.earth)]), 'earth');
  earth.userData.paved = [apron, layBy];
  scene.add(earth);
  treesOut.push(apron, layBy);

  // The path in from the gate to the paved walk past the library: concrete.
  const way = perimeterPaths()[0].line.slice(2); // from just inside the gate
  const walk = single('small gate path', roadStrip(way, P.pathWidth, LAYER.concrete), pavementMaterial('concrete', 0xf0ece4));
  scene.add(walk);
  const [pa, pb] = [way[0], way[way.length - 1]];
  const pf = frame(pa, pb);
  const pw = P.pathWidth / 2 + 0.5;
  treesOut.push([pa[0] + pf.n[0] * pw, pa[1] + pf.n[1] * pw, pb[0] + pf.n[0] * pw, pb[1] + pf.n[1] * pw, pb[0] - pf.n[0] * pw, pb[1] - pf.n[1] * pw, pa[0] - pf.n[0] * pw, pa[1] - pf.n[1] * pw]);

  scene.add(gatehouse(gate, treesOut));
  scene.add(banners(gate));
  scene.add(billboards(path, treesOut));
  scene.add(bush());

  const holder = new THREE.Object3D();
  holder.name = 'Gbalave Street trees out';
  holder.userData.treesOut = treesOut;
  scene.add(holder);
}

/** [photo] The small cream hut just inside the gate: plastered block, a flat slab roof, a door towards the gate. */
function gatehouse(gate: { p: Point2; t: Point2; n: Point2 }, treesOut: number[][]): THREE.Object3D {
  const H = PERIMETER.gatehouse;
  const [x, z] = [gate.p[0] + gate.n[0] * (H.inside + H.d / 2) + gate.t[0] * H.aside, gate.p[1] + gate.n[1] * (H.inside + H.d / 2) + gate.t[1] * H.aside];
  const group = new THREE.Group();
  group.name = 'small gatehouse';
  const body = turnedBox(x, z, gate.t, H.w, H.d, H.h);
  const walls = single('small gatehouse walls', body.geo, plasterMaterial(CREAM));
  walls.userData.solidRings = [body.ring];
  group.add(walls);
  group.add(single('small gatehouse roof', turnedBox(x, z, gate.t, H.w + 0.5, H.d + 0.5, 0.16, H.h).geo, lambert({ color: 0xbdb6a6 })));
  // The door and a window on the face towards the gate (the -n side), a hair proud of the wall.
  const face = (along: number, w: number, h: number, y: number) =>
    turnedBox(x - gate.n[0] * (H.d / 2 + 0.02) + gate.t[0] * along, z - gate.n[1] * (H.d / 2 + 0.02) + gate.t[1] * along, gate.t, w, 0.04, h, y).geo;
  group.add(single('small gatehouse door', face(-0.5, 0.9, 2.0, 0), lambert({ color: 0x5b3a26 })));
  group.add(single('small gatehouse window', face(0.75, 0.8, 0.7, 1.1), lambert({ color: 0x2d3338 })));
  treesOut.push(body.ring);
  return group;
}

/** [photo] Vinyl banners tied to the railings either side of the gate, facing the street. Wording is [guess]. */
function banners(gate: { p: Point2; t: Point2; n: Point2 }): THREE.Object3D {
  const group = new THREE.Group();
  group.name = 'small gate banners';
  const specs: { along: number; bg: string; fg: string; lines: string[] }[] = [
    { along: -3.9, bg: '#1d5fb4', fg: '#ffffff', lines: ['HO TECHNICAL UNIVERSITY', 'WELCOME FRESHERS'] },
    { along: 3.9, bg: '#b3262b', fg: '#ffe9a8', lines: ['SRC WEEK', 'ALL ARE WELCOME'] },
  ];
  const W = PERIMETER.wall;
  for (const b of specs) {
    const tex = canvasTexture(256, 96, (ctx) => {
      ctx.fillStyle = b.bg;
      ctx.fillRect(0, 0, 256, 96);
      fitText(ctx, b.lines[0], 128, 34, 236, 30, b.fg);
      fitText(ctx, b.lines[1], 128, 72, 236, 22, b.fg);
    });
    const geo = new THREE.PlaneGeometry(2.2, 0.82);
    const yaw = Math.atan2(-gate.t[1], gate.t[0]);
    // Planes face +z; turned by the run's yaw they face the street (-n). Hung on the railings' street side.
    geo.rotateY(yaw);
    const [x, z] = [gate.p[0] + gate.t[0] * b.along - gate.n[0] * (W.thickness / 2 + 0.03), gate.p[1] + gate.t[1] * b.along - gate.n[1] * (W.thickness / 2 + 0.03)];
    geo.translate(x, W.base + W.rail / 2 + 0.05, z);
    group.add(single('small gate banner', geo, tex ? lambert({ map: tex, side: THREE.DoubleSide }) : lambert({ color: new THREE.Color(b.bg).getHex() })));
  }
  return group;
}

/** The billboards at the corner on their blue posts, their faces to the street. */
function billboards(path: Path, treesOut: number[][]): THREE.Object3D {
  const B = PERIMETER.board;
  const group = new THREE.Group();
  group.name = 'Gbalave Street billboards';
  const posts: THREE.BufferGeometry[] = [];
  const backs: THREE.BufferGeometry[] = [];
  const rings: number[][] = [];
  for (const b of PERIMETER.boards) {
    const w = path.at(b.s);
    const c = off(w, B.out);
    for (const side of [-0.38, 0, 0.38]) {
      const [x, z] = [c[0] + w.t[0] * side * b.w, c[1] + w.t[1] * side * b.w];
      const post = turnedBox(x, z, w.t, 0.18, 0.18, B.bottom + B.h);
      posts.push(post.geo);
      rings.push(post.ring);
    }
    backs.push(turnedBox(c[0] + w.n[0] * 0.06, c[1] + w.n[1] * 0.06, w.t, b.w, 0.1, B.h, B.bottom).geo);
    const face = new THREE.PlaneGeometry(b.w, B.h);
    face.rotateY(Math.atan2(-w.t[1], w.t[0])); // faces -n: the street
    face.translate(c[0] - w.n[0] * 0.01, B.bottom + B.h / 2, c[1] - w.n[1] * 0.01);
    group.add(single(`billboard (${b.look})`, face, boardMaterial(b.look)));
    treesOut.push(band(path, b.s - b.w / 2 - 1, b.s + b.w / 2 + 1, PERIMETER.wallOffset - B.out - 1.5, PERIMETER.wallOffset - B.out + 1.5));
  }
  const steel = single('billboard posts', mergeGeometries(posts), lambert({ color: BLUE_POST }));
  steel.userData.solidRings = rings;
  group.add(steel);
  group.add(single('billboard backs', mergeGeometries(backs), lambert({ color: 0x8d9094 })));
  return group;
}

/** [photo] What the boards show; [guess] the words (the brands in the pictures are left out). */
function boardMaterial(look: BoardLook): THREE.Material {
  const tex = canvasTexture(512, 170, (ctx) => {
    if (look === 'blank') {
      ctx.fillStyle = '#a9adb0';
      ctx.fillRect(0, 0, 512, 170);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      for (let x = 0; x < 512; x += 64) ctx.fillRect(x, 0, 3, 170);
      return;
    }
    if (look === 'money') {
      const grad = ctx.createLinearGradient(0, 0, 512, 0);
      grad.addColorStop(0, '#1c4fa0');
      grad.addColorStop(1, '#2d7bd8');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 170);
      ctx.fillStyle = '#ffcb05';
      ctx.fillRect(0, 98, 512, 72);
      fitText(ctx, 'Send money home with a click', 190, 48, 340, 30, '#ffffff');
      fitText(ctx, "IT'S YOUR MONEY", 190, 134, 340, 34, '#1c4fa0');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(400, 18, 70, 130); // a phone
      ctx.fillStyle = '#1c4fa0';
      ctx.fillRect(408, 30, 54, 100);
      return;
    }
    const grad = ctx.createLinearGradient(0, 0, 0, 170);
    grad.addColorStop(0, '#5b2c91');
    grad.addColorStop(1, '#3a1d63');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 170);
    fitText(ctx, 'More data. More fun.', 256, 62, 460, 46, '#ffffff');
    fitText(ctx, 'STAY CONNECTED ALL DAY', 256, 128, 420, 26, '#f4d03f');
  });
  return tex ? lambert({ map: tex }) : lambert({ color: look === 'money' ? 0x1c4fa0 : look === 'network' ? 0x5b2c91 : 0xa9adb0 });
}

/** The verge's teak trees, between the lay-by and the wall's end, clear of the gate. Planted by world.ts. */
export function perimeterTrees(): TreeSpot[] {
  const P = PERIMETER;
  const path = wallPath();
  const gate = smallGate();
  const rand = seeded(9031);
  const out: TreeSpot[] = [];
  for (let s = P.trees.from; s < path.length - 2; s += P.trees.every) {
    const jitter = (rand() - 0.5) * 3;
    if (Math.abs(s + jitter - gate.s) < 5) continue;
    const p = off(path.at(s + jitter), P.wallOffset - P.trees.offset);
    out.push({ x: p[0], z: p[1], kind: 'shade', size: 0.85 + rand() * 0.25 });
  }
  return out;
}

/** The line along which the bush stands: the street from where the wall ends to the campus's corner. */
function bushPath(): Path {
  const P = PERIMETER;
  const pts: Point2[] = [];
  for (let k = P.wallEndsAt; k < G.length; k++) {
    const [x, z] = G[k];
    if (x <= P.bush.toX) {
      pts.push([x, z]);
      continue;
    }
    const [px, pz] = G[k - 1];
    const u = (P.bush.toX - px) / (x - px);
    pts.push([P.bush.toX, pz + (z - pz) * u]);
    break;
  }
  // The same line as the wall's, so band() measures from the street's centreline the same way.
  return new Path(offsetLine(pts, P.wallOffset));
}

/** The bush band as a ring (solid) and the shrubs in it. */
export function bushRing(): number[] {
  const P = PERIMETER;
  const path = bushPath();
  return band(path, 0, path.length, P.bush.near, P.bush.far);
}

function bush(): THREE.Object3D {
  const P = PERIMETER;
  const path = bushPath();
  const rand = seeded(7717);
  const specs: Placement[] = [];
  const rows = [P.bush.near + 1.3, (P.bush.near + P.bush.far) / 2, P.bush.far - 1.3];
  for (let s = 0.5; s < path.length; s += 2.8) {
    for (const d of rows) {
      const p = off(path.at(s + (rand() - 0.5) * 1.6), P.wallOffset - d - (rand() - 0.5) * 1.6);
      const r = 1.3 + rand() * 0.8;
      specs.push({ x: p[0], z: p[1], y: 0.2 + rand() * 0.4, rotY: rand() * Math.PI * 2, scale: [r, 0.9 + rand() * 1.0, r * (0.8 + rand() * 0.4)], color: [0x5a7a34, 0x4e6e2c, 0x6a8a3c, 0x55752f][Math.floor(rand() * 4)] });
    }
  }
  const mesh = leafyShrubs('Gbalave Street bush', specs, 0x5a7a34);
  const ring = bushRing();
  const holder = new THREE.Group();
  holder.name = 'Gbalave Street bush';
  holder.add(mesh);
  const solid = new THREE.Object3D();
  solid.name = 'Gbalave Street bush outline';
  solid.userData.solidRings = [ring];
  holder.add(solid);
  return holder;
}
