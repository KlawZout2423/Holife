// Nogora Junction and the hostel road: Wudake Avenue's north-west arm, from Poly Road up past the Nogora Hostel to the
// villa with the dish. From the user's 16 photos of 20 December 2026, taken walking up it.
//
// [photo] what stands where, in what order, and how it looks; [osm] the road's line and the houses these replace
// (REPLACES); [satellite] that the cream block from 71 m to 160 m up on the left is the hostel; [guess] sizes, read off
// doors, cars and people in the photos. The phone numbers painted on the signs are left out on purpose.
//
// Everything is measured along a road: `s` metres from the junction, `o` metres to the left of its centreline (negative:
// to the right). It is all built level, at y = 0: the hills are added as the picture is drawn (hills.ts), so nothing here
// may add the land's height itself.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { atlasPlane, blockers, canvasTexture, fitText, lambert, seeded, single, type BoxSpec, type Placement } from './kit.ts';
import { APPROACH, type Point2 } from './layout.ts';
import { blockMaterial, containerMaterial, leafyShrubs, pavementMaterial, plasterMaterial, groundMaterial, sheetMaterial, SHEETS, photoMaterial, type TreeSpot } from './nature.ts';
import type { LampSources } from './nightLights.ts';
import { OSM_BUILDINGS } from './osmData.ts';
import { OSM_TOWN_BUILDINGS } from './osmTown.ts';
import { alongYaw, StaticBatch, UNIT_BOX } from './props.ts';

/** The OSM outlines drawn here instead, from the photos. */
export const REPLACES: readonly number[] = [
  1157509529, // Green Bowl Kitchen
  1157509524, // Nogora Tasty Indomie and the Nogora Junction Pub, one plot
  902664951, 902664950, // the old house with the rusty roof on the left corner
  902664956, // the white and yellow house with the tiled roof
  1187367147, 1187367146, 1187367145, 1187367152, 1187367153, 1187367154, 1187367159, // the Nogora Hostel's front
  902662862, // the villa
];

const CREAM = 0xfbe6cd;
const OXBLOOD = 0x8c3a2d;
const BLACK = 0x24262a;
const GOLD = 0xc9962f;
const GREEN = 0x1f7a4a;
const DARK_TIMBER = 0x4a3d33;
const DOOR = 0x33373b;
const CONCRETE = 0xc9bfae;
const CHANNEL = 0x46332a;
const KERB = 0xcbaa88;
const LAMP_GREY = 0x7d8683;
const POLE_WOOD = 0x9a8764;
const VILLA = 0xab9d83;
const VILLA_WALL = 0x5d4a39;
const ZINC = 0x9a9c9c;
const RUST = 0x7a5236;

/** [photo] The colours that are bare wood here: they take the split-wood photo (nature.ts `wood`) instead of flat paint. */
/** Roof colours that mean the zinc has rusted through: drawn with the rusty-iron photo. */
const RUSTY = new Set([RUST, 0x7c4433]);
const WOODEN = new Set([POLE_WOOD, DARK_TIMBER, 0x7d6e55, 0x6b5a44, 0x9c7a52, 0x8a7357]);
type SheetName = keyof typeof SHEETS;

type Fixture = NonNullable<LampSources['fixtures']>[number];
/** Which way a face looks: along the road (up, away from the junction, or down) or across it. */
type Facing = 'up' | 'down' | 'left' | 'right';

interface Spot {
  x: number;
  z: number;
  /** The road's direction there. */
  t: Point2;
}
type Frame = (s: number, o: number) => Spot;

/** Places things along a line of points: `s` along it, `o` to the left of it. */
function frameOf(line: readonly Point2[]): Frame {
  const starts = [0];
  for (let k = 1; k < line.length; k++) starts.push(starts[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
  return (s, o) => {
    let k = 1;
    while (k < line.length - 1 && starts[k] < s) k++;
    const len = starts[k] - starts[k - 1];
    const t: Point2 = [(line[k][0] - line[k - 1][0]) / len, (line[k][1] - line[k - 1][1]) / len];
    const u = s - starts[k - 1];
    return { x: line[k - 1][0] + t[0] * u + t[1] * o, z: line[k - 1][1] + t[1] * u - t[0] * o, t };
  };
}

/** [osm] The arm the photos walk up, on past APPROACH.wudakeNW's last point to the villa. */
export const armAt: Frame = frameOf([...APPROACH.wudakeNW, [200.7, 215.1], [239, 223.9]]);
const southAt: Frame = frameOf(APPROACH.wudakeS.slice(0, 3));
const polyAt: Frame = frameOf([APPROACH.road[1], APPROACH.road[2]]);

/** How far up the arm this file builds. */
const TOP = 236;
/** Lanes and ramps the left drain goes under, from and to. */
const LEFT_GAPS: readonly [number, number][] = [[58, 68], [158.6, 166], [213, 220]];

interface Piece {
  s: [number, number];
  o: [number, number];
  y: [number, number];
  color: number;
}

/** Everything gathered before it goes into the scene, so the whole street is a handful of draw calls. */
class Parts {
  readonly plaster = new StaticBatch();
  readonly blocks = new StaticBatch();
  readonly plain = new StaticBatch();
  readonly concrete = new StaticBatch();
  readonly steel = new StaticBatch();
  /** Board walls and decks (weathered planks), and bare wood: poles, posts, rafters (split wood). */
  readonly planks = new StaticBatch();
  readonly wood = new StaticBatch();
  readonly heaps = { earth: new StaticBatch(), sand: new StaticBatch(), chippings: new StaticBatch() };
  readonly sheets = { zinc: new StaticBatch(), span: new StaticBatch(), rusty: new StaticBatch() };
  readonly solid: number[][] = [];
  readonly occluders: { ring: number[]; top: number }[] = [];
  readonly treesOut: number[][] = [];
  readonly signs: THREE.BufferGeometry[] = [];
  readonly lamps: Fixture[] = [];
  readonly weeds: Placement[] = [];
  readonly masts: Placement[] = [];
  readonly hedges: Placement[] = [];
  readonly wires: number[] = [];
}

/** One metre tall, its foot at 0. */
const POST = new THREE.CylinderGeometry(0.7, 1, 1, 9, 1, true).translate(0, 0.5, 0).toNonIndexed();

/** A wire hanging between two points. */
function span(p: Parts, a: THREE.Vector3, b: THREE.Vector3, sag: number): void {
  const on = (u: number) => [a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - 4 * sag * u * (1 - u), a.z + (b.z - a.z) * u];
  for (let i = 0; i < 8; i++) {
    const [q, r] = [on(i / 8), on((i + 1) / 8)];
    p.wires.push(...q, ...r);
    cable(p, new THREE.Vector3(...q), new THREE.Vector3(...r), CABLE_THICK);
  }
}

/** [guess] Overhead lines are aluminium conductors and black service cables, 1.5 to 3 cm across. */
const CABLE_THICK = 0.022;
const CABLE = 0x1d1e1f;

/** A length of cable from one point to another, as a thin rod (the line drawn with it keeps it seen from afar). */
function cable(p: Parts, a: THREE.Vector3, b: THREE.Vector3, thick: number): void {
  const along = b.clone().sub(a);
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
  p.plain.add(UNIT_BOX, new THREE.Matrix4().compose(a, turn, new THREE.Vector3(thick, along.length(), thick)), CABLE);
}

/** Builds along one road. */
class Site {
  readonly p: Parts;
  readonly at: Frame;

  constructor(p: Parts, at: Frame) {
    this.p = p;
    this.at = at;
  }

  /** A box lying along the road. One that starts on the ground goes on down, so no light shows under it on a slope. */
  box(batch: StaticBatch, b: Piece): void {
    if (batch === this.p.plain && WOODEN.has(b.color)) batch = this.p.wood;
    const [s, o] = [(b.s[0] + b.s[1]) / 2, (b.o[0] + b.o[1]) / 2];
    const f = this.at(s, o);
    const foot = b.y[0] === 0 ? 0.6 : 0;
    batch.placed(UNIT_BOX, {
      x: f.x, z: f.z, y: b.y[0] - foot, rotY: alongYaw(f.t[0], f.t[1]),
      scale: [Math.abs(b.s[1] - b.s[0]), b.y[1] - b.y[0] + foot, Math.abs(b.o[1] - b.o[0])],
    }, b.color);
  }

  ring(s: readonly [number, number], o: readonly [number, number]): number[] {
    const f = this.at((s[0] + s[1]) / 2, (o[0] + o[1]) / 2);
    const [hs, ho] = [Math.abs(s[1] - s[0]) / 2, Math.abs(o[1] - o[0]) / 2];
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => [f.x + f.t[0] * hs * a + f.t[1] * ho * b, f.z + f.t[1] * hs * a - f.t[0] * ho * b]);
  }

  /** A straight bar from one point to another, each [s, o, height]. */
  beam(a: [number, number, number], b: [number, number, number], thick: number, color: number): void {
    const [p, q] = [this.point(...a), this.point(...b)];
    const along = q.clone().sub(p);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
    (WOODEN.has(color) ? this.p.wood : this.p.plain).add(UNIT_BOX, new THREE.Matrix4().compose(p, turn, new THREE.Vector3(thick, along.length(), thick)), color);
  }

  /** A round post, thinner at the top, which may lean: `by` is how far its top stands from its foot, up the road and left. */
  post(s: number, o: number, h: number, r: number, color: number, by: Point2 = [0, 0]): void {
    const [p, q] = [this.point(s, o, -0.4), this.point(s + by[0], o + by[1], h)];
    const along = q.clone().sub(p);
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize());
    (WOODEN.has(color) ? this.p.wood : this.p.plain).add(POST, new THREE.Matrix4().compose(p, turn, new THREE.Vector3(r, along.length(), r)), color);
  }

  /** An upright strip hanging `drop` below a line from one point to another: the edge board of a sloping roof. */
  band(a: [number, number, number], b: [number, number, number], drop: number, color: number): void {
    const [p, q] = [this.point(...a), this.point(...b)];
    const strip = [p.x, p.y, p.z, q.x, q.y, q.z, q.x, q.y - drop, q.z, p.x, p.y, p.z, q.x, q.y - drop, q.z, p.x, p.y - drop, p.z];
    const back: number[] = [];
    for (let i = 0; i < strip.length; i += 9) back.push(...strip.slice(i, i + 3), ...strip.slice(i + 6, i + 9), ...strip.slice(i + 3, i + 6));
    this.p.plain.triangles([...strip, ...back], color);
  }

  /** A feather flag on its pole, as shops stand by the road. */
  flag(s: number, o: number, foot: number, h: number, color: number): void {
    this.beam([s, o, foot], [s, o, foot + h], 0.04, 0xd8d8d4);
    this.box(this.p.plain, { s: [s, s + 0.5], o: [o - 0.01, o + 0.01], y: [foot + h * 0.35, foot + h * 0.92], color });
    this.box(this.p.plain, { s: [s, s + 0.32], o: [o - 0.01, o + 0.01], y: [foot + h * 0.92, foot + h], color });
    this.box(this.p.plain, { s: [s + 0.42, s + 0.5], o: [o - 0.015, o + 0.015], y: [foot + h * 0.35, foot + h * 0.92], color: GOLD });
  }

  /** People, kekes and trees stay out of it; the camera too, when it is tall enough to hide behind. */
  block(s: [number, number], o: [number, number], top: number): void {
    const ring = this.ring(s, o);
    this.p.solid.push(ring);
    this.p.treesOut.push(ring);
    if (top > 1.8) this.p.occluders.push({ ring, top });
  }

  /** A painted wall or house body with a darker foot, as the hostel's are. */
  painted(b: Piece, foot?: { color: number; h: number }): void {
    this.box(this.p.plaster, b);
    if (foot) this.box(this.p.plaster, { s: [b.s[0] - 0.03, b.s[1] + 0.03], o: [b.o[0] - 0.03, b.o[1] + 0.03], y: [0, foot.h], color: foot.color });
    this.block(b.s, b.o, b.y[1]);
  }

  point(s: number, o: number, y: number): THREE.Vector3 {
    const f = this.at(s, o);
    return new THREE.Vector3(f.x, y, f.z);
  }

  /** A roofing sheet: eaves a-b, top c-d. Its ribs run down the slope. */
  sheet(name: SheetName, corners: readonly [number, number, number][], color: number): void {
    const kind: SheetName = name === 'zinc' && RUSTY.has(color) ? 'rusty' : name; // [photo] old zinc gone brown is rust
    const [a, b, c, d] = corners.map(([s, o, y]) => this.point(s, o, y));
    const tile = SHEETS[kind].tile;
    const [u, v] = [a.distanceTo(b) / tile, b.distanceTo(c) / tile];
    const up = new THREE.Vector3().crossVectors(b.clone().sub(a), d.clone().sub(a)).y > 0;
    const order = up ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
    const uv = up ? [0, 0, u, 0, u, v, 0, 0, u, v, 0, v] : [0, 0, u, v, u, 0, 0, 0, 0, v, u, v];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(order.flatMap((p) => [p.x, p.y, p.z]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    this.p.sheets[kind].add(g, new THREE.Matrix4(), color);
  }

  /** A one-way sloping roof from its front edge up to its back edge, with the wall carried up to it at both ends and the back. */
  shed(s: [number, number], o: [number, number], edge: [number, number], y: [number, number], top: number, kind: SheetName, color: number, wall: number): void {
    this.sheet(kind, [[s[0] - 0.25, edge[0], y[0]], [s[1] + 0.25, edge[0], y[0]], [s[1] + 0.25, edge[1], y[1]], [s[0] - 0.25, edge[1], y[1]]], color);
    const roof = (at: number) => y[0] + ((at - edge[0]) / (edge[1] - edge[0])) * (y[1] - y[0]) - 0.02;
    const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
      for (const q of [[a, b, c, a, c, d], [a, c, b, a, d, c]]) this.p.plaster.triangles(q.flatMap((v) => [v.x, v.y, v.z]), wall);
    };
    for (const end of s) quad(this.point(end, o[0], top), this.point(end, o[1], top), this.point(end, o[1], roof(o[1])), this.point(end, o[0], roof(o[0])));
    quad(this.point(s[0], o[1], top), this.point(s[1], o[1], top), this.point(s[1], o[1], roof(o[1])), this.point(s[0], o[1], roof(o[1])));
    quad(this.point(s[0], o[0], top), this.point(s[1], o[0], top), this.point(s[1], o[0], roof(o[0])), this.point(s[0], o[0], roof(o[0])));
  }

  /** A roof with its ridge along the road, its two ends closed in the wall's colour. */
  gable(s: [number, number], o: [number, number], eaves: number, rise: number, kind: SheetName, color: number, wall: number): void {
    const [over, mid] = [0.45, (o[0] + o[1]) / 2];
    const drop = (rise * over) / (Math.abs(o[1] - o[0]) / 2);
    const [s0, s1] = [s[0] - over, s[1] + over];
    for (const [edge, out] of [[o[0], o[0] < mid ? -over : over], [o[1], o[1] < mid ? -over : over]]) {
      this.sheet(kind, [[s0, edge + out, eaves - drop], [s1, edge + out, eaves - drop], [s1, mid, eaves + rise], [s0, mid, eaves + rise]], color);
      this.box(this.p.plain, { s: [s0, s1], o: [edge + out - 0.03, edge + out + 0.03], y: [eaves - drop - 0.2, eaves - drop], color: DARK_TIMBER });
    }
    for (const end of s) {
      const tri = [this.point(end, o[0], eaves), this.point(end, o[1], eaves), this.point(end, mid, eaves + rise)];
      for (const order of [[0, 1, 2], [0, 2, 1]]) this.p.plaster.triangles(order.flatMap((k) => [tri[k].x, tri[k].y, tri[k].z]), wall);
    }
  }

  /** A picture from the sign sheet, w by h, its middle `y` up, looking `facing`. */
  sign(name: SignName, s: number, o: number, y: number, w: number, h: number, facing: Facing): void {
    const f = this.at(s, o);
    const n: Point2 = facing === 'up' ? f.t : facing === 'down' ? [-f.t[0], -f.t[1]] : facing === 'left' ? [f.t[1], -f.t[0]] : [-f.t[1], f.t[0]];
    const k = SIGN_NAMES.indexOf(name);
    const [col, row] = [k % COLS, Math.floor(k / COLS)];
    this.p.signs.push(
      atlasPlane(w, h, col / COLS, 1 - (row + 1) / ROWS, (col + 1) / COLS, 1 - row / ROWS)
        .rotateY(Math.atan2(n[0], n[1]))
        .translate(f.x, y, f.z),
    );
  }

  /** A board on two posts, read from both ways along the road. */
  board(name: SignName, s: number, o: number, w: number, h: number, bottom: number, color: number): void {
    for (const side of [-1, 1]) {
      const at = o + (side * w) / 2;
      this.box(this.p.plain, { s: [s - 0.04, s + 0.04], o: [at - 0.04, at + 0.04], y: [0, bottom + h], color });
    }
    this.box(this.p.plain, { s: [s - 0.03, s + 0.03], o: [o - w / 2, o + w / 2], y: [bottom, bottom + h], color });
    this.sign(name, s + 0.05, o, bottom + h / 2, w, h, 'up');
    this.sign(name, s - 0.05, o, bottom + h / 2, w, h, 'down');
    this.p.solid.push(this.ring([s - 0.08, s + 0.08], [o - w / 2, o + w / 2]));
  }

  /** Coils of razor wire along the top of a wall. */
  razor(s: [number, number], o: number, y: number): void {
    const n = Math.max(1, Math.round((s[1] - s[0]) / 3));
    const w = (s[1] - s[0]) / n;
    for (let k = 0; k < n; k++) {
      const mid = s[0] + (k + 0.5) * w;
      this.sign('razor', mid, o, y + 0.3, w, 0.6, 'right');
      this.sign('razor', mid, o, y + 0.3, w, 0.6, 'left');
      this.box(this.p.plain, { s: [mid - w / 2 - 0.02, mid - w / 2 + 0.02], o: [o - 0.02, o + 0.02], y: [y, y + 0.65], color: 0x4a4642 });
    }
  }
}

// ---------------------------------------------------------------------------------------------------------
// The sign sheet: every painted word and picture on one texture.

const SIGN_NAMES = [
  'bowlFront', 'bowlTop', 'agent', 'indomie', 'hostelBoard', 'hostelWall', 'office', 'guantanamo',
  'welcome', 'enquiries', 'water', 'breeze', 'razor', 'carved', 'posters', 'hostelTall',
  'pub', 'banner',
] as const;
type SignName = (typeof SIGN_NAMES)[number];
const [COLS, ROWS] = [2, 9];
const SLOT: Point2 = [512, 256];
const PAINT_BLUE = '#1f3f94';
const BOARD_BLUE = '#1c53a5';

/** What each one shows, drawn in a space W by H that has the sign's own proportions. */
const DRAW: Record<SignName, { size: Point2; draw: (ctx: CanvasRenderingContext2D, W: number, H: number) => void }> = {
  bowlFront: {
    size: [500, 290],
    draw: (ctx, W, H) => {
      fill(ctx, '#e9e6b4', 0, 0, W, H);
      fill(ctx, '#17603a', 0, 85, W, H - 85);
      fitText(ctx, 'Green bowl', 250, 42, 300, 54, '#1f7a4a');
      for (const x of [70, 195, 320]) {
        fill(ctx, '#23221f', x, 75, 118, 110);
        ctx.strokeStyle = '#cfd8c2';
        ctx.lineWidth = 2;
        circle(ctx, x + 59, 130, 40);
        ctx.stroke();
        fitText(ctx, 'Green', x + 59, 122, 62, 20, '#ffffff');
        fitText(ctx, 'Bowl', x + 59, 143, 62, 20, '#ffffff');
      }
      fill(ctx, '#a8471c', 0, 190, 335, 100);
      for (const [y, h, c] of [[212, 24, '#d98a3a'], [234, 8, '#4f8f2f'], [241, 8, '#c7362b'], [248, 10, '#f2c14a'], [257, 12, '#5a2f1c'], [268, 16, '#d08a42']] as [number, number, string][]) fill(ctx, c, 30, y, 112, h);
      ctx.fillStyle = '#f6f1dc';
      ctx.beginPath();
      ctx.arc(245, 280, 55, Math.PI, 0);
      ctx.fill();
      fitText(ctx, 'EAT GREEN. LIVE CLEAN.', 418, 215, 140, 18, '#ffffff');
      fitText(ctx, 'Fresh · Healthy · Wholesome', 418, 250, 145, 16, '#f4d35e');
    },
  },
  bowlTop: { size: [260, 70], draw: (ctx, W, H) => board(ctx, W, H, '#1f7a4a', '#ffffff', ['Green Bowl Kitchen']) },
  agent: {
    size: [240, 110],
    draw: (ctx, W, H) => {
      fill(ctx, '#f6f4f0', 0, 0, W, H);
      fill(ctx, '#c8202b', 0, 66, W, H - 66);
      fitText(ctx, 'Agent · Mobile money', 120, 34, 210, 24, '#3a3a3a');
      fitText(ctx, 'ZENITH BANK', 120, 89, 210, 30, '#ffffff');
    },
  },
  indomie: {
    size: [160, 170],
    draw: (ctx, W, H) => {
      fill(ctx, '#f7f7f2', 0, 0, W, H);
      fitText(ctx, 'NOGORA', 80, 26, 146, 38, '#1f7a3c');
      fitText(ctx, 'TASTY INDOMIE', 80, 58, 146, 24, '#c7362b');
      ctx.fillStyle = '#d9dcd6';
      circle(ctx, 80, 112, 40);
      ctx.fill();
      ctx.fillStyle = '#e3b23c';
      circle(ctx, 80, 110, 27);
      ctx.fill();
    },
  },
  hostelBoard: { size: [150, 110], draw: (ctx, W, H) => board(ctx, W, H, BOARD_BLUE, '#ffffff', ['NOGORA', 'HOSTEL', 'HO']) },
  hostelWall: {
    size: [620, 90],
    draw: (ctx) => {
      fitText(ctx, 'NOGORA', 130, 45, 240, 64, PAINT_BLUE);
      fitText(ctx, 'HOSTEL', 440, 45, 240, 64, PAINT_BLUE);
    },
  },
  // Word for word as on the real board, without its telephone number.
  office: { size: [150, 110], draw: (ctx, W, H) => board(ctx, W, H, BOARD_BLUE, '#ffffff', ['NAGORNU KARABAKH', 'MAIN OFFICE OF', 'VLADIMIR PUTIN', 'Beware of Wagner Groups']) },
  guantanamo: {
    size: [520, 70],
    draw: (ctx) => {
      fitText(ctx, 'GUANTANAMO', 160, 35, 310, 56, PAINT_BLUE);
      fitText(ctx, 'BAY', 440, 35, 120, 56, PAINT_BLUE);
    },
  },
  welcome: {
    size: [320, 150],
    draw: (ctx) => {
      fitText(ctx, 'Welcome to', 160, 26, 160, 32, PAINT_BLUE);
      fitText(ctx, 'NOGORNO KARABAK', 160, 74, 300, 46, PAINT_BLUE);
      fitText(ctx, 'CALM AND POWERFUL', 160, 122, 300, 34, PAINT_BLUE);
    },
  },
  enquiries: {
    size: [180, 90],
    draw: (ctx) => {
      fitText(ctx, 'FOR ENQUIRES GO TO', 90, 32, 168, 26, PAINT_BLUE);
      fitText(ctx, 'THE MAIN OFFICE TOP', 90, 62, 160, 20, PAINT_BLUE);
    },
  },
  water: {
    size: [240, 120],
    draw: (ctx) => {
      fill(ctx, '#f2f5f7', 92, 6, 28, 44);
      fill(ctx, '#f2f5f7', 128, 6, 28, 44);
      fitText(ctx, 'PURE WATER', 120, 72, 170, 24, PAINT_BLUE);
      fitText(ctx, 'MINI DEPOT', 120, 98, 170, 24, PAINT_BLUE);
    },
  },
  breeze: {
    size: [220, 110],
    draw: (ctx, W, H) => {
      fill(ctx, '#e3cbb0', 0, 0, W, H);
      ctx.fillStyle = '#4a3a2e';
      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 8; x++) {
          ctx.beginPath();
          ctx.ellipse(14 + x * 27.5, 14 + y * 27.5, 10, 6, ((x + y) % 2 ? 1 : -1) * 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
  },
  razor: {
    size: [300, 60],
    draw: (ctx) => {
      ctx.strokeStyle = '#5f6468';
      ctx.lineWidth = 3;
      for (let x = 20; x < 300; x += 24) {
        circle(ctx, x, 32, 25);
        ctx.stroke();
      }
    },
  },
  carved: {
    size: [200, 240],
    draw: (ctx, W, H) => {
      fill(ctx, '#b5802c', 0, 0, W, H);
      ctx.strokeStyle = '#2a2118';
      ctx.lineWidth = 9;
      for (let y = 25; y < H; y += 48) {
        for (const x of [35, 100, 165]) {
          circle(ctx, x, y, 19);
          ctx.stroke();
        }
      }
    },
  },
  posters: {
    size: [30, 90],
    draw: (ctx) => {
      for (const [y, h, c] of [[2, 26, '#f1f0ea'], [32, 22, '#e8e2d2'], [58, 28, '#d9a53a']] as [number, number, string][]) {
        fill(ctx, c, 2, y, 26, h);
        fill(ctx, '#4a4a4a', 6, y + 6, 18, 2);
        fill(ctx, '#4a4a4a', 6, y + 12, 14, 2);
      }
    },
  },
  // The name fits the lengths of the painted words in two photos, and the user calls it that. [guess] the second line,
  // too small there to read; a telephone number follows "contact" on the real one.
  pub: {
    size: [190, 140],
    draw: (ctx, W, H) => {
      fill(ctx, '#15171a', 0, 0, W, H);
      fitText(ctx, 'NOGORA JUNCTION', 95, 30, 178, 30, '#f4f2ea');
      fitText(ctx, 'PUB', 95, 62, 178, 34, '#f4f2ea');
      fitText(ctx, 'FOOD & DRINKS', 95, 92, 140, 20, '#e9e4d4');
      fitText(ctx, 'CONTACT', 52, 119, 80, 20, '#d8d24a');
      for (const x of [102, 120, 138, 156]) fill(ctx, '#e9e4d4', x, 114, 13, 9);
    },
  },
  // A sun-bleached sheet, its words gone at the top and too small to read lower down.
  banner: {
    size: [65, 150],
    draw: (ctx, W, H) => {
      fill(ctx, '#cfd0c6', 0, 0, W, H);
      fill(ctx, '#e2dfd0', 0, 0, W, 60);
      for (let y = 74; y < 140; y += 11) fill(ctx, y > 115 ? '#8f9aa6' : '#6f7c8c', 8, y, y % 2 ? 48 : 40, 5);
      fill(ctx, '#a8432f', 0, 0, W, 4);
    },
  },
  hostelTall: { size: [60, 190], draw: (ctx, W, H) => board(ctx, W, H, BOARD_BLUE, '#ffffff', ['NOGORA', 'HOSTEL', 'HO', '↑']) },
};

function fill(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function board(ctx: CanvasRenderingContext2D, W: number, H: number, bg: string, fg: string, lines: readonly string[]): void {
  fill(ctx, bg, 0, 0, W, H);
  const step = H / (lines.length + 0.4);
  lines.forEach((text, k) => fitText(ctx, text, W / 2, step * (k + 0.75), W * 0.9, step * 0.85, fg));
}

function signMaterial(): THREE.Material {
  const map = canvasTexture(SLOT[0] * COLS, SLOT[1] * ROWS, (ctx) => {
    SIGN_NAMES.forEach((name, k) => {
      const { size, draw } = DRAW[name];
      ctx.save();
      ctx.beginPath();
      ctx.rect((k % COLS) * SLOT[0], Math.floor(k / COLS) * SLOT[1], SLOT[0], SLOT[1]);
      ctx.clip();
      ctx.translate((k % COLS) * SLOT[0], Math.floor(k / COLS) * SLOT[1]);
      ctx.scale(SLOT[0] / size[0], SLOT[1] / size[1]);
      draw(ctx, size[0], size[1]);
      ctx.restore();
    });
  });
  return map ? lambert({ map, alphaTest: 0.4 }) : lambert({ color: 0xdedede }); // no canvas in the Node tests
}

// ---------------------------------------------------------------------------------------------------------
// The junction's corners

/** Green Bowl Kitchen on its crazy-stone base, and the green sheets with the bank agent's board beside it. */
function greenBowl(p: Parts): void {
  const g = new Site(p, southAt);
  const base = 0.65;
  g.box(p.blocks, { s: [4.4, 11], o: [6.4, 11.6], y: [0, base], color: 0xd2b07c });
  g.block([4.4, 11], [6.4, 11.6], base);
  for (const [k, h] of [[0, 0.44], [1, 0.22]]) g.box(p.concrete, { s: [4.0 - k * 0.4, 4.4 - k * 0.4], o: [6.6, 9.4], y: [0, h], color: CONCRETE });
  g.painted({ s: [5, 10.4], o: [7.4, 11.2], y: [0, base + 3], color: GREEN });
  g.box(p.plain, { s: [4.8, 10.6], o: [7.2, 11.4], y: [base + 3, base + 3.12], color: 0x35322e });
  g.sign('bowlFront', 7.7, 7.37, base + 1.5, 5.2, 2.95, 'right');
  g.sign('bowlFront', 4.97, 9.3, base + 1.5, 3.6, 2.6, 'down');
  g.box(p.plain, { s: [3.6, 5], o: [7.4, 10.6], y: [base + 2.12, base + 2.19], color: GREEN }); // the awning on the Poly Road side
  g.box(p.plain, { s: [4.9, 7.7], o: [7.25, 7.35], y: [base + 2.95, base + 3.75], color: GREEN });
  g.sign('bowlTop', 6.3, 7.22, base + 3.35, 2.7, 0.75, 'right');
  g.sign('bowlTop', 4.95, 9, base + 3.4, 2.7, 0.75, 'down');
  g.flag(4.7, 7.2, base + 1.9, 2.6, 0x23314f);
  g.box(p.steel, { s: [11.2, 15.6], o: [7.0, 7.12], y: [0, 2.4], color: GREEN });
  g.block([11.2, 15.6], [6.95, 7.2], 2.4);
  g.sign('agent', 12.8, 6.93, 2.45, 2.4, 1.1, 'right');
  g.sign('agent', 12.8, 7.2, 2.45, 2.4, 1.1, 'left');
}

/**
 * Nogora Tasty Indomie and the red container on Poly Road, and the black fence with gold discs that runs back from the
 * shop's corner to the pub. [photo] That fence can't be seen from up the arm, so it stands square to Poly Road.
 */
function indomieCorner(p: Parts): void {
  const k = new Site(p, polyAt);
  const face = 7.2;
  k.painted({ s: [13.1, 19.1], o: [face, 11.1], y: [0, 2.7], color: BLACK });
  k.box(p.plaster, { s: [14.5, 19.12], o: [face - 0.04, face], y: [0, 0.55], color: 0x9b9384 }); // the bare block foot
  k.box(p.plain, { s: [13.4, 14.3], o: [face - 0.04, face], y: [0.05, 2.1], color: 0x0f1012 }); // the open doorway
  k.box(p.plain, { s: [17.1, 18.6], o: [face - 0.04, face], y: [1.2, 2.1], color: 0x3a3f45 });
  k.shed([13.1, 19.1], [face, 11.1], [face - 1, 11.3], [2.65, 3.4], 2.7, 'span', 0x6d8f74, BLACK);
  k.sign('indomie', 15.7, face - 0.08, 1.45, 1.6, 1.7, 'right');
  k.flag(19.4, face - 0.3, 2.4, 2.1, 0x23314f);
  container(k, [20.1, 26.16], [face, 9.64], 0x7d2f2c);

  for (let o = face; o < 16.9; o += 1.225) {
    const run: [number, number] = [o, o + 1.225];
    k.box(p.plain, { s: [12.96, 13.04], o: run, y: [0, 2.35], color: BLACK });
    k.box(p.plain, { s: [12.94, 13.06], o: run, y: [2.35, 2.45], color: GOLD });
    k.box(p.plain, { s: [12.9, 13.08], o: [o - 0.03, o + 0.03], y: [0, 2.35], color: 0x14161a });
    disc(k, 12.93, o + 0.61, 1.35, 0.2, GOLD, 'down');
    k.box(p.plain, { s: [12.91, 12.96], o: [o + 0.59, o + 0.63], y: [0.6, 1.15], color: GOLD });
  }
  k.block([12.9, 13.1], [face, 17], 2.4);
  // The white frame that stands before the fence.
  for (const s of [12.1, 12.35]) {
    for (const o of [13.6, 15]) k.box(p.plain, { s: [s - 0.025, s + 0.025], o: [o - 0.025, o + 0.025], y: [0, 2], color: 0xe9eae6 });
    k.box(p.plain, { s: [s - 0.025, s + 0.025], o: [13.6, 15], y: [1.95, 2], color: 0xe9eae6 });
  }
  k.block([12.05, 12.4], [13.55, 15.05], 1);

  const at = new Site(p, armAt);
  const rooms = new Site(p, armAt);
  rooms.painted({ s: [20, 28.5], o: [-18, -11.2], y: [0, 2.9], color: 0xdccfb8 });
  rooms.gable([20, 28.5], [-18, -11.2], 2.9, 1.2, 'zinc', RUST, 0xdccfb8);

  // [photo] The corner is being dug up: kept to three heaps, since the works will end.
  heap(at, 12.8, -6.2, 2, 1.4, 'earth', 0xffffff);
  heap(at, 7.5, 7.6, 2.3, 1.5, 'sand', 0xe2cdb4);
  heap(k, 24.6, 5.7, 1.5, 0.9, 'chippings', 0xc4c2bc);
  at.board('hostelTall', 8.6, 7, 0.6, 1.9, 1.5, 0x1c53a5);
  at.board('banner', 9.6, 4.55, 0.65, 1.5, 1.25, 0x5d5348);
  // [photo] An old concrete post on its footing, a red bar leaning down from the top of it.
  at.box(p.concrete, { s: [10.3, 11.2], o: [5.1, 6], y: [0, 0.5], color: 0x9a8c7a });
  at.box(p.concrete, { s: [10.6, 10.95], o: [5.35, 5.7], y: [0, 2.5], color: 0x8d8172 });
  at.block([10.3, 11.2], [5.1, 6], 1.4);
  at.beam([10.8, 5.6, 2.45], [9.4, 9.6, 0.7], 0.09, 0x7c3a2c);
}

/**
 * The Nogora Junction Pub [photos 1, 15 and 16]: gold panels, the black building with a tin awning to the road, then the
 * open terrace under its own low gable, fairy lights along the edge, and the small black signboard with its floodlight.
 */
function pub(p: Parts): void {
  const at = new Site(p, armAt);
  const [face, back] = [-6.3, -10];
  const tin = 0xc09a70;
  const edge = 0x4c443d;
  const PUB_BOARDS = 0x5e4e42;
  const steel = 0x2b2420;

  // The gold panels, a black post between them, and the black panel with one last disc.
  at.box(p.plain, { s: [20.5, 23.5], o: [face, face + 0.08], y: [0, 2.4], color: BLACK });
  at.box(p.plain, { s: [20.5, 23.5], o: [face - 0.02, face + 0.1], y: [2.35, 2.45], color: GOLD });
  for (const s of [21, 22.2]) at.sign('carved', s, face + 0.1, 1.2, 0.9, 2.3, 'left');
  disc(at, 23.1, face + 0.1, 1.35, 0.2, GOLD);
  at.block([20.5, 23.5], [face - 0.1, face + 0.12], 2.4);
  for (const y of [2.62, 2.85]) at.box(p.plain, { s: [20.5, 23.5], o: [face - 0.05, face], y: [y, y + 0.05], color: steel });
  for (let s = 20.5; s < 23.6; s += 0.6) at.box(p.plain, { s: [s, s + 0.05], o: [face - 0.05, face], y: [2.4, 2.9], color: steel });

  // The building: its glazed front to the road, two louvred windows to the terrace.
  at.box(p.planks, { s: [23.5, 26.2], o: [back, face], y: [0, 2.6], color: PUB_BOARDS }); // [photo] dark, sun-worn upright boards
  at.block([23.5, 26.2], [back, face], 2.6);
  at.shed([23.5, 26.2], [face, back], [face + 0.05, back - 0.2], [2.66, 2.95], 2.6, 'zinc', tin, 0x191a1c);
  at.box(p.plain, { s: [23.75, 24.6], o: [face, face + 0.04], y: [0.05, 2.05], color: 0x0d0e10 });
  for (const s of [24.8, 25.45]) {
    at.box(p.plain, { s: [s, s + 0.58], o: [face, face + 0.04], y: [0.85, 2.1], color: 0xbfc4bd });
    at.box(p.plain, { s: [s + 0.04, s + 0.54], o: [face + 0.03, face + 0.05], y: [0.9, 2.05], color: 0x59645f });
    for (const [y, u] of [[0.95, 0.1], [1.25, 0.3], [1.6, 0.12]]) at.box(p.plain, { s: [s + u, s + u + 0.16], o: [face + 0.05, face + 0.06], y: [y, y + 0.2], color: 0xece8dc });
  }
  for (const y of [0.78, 1.5]) {
    at.box(p.plain, { s: [26.2, 26.24], o: [-8.1, -7.3], y: [y, y + 0.62], color: 0xc9cbc8 });
    at.box(p.plain, { s: [26.22, 26.26], o: [-8.05, -7.35], y: [y + 0.05, y + 0.57], color: 0x26282a });
    for (let k = 0; k < 4; k++) at.box(p.plain, { s: [26.25, 26.29], o: [-8.05, -7.35], y: [y + 0.09 + k * 0.125, y + 0.15 + k * 0.125], color: 0x9a968a });
  }
  at.box(p.plain, { s: [26.2, 26.4], o: [-9.2, -8.7], y: [1.75, 2.05], color: 0x8d8f8a }); // a speaker
  at.box(p.plain, { s: [26.2, 26.23], o: [back, face], y: [2.44, 2.5], color: 0x7d8286 });

  // The awning over its front, cloths hung along the top of it.
  at.sheet('zinc', [[23.5, -5.35, 2.28], [26.15, -5.35, 2.28], [26.15, face, 2.52], [23.5, face, 2.52]], tin);
  at.band([23.5, -5.35, 2.28], [26.15, -5.35, 2.28], 0.17, 0x2a2725);
  for (const s of [23.5, 26.15]) at.band([s, -5.35, 2.28], [s, face, 2.52], 0.17, 0x2a2725);
  [0x2f7a4f, 0xb2312c, 0x2f7a4f, 0xb2312c, 0xd0a13a].forEach((color, k) => at.box(p.plain, { s: [24.6 + k * 0.28, 24.8 + k * 0.28], o: [face + 0.02, face + 0.05], y: [2.5 + (k % 2) * 0.06, 2.82 - (k % 3) * 0.05], color }));

  // The terrace: a tin gable with its end to the road, on thin steel posts, over a deck of old boards.
  const [down, up, ridge] = [26.3, 31, 28.6];
  const [road, far] = [-4.55, -10.2];
  const [eave, top] = [2.62, 3.15];
  at.sheet('zinc', [[up, road, eave], [up, far, eave], [ridge, far, top], [ridge, road, top]], tin);
  at.sheet('zinc', [[down, road, eave], [down, far, eave], [ridge, far, top], [ridge, road, top]], tin);
  at.box(p.plain, { s: [down + 0.05, up - 0.05], o: [far + 0.05, road - 0.05], y: [2.43, 2.46], color: 0x1d1c1c });
  for (const o of [road - 0.04, far + 0.04]) { // the dark of the roof space behind the gable ends
    const [a, b, c] = [at.point(down + 0.05, o, 2.44), at.point(up - 0.05, o, 2.44), at.point(ridge, o, top - 0.04)];
    for (const tri of [[a, b, c], [a, c, b]]) p.plain.triangles(tri.flatMap((v) => [v.x, v.y, v.z]), 0x1b1a1a);
  }
  for (const s of [down, up]) at.band([s, road, eave], [s, far, eave], 0.22, edge);
  for (const o of [road, far]) for (const s of [down, up]) at.band([s, o, eave], [ridge, o, top], 0.22, edge);
  for (const s of [down, up]) {
    const n = 14;
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n;
      const y = eave + (top - eave) * u - (k % 2 ? 0.05 : 0.17);
      at.box(p.plain, { s: [s + (ridge - s) * u - 0.014, s + (ridge - s) * u + 0.014], o: [road + 0.005, road + 0.03], y: [y - 0.014, y + 0.014], color: 0xfff6dc });
    }
  }
  for (const [s, o] of [[30.3, -4.75], [27.3, -4.75], [30.85, -5.6], [30.85, -9.9], [30.85, -7.8]]) at.box(p.plain, { s: [s - 0.04, s + 0.04], o: [o - 0.04, o + 0.04], y: [0, 2.6], color: steel });
  for (let s = 26.4, k = 0; s < 30.9; s += 0.375, k++) at.box(p.planks, { s: [s, s + 0.36], o: [-6.3, -4.5], y: [0, 0.1 + (k % 3) * 0.01], color: [0xb08a66, 0x9c7b5c, 0xbc9672][k % 3] });
  at.beam([27.3, -4.75, 1.95], [28.8, -4.75, 1.72], 0.03, 0xd9d9d4); // the cable slung between the posts
  at.beam([28.8, -4.75, 1.72], [30.3, -4.75, 1.95], 0.03, 0xd9d9d4);

  // What stands under it: the cement counter, a bench with a back, pallet ends and the caged water tank.
  const cement = 0x7d6a56;
  at.painted({ s: [29.8, 30.4], o: [-6.8, -4.95], y: [0.1, 0.85], color: cement });
  at.painted({ s: [28, 28.7], o: [-6.1, -5], y: [0.1, 0.45], color: cement });
  at.box(p.plaster, { s: [27.8, 28], o: [-6.1, -5], y: [0.1, 0.85], color: 0x6f5d4b });
  for (const o of [-5.5, -5.3, -5.1]) at.box(p.plain, { s: [29.1, 29.14], o: [o - 0.07, o + 0.07], y: [0.1, 0.75], color: 0x9c7a52 });
  at.box(p.plain, { s: [26.4, 27.4], o: [-9.7, -8.7], y: [0.12, 1.1], color: 0xdcd9cc });
  for (const y of [0.15, 0.45, 0.75, 1.05]) at.box(p.plain, { s: [26.37, 27.43], o: [-9.73, -8.67], y: [y, y + 0.03], color: 0x8e9496 });
  for (const o of [-9.7, -9.35, -9, -8.7]) at.box(p.plain, { s: [27.4, 27.44], o: [o - 0.015, o + 0.015], y: [0.12, 1.1], color: 0x8e9496 });
  at.block([26.37, 27.43], [-9.73, -8.67], 1.1);

  // The signboard, a little larger than life so its name can be read from the road, and the floodlight on top of it.
  at.board('pub', 22.9, -4.85, 0.95, 0.7, 1.95, 0x15171a);
  at.box(p.plain, { s: [22.92, 23.06], o: [-5.32, -5.1], y: [2.68, 2.84], color: 0xffffff });
  at.beam([22.96, -4.36, 2.6], [22.96, -4.36, 1.75], 0.02, 0xe4e2da);
  at.box(p.plain, { s: [22.92, 23], o: [-4.4, -4.32], y: [1.62, 1.75], color: 0xfffbe8 });

  const lit = (s: number, o: number, y: number) => {
    const f = at.at(s, o);
    p.lamps.push({ kind: 'shop', x: f.x, y, z: f.z, px: f.x, pz: f.z });
  };
  lit(23.1, -5.2, 2.75);
  lit(28.6, -6.5, 2.35);
}

/** The long old house on the left corner: rusty roof, a white end with vent blocks, a row of shops under its veranda. */
function oldHouse(p: Parts): void {
  const h = new Site(p, armAt);
  const wall = 0xd9cdb8;
  h.painted({ s: [3, 20], o: [12.6, 18.2], y: [0, 2.9], color: wall }, { color: 0x8f7d68, h: 0.6 });
  h.gable([3, 20], [10.4, 18.2], 2.75, 1.7, 'zinc', 0x7c4433, wall);
  h.painted({ s: [3, 8.4], o: [11.1, 11.3], y: [0, 1.75], color: 0xe9e6de }, { color: 0x9b8a74, h: 0.5 });
  h.sign('breeze', 5.2, 11.08, 2.15, 4, 0.75, 'right');
  h.box(p.plaster, { s: [3, 8.4], o: [11.1, 11.3], y: [1.78, 2.6], color: 0xd7b592 });
  h.box(p.plain, { s: [3.3, 4.1], o: [10.8, 11.1], y: [1.1, 1.65], color: 0xe8e8e4 }); // the air conditioner
  for (const s of [8.6, 11.4, 14.2, 17, 19.8]) h.box(p.plain, { s: [s - 0.06, s + 0.06], o: [10.75, 10.87], y: [0, 2.7], color: DARK_TIMBER });
  h.box(p.concrete, { s: [8.4, 20], o: [10.8, 12.6], y: [0, 0.2], color: 0xb3a590 });
  for (const s of [10, 12.8, 15.6, 18.4]) {
    h.box(p.plain, { s: [s - 0.95, s + 0.95], o: [12.5, 12.6], y: [0.2, 2.35], color: 0x3a2f28 });
    h.box(p.plain, { s: [s - 0.8, s + 0.8], o: [12.44, 12.5], y: [1.15, 1.22], color: 0x8a7357 }); // a counter
  }
  h.box(p.plain, { s: [8.3, 10.1], o: [10.66, 10.7], y: [1.5, 2.5], color: 0xdfe6ee });
  h.box(p.plain, { s: [8.3, 10.1], o: [10.64, 10.71], y: [1.5, 1.68], color: 0x274a8f });
}

/** A shipping container: ribbed steel, a darker frame, the two doors at its lower end. */
function container(at: Site, s: [number, number], o: [number, number], color: number): void {
  const { steel, plain } = at.p;
  at.box(steel, { s, o, y: [0.12, 2.71], color });
  const dark = new THREE.Color(color).multiplyScalar(0.6).getHex();
  for (const y of [0.05, 2.62]) at.box(plain, { s: [s[0] - 0.03, s[1] + 0.03], o: [o[0] - 0.03, o[1] + 0.03], y: [y, y + 0.14], color: dark });
  for (const at1 of [0.25, 0.42, 0.58, 0.75]) {
    const mid = o[0] + (o[1] - o[0]) * at1;
    at.box(plain, { s: [s[0] - 0.07, s[0] - 0.02], o: [mid - 0.02, mid + 0.02], y: [0.2, 2.6], color: dark });
  }
  at.block(s, o, 2.7);
}

const DISC = new THREE.CylinderGeometry(1, 1, 1, 14).rotateX(Math.PI / 2).toNonIndexed();

/** A round plate standing in a wall's face: one along the road, or one across it. */
function disc(at: Site, s: number, o: number, y: number, r: number, color: number, facing: 'left' | 'down' = 'left'): void {
  const f = at.at(s, o);
  at.p.plain.placed(DISC, { x: f.x, z: f.z, y, rotY: alongYaw(f.t[0], f.t[1]) + (facing === 'down' ? Math.PI / 2 : 0), scale: [r, r, 0.03] }, color);
}

/** A heap of sand, earth or chippings. */
function heap(at: Site, s: number, o: number, r: number, h: number, kind: keyof Parts['heaps'], color: number): void {
  const rand = seeded(Math.round(s * 100 + r * 10));
  const g = new THREE.ConeGeometry(1, 1, 11, 3, true).translate(0, 0.5, 0);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const k = 1 + (rand() - 0.5) * 0.22;
    pos.setXYZ(i, pos.getX(i) * k, Math.min(0.9, pos.getY(i)), pos.getZ(i) * k);
  }
  g.computeVertexNormals();
  const f = at.at(s, o);
  at.p.heaps[kind].placed(g, { x: f.x, z: f.z, y: -0.05, scale: [r, h, r] }, color);
  at.p.solid.push(at.ring([s - r * 0.6, s + r * 0.6], [o - r * 0.6, o + r * 0.6]));
}

// ---------------------------------------------------------------------------------------------------------
// The Nogora Hostel

/** A louvred window with its own small tin awning. */
function awningWindow(at: Site, s: number, o: number, w: number, bottom: number, h: number): void {
  at.box(at.p.plain, { s: [s - w / 2, s + w / 2], o: [o - 0.05, o + 0.02], y: [bottom, bottom + h], color: DOOR });
  for (let y = bottom + 0.12; y < bottom + h; y += 0.17) at.box(at.p.plain, { s: [s - w / 2 + 0.05, s + w / 2 - 0.05], o: [o - 0.08, o - 0.05], y: [y, y + 0.03], color: 0x5a5f63 });
  const top = bottom + h + 0.28;
  at.sheet('zinc', [[s - w / 2 - 0.2, o - 0.75, top - 0.3], [s + w / 2 + 0.2, o - 0.75, top - 0.3], [s + w / 2 + 0.2, o, top], [s - w / 2 - 0.2, o, top]], RUST);
}

/** A pair of steel doors with pressed panels. */
function steelDoors(at: Site, s: number, o: number, w: number, h: number): void {
  at.box(at.p.plain, { s: [s - w / 2, s + w / 2], o: [o - 0.05, o + 0.02], y: [0.05, h], color: DOOR });
  at.box(at.p.plain, { s: [s - 0.02, s + 0.02], o: [o - 0.07, o - 0.05], y: [0.05, h], color: 0x1d2023 });
  for (const side of [-1, 1]) for (const y of [0.15, h - 0.65]) at.box(at.p.plain, { s: [s + side * w * 0.25 - w * 0.17, s + side * w * 0.25 + w * 0.17], o: [o - 0.08, o - 0.05], y: [y, y + 0.5], color: 0x464c52 });
}

function hostel(p: Parts): void {
  const foot = { color: OXBLOOD, h: 0.8 };
  const front = 7.4;

  // The gabled shop at the bottom end, its veranda to the road: "Welcome to Nogorno Karabak".
  const shop = new Site(p, armAt);
  shop.painted({ s: [72.4, 82], o: [8.9, 15], y: [0, 3], color: CREAM }, foot);
  shop.gable([72.4, 82], [6.9, 15], 2.95, 1.75, 'zinc', ZINC, CREAM);
  shop.box(p.concrete, { s: [72.6, 82], o: [6.9, 8.9], y: [0, 0.3], color: 0xd9d3c6 });
  for (const s of [75.2, 78.4, 81.8]) shop.box(p.plain, { s: [s - 0.06, s + 0.06], o: [7, 7.12], y: [0.3, 2.9], color: 0x2c3034 });
  for (const s of [75.6, 79.6]) steelDoors(shop, s, 8.9, 1.7, 2.35);
  shop.painted({ s: [71.9, 72.35], o: [6.7, 8.7], y: [0, 1.95], color: 0xe6d3a6 }, { color: OXBLOOD, h: 0.6 });
  shop.sign('enquiries', 71.86, 7.7, 1.25, 1.8, 0.9, 'down');
  shop.sign('welcome', 72.36, 11.6, 1.65, 3.2, 1.5, 'down');

  // The taller shop with big steel doors, then the pure water kiosk on the strip in front of the rooms.
  const tall = new Site(p, armAt);
  tall.painted({ s: [82.3, 87.8], o: [front, 14.5], y: [0, 3.9], color: CREAM }, { color: OXBLOOD, h: 1 });
  tall.shed([82.3, 87.8], [front, 14.5], [front - 0.6, 14.8], [3.9, 4.65], 3.9, 'zinc', RUST, CREAM);
  steelDoors(tall, 84.9, front, 2.3, 2.7);
  tall.sheet('zinc', [[83.3, front - 1, 2.8], [86.5, front - 1, 2.8], [86.5, front, 3.1], [83.3, front, 3.1]], RUST);
  tall.box(p.concrete, { s: [83.2, 86.8], o: [6.6, front], y: [0, 0.18], color: 0x6d6a70 });
  const water = new Site(p, armAt);
  water.painted({ s: [88.8, 91.3], o: [5.95, 7.2], y: [0.1, 2.2], color: 0xa7a079 });
  water.box(p.plain, { s: [88.5, 91.6], o: [5.7, 7.35], y: [2.2, 2.34], color: 0x6b4a35 });
  water.sign('water', 90.05, 5.92, 1.35, 2.4, 1.2, 'right');
  water.sign('water', 88.77, 6.6, 1.35, 1.2, 1.2, 'down');

  // The rooms with awning windows.
  const rooms = new Site(p, armAt);
  rooms.painted({ s: [88, 104], o: [front, 12], y: [0, 3.1], color: CREAM }, foot);
  rooms.shed([88, 104], [front, 12], [front - 0.6, 12.2], [3.05, 3.85], 3.1, 'zinc', RUST, CREAM);
  rooms.box(p.plain, { s: [87.8, 104.3], o: [front - 0.63, front - 0.57], y: [2.85, 3.05], color: DARK_TIMBER });
  for (const s of [93, 96, 99.4, 102.4]) awningWindow(rooms, s, front, 1.15, 1.1, 1.35);

  // The wall of breeze blocks, the blue board in front of it, razor wire along the top.
  for (const [s0, s1] of [[104, 107.2], [107.2, 110.6], [110.6, 114]]) {
    const wall = new Site(p, armAt);
    wall.painted({ s: [s0, s1], o: [front, front + 0.25], y: [0, 3], color: CREAM }, foot);
    wall.sign('breeze', (s0 + s1) / 2, front - 0.02, 2.1, 2.2, 1.05, 'right');
    wall.razor([s0, s1], front + 0.12, 3);
  }
  new Site(p, armAt).board('hostelBoard', 109.4, 6.6, 1.3, 1, 1.45, 0x1c53a5);

  // The upper rooms: two small high windows, ribs down the wall, the raised oxblood step along its foot.
  for (const [s0, s1] of [[114, 121], [121, 128.5], [128.5, 136]]) {
    const mid = (s0 + s1) / 2;
    const up = new Site(p, armAt);
    up.painted({ s: [s0, s1], o: [front, 11.6], y: [0, 3.6], color: CREAM }, foot);
    up.shed([s0, s1], [front, 11.6], [front - 0.5, 11.8], [3.58, 4.28], 3.6, 'zinc', RUST, CREAM);
    for (const s of [s0 + 1.1, mid, s1 - 1.1]) up.box(p.plaster, { s: [s - 0.16, s + 0.16], o: [front - 0.12, front], y: [0, 2.2], color: CREAM });
    up.box(p.plaster, { s: [s0 + 0.4, s1 - 0.4], o: [front - 0.6, front], y: [0, 0.45], color: OXBLOOD });
    up.box(p.plain, { s: [mid - 0.9, mid - 0.3], o: [front - 0.04, front], y: [2.4, 3.2], color: DOOR });
  }

  // The wall with the name painted on it.
  for (const [s0, s1] of [[136, 142], [142, 148]]) {
    const wall = new Site(p, armAt);
    wall.painted({ s: [s0, s1], o: [front, front + 0.25], y: [0, 2.9], color: CREAM }, foot);
    wall.razor([s0, s1], front + 0.12, 2.9);
    if (s0 === 136) wall.box(p.plaster, { s: [s0 - 0.15, s0 + 0.15], o: [front - 0.1, front], y: [0, 2.9], color: CREAM });
  }
  new Site(p, armAt).sign('hostelWall', 140.4, front - 0.04, 1.75, 5.6, 0.82, 'right');
  guantanamo(p);
}

/** The top corner: a terrace behind a low wall under a wide tin roof, caged in wire, its sides to the road and the ramp. */
function guantanamo(p: Parts): void {
  const c = new Site(p, armAt);
  c.painted({ s: [148, 157.4], o: [10.2, 16.2], y: [0, 5.5], color: CREAM }, { color: OXBLOOD, h: 1.4 });
  c.box(p.concrete, { s: [148, 157.4], o: [7.4, 10.2], y: [0, 1.4], color: CONCRETE }); // the terrace floor
  c.painted({ s: [148, 157.4], o: [7.2, 7.42], y: [0, 2.45], color: CREAM }, { color: OXBLOOD, h: 1.5 });
  c.painted({ s: [157.2, 157.42], o: [7.2, 12], y: [0, 2.45], color: CREAM }, { color: OXBLOOD, h: 1.35 });
  c.sign('guantanamo', 157.46, 9.6, 1.92, 4.4, 0.6, 'up');
  c.razor([148, 157.4], 7.3, 2.45);
  for (const s of [150.2, 154.6]) c.box(p.plain, { s: [s - 0.5, s + 0.5], o: [10.14, 10.2], y: [1.5, 3.5], color: DOOR });
  for (const [k, col] of [0x3f5a94, 0xb98d5c, 0x3f5a94, 0xb98d5c].entries()) c.box(p.plain, { s: [151.7 + k * 0.2, 151.9 + k * 0.2], o: [10.0, 10.1], y: [1.9, 4.6], color: col }); // the striped curtain
  for (const s of [148.2, 157.2]) c.box(p.plain, { s: [s - 0.06, s + 0.06], o: [7.25, 7.37], y: [2.45, 5.2], color: DARK_TIMBER });
  // The roof: tin over dark timber, well out past the walls on both sides.
  c.sheet('zinc', [[147.6, 6.2, 5.2], [159.2, 6.2, 5.2], [159.2, 12.4, 5.85], [147.6, 12.4, 5.85]], 0x6f6a66);
  c.box(p.plain, { s: [147.6, 159.2], o: [6.16, 6.24], y: [4.88, 5.22], color: 0x66717c });
  c.beam([159.2, 6.2, 5.05], [159.2, 12.4, 5.7], 0.3, 0x66717c);
  for (let s = 148.4; s < 159.2; s += 1.45) c.beam([s, 6.3, 5.05], [s, 10.2, 5.46], 0.09, DARK_TIMBER);
  for (const o of [7.6, 8.9]) c.box(p.plain, { s: [147.7, 159.1], o: [o - 0.05, o + 0.05], y: [5.05 + (o - 6.2) * 0.1, 5.15 + (o - 6.2) * 0.1], color: DARK_TIMBER });
  // Steps up from the drain to the terrace's corner.
  for (const [k, h] of [0.3, 0.6, 0.9].entries()) c.box(p.concrete, { s: [157.5 + (2 - k) * 0.35, 157.85 + (2 - k) * 0.35], o: [5.9, 7.2], y: [0, h], color: CONCRETE });
  // The cage of pale stones along the ramp, on its oxblood kerb.
  c.box(p.plaster, { s: [157.5, 158.4], o: [7.3, 14.5], y: [0, 0.85], color: OXBLOOD });
  const rand = seeded(1946);
  for (let o = 7.5; o < 14.4; o += 0.33) {
    for (let k = 0; k < 3; k++) {
      const [s, w] = [157.65 + rand() * 0.6, 0.2 + rand() * 0.16];
      c.box(p.plain, { s: [s, s + w], o: [o, o + w], y: [0.85 + k * 0.14, 1.04 + k * 0.14 + rand() * 0.08], color: [0xd9cdbb, 0xc7b8a4, 0xe6dccd][Math.floor(rand() * 3)] });
    }
  }
  c.block([157.5, 158.4], [7.3, 14.5], 1.4);
  c.board('office', 157.1, 6.35, 1.4, 1.05, 1.35, 0x1c53a5);
}

// ---------------------------------------------------------------------------------------------------------
// Further up: the ramp, the mast trees, the villa; and the right-hand side

/** The villa's wall: brown piers, each with a cream disc over a cream arch, and lower wall between them. */
function villaWall(p: Parts, s0: number, s1: number, o: number): void {
  const n = Math.round((s1 - s0) / 1.8);
  const step = (s1 - s0) / n;
  for (let k = 0; k <= n; k++) {
    const s = s0 + k * step;
    const at = new Site(p, armAt);
    if (k < n) at.box(p.plaster, { s: [s, s + step], o: [o + 0.1, o + 0.3], y: [0, 1.75], color: VILLA_WALL });
    at.box(p.plaster, { s: [s - 0.55, s + 0.55], o: [o - 0.15, o + 0.35], y: [0, 2.15], color: VILLA_WALL });
    at.box(p.concrete, { s: [s - 0.62, s + 0.62], o: [o - 0.22, o + 0.42], y: [2.15, 2.24], color: 0xd8cfbe });
    disc(at, s, o - 0.16, 1.52, 0.25, 0xe6dcc0);
    disc(at, s, o - 0.16, 0.92, 0.25, 0xe6dcc0);
    at.box(p.plain, { s: [s - 0.25, s + 0.25], o: [o - 0.175, o - 0.145], y: [0.31, 0.92], color: 0xe6dcc0 });
  }
  const whole = new Site(p, armAt);
  for (let s = s0; s < s1 - 0.1; s += 9) whole.block([s, Math.min(s + 9, s1)], [o - 0.2, o + 0.4], 2.2);
}

function villa(p: Parts): void {
  const v = new Site(p, armAt);
  const [s0, s1, o0, o1] = [187, 212, 19.6, 28.4];
  v.painted({ s: [s0, s1], o: [o0, o1], y: [0, 6.2], color: VILLA });
  const slab = (y: number, out: number, h: number) => v.box(p.plaster, { s: [s0 - out, s1 + out], o: [o0 - out - 0.8, o1 + out * 0.4], y: [y, y + h], color: 0xb9ab90 });
  slab(3.05, 0.6, 0.35); // the balcony floor
  slab(6.1, 1.0, 0.55); // the roof's deep rounded edge
  for (const y of [3.65, 3.95]) v.box(p.plaster, { s: [s0 - 0.5, s1 + 0.5], o: [o0 - 1.36, o0 - 1.22], y: [y, y + 0.14], color: 0xb9ab90 });
  for (let s = s0; s <= s1; s += 2.3) v.box(p.plaster, { s: [s - 0.09, s + 0.09], o: [o0 - 1.38, o0 - 1.2], y: [3.4, 4.12], color: 0xb9ab90 });
  for (let s = s0 + 3; s < s1; s += 5.6) v.box(p.plaster, { s: [s - 0.14, s + 0.14], o: [o0 - 1.15, o0 - 0.9], y: [3.4, 6.1], color: VILLA });
  for (let s = s0 + 2; s < s1 - 1; s += 3.4) {
    v.box(p.plain, { s: [s, s + 1.7], o: [o0 - 0.05, o0], y: [3.9, 5.5], color: 0x39332c });
    v.box(p.plain, { s: [s, s + 1.8], o: [o0 - 0.05, o0], y: [0.9, 2.5], color: 0x2f2b26 });
  }
  // The big mesh dish on the roof.
  const f = v.at(198, 21);
  const dish = new THREE.SphereGeometry(1.5, 16, 5, 0, Math.PI * 2, 0, 0.95).toNonIndexed();
  for (const flip of [1, -1]) {
    const g = flip === 1 ? dish : flipped(dish);
    p.plain.placed(g, { x: f.x, z: f.z, y: 9.1, tilt: 2.3, rotY: 0.4 }, 0x9c9c94);
  }
  v.box(p.plain, { s: [197.95, 198.05], o: [20.95, 21.05], y: [6.6, 8.1], color: 0x55575a });

  // The gate: brown sheets behind white bars, the drive over the drain, then the rusty container.
  const gate = new Site(p, armAt);
  gate.box(p.plain, { s: [214, 219], o: [13.35, 13.42], y: [0.1, 2.05], color: 0x5c2f26 });
  for (let s = 214; s <= 219; s += 0.25) gate.box(p.plain, { s: [s - 0.02, s + 0.02], o: [13.28, 13.33], y: [0.1, 2 + 0.3 * Math.cos(((s - 216.5) / 2.5) * Math.PI)], color: 0xe9e7e0 });
  gate.block([214, 219], [13.2, 13.5], 2.1);
  container(new Site(p, armAt), [221.5, 227.56], [7, 9.44], 0x8a4a2c);
}

/** [photo] The old yellow bulldozer parked past the villa's wall, its blade towards the junction. */
function bulldozer(p: Parts): void {
  const d = new Site(p, armAt);
  const [yellow, dark] = [0xd9a520, 0x2b2926];
  for (const o of [8, 9.9]) {
    d.box(p.plain, { s: [244.3, 247.5], o: [o - 0.25, o + 0.25], y: [0.1, 0.95], color: dark });
    for (const s of [244.7, 245.5, 246.3, 247.1]) disc(d, s, o - 0.27, 0.45, 0.28, 0x6d5a2c);
  }
  d.box(p.plain, { s: [244.4, 246], o: [8.4, 9.5], y: [0.75, 1.85], color: yellow });
  d.box(p.plain, { s: [246, 247.6], o: [8.3, 9.6], y: [0.75, 1.4], color: yellow });
  for (const s of [246.1, 247.5]) for (const o of [8.35, 9.55]) d.box(p.plain, { s: [s - 0.05, s + 0.05], o: [o - 0.05, o + 0.05], y: [1.4, 2.75], color: yellow });
  d.box(p.plain, { s: [245.9, 247.7], o: [8.2, 9.7], y: [2.75, 2.87], color: yellow });
  d.box(p.plain, { s: [246.7, 247.2], o: [8.7, 9.2], y: [1.4, 2], color: dark });
  d.box(p.plain, { s: [244.8, 244.9], o: [8.9, 9], y: [1.85, 2.5], color: dark });
  d.box(p.plain, { s: [243.2, 243.4], o: [7.4, 10.5], y: [0.15, 1.2], color: 0xb98d1c });
  for (const o of [7.75, 10.15]) d.beam([243.4, o, 0.45], [245.6, o, 0.6], 0.16, yellow);
  d.block([243.2, 247.6], [7.4, 10.5], 2.8);
}

/** The same triangles seen from behind. */
function flipped(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = [...(g.getAttribute('position').array as Float32Array)];
  for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) [pos[i + 3 + k], pos[i + 6 + k]] = [pos[i + 6 + k], pos[i + 3 + k]];
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

/** One spray of hanging leaves: where it is held, which way it faces, and how far it hangs down and swings out. */
interface Spray {
  at: [number, number, number];
  out: [number, number];
  half: number;
  drop: number;
  lean: number;
  shade: number;
}

/** Sprays as flat leaf cards, lit as if each faced outwards and a little up. Same attributes as trees.ts `shrub`. */
function foliage(sprays: readonly Spray[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  for (const { at: [x, y, z], out: [ox, oz], half, drop, lean, shade } of sprays) {
    const first = pos.length / 3;
    const [sx, sz] = [-oz * half, ox * half];
    for (const [side, down] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      pos.push(x + sx * side + ox * lean * down, y - drop * down, z + sz * side + oz * lean * down);
      nor.push(ox * 0.83, 0.56, oz * 0.83);
      uv.push((side + 1) / 2, down);
      const c = shade * (down ? 0.86 : 1.06);
      col.push(c, c, c);
    }
    idx.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]] as [string, number[], number][]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  g.setIndex(idx);
  return g;
}

/** An ashoka 12 m tall: leaves hanging from the ground to a narrow top, in lumps rather than a clean cone. */
function mastShape(): THREE.BufferGeometry {
  const rand = seeded(12);
  const sprays: Spray[] = [];
  for (let y = 1.4; y < 12.1; y += 0.4) {
    const body = 2.3 * Math.pow(Math.max(0.02, 1 - y / 12.3), 0.45);
    const turn = y * 1.9;
    for (let k = 0, n = Math.max(4, Math.round(body * 5)); k < n; k++) {
      const a = ((k + rand()) / n) * Math.PI * 2;
      const deep = k % 3 === 2;
      const r = body * (deep ? 0.5 : 0.82 + 0.22 * Math.cos(3 * a + turn) + rand() * 0.16);
      const out: [number, number] = [Math.cos(a), Math.sin(a)];
      sprays.push({ at: [out[0] * r, y + rand() * 0.3, out[1] * r], out, half: 0.5 + rand() * 0.25, drop: 0.95 + rand() * 0.5, lean: 0.3 + rand() * 0.3, shade: deep ? 0.42 : 0.66 + rand() * 0.34 });
    }
  }
  return foliage(sprays);
}

/** Three metres of clipped hedge, 3 m high, the leaves hanging in rows down both faces. */
function hedgeShape(): THREE.BufferGeometry {
  const rand = seeded(31);
  const sprays: Spray[] = [];
  for (const side of [-1, 1]) {
    for (let y = 0.55; y < 3.15; y += 0.36) {
      for (let x = -1.45; x < 1.5; x += 0.41) {
        sprays.push({ at: [x + (rand() - 0.5) * 0.3, y + (rand() - 0.5) * 0.2, side * (0.5 + rand() * 0.14)], out: [(rand() - 0.5) * 0.5, side], half: 0.3 + rand() * 0.1, drop: 0.55 + rand() * 0.18, lean: 0.14 + rand() * 0.16, shade: 0.4 + 0.08 * y + rand() * rand() * 0.75 });
      }
    }
    for (let x = -1.4; x < 1.5; x += 0.4) sprays.push({ at: [x, 3.1 + rand() * 0.1, side * 0.05], out: [0, side], half: 0.32, drop: 0.14, lean: 0.55, shade: 1 });
  }
  return foliage(sprays);
}

/** A tuft of weeds about a metre across, knee high at most. */
function weedShape(): THREE.BufferGeometry {
  const rand = seeded(77);
  const sprays: Spray[] = [];
  for (let k = 0; k < 16; k++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 0.5;
    const out: [number, number] = [Math.cos(a), Math.sin(a)];
    sprays.push({ at: [out[0] * r, 0.16 + rand() * 0.2, out[1] * r], out, half: 0.16 + rand() * 0.1, drop: 0.24 + rand() * 0.1, lean: 0.1 + rand() * 0.15, shade: 0.6 + rand() * 0.45 });
  }
  return foliage(sprays);
}

/** The tall drooping mast trees (ashoka): a thick row along the villa's wall, and a few behind it further up [photos 3, 4]. */
function mastTrees(p: Parts): void {
  const rand = seeded(2026);
  const at = new Site(p, armAt);
  const plant = (s: number, o: number, height: number, wide: number) => {
    const f = at.at(s, o);
    at.post(s, o, 2.4, 0.17, 0x6f6250);
    at.block([s - 0.3, s + 0.3], [o - 0.3, o + 0.3], 1);
    p.masts.push({ x: f.x, z: f.z, y: 0, rotY: rand() * 6.3, scale: [wide, height / 12, wide], color: [0x587a2b, 0x64862f, 0x4a6a25][Math.floor(rand() * 3)] });
  };
  for (let s = 167.6; s < 187; s += 2.35) plant(s, 11.2 + rand() * 1.2, 10.5 + rand() * 4.5, 0.95 + rand() * 0.35);
  for (const [s, height] of [[224.5, 11], [227.4, 13.5], [230.6, 10]]) plant(s, 16.6, height, 0.9);
}

function cabinet(p: Parts): void {
  const c = new Site(p, armAt);
  c.box(p.concrete, { s: [186.4, 187.5], o: [8.6, 9.2], y: [0, 0.6], color: CONCRETE });
  c.box(p.plain, { s: [186.5, 187.4], o: [8.65, 9.15], y: [0.6, 1.95], color: 0xeceeee });
  c.sign('posters', 186.95, 8.63, 1.3, 0.5, 0.8, 'right');
  c.block([186.4, 187.5], [8.6, 9.2], 1.9);
}

function rightSide(p: Parts): void {
  cabinet(p);
  // The white and yellow house with the brown tiled roof.
  const h = new Site(p, armAt);
  const white = 0xf0ebdd;
  h.painted({ s: [62.5, 73.5], o: [-13.5, -6.4], y: [0, 2.8], color: white }, { color: 0xe0a52c, h: 0.8 });
  h.gable([62.5, 73.5], [-13.5, -6.4], 2.8, 1.9, 'span', 0x6b4634, white);
  h.box(p.plain, { s: [64.4, 66.1], o: [-6.4, -6.34], y: [0.1, 2.1], color: 0xd49a25 });
  for (const s of [68.2, 71.2]) h.box(p.plain, { s: [s, s + 1.4], o: [-6.4, -6.34], y: [1.1, 2.1], color: 0x4d3b2c });

  // Bare blocks with piers, and a red sheet gate.
  const wall = new Site(p, armAt);
  for (let s = 77; s < 109; s += 3.2) {
    const run: [number, number] = [s, Math.min(s + 3.2, 109)];
    const gate = s > 82 && s < 86;
    if (gate) wall.box(p.steel, { s: run, o: [-9.66, -9.6], y: [0.1, 1.95], color: 0xa5382c });
    else wall.box(p.blocks, { s: run, o: [-9.75, -9.57], y: [0, 1.7], color: 0xc7ab8c });
    wall.box(p.blocks, { s: [s - 0.2, s + 0.2], o: [-9.85, -9.45], y: [0, 1.9], color: 0xb79a7b });
    wall.block(run, [-9.8, -9.5], 1.9);
  }

  // The long clipped hedges, with the gap for a gate between them.
  const rand = seeded(88);
  for (const [s0, s1] of [[127, 150], [153.5, 200]]) {
    for (let s = s0 + 1.4; s < s1 - 1; s += 2.85) {
      const f = wall.at(s, -10.5);
      p.hedges.push({ x: f.x, z: f.z, y: 0, rotY: alongYaw(f.t[0], f.t[1]) + (rand() > 0.5 ? Math.PI : 0), scale: [1, 0.97 + rand() * 0.06, 1], color: [0x5f7420, 0x556a1c, 0x697d24][Math.floor(rand() * 3)] });
      wall.box(p.plain, { s: [s - 1.43, s + 1.43], o: [-10.9, -10.1], y: [0, 2.85], color: 0x2b3618 });
    }
    for (let s = s0; s < s1 - 0.1; s += 8) wall.block([s, Math.min(s + 8, s1)], [-11.3, -9.7], 2.4);
  }
  const weed = (s: number, o: number) => {
    const f = wall.at(s, o);
    const r = 0.8 + rand() * 0.7;
    p.weeds.push({ x: f.x, z: f.z, y: 0, rotY: rand() * 6.3, scale: [r, 0.7 + rand() * 0.6, r], color: [0x6d7230, 0x5f6e2a, 0x7a7a38, 0x556826][Math.floor(rand() * 4)] });
  };
  for (let k = 0; k < 330; k++) {
    const s = 121 + rand() * 88;
    if (s < 149 || s > 154) weed(s, -6.3 - rand() * 3.1);
  }
  for (let k = 0; k < 70; k++) weed(68.8 + rand() * 2.9, 6.2 + rand() * 7); // the grass below the "Welcome" shop
  wall.box(p.planks, { s: [150.4, 153.1], o: [-10.1, -10.02], y: [0.1, 1.8], color: 0x9c7458 });
  wall.block([150, 153.5], [-10.2, -9.9], 1.8);
}

// ---------------------------------------------------------------------------------------------------------
// The street itself

/** Open concrete drains: a dark channel between two raised kerbs, slabs over them at the doors. */
function drains(p: Parts): void {
  const at = new Site(p, armAt);
  const run = (from: number, to: number, side: number, gaps: readonly [number, number][]) => {
    const step = 3;
    for (let s = from; s < to; s += step) {
      const mid = s + step / 2;
      if (gaps.some(([a, b]) => mid > a && mid < b)) continue;
      const piece = (o0: number, o1: number, y: number, color: number, batch: StaticBatch) => at.box(batch, { s: [s, s + step + 0.02], o: [side * o0, side * o1], y: [0, y], color });
      piece(4.95, 5.07, 0.14, KERB, p.concrete);
      piece(5.07, 5.6, 0.05, CHANNEL, p.plain);
      piece(5.6, 5.72, 0.14, KERB, p.concrete);
    }
  };
  run(20, TOP, 1, LEFT_GAPS);
  run(76, 148, -1, [[82, 86]]);
  for (let s = 154; s < 212; s += 3) at.box(p.plain, { s: [s, s + 3.02], o: [-5.7, -5.1], y: [0, 0.045], color: 0x6b4430 }); // a ditch cut in the earth
  const slab = (s: number, w: number, side: number) => at.box(p.concrete, { s: [s - w / 2, s + w / 2], o: [side * 4.85, side * 5.8], y: [0, 0.17], color: 0xbfae98 });
  for (const s of [76, 85, 97, 116, 140]) slab(s, 1.6, 1);
  for (const s of [84, 151.5]) slab(s, 3.4, -1);
  // The ridged concrete ramp beside Guantanamo Bay, and the villa's drive.
  for (const [s0, s1, o1] of [[158.8, 165.8, 15], [213.4, 219.6, 13.2]]) {
    for (let o = 4.8; o < o1; o += 1.7) at.box(p.concrete, { s: [s0, s1], o: [o, Math.min(o + 1.7, o1)], y: [0, 0.1], color: 0xc2ab90 });
    p.treesOut.push(at.ring([s0, s1], [4.8, o1]));
  }
}

/** [photo] How tall the street lamps are, from the Jeep (1.87 m wide) and a walker near them. */
const LAMP_TOP = 11.3;

/** Tall grey lamp posts up the left side; weathered round poles with three wires up the right. */
function polesAndLamps(p: Parts): void {
  const at = new Site(p, armAt);
  for (const s of [13, 47, 81.3, 110.3, 145, 167.5, 198, 229]) {
    const o = 6.3;
    at.box(p.concrete, { s: [s - 0.25, s + 0.25], o: [o - 0.25, o + 0.25], y: [0, 0.2], color: CONCRETE });
    at.post(s, o, LAMP_TOP, 0.115, LAMP_GREY);
    at.box(p.plain, { s: [s - 0.035, s + 0.035], o: [o - 1, o], y: [LAMP_TOP - 0.08, LAMP_TOP], color: LAMP_GREY });
    at.box(p.plain, { s: [s - 0.12, s + 0.12], o: [o - 1.6, o - 0.9], y: [LAMP_TOP - 0.1, LAMP_TOP - 0.02], color: 0x3d4245 });
    at.sign('posters', s, o - 0.12, 1.5, 0.22, 0.8, 'right');
    at.sign('posters', s - 0.12, o, 1.4, 0.2, 0.7, 'down');
    at.block([s - 0.2, s + 0.2], [o - 0.2, o + 0.2], 1);
    const [head, pool] = [at.at(s, o - 1.3), at.at(s, o - 2.6)];
    p.lamps.push({ kind: 'street', x: head.x, y: LAMP_TOP - 0.2, z: head.z, px: pool.x, pz: pool.z });
  }
  const rand = seeded(415);
  // The one at 115.5 was at 118, 65 cm in front of a house's door (OSM 700859992): moved along to the end of its wall.
  const poles: Point2[] = [[12.5, -8.7], [36.5, -4.4], [59.5, -5.2], [88, -7], [115.5, -6.1], [148, -7.3], [178, -8.7], [208, -8.7]];
  const tops: THREE.Vector3[][] = [];
  for (const [s, o] of poles) {
    const by: Point2 = [(rand() - 0.5) * 0.5, (rand() - 0.5) * 0.4];
    at.post(s, o, 8.5, 0.15, POLE_WOOD, by);
    at.box(p.plain, { s: [s + by[0] - 0.05, s + by[0] + 0.05], o: [o + by[1] - 0.6, o + by[1] + 0.6], y: [8.05, 8.15], color: 0x6b5a44 });
    for (const d of [-0.55, 0, 0.55]) at.box(p.plain, { s: [s + by[0] - 0.045, s + by[0] + 0.045], o: [o + by[1] + d - 0.045, o + by[1] + d + 0.045], y: [8.15, 8.29], color: 0xd9d6cc }); // porcelain insulators
    at.sign('posters', s, o + 0.16, 1.7, 0.24, 0.8, 'left');
    at.sign('posters', s + 0.16, o, 1.6, 0.24, 0.8, 'up');
    at.block([s - 0.2, s + 0.2], [o - 0.2, o + 0.2], 1);
    tops.push([-0.55, 0, 0.55].map((d) => at.point(s + by[0], o + by[1] + d, 8.25)));
  }
  for (let k = 1; k < tops.length; k++) for (let w = 0; w < 3; w++) span(p, tops[k - 1][w], tops[k][w], 0.65);
  junctionPoles(p, tops[0]);

  // [photos 4 to 6] The left side's own line at the top: behind Guantanamo Bay, by the white cabinet with two meter boxes
  // on it, then a thin steel one before the villa.
  at.post(151, 17, 8.8, 0.14, POLE_WOOD);
  at.post(188, 8.9, 8.2, 0.12, 0x9b998b, [-0.2, 0]);
  for (const [y, w] of [[5.75, 0.36], [5.2, 0.3]]) at.box(p.plain, { s: [187.85 - w, 187.85 + w], o: [8.68, 8.78], y: [y, y + 0.42], color: 0x9a6a52 });
  at.post(196, 8.4, 7.8, 0.065, 0x8a8c84);
  for (const [s, o] of [[188, 8.9], [196, 8.4]]) at.block([s - 0.15, s + 0.15], [o - 0.15, o + 0.15], 1);
  for (const y of [7.9, 7.5, 7.1, 6.7]) {
    span(p, at.point(151, 17, y + 0.6), at.point(187.8, 8.9, y), 0.35);
    span(p, at.point(187.8, 8.9, y), at.point(196, 8.4, y - 0.3), 0.08);
    span(p, at.point(196, 8.4, y - 0.3), at.point(213.5, 15.5, y - 0.6), 0.2);
  }

  // The thin steel pole between the hostel's rooms and its breeze-block wall.
  at.post(104.3, 6.95, 7.2, 0.07, 0x8a8c84);
  at.box(p.plain, { s: [104.15, 104.45], o: [6.93, 6.97], y: [6.75, 6.79], color: 0x5b5e5c });
  at.block([104.2, 104.4], [6.85, 7.05], 1);
  span(p, at.point(104.3, 6.95, 7), tops[3][2], 0.5);
  span(p, at.point(104.3, 6.95, 6.8), at.point(119, 9, 4.2), 0.3);
}

/** [photo 1] What stands round the junction itself, and the wires that cross above it from corner to corner. */
function junctionPoles(p: Parts, right: readonly THREE.Vector3[]): void {
  const at = new Site(p, armAt);
  // The left corner's: a floodlight on top, a bunch of wires on its side, a thick black cable looped down it.
  const [s, o, h] = [12.5, 8.7, 9.6];
  at.post(s, o, h, 0.17, POLE_WOOD, [0.1, 0.05]);
  at.block([s - 0.2, s + 0.2], [o - 0.2, o + 0.2], 1);
  at.box(p.plain, { s: [s - 0.08, s + 0.26], o: [o - 0.2, o + 0.3], y: [h, h + 0.36], color: 0x2b2e32 });
  at.sign('posters', s - 0.18, o, 1.6, 0.24, 0.8, 'down');
  const cable: [number, number, number][] = [[s, o - 0.2, h], [s, o - 0.34, h - 0.5], [s, o - 0.2, h - 1.9], [s, o - 0.45, h - 2.2], [s, o - 0.4, h - 2.6], [s, o - 0.17, h - 2.5], [s, o - 0.17, h - 3.6]];
  for (let k = 1; k < cable.length; k++) at.beam(cable[k - 1], cable[k], 0.055, 0x17181a);
  const left = [9.1, 8.75, 8.4, 8.05].map((y) => at.point(s + 0.05, o + 0.05, y));
  for (const y of [9.1, 8.75, 8.4, 8.05]) at.box(p.plain, { s: [s - 0.18, s + 0.18], o: [o + 0.02, o + 0.14], y: [y - 0.05, y + 0.05], color: 0xd6d3c8 });

  // Behind Green Bowl: another, with a street lamp's head strapped to it.
  const road = new Site(p, polyAt);
  road.post(9.4, -5.2, 9, 0.15, POLE_WOOD, [0.15, -0.1]);
  road.box(p.plain, { s: [9.25, 9.6], o: [-5.12, -4.98], y: [8, 8.75], color: 0xb9bdba });
  road.block([9.2, 9.6], [-5.4, -5], 1);
  const bowl = [8.9, 8.5, 8.1].map((y) => road.point(9.5, -5.25, y));

  // Up behind the pub: two leaning poles joined across the top, where the lines from the corner end.
  const pair: Point2[] = [[31, -12.6], [30.9, -14.8]];
  at.post(pair[0][0], pair[0][1], 9.6, 0.16, 0x7d6e55, [0, 0.35]);
  at.post(pair[1][0], pair[1][1], 9.6, 0.16, 0x7d6e55, [0, 0.35]);
  at.beam([31, -11.9, 9.45], [30.9, -14.8, 9.5], 0.16, 0x6b5a44);
  for (const [ps, po] of pair) at.block([ps - 0.15, ps + 0.15], [po - 0.15, po + 0.15], 1);
  const back = [-12.2, -13.4, -14.5].map((po) => at.point(30.95, po, 9.6));

  for (let k = 0; k < 3; k++) {
    span(p, right[k], bowl[k], 0.5);
    span(p, right[k], back[k], 0.4);
  }
  span(p, left[1], right[0], 0.6);
  span(p, left[2], right[2], 0.7);
  span(p, left[0], back[0], 0.6);
  span(p, left[3], at.point(16, 13.5, 4), 0.2); // the drop to the old house
}

/** [photo] The trees round it, planted by world.ts with the rest: mangoes behind the hedges, coconut palms. */
export function nogoraTrees(): TreeSpot[] {
  const tree = (s: number, o: number, kind: TreeSpot['kind'], size: number): TreeSpot => {
    const f = armAt(s, o);
    return { x: f.x, z: f.z, kind, size };
  };
  return [
    tree(130, -16, 'shade', 1.3), tree(139, -15, 'shade', 1.4), tree(147, -16, 'palm', 1.2), tree(157, -15, 'shade', 1.4), tree(167, -15, 'shade', 1.5),
    tree(176, -15, 'palm', 1.25), tree(186, -15, 'shade', 1.3), tree(196, -15, 'shade', 1.2), tree(92, -15, 'palm', 1.1), tree(105, -14, 'shade', 1.1),
    tree(192, 16.5, 'palm', 1.0), tree(232, 9, 'palm', 1.0), tree(171, 17, 'palm', 1.2), tree(26, 8.5, 'palm', 1.15), tree(36, 9.5, 'palm', 1.1),
  ];
}

/** The middle of each outline in REPLACES: a small solid box there makes footprints.ts leave that house to this file. */
function replacedSpots(): BoxSpec[] {
  const wanted = new Set(REPLACES);
  const out: BoxSpec[] = [];
  for (const b of [...OSM_BUILDINGS, ...OSM_TOWN_BUILDINGS]) {
    if (!wanted.delete(b.id)) continue;
    const n = b.ring.length / 2;
    const sum = (from: number) => b.ring.reduce((t, v, i) => (i % 2 === from ? t + v : t), 0);
    out.push({ x: sum(0) / n, z: sum(1) / n, w: 0.4, d: 0.4, h: 1 });
  }
  return out;
}

/**
 * Builds it all. Call it before buildFootprints, which then leaves out the OSM houses this replaces.
 */
export function buildNogora(scene: THREE.Scene): void {
  const p = new Parts();
  greenBowl(p);
  indomieCorner(p);
  pub(p);
  oldHouse(p);
  hostel(p);
  villaWall(p, 167, 213.4, 13.5);
  villaWall(p, 219.6, 239, 13.5);
  bulldozer(p);
  villa(p);
  mastTrees(p);
  rightSide(p);
  drains(p);
  polesAndLamps(p);

  const group = new THREE.Group();
  group.name = 'nogora';
  const add = (name: string, batch: StaticBatch, material: THREE.Material) => {
    if (!batch.empty) group.add(batch.mesh(`nogora ${name}`, material));
  };
  add('walls', p.plaster, plasterMaterial(0xffffff, 1, true));
  add('blocks', p.blocks, blockMaterial(0xffffff, 1.3, true));
  add('parts', p.plain, lambert({ vertexColors: true }));
  const cast = pavementMaterial('concrete', 0xffffff, 1.35, true);
  delete cast.userData.ground; // kerbs and slabs, not a pavement: people walk as they did before
  add('concrete', p.concrete, cast);
  add('steel', p.steel, containerMaterial(0xffffff, 1, true));
  add('boards', p.planks, photoMaterial('planks', 0xffffff, 1, true));
  add('wood', p.wood, photoMaterial('wood', 0xffffff, 1, true));
  // [photo] The heaps at the corner: fresh laterite in the ground's own scans, building sand, grey chippings.
  const dug = groundMaterial('earth', 0xd9b39d, 0.95);
  delete dug.userData.ground; // a heap to walk round, not ground to walk on
  add('laterite heap', p.heaps.earth, dug);
  add('sand heap', p.heaps.sand, photoMaterial('sand', 0xffffff, 1, true));
  add('chippings heap', p.heaps.chippings, photoMaterial('chippings', 0xffffff, 1, true));
  for (const kind of ['zinc', 'span', 'rusty'] as const) {
    const m = sheetMaterial(kind);
    m.side = THREE.DoubleSide; // the awnings are seen from below
    add(`${kind} roofs`, p.sheets[kind], m);
  }
  group.add(single('nogora signs', mergeGeometries(p.signs), signMaterial()));
  for (const [name, specs, shape] of [['weeds', p.weeds, weedShape()], ['mast trees', p.masts, mastShape()], ['hedges', p.hedges, hedgeShape()]] as const) {
    const leaves = leafyShrubs(`nogora ${name}`, specs, 0x557c36);
    leaves.geometry = shape; // the shrubs' leaves and colours, hung on these shapes
    leaves.computeBoundingSphere();
    group.add(leaves);
  }
  const wire = new THREE.BufferGeometry();
  wire.setAttribute('position', new THREE.Float32BufferAttribute(p.wires, 3));
  const wires = new THREE.LineSegments(wire, new THREE.LineBasicMaterial({ color: 0x262626 }));
  wires.name = 'nogora wires';
  group.add(wires);

  const holder = new THREE.Object3D();
  holder.name = 'nogora outlines';
  holder.userData.solidRings = p.solid;
  holder.userData.doorsKeepOff = true; // footprints.ts: an OSM house behind these opens its door on another side
  holder.userData.occluders = p.occluders;
  holder.userData.treesOut = p.treesOut;
  holder.userData.fixtures = p.lamps;
  group.add(holder, blockers('nogora replaced houses', replacedSpots()));
  scene.add(group);
}
