// Modern facilities: the banks and newer offices that are glass and aluminium panels, not painted block. Each is an
// OpenStreetMap outline (footprints.ts) whose style is named in FOOTPRINTS.fromList (layout.ts, `facade`); this file
// draws its outside: a glass shopfront you can see into, aluminium composite panels (the "ACP" cladding every new
// bank in Ghana wears), a deep fascia round the top with the flat roof hidden behind it, a cantilevered canopy over
// the door, the ATM wall, lit signs and bollards. The glass reflects the real sky photo (sky.ts, through
// stage1Materials.ts), so it shows the clouds over Ho, turned and dimmed with the time of day.
//
// [photo] GCB Bank: the user's photo of GCB's branch design (24 November 2026): a white fascia with a thin yellow
//   line, a white canopy with downlights over frameless glass doors, two "cash" ATMs in charcoal panels between
//   yellow strips, yellow panels ("24-7 banking", "Africa's most welcoming bank"), a dark welcome board, perforated
//   screens, the white sign box with the yellow eagle and the blue letters on the corner, lit bollards.
// [guess] every size; which side is the front (the door side interiors.ts picks, facing the nearest road); Zenith
//   Bank's, the Student Loan Office's and the E-Library's looks (no photos yet).
import * as THREE from 'three';
import { buildCars, CAR_SIZE, type CarKind, type CarSpot } from './cars.ts';
import { PLINTH } from './entrances.ts';
import type { Footprint } from './footprints.ts';
import { INSIDE } from './interiors.ts';
import { canvasTexture, fitText } from './kit.ts';
import type { FacadeName } from './layout.ts';
import { pavementMaterial } from './nature.ts';
import { registerStage1Material } from './stage1Materials.ts';

export type { FacadeName } from './layout.ts';

/** What fills a stretch of the front, below the fascia. */
export type BayKind =
  | 'glass' // the shopfront: glass from the floor to the ceiling, the door in it
  | 'panel' // plain cladding
  | 'window' // cladding with a mirror-glass window
  | 'atm' // two ATMs in the wall, a "cash" sign over each
  | 'notice' // the welcome board with the opening times
  | 'promo' // a big panel with the bank's line on it
  | 'promoTall' // a narrow one
  | 'screen' // a perforated metal screen in the main colour
  | 'screenAccent'; // the same in the accent colour

export interface Bay {
  t0: number;
  t1: number;
  kind: BayKind;
}

/** Atlas slots (signs.png): what a textured face shows. */
type Slot =
  | 'gcbCube' | 'promoGcb' | 'promoTallGcb' | 'noticeGcb' | 'atm' | 'cash' | 'screenGcb' | 'screenAccentGcb' | 'downlights'
  | 'signZenith' | 'signLoan' | 'signLibrary' | 'promoZenith' | 'promoTallZenith' | 'screenZenith' | 'screenAccentZenith' | 'noticeZenith'
  | 'bollardLight';

export interface FacadeStyle {
  /** Ground to the top of the fascia for one storey; each storey more adds FOOTPRINTS.storey. */
  height: number;
  /** Cladding colours: the fascia, the panels round the shopfront, the side walls; the thin line along the fascia. */
  fascia: number;
  base: number;
  side: number;
  line: number | null;
  /** The strips between the ATMs. */
  accent: number;
  /** Frames round the glass. */
  frame: number;
  /** Glass either side of the door (towards t = 0, the viewer's right; and towards the far end). */
  glassRight: number;
  glassLeft: number;
  /** What stands right of the glass, then left of it, in order out from it; then what fills the rest. */
  right: readonly (readonly [BayKind, number])[];
  rightFill: BayKind;
  left: readonly (readonly [BayKind, number])[];
  leftFill: BayKind;
  canopy: { width: number; depth: number } | null;
  /** The sign box on the corner (GCB), or a sign across the fascia over the door. */
  cube: Slot | null;
  sign: Slot | null;
  /** Slots for the promo panels, the notice and the screens. */
  slots: { promo: Slot; promoTall: Slot; notice: Slot; screen: Slot; screenAccent: Slot };
  bollards: boolean;
  /** Customers' cars parked along the forecourt, at its two ends (clear of the door). */
  parking: readonly CarKind[];
}

const WHITE = 0xf4f5f3;
const CHARCOAL = 0x2c3036; // [photo] the ATM wall and the welcome board
const GCB_YELLOW = 0xf6b800; // [photo]
const ZENITH_RED = 0xd2232a; // [guess] Zenith Bank's red
const SILVER = 0xc4c8cc;

const GCB_SLOTS = { promo: 'promoGcb', promoTall: 'promoTallGcb', notice: 'noticeGcb', screen: 'screenGcb', screenAccent: 'screenAccentGcb' } as const;
const ZENITH_SLOTS = { promo: 'promoZenith', promoTall: 'promoTallZenith', notice: 'noticeZenith', screen: 'screenZenith', screenAccent: 'screenAccentZenith' } as const;

export const FACADES: Record<FacadeName, FacadeStyle> = {
  // [photo] GCB's branch design, laid out along the front as in the photo: welcome board and yellow screen left of
  // the glass, the ATMs, the yellow panels and a white screen right of it, the sign box on the right-hand corner.
  gcb: {
    height: 5.6, fascia: WHITE, base: CHARCOAL, side: 0xe6e7e4, line: GCB_YELLOW, accent: GCB_YELLOW, frame: 0x30343a,
    glassRight: 3.2, glassLeft: 2.6,
    right: [['atm', 2.9], ['promoTall', 1.3], ['promo', 2.7]], rightFill: 'screen',
    left: [['notice', 1.6], ['screenAccent', 0.9]], leftFill: 'window',
    canopy: { width: 8.5, depth: 3.8 }, cube: 'gcbCube', sign: null, slots: GCB_SLOTS, bollards: true, parking: ['suv', 'pickup'],
  },
  // [guess] Zenith Bank: silver panels, a red line, glass across most of the front, one ATM bay.
  zenith: {
    height: 5.2, fascia: SILVER, base: 0x4a4f56, side: 0xdadcdc, line: ZENITH_RED, accent: ZENITH_RED, frame: 0x8e959c,
    glassRight: 3.6, glassLeft: 3.6,
    right: [['atm', 2.9], ['promoTall', 1.2]], rightFill: 'panel',
    left: [['notice', 1.4]], leftFill: 'window',
    canopy: { width: 6.5, depth: 2.8 }, cube: null, sign: 'signZenith', slots: ZENITH_SLOTS, bollards: true, parking: [],
  },
  // [guess] The Student Loan Office: white panels, blue-grey glass, a grey base.
  office: {
    height: 5.4, fascia: WHITE, base: 0x596169, side: 0xe9e8e3, line: 0x2f5d8c, accent: 0x2f5d8c, frame: 0x6d747b,
    glassRight: 2.6, glassLeft: 2.6,
    right: [], rightFill: 'window', left: [], leftFill: 'window',
    canopy: { width: 5, depth: 2.4 }, cube: null, sign: 'signLoan', slots: GCB_SLOTS, bollards: false, parking: [],
  },
  // [guess] The E-Library: glass along most of its long front, silver panels, dark grey frames and base.
  library: {
    height: 5.4, fascia: 0xb9bdc1, base: 0x3d434a, side: 0xdedcd6, line: 0x3d434a, accent: 0x3d434a, frame: 0x2a2e33,
    glassRight: 9, glassLeft: 9,
    right: [], rightFill: 'panel', left: [], leftFill: 'panel',
    canopy: { width: 6, depth: 2.6 }, cube: null, sign: 'signLibrary', slots: GCB_SLOTS, bollards: false, parking: [],
  },
};

/** The forecourt's top (kit.ts LAYER has the other flat layers' heights). */
const FORECOURT = 0.07;

/** [guess] Today's car colours in Ho: pearl white, silver, grey, black, a deep blue, a dark red. */
const PAINTS = [0xeef0f2, 0xb9bdc2, 0x6c7075, 0x15171a, 0x1f3f73, 0x6e1418];

/** [guess] The flat roof sits this far below the top of the fascia, out of sight from the ground. */
export const PARAPET = 0.9;

/** The ground floor's glass runs from the floor to the ceiling, and the fascia from there up. */
const GLASS_TOP = INSIDE.ceiling;
const DOOR_TOP = INSIDE.floor + INSIDE.door.height;

/** The height of a building in this style: the style's for one storey, plus a storey for each one more. */
export const facadeHeight = (style: FacadeName, levels: number, storey: number): number => FACADES[style].height + Math.max(0, Math.round(levels) - 1) * storey;

/**
 * Lays `items` out from `start` towards `end` (either way), each at its width, stopping at the first one that does
 * not fit with 0.4 m to spare; `fill` takes what is left.
 */
function run(start: number, end: number, items: readonly (readonly [BayKind, number])[], fill: BayKind): Bay[] {
  const dir = Math.sign(end - start);
  const out: Bay[] = [];
  let at = start;
  for (const [kind, w] of items) {
    if (Math.abs(end - at) < w + 0.4) break;
    const next = at + dir * w;
    out.push({ t0: Math.min(at, next), t1: Math.max(at, next), kind });
    at = next;
  }
  if (Math.abs(end - at) > 1e-6) out.push({ t0: Math.min(at, end), t1: Math.max(at, end), kind: fill });
  return out;
}

/**
 * The front's bays, from t = 0 to `len`, for a door from d0 to d1: glass round the door (at least 0.6 m of
 * cladding kept at each corner), then the style's bays out to each end. Pure, for the tests.
 */
export function frontBays(style: FacadeName, len: number, d0: number, d1: number): Bay[] {
  const s = FACADES[style];
  const g0 = Math.max(0.6, d0 - s.glassRight);
  const g1 = Math.min(len - 0.6, d1 + s.glassLeft);
  return [...run(g0, 0, s.right, s.rightFill).reverse(), { t0: g0, t1: g1, kind: 'glass' }, ...run(g1, len, s.left, s.leftFill)];
}

/** Where the front is glass, along the door side (for interiors.ts, which then leaves the inside face off there). */
export function glassSpans(f: Footprint): [number, number][] {
  const plan = f.interior;
  if (!f.facade || !plan) return [];
  const r = plan.shell;
  const i = plan.side;
  const j = (i + 2) % r.length;
  const len = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
  const [d0, d1] = plan.openings[0] ?? [len / 2 - 1.2, len / 2 + 1.2];
  return frontBays(f.facade, len, d0, d1).filter((b) => b.kind === 'glass').map((b) => [b.t0, b.t1]);
}

// ---------------------------------------------------------------------------------------------------------
// Drawing

/** Triangles with a colour and a texture coordinate per vertex, to become one mesh. */
export class FacadeBatch {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly uv: number[] = [];
  private readonly c = new THREE.Color();

  /** A flat quad p0 p1 p2 p3 (in order round its edge), wound to face along n. */
  quad(p: readonly number[], n: readonly [number, number, number], color: number, uv: readonly number[] = MID_UV): void {
    this.tri(p, 0, 1, 2, n, color, uv);
    this.tri(p, 0, 2, 3, n, color, uv);
  }

  tri(p: readonly number[], i: number, j: number, k: number, n: readonly [number, number, number], color: number, uv: readonly number[] = MID_UV): void {
    const a = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
    const b = [p[j * 3], p[j * 3 + 1], p[j * 3 + 2]];
    const c = [p[k * 3], p[k * 3 + 1], p[k * 3 + 2]];
    const cross = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ];
    const keep = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] >= 0;
    const [qi, ri] = keep ? [j, k] : [k, j];
    for (const v of [i, qi, ri]) {
      this.pos.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]);
      this.uv.push(uv[v * 2] ?? 0.5, uv[v * 2 + 1] ?? 0.5);
      this.nor.push(n[0], n[1], n[2]);
    }
    this.c.setHex(color);
    for (let v = 0; v < 3; v++) this.col.push(this.c.r, this.c.g, this.c.b);
  }

  get empty(): boolean {
    return this.pos.length === 0;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    return g;
  }
}

const MID_UV = [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5];

/** Everything the modern buildings are drawn into: one draw call each. */
export class FacadeParts {
  /** Aluminium composite panels, frames, the canopy, ATM bodies, bollards: vertex colours over a panel-joint texture. */
  readonly panels = new FacadeBatch();
  /** Signs, ATM screens, promo panels, screens, the canopy's downlights: the sign atlas, lit. */
  readonly signs = new FacadeBatch();
  /** The shopfront glass you see through. */
  readonly clear = new FacadeBatch();
  /** Mirror glass: windows and upper-floor curtain walls (uv in panels). */
  readonly mirror = new FacadeBatch();
  /** The paved forecourt in front of the shopfront (concrete, walked on), and its outlines (no grass grows there). */
  readonly paving = new FacadeBatch();
  readonly paved: number[][] = [];
  /** Collision outlines of what stands out from the walls (ATMs, panels, bollards, parked cars). */
  readonly rings: number[][] = [];
  /** Customers' cars on the forecourts (cars.ts models). */
  readonly cars: CarSpot[] = [];

  addTo(scene: THREE.Scene): void {
    const group = new THREE.Group();
    group.name = 'modern buildings';
    const add = (name: string, b: FacadeBatch, m: THREE.Material) => {
      if (b.empty) return;
      const mesh = new THREE.Mesh(b.geometry(), m);
      mesh.name = name;
      group.add(mesh);
      return mesh;
    };
    const m = facadeMaterials();
    const panels = add('modern buildings: panels', this.panels, m.panels);
    add('modern buildings: signs', this.signs, m.signs);
    add('modern buildings: mirror glass', this.mirror, m.mirror);
    const forecourts = add('modern buildings: forecourts', this.paving, pavementMaterial('concrete', 0xffffff, 1.08, true));
    if (forecourts) forecourts.userData.paved = this.paved; // world.ts: no grass tufts on them
    const clear = add('modern buildings: glass', this.clear, m.clear);
    if (clear) clear.renderOrder = 1; // after the insides it shows
    if (panels) panels.userData.solidRings = this.rings;
    if (this.cars.length) {
      const cars = buildCars('modern buildings: parked cars', this.cars);
      cars.position.y = FORECOURT; // standing on the forecourt
      group.add(cars);
    }
    scene.add(group);
  }
}

/** One side of an outline: from (ax, az) along (tx, tz) for len, its outward normal (nx, nz). */
interface Side {
  ax: number;
  az: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  len: number;
}

function sideOf(r: readonly number[], i: number): Side {
  const j = (i + 2) % r.length;
  const len = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]) || 1;
  const [tx, tz] = [(r[j] - r[i]) / len, (r[j + 1] - r[i + 1]) / len];
  return { ax: r[i], az: r[i + 1], tx, tz, nx: tz, nz: -tx, len };
}

/** A point t along the side, o out from it, y up. */
const at = (s: Side, t: number, o: number, y: number): number[] => [s.ax + s.tx * t + s.nx * o, y, s.az + s.tz * t + s.nz * o];

/** A face across t0..t1 and y0..y1, o out from the side, facing out (or in). `uv` per corner p0..p3. */
function face(b: FacadeBatch, s: Side, t0: number, t1: number, o: number, y0: number, y1: number, color: number, uv?: number[], inward = false): void {
  const n: [number, number, number] = inward ? [-s.nx, 0, -s.nz] : [s.nx, 0, s.nz];
  b.quad([...at(s, t0, o, y0), ...at(s, t1, o, y0), ...at(s, t1, o, y1), ...at(s, t0, o, y1)], n, color, uv);
}

/** A box t0..t1 along, o0..o1 out, y0..y1 up: its front, ends and top (and bottom if asked), never its back. */
function block(b: FacadeBatch, s: Side, t0: number, t1: number, o0: number, o1: number, y0: number, y1: number, color: number, bottom = false): void {
  face(b, s, t0, t1, o1, y0, y1, color);
  const end = (t: number, sign: number) => b.quad([...at(s, t, o0, y0), ...at(s, t, o1, y0), ...at(s, t, o1, y1), ...at(s, t, o0, y1)], [s.tx * sign, 0, s.tz * sign], color);
  end(t0, -1);
  end(t1, 1);
  b.quad([...at(s, t0, o0, y1), ...at(s, t1, o0, y1), ...at(s, t1, o1, y1), ...at(s, t0, o1, y1)], [0, 1, 0], color);
  if (bottom) b.quad([...at(s, t0, o0, y0), ...at(s, t1, o0, y0), ...at(s, t1, o1, y0), ...at(s, t0, o1, y0)], [0, -1, 0], color);
}

/** The outline of a box t0..t1, o0..o1 on the ground, for collisions. */
const footRing = (s: Side, t0: number, t1: number, o0: number, o1: number): number[] => {
  const p = [at(s, t0, o0, 0), at(s, t1, o0, 0), at(s, t1, o1, 0), at(s, t0, o1, 0)];
  return p.flatMap((q) => [q[0], q[2]]);
};

/**
 * A face showing one atlas slot the right way round to someone looking at it: `bl`, `br`, `tr`, `tl` are its
 * corners as that person sees them (bottom left, bottom right, top right, top left).
 */
function slotFace(b: FacadeBatch, bl: number[], br: number[], tr: number[], tl: number[], n: [number, number, number], slot: Slot, color = 0xffffff): void {
  const [u0, v0, u1, v1] = slotUv(slot);
  b.quad([...bl, ...br, ...tr, ...tl], n, color, [u0, v0, u1, v0, u1, v1, u0, v1]);
}

/**
 * The slot on the front of the side, t0..t1, y0..y1, o out. Someone outside looks along -n with their right hand
 * towards -t, so their left is t1 and their right t0.
 */
function frontSlot(b: FacadeBatch, s: Side, t0: number, t1: number, o: number, y0: number, y1: number, slot: Slot): void {
  slotFace(b, at(s, t1, o, y0), at(s, t0, o, y0), at(s, t0, o, y1), at(s, t1, o, y1), [s.nx, 0, s.nz], slot);
}

/** Draws one modern building's outside into `parts`. */
export function drawFacade(f: Footprint, parts: FacadeParts): void {
  const style = FACADES[f.facade!];
  const plan = f.interior;
  const r = plan ? plan.shell : f.ring;
  // The front: the door side, or (no inside) the longest side.
  let front = plan ? plan.side : 0;
  if (!plan) for (let i = 0, best = 0; i < r.length; i += 2) if (sideOf(r, i).len > best) [best, front] = [sideOf(r, i).len, i];
  const H = f.height;
  const roofY = H - PARAPET;
  const upper = Math.round(f.levels) - 1; // storeys above the ground floor, a mirror-glass curtain wall
  const fasciaFrom = upper > 0 ? H - 1.1 : GLASS_TOP;
  const P = parts.panels;

  for (let i = 0; i < r.length; i += 2) {
    const s = sideOf(r, i);
    if (i === front) drawFront(f, s, style, parts);
    else drawSide(s, style, parts);
    // Upper floors: mirror glass in aluminium frames, a spandrel band at each floor.
    if (upper > 0) {
      const top = fasciaFrom;
      face(parts.mirror, s, 0, s.len, 0.0, GLASS_TOP, top, 0xffffff, [0, GLASS_TOP / 3.2, s.len / 1.5, GLASS_TOP / 3.2, s.len / 1.5, top / 3.2, 0, top / 3.2]);
      for (let k = 0; k <= upper; k++) {
        const y = GLASS_TOP + k * 3.2;
        if (y < top - 0.2) block(P, s, 0, s.len, 0, 0.06, y - 0.12, y + 0.18, style.fascia);
      }
    }
    // The fascia, with its line, then the parapet's inside and its coping over the flat roof.
    face(P, s, 0, s.len, 0, fasciaFrom, H, style.fascia, panelUv(s.len, fasciaFrom, H));
    if (style.line !== null) face(P, s, 0, s.len, 0.008, H - 0.52, H - 0.45, style.line);
    face(P, s, 0, s.len, -INSIDE.wall, roofY, H, shade(style.fascia, 0.85), undefined, true);
    P.quad([...at(s, 0, -INSIDE.wall, H), ...at(s, s.len, -INSIDE.wall, H), ...at(s, s.len, 0.03, H), ...at(s, 0, 0.03, H)], [0, 1, 0], shade(style.fascia, 0.92));
    // The plinth's face, round the foot of the building.
    face(P, s, 0, s.len, 0.015, 0, PLINTH, shade(style.base, 0.9));
  }
}

/** A side wall: cladding below the fascia, a mirror-glass window about every 3 m. */
function drawSide(s: Side, style: FacadeStyle, parts: FacadeParts): void {
  const P = parts.panels;
  const count = Math.floor((s.len - 1.2) / 3);
  const [w0, w1] = [1.0, 2.6];
  const windows: [number, number][] = [];
  for (let k = 0; k < count; k++) {
    const t = ((k + 0.5) / count) * s.len;
    windows.push([t - 0.8, t + 0.8]);
  }
  // Full height between the windows, and above and below each.
  let from = 0;
  for (const [a, b] of windows) {
    face(P, s, from, a, 0, PLINTH, GLASS_TOP, style.side, panelUv(s.len, PLINTH, GLASS_TOP, from, a));
    face(P, s, a, b, 0, PLINTH, w0, style.side);
    face(P, s, a, b, 0, w1, GLASS_TOP, style.side);
    mirrorWindow(parts, s, a, b, w0, w1, style.frame);
    from = b;
  }
  face(P, s, from, s.len, 0, PLINTH, GLASS_TOP, style.side, panelUv(s.len, PLINTH, GLASS_TOP, from, s.len));
}

/** A mirror-glass window set 6 cm into the wall, with its frame and reveals. */
function mirrorWindow(parts: FacadeParts, s: Side, a: number, b: number, y0: number, y1: number, frame: number): void {
  const P = parts.panels;
  const d = -0.06;
  face(parts.mirror, s, a, b, d, y0, y1, 0xffffff, [0, 0, (b - a) / 1.5, 0, (b - a) / 1.5, 1, 0, 1]);
  // Reveals: sill, head and jambs, in the frame's colour.
  P.quad([...at(s, a, d, y0), ...at(s, b, d, y0), ...at(s, b, 0, y0), ...at(s, a, 0, y0)], [0, 1, 0], frame);
  P.quad([...at(s, a, d, y1), ...at(s, b, d, y1), ...at(s, b, 0, y1), ...at(s, a, 0, y1)], [0, -1, 0], frame);
  P.quad([...at(s, a, d, y0), ...at(s, a, 0, y0), ...at(s, a, 0, y1), ...at(s, a, d, y1)], [s.tx, 0, s.tz], frame);
  P.quad([...at(s, b, d, y0), ...at(s, b, 0, y0), ...at(s, b, 0, y1), ...at(s, b, d, y1)], [-s.tx, 0, -s.tz], frame);
}

/** The front: the bays below the fascia, the canopy over the door, the sign, the bollards. */
function drawFront(f: Footprint, s: Side, style: FacadeStyle, parts: FacadeParts): void {
  const P = parts.panels;
  const S = parts.signs;
  const plan = f.interior;
  const [d0, d1] = plan?.openings[0] ?? [s.len / 2 - 1.2, s.len / 2 + 1.2];
  const open = !!plan?.openings[0];
  const bays = frontBays(f.facade!, s.len, d0, d1);
  const y0 = PLINTH;
  const y1 = GLASS_TOP;
  for (const bay of bays) {
    const { t0, t1 } = bay;
    const w = t1 - t0;
    switch (bay.kind) {
      case 'glass':
        shopfront(parts, s, t0, t1, d0, d1, open, style.frame);
        break;
      case 'panel':
        face(P, s, t0, t1, 0, y0, y1, style.base, panelUv(s.len, y0, y1, t0, t1));
        break;
      case 'window': {
        const m = Math.min(0.8, w / 2 - 0.3);
        face(P, s, t0, t1, 0, y0, y1, style.base, panelUv(s.len, y0, y1, t0, t1));
        if (m > 0.3) {
          // the window cut into the panel: the panel face round it is drawn over, so set the glass just proud
          mirrorWindowProud(parts, s, (t0 + t1) / 2 - m, (t0 + t1) / 2 + m, 1.0, 2.6, style.frame);
        }
        break;
      }
      case 'atm': {
        face(P, s, t0, t1, 0, y0, y1, style.base);
        const strip = 0.18;
        for (const t of [t0, (t0 + t1) / 2 - strip / 2, t1 - strip]) block(P, s, t, t + strip, 0, 0.05, y0, y1, style.accent);
        for (const c of [t0 + w / 4 + strip / 4, t1 - w / 4 - strip / 4]) {
          // The ATM's body stands 30 cm out of the panel; its face is the screen and keypad; a "cash" sign over it.
          block(P, s, c - 0.4, c + 0.4, 0, 0.3, y0, y0 + 1.7, 0x22262b);
          frontSlot(S, s, c - 0.34, c + 0.34, 0.305, y0 + 0.7, y0 + 1.62, 'atm');
          block(P, s, c - 0.42, c + 0.42, 0, 0.06, y0 + 1.95, y0 + 2.35, style.base);
          frontSlot(S, s, c - 0.42, c + 0.42, 0.065, y0 + 1.95, y0 + 2.35, 'cash');
          parts.rings.push(footRing(s, c - 0.4, c + 0.4, -0.05, 0.3));
        }
        break;
      }
      case 'notice':
        face(P, s, t0, t1, 0, y0, y1, style.base);
        block(P, s, t0 + 0.1, t1 - 0.1, 0, 0.08, y0 + 0.35, y1 - 0.25, style.accent);
        frontSlot(S, s, t0 + 0.16, t1 - 0.16, 0.085, y0 + 0.41, y1 - 0.31, style.slots.notice);
        break;
      case 'promo':
      case 'promoTall':
        face(P, s, t0, t1, 0, y0, y1, style.base);
        block(P, s, t0 + 0.04, t1 - 0.04, 0, 0.2, 0.12, y1, style.accent);
        frontSlot(S, s, t0 + 0.04, t1 - 0.04, 0.205, 0.12, y1, style.slots[bay.kind]);
        parts.rings.push(footRing(s, t0, t1, -0.05, 0.2));
        break;
      case 'screen':
      case 'screenAccent':
        face(P, s, t0, t1, 0, y0, y1, style.base);
        block(P, s, t0 + 0.05, t1 - 0.05, 0, 0.12, 0.05, y1, bay.kind === 'screen' ? style.fascia : style.accent);
        frontSlot(S, s, t0 + 0.05, t1 - 0.05, 0.125, 0.05, y1, style.slots[bay.kind]);
        break;
    }
  }

  // The canopy over the door: a white slab cantilevered from the fascia, downlights in its underside.
  const mid = (d0 + d1) / 2;
  if (style.canopy) {
    const half = Math.min(style.canopy.width / 2, mid - 0.2, s.len - mid - 0.2);
    const [cy0, cy1] = [y1 + 0.15, y1 + 0.7];
    const dep = style.canopy.depth;
    const white = WHITE;
    block(P, s, mid - half, mid + half, 0, dep, cy0, cy1, white);
    // [photo] its edge turns up a little above the slab, round the front and ends
    block(P, s, mid - half, mid + half, dep - 0.08, dep, cy1, cy1 + 0.12, white);
    block(P, s, mid - half, mid - half + 0.08, 0, dep - 0.08, cy1, cy1 + 0.12, white);
    block(P, s, mid + half - 0.08, mid + half, 0, dep - 0.08, cy1, cy1 + 0.12, white);
    // the underside: the atlas's downlight panel, slightly below the slab so it never flickers with it
    slotFace(S, at(s, mid + half, dep, cy0 - 0.005), at(s, mid - half, dep, cy0 - 0.005), at(s, mid - half, 0, cy0 - 0.005), at(s, mid + half, 0, cy0 - 0.005), [0, -1, 0], 'downlights');
  }

  // The sign: a lit box on the right-hand corner (GCB), or letters across the fascia over the door.
  const H = f.height;
  if (style.cube) {
    const [c0, c1] = [0.25, 2.55];
    const [o0, o1] = [-0.1, 1.25];
    const [yb, yt] = [H - 2.0, H + 0.55];
    block(P, s, c0, c1, o0, o1, yb, yt, WHITE, true);
    frontSlot(S, s, c0 + 0.02, c1 - 0.02, o1 + 0.004, yb + 0.02, yt - 0.02, style.cube);
    // Its two ends: someone looking at the +t end sees +n on their right; at the -t end, -n.
    slotFace(S, at(s, c1 + 0.004, o0 + 0.05, yb + 0.02), at(s, c1 + 0.004, o1 - 0.02, yb + 0.02), at(s, c1 + 0.004, o1 - 0.02, yt - 0.02), at(s, c1 + 0.004, o0 + 0.05, yt - 0.02), [s.tx, 0, s.tz], style.cube);
    slotFace(S, at(s, c0 - 0.004, o1 - 0.02, yb + 0.02), at(s, c0 - 0.004, o0 + 0.05, yb + 0.02), at(s, c0 - 0.004, o0 + 0.05, yt - 0.02), at(s, c0 - 0.004, o1 - 0.02, yt - 0.02), [-s.tx, 0, -s.tz], style.cube);
  }
  if (style.sign) {
    // above the canopy's upturned edge, below the fascia's line, at the slot's own 8 : 1
    const yb = style.canopy ? y1 + 1.0 : y1 + 0.3;
    const h = Math.min(H - 0.62 - yb, (s.len - 1.5) / 8, 9 / 8);
    const w = h * 8;
    if (h > 0.25) frontSlot(S, s, mid - w / 2, mid + w / 2, 0.02, yb, yb + h, style.sign);
  }

  // [photo] A paved forecourt the length of the front, out past the canopy. [guess] 7 cm up: its own height, so it
  // never flickers against a walkway (ground.ts).
  const walk = Math.max(style.canopy?.depth ?? 0, 2.6) + 0.6;
  const deep = walk + (style.parking.length ? 2.7 : 0); // and a lane to park in, beyond the bollards
  parts.paving.quad([...at(s, -0.3, 0, FORECOURT), ...at(s, s.len + 0.3, 0, FORECOURT), ...at(s, s.len + 0.3, deep, FORECOURT), ...at(s, -0.3, deep, FORECOURT)], [0, 1, 0], 0xffffff);
  face(parts.paving, s, -0.3, s.len + 0.3, deep, 0, FORECOURT, 0xd8d6d0);
  parts.paved.push(footRing(s, -0.3, s.len + 0.3, 0, deep));

  // Customers' cars parked along the lane, one at each end, nose towards the far end. [guess] which cars, and colours.
  style.parking.forEach((kind, k) => {
    const { length, width } = CAR_SIZE[kind];
    const t = k === 0 ? 0.9 + length / 2 : s.len - 0.9 - length / 2;
    if (Math.abs(t - mid) < length / 2 + 2.5 || t < length / 2 || t > s.len - length / 2) return;
    const o = walk + 1.35;
    const [x, , z] = at(s, t, o, 0);
    const dir = k === 0 ? 1 : -1;
    parts.cars.push({ x, z, yaw: Math.atan2(s.tx * dir, s.tz * dir), kind, color: PAINTS[Math.abs(f.id + k * 7) % PAINTS.length] });
    parts.rings.push(footRing(s, t - length / 2, t + length / 2, o - width / 2, o + width / 2));
  });

  // Bollards along the front, clear of the steps: steel posts with a band of light near the top.
  if (style.bollards) {
    const o = 2.3;
    for (let t = 1.0; t < s.len - 0.8; t += 1.9) {
      if (t > d0 - 1.2 && t < d1 + 1.2) continue;
      bollard(parts, s, t, o);
    }
  }
}

/** A mirror-glass window on a panel's face (just proud of it), with a thin frame. */
function mirrorWindowProud(parts: FacadeParts, s: Side, a: number, b: number, y0: number, y1: number, frame: number): void {
  const P = parts.panels;
  face(parts.mirror, s, a, b, 0.012, y0, y1, 0xffffff, [0, 0, (b - a) / 1.5, 0, (b - a) / 1.5, 1, 0, 1]);
  const f = 0.05;
  block(P, s, a - f, b + f, 0, 0.03, y0 - f, y0, frame);
  block(P, s, a - f, b + f, 0, 0.03, y1, y1 + f, frame);
  block(P, s, a - f, a, 0, 0.03, y0, y1, frame);
  block(P, s, b, b + f, 0, 0.03, y0, y1, frame);
}

/**
 * The shopfront: glass from the floor to the ceiling between t0 and t1, set into the middle of the wall's
 * thickness, in slim frames, with the door from d0 to d1 (its sliding leaves standing open behind the glass beside
 * it, or shut when the building has no inside).
 */
function shopfront(parts: FacadeParts, s: Side, t0: number, t1: number, d0: number, d1: number, open: boolean, frame: number): void {
  const P = parts.panels;
  const G = parts.clear;
  const o = -0.1;
  const [y0, y1] = [PLINTH, GLASS_TOP];
  const glass = 0xffffff;
  // fixed panes either side of the door, and the transom over it
  if (d0 - t0 > 0.05) face(G, s, t0, d0, o, y0, y1, glass);
  if (t1 - d1 > 0.05) face(G, s, d1, t1, o, y0, y1, glass);
  face(G, s, d0, d1, o, DOOR_TOP, y1, glass);
  // the door's two sliding leaves
  const leaf = (d1 - d0) / 2 + 0.05;
  if (open) {
    face(G, s, d0 - leaf, d0 + 0.05, o - 0.08, y0, DOOR_TOP, glass);
    face(G, s, d1 - 0.05, d1 + leaf, o - 0.08, y0, DOOR_TOP, glass);
  } else {
    face(G, s, d0, d1, o - 0.04, y0, DOOR_TOP, glass);
  }
  // Frames: a mullion at each end (filling the wall's thickness), about every 1.6 m, at the door's jambs; rails.
  const mull = (t: number, w = 0.06, full = false) => block(P, s, t - w / 2, t + w / 2, full ? -INSIDE.wall : o - 0.04, o + 0.06, y0, y1, frame);
  mull(t0 + 0.05, 0.1, true);
  mull(t1 - 0.05, 0.1, true);
  mull(d0);
  mull(d1);
  for (const [a, b] of [[t0, d0], [d1, t1]] as const) {
    const n = Math.max(0, Math.round((b - a) / 1.6) - 1);
    for (let k = 1; k <= n; k++) mull(a + ((b - a) * k) / (n + 1), 0.05);
  }
  block(P, s, t0, t1, o - 0.04, o + 0.06, y1 - 0.1, y1, frame); // head
  block(P, s, t0, d0, o - 0.04, o + 0.06, y0, y0 + 0.08, frame); // sills
  block(P, s, d1, t1, o - 0.04, o + 0.06, y0, y0 + 0.08, frame);
  block(P, s, d0, d1, o - 0.04, o + 0.06, DOOR_TOP, DOOR_TOP + 0.08, frame); // transom
}

/** A steel bollard 0.9 m tall with a band of light, standing `o` out from the side at t. */
function bollard(parts: FacadeParts, s: Side, t: number, o: number): void {
  const r = 0.1;
  const steps = 8;
  const [cx, , cz] = at(s, t, o, 0);
  const ring = (y: number) => Array.from({ length: steps }, (_, k) => {
    const a = (k / steps) * Math.PI * 2;
    return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
  });
  const bands: [number, number, boolean][] = [[0, 0.68, false], [0.68, 0.8, true], [0.8, 0.9, false]];
  for (const [ya, yb, lit] of bands) {
    const lo = ring(ya);
    const hi = ring(yb);
    for (let k = 0; k < steps; k++) {
      const m = (k + 1) % steps;
      const a = ((k + 0.5) / steps) * Math.PI * 2;
      const n: [number, number, number] = [Math.cos(a), 0, Math.sin(a)];
      const p = [...lo[k], ...lo[m], ...hi[m], ...hi[k]];
      if (lit) {
        const [u0, v0, u1, v1] = slotUv('bollardLight');
        parts.signs.quad(p, n, 0xffffff, [u0, v0, u1, v0, u1, v1, u0, v1]);
      } else parts.panels.quad(p, n, 0x3a3e44);
    }
  }
  const top = ring(0.9);
  for (let k = 1; k + 1 < steps; k++) parts.panels.tri([...top[0], ...top[k], ...top[k + 1]], 0, 1, 2, [0, 1, 0], 0x3a3e44);
  parts.rings.push([cx - r, cz - r, cx + r, cz - r, cx + r, cz + r, cx - r, cz + r]);
}

/** Texture coordinates for a panel face, in panels of the joint texture (1.25 m wide, 1 m tall). */
function panelUv(_len: number, y0: number, y1: number, t0 = 0, t1 = _len): number[] {
  const [u0, u1] = [t0 / 1.25, t1 / 1.25];
  return [u0, y0, u1, y0, u1, y1, u0, y1];
}

function shade(hex: number, k: number): number {
  const c = new THREE.Color(hex).multiplyScalar(k);
  return c.getHex();
}

// ---------------------------------------------------------------------------------------------------------
// The sign atlas and the materials

const ATLAS = { w: 2048, h: 1024 };
/** Each slot's place in the atlas, in pixels: x, y (from the top), width, height. */
const SLOTS: Record<Slot, [number, number, number, number]> = {
  gcbCube: [0, 0, 512, 512],
  promoGcb: [512, 0, 384, 512],
  promoTallGcb: [896, 0, 192, 512],
  noticeGcb: [1088, 0, 192, 512],
  atm: [1280, 0, 128, 192],
  cash: [1280, 192, 192, 96],
  screenGcb: [1472, 0, 128, 512],
  screenAccentGcb: [1600, 0, 128, 512],
  downlights: [0, 512, 512, 384],
  signZenith: [512, 512, 1024, 128],
  signLoan: [512, 640, 1024, 128],
  signLibrary: [512, 768, 1024, 128],
  promoZenith: [1728, 0, 192, 512],
  promoTallZenith: [1920, 0, 128, 512],
  screenZenith: [1536, 512, 128, 512],
  screenAccentZenith: [1664, 512, 128, 512],
  noticeZenith: [1792, 512, 192, 512],
  bollardLight: [1280, 288, 64, 64],
};

/** A slot's u0, v0 (bottom), u1, v1 (top), a texel in from its edges. */
function slotUv(slot: Slot): [number, number, number, number] {
  const [x, y, w, h] = SLOTS[slot];
  const e = 1.5;
  return [(x + e) / ATLAS.w, 1 - (y + h - e) / ATLAS.h, (x + w - e) / ATLAS.w, 1 - (y + e) / ATLAS.h];
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const NAVY = '#1f2b4d'; // [photo] GCB's letters

/** Draws every slot of the sign atlas. */
function drawAtlas(ctx: CanvasRenderingContext2D): void {
  const box = (slot: Slot, draw: (w: number, h: number) => void) => {
    const [x, y, w, h] = SLOTS[slot];
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    draw(w, h);
    ctx.restore();
  };
  const fill = (c: string, w: number, h: number) => {
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, w, h);
  };
  const lines = (texts: [string, number, number, string, number][]) => {
    // [text, x, y, colour, size]: left-aligned
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.letterSpacing = '0px';
    for (const [t, x, y, c, size] of texts) {
      ctx.fillStyle = c;
      ctx.font = `${size >= 30 ? 'bold ' : ''}${size}px "Segoe UI", Arial, sans-serif`;
      ctx.fillText(t, x, y);
    }
  };
  const yellow = hex(GCB_YELLOW);

  // GCB's sign box: the yellow eagle over the blue letters on lit white.
  box('gcbCube', (w, h) => {
    fill('#ffffff', w, h);
    eagle(ctx, w * 0.5, h * 0.36, w * 0.5, yellow);
    fitText(ctx, 'GCB', w / 2, h * 0.76, w * 0.78, 190, NAVY, 4);
  });
  box('promoGcb', (w, h) => {
    fill(yellow, w, h);
    lines([["Africa's most", 40, 250, '#ffffff', 34], ['welcoming', 40, 300, '#ffffff', 52], ['bank', 40, 350, '#ffffff', 52]]);
  });
  box('promoTallGcb', (w, h) => {
    fill(yellow, w, h);
    lines([['24-7', 18, 110, '#ffffff', 36], ['banking', 18, 150, '#ffffff', 30], ['cash withdrawal', 18, 200, '#fff6d6', 15], ['cheque deposit', 18, 222, '#fff6d6', 15], ['account balance', 18, 244, '#fff6d6', 15], ['statement', 18, 266, '#fff6d6', 15]]);
  });
  box('noticeGcb', (w, h) => {
    fill(hex(CHARCOAL), w, h);
    ctx.fillStyle = yellow;
    ctx.fillRect(0, 0, w, 6);
    lines([['Welcome', 16, 62, '#ffffff', 34]]);
    eagle(ctx, 40, 120, 44, yellow);
    lines([['"Bring your', 16, 180, '#ffffff', 22], ['ideas to life"', 16, 208, '#ffffff', 22], ['opening times', 16, 262, yellow, 17]]);
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    days.forEach((d, k) => lines([[d, 16, 292 + k * 24, '#dfe3ea', 16], [k < 5 ? '8 - 5' : '9 - 1', 128, 292 + k * 24, '#dfe3ea', 16]]));
  });
  box('atm', (w, h) => {
    fill('#3b4047', w, h);
    ctx.fillStyle = '#c9cdd2';
    ctx.fillRect(10, 10, w - 20, 92);
    const scr = ctx.createLinearGradient(0, 18, 0, 94);
    scr.addColorStop(0, '#f1c232');
    scr.addColorStop(1, '#d99a0b');
    ctx.fillStyle = scr;
    ctx.fillRect(22, 18, w - 44, 72);
    ctx.fillStyle = '#1f2b4d';
    ctx.fillRect(32, 30, w - 64, 8);
    ctx.fillRect(32, 46, w - 84, 6);
    ctx.fillStyle = '#9aa1a8';
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) ctx.fillRect(34 + c * 22, 112 + r * 16, 18, 12);
    ctx.fillStyle = '#111';
    ctx.fillRect(w - 34, 116, 20, 6); // card slot
    ctx.fillRect(28, h - 16, w - 56, 6); // cash slot
  });
  box('cash', (w, h) => {
    fill(hex(CHARCOAL), w, h);
    fitText(ctx, 'cash', w / 2, h / 2 + 2, w * 0.7, 60, '#ffffff', 1);
  });
  for (const [slot, ground, holes] of [['screenGcb', '#e9ebec', '#c7cbce'], ['screenAccentGcb', yellow, '#c99200'], ['screenZenith', '#c9cdd1', '#a2a8ad'], ['screenAccentZenith', hex(ZENITH_RED), '#9e1a1f']] as const) {
    box(slot, (w, h) => {
      fill(ground, w, h);
      ctx.fillStyle = holes;
      for (let y = 4; y < h; y += 8) for (let x = (y / 8) % 2 ? 8 : 4; x < w; x += 8) ctx.fillRect(x, y, 3, 3);
    });
  }
  box('downlights', (w, h) => {
    fill('#eceeef', w, h);
    ctx.strokeStyle = '#d7dadc';
    ctx.lineWidth = 2;
    for (let x = 0; x <= w; x += w / 6) ctx.strokeRect(x, 0, w / 6, h);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
      const [x, y] = [((c + 0.5) / 5) * w, ((r + 0.5) / 3) * h];
      const g = ctx.createRadialGradient(x, y, 0, x, y, 16);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, '#fffbea');
      g.addColorStop(1, '#c9ccce');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  box('signZenith', (w, h) => {
    fill('#f4f4f2', w, h);
    ctx.fillStyle = hex(ZENITH_RED);
    ctx.beginPath(); // a red mark, then the name
    ctx.moveTo(40, 24); ctx.lineTo(120, 24); ctx.lineTo(70, 104); ctx.lineTo(40, 104);
    ctx.fill();
    fitText(ctx, 'Zenith Bank', w / 2 + 60, h / 2 + 4, w - 220, 92, hex(ZENITH_RED), 2);
  });
  box('signLoan', (w, h) => {
    fill('#f4f5f3', w, h);
    fitText(ctx, 'STUDENT LOAN OFFICE', w / 2, h / 2 + 4, w - 60, 76, '#2f5d8c', 4);
  });
  box('signLibrary', (w, h) => {
    fill('#3d434a', w, h);
    fitText(ctx, 'E-LIBRARY', w / 2, h / 2 + 4, w - 200, 86, '#ffffff', 10);
  });
  box('promoZenith', (w, h) => {
    fill(hex(ZENITH_RED), w, h);
    lines([['In your best', 20, 220, '#ffffff', 26], ['interest', 20, 262, '#ffffff', 38]]);
  });
  box('promoTallZenith', (w, h) => {
    fill(hex(ZENITH_RED), w, h);
    lines([['24/7', 14, 120, '#ffffff', 34], ['ATM', 14, 160, '#ffffff', 30]]);
  });
  box('noticeZenith', (w, h) => {
    fill('#4a4f56', w, h);
    lines([['Welcome', 16, 62, '#ffffff', 34], ['Banking hours', 16, 120, '#f0c4c6', 18], ['Mon - Fri  8 - 5', 16, 150, '#e6e8ea', 18]]);
  });
  box('bollardLight', (w, h) => fill('#fffdf2', w, h));
}

/** A stylised eagle in flight, wings raised: centre (cx, cy), `size` across. */
function eagle(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string): void {
  const k = size / 200;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  ctx.fillStyle = color;
  ctx.beginPath();
  // the far wing, swept up and back
  ctx.moveTo(-10, 10);
  ctx.bezierCurveTo(-40, -40, -60, -80, -100, -95);
  ctx.lineTo(-80, -70); ctx.lineTo(-98, -66); ctx.lineTo(-72, -48); ctx.lineTo(-90, -40); ctx.lineTo(-58, -26); ctx.lineTo(-70, -14);
  ctx.bezierCurveTo(-45, -10, -30, 0, -20, 20);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  // the body and the near wing, the head looking forward
  ctx.moveTo(-30, 30);
  ctx.bezierCurveTo(10, 20, 40, -20, 60, -80);
  ctx.lineTo(62, -52); ctx.lineTo(78, -70); ctx.lineTo(72, -38); ctx.lineTo(90, -50); ctx.lineTo(78, -18); ctx.lineTo(96, -22);
  ctx.bezierCurveTo(80, 10, 50, 30, 30, 40);
  ctx.bezierCurveTo(40, 45, 60, 42, 75, 36); // head
  ctx.lineTo(88, 40); ctx.lineTo(76, 48);
  ctx.bezierCurveTo(50, 60, 10, 70, -40, 80); // tail
  ctx.lineTo(-25, 60); ctx.lineTo(-50, 62);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** A subtle joint line round each aluminium panel, tiled. */
function jointTexture(): THREE.Texture | null {
  const tex = canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#d4d6d8';
    ctx.fillRect(0, 0, 128, 2);
    ctx.fillRect(0, 0, 2, 128);
  });
  if (tex) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Mirror glass in aluminium frames: one pane per tile, frame lines at its edges. */
function curtainTexture(): THREE.Texture | null {
  const tex = canvasTexture(128, 128, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#4f6b78');
    g.addColorStop(1, '#3a5461');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#9ea6ad';
    ctx.fillRect(0, 0, 128, 4);
    ctx.fillRect(0, 0, 4, 128);
  });
  if (tex) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

let materials: { panels: THREE.MeshStandardMaterial; signs: THREE.MeshStandardMaterial; clear: THREE.MeshStandardMaterial; mirror: THREE.MeshStandardMaterial } | undefined;

/**
 * The materials, all lit as physical surfaces and reflecting the sky photo: panels a little glossy, mirror glass
 * very, signs lit from inside. The shopfront glass is clear face-on and turns to a mirror at a glancing angle (as
 * real glass does) and in the distance, where the insides behind it are no longer drawn.
 */
export function facadeMaterials(): NonNullable<typeof materials> {
  if (materials) return materials;
  const atlas = canvasTexture(ATLAS.w, ATLAS.h, drawAtlas);
  const panels = registerStage1Material(new THREE.MeshStandardMaterial({ vertexColors: true, map: jointTexture(), roughness: 0.34, metalness: 0.15, envMapIntensity: 0.55 }));
  const signs = registerStage1Material(new THREE.MeshStandardMaterial({ map: atlas, emissiveMap: atlas, emissive: atlas ? 0xffffff : 0x000000, emissiveIntensity: 0.32, roughness: 0.45, metalness: 0, envMapIntensity: 0.3, color: atlas ? 0xffffff : 0xdddddd }));
  const mirror = registerStage1Material(new THREE.MeshStandardMaterial({ map: curtainTexture(), color: 0xffffff, roughness: 0.06, metalness: 0.65, envMapIntensity: 1.5 }));
  const clear = registerStage1Material(new THREE.MeshStandardMaterial({ color: 0x9fbfc4, roughness: 0.03, metalness: 0, envMapIntensity: 1.8, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  clear.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        float facing = abs(dot(normalize(vViewPosition), normal));
        float glance = pow(1.0 - facing, 3.0);
        float far = smoothstep(42.0, 56.0, length(vViewPosition));
        diffuseColor.a = mix(diffuseColor.a, 0.93, max(glance, far));
      }
      #include <opaque_fragment>`,
    );
  };
  clear.customProgramCacheKey = () => 'holife-shopfront-glass';
  materials = { panels, signs, clear, mirror };
  return materials;
}
