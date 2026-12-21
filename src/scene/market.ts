// Vendors outside the gate and along Poly Road: container kiosks, table-top sellers under big umbrellas, cooked
// food with a coal pot, a khebab grill, a chop bar and a drinking spot. The things on and round the stalls are real
// models (realProps.ts): wooden stools, heaps of onions, sweet potatoes, citrus and avocados, enamel pots, gas
// cylinders, yellow water gallons, plastic chairs and drinks crates. [guess] all of it (see STREET in layout.ts):
// what a Ghanaian university gate and a busy road usually have, not yet checked against Poly Road itself.
// Generic names only; no real businesses or brands.
//
// planMarket() finds the places (testable on its own); buildMarket() bakes them into the street's meshes (street.ts).
import * as THREE from 'three';
import type { Rect } from '../collision.ts';
import { distanceToRing, pointInRing } from '../walls.ts';
import { roadCentreX } from './approach.ts';
import { roadDistance, type RoadLine } from './grounds.ts';
import { boxes, LAYER, roundFootprint, seeded, type BoxSpec, type FlatSpec, type Placement, type Seat } from './kit.ts';
import { APPROACH, BOUNDS, STREET } from './layout.ts';
import { DRUM, signboards, StaticBatch, UNIT_FLAT, umbrellaGeometry, type Signboard, type SmokeSpot } from './props.ts';
import { stage1ContainerMaterial } from './nature.ts';
import { PROP_MODELS, type PropName, type RealProps } from './realProps.ts';

export type StallKind = 'kiosk' | 'umbrella' | 'produce' | 'food' | 'grill' | 'chop bar' | 'drinking spot';

/** One vendor's patch: its ground rectangle, which stretch of road it is on, and which side faces the road. */
export interface Stall extends Rect {
  kind: StallKind;
  stretch: string;
  /** -1: on the -x side of its road, facing +x; +1: on the +x side, facing -x. */
  side: -1 | 1;
  /** The name on its board, where the real place has one (Mirage's, town.ts); otherwise one is made up. */
  name?: string;
}

/** Length along the road and depth back from it. [guess] */
const SIZE: Record<StallKind, { len: number; depth: number }> = {
  kiosk: { len: 2.6, depth: 2.3 },
  umbrella: { len: 2.6, depth: 2.4 },
  // Shop counters are built in shops.ts; this entry only keeps the StallKind exhaustive.
  produce: { len: 2.6, depth: 2.4 },
  food: { len: 2.9, depth: 2.4 },
  grill: { len: 2.0, depth: 2.0 },
  'chop bar': { len: 7.2, depth: 4.6 },
  'drinking spot': { len: 6.8, depth: 5.0 },
};

/** The order vendors come in along each stretch (repeating). A kind that doesn't fit is tried further on. */
const ORDER: Record<string, StallKind[]> = {
  gate: ['kiosk', 'umbrella', 'food', 'grill', 'chop bar', 'umbrella', 'kiosk', 'umbrella', 'drinking spot', 'kiosk', 'food', 'umbrella'],
  'poly east': ['kiosk', 'umbrella', 'food', 'kiosk', 'grill', 'umbrella', 'drinking spot', 'kiosk', 'umbrella', 'chop bar', 'food', 'kiosk', 'umbrella'],
  'poly west': ['umbrella', 'kiosk', 'food', 'umbrella', 'kiosk', 'grill'],
};

/**
 * Walks each stretch in STREET.market and sets vendors down one after another, wherever one fits: off every
 * road and walkway, clear of houses (`houses`, outlines) and of anything solid already built (`solids`).
 */
export function planMarket(houses: readonly (readonly number[])[], roads: readonly RoadLine[], solids: readonly Rect[]): Stall[] {
  const rand = seeded(606);
  const out: Stall[] = [];
  const edgeOff = APPROACH.roadWidth / 2 + APPROACH.shoulder;
  for (const s of STREET.market) {
    const order = ORDER[s.name];
    const front = (z0: number, z1: number) => {
      if (s.frontX !== undefined) return s.frontX;
      const [a, b] = [roadCentreX(z0) + s.side * edgeOff, roadCentreX(z1) + s.side * edgeOff];
      return s.side > 0 ? Math.max(a, b) : Math.min(a, b); // the whole front stays behind the walkway
    };
    // Only the roads and houses anywhere near this stretch are worth checking.
    const xs = [front(s.fromZ, s.fromZ), front(s.toZ, s.toZ)];
    const reach = { minX: Math.min(...xs) - 12, maxX: Math.max(...xs) + 12, minZ: s.fromZ - 10, maxZ: s.toZ + 10 };
    const nearRoads = roads.filter((rd) => roadNear(rd, reach, 2));
    const nearHouses = houses.filter((h) => ringNear(h, reach, 2));
    let z = s.fromZ;
    let k = 0;
    while (z < s.toZ) {
      let placedOne = false;
      for (let tryK = k; tryK < k + 3 && !placedOne; tryK++) {
        const kind = order[tryK % order.length];
        const { len, depth } = SIZE[kind];
        if (z + len > s.toZ) continue;
        const f = front(z, z + len);
        // The permanent shop frontage starts here; small umbrella/food tables further on would compete with it.
        // Gate and early-Poly vendors, kiosks, grills and the larger food places are unaffected.
        const shopFrontage = (s.name === 'poly east' || s.name === 'poly west') && z >= APPROACH.shopStrip.fromZ;
        if (shopFrontage && (kind === 'umbrella' || kind === 'food')) continue;
        const r: Stall = { kind, stretch: s.name, side: s.side, minZ: z, maxZ: z + len, minX: s.side > 0 ? f : f - depth, maxX: s.side > 0 ? f + depth : f };
        if (!isClear(r, nearHouses, nearRoads, [...solids, ...out])) continue;
        out.push(r);
        z += len + 0.8 + rand() * 1.6;
        k = tryK + 1;
        placedOne = true;
      }
      if (!placedOne) z += 1;
    }
  }
  return out;
}

/** True if `r`, grown by 0.6 m, is off every road and in the walkable world, and clear of houses and solids. */
function isClear(r: Rect, houses: readonly (readonly number[])[], roads: readonly RoadLine[], solids: readonly Rect[]): boolean {
  const g = 0.6;
  const big = { minX: r.minX - g, maxX: r.maxX + g, minZ: r.minZ - g, maxZ: r.maxZ + g };
  const b = BOUNDS;
  if (r.minX < b.minX || r.maxX > b.maxX || r.minZ < b.minZ || r.maxZ > b.maxZ) return false;
  if (solids.some((o) => o.minX < big.maxX && o.maxX > big.minX && o.minZ < big.maxZ && o.maxZ > big.minZ)) return false;
  const pts = rectPoints(big, 0.5);
  if (pts.some(([x, z]) => roadDistance(roads, x, z) < 0.5)) return false;
  for (const h of houses) {
    if (!ringNear(h, big, 1)) continue;
    if (pts.some(([x, z]) => pointInRing(x, z, h) || distanceToRing(x, z, h) < 0.3)) return false;
    for (let i = 0; i < h.length; i += 2) if (h[i] > big.minX && h[i] < big.maxX && h[i + 1] > big.minZ && h[i + 1] < big.maxZ) return false;
  }
  return true;
}

/** Points round the edge of a rectangle every `step` metres, and its middle. */
function rectPoints(r: Rect, step: number): [number, number][] {
  const out: [number, number][] = [[(r.minX + r.maxX) / 2, (r.minZ + r.maxZ) / 2]];
  for (let x = r.minX; x <= r.maxX + 1e-9; x += step) out.push([x, r.minZ], [x, r.maxZ]);
  for (let z = r.minZ; z <= r.maxZ + 1e-9; z += step) out.push([r.minX, z], [r.maxX, z]);
  return out;
}

/** Does any segment of the road (with its width) come within `by` of the rectangle? */
export function roadNear(rd: RoadLine, r: Rect, by: number): boolean {
  const g = rd.width / 2 + by;
  for (let k = 1; k < rd.line.length; k++) {
    const [[ax, az], [bx, bz]] = [rd.line[k - 1], rd.line[k]];
    if (Math.min(ax, bx) - g < r.maxX && Math.max(ax, bx) + g > r.minX && Math.min(az, bz) - g < r.maxZ && Math.max(az, bz) + g > r.minZ) return true;
  }
  return false;
}

/** Does the ring's bounding box come within `by` of the rectangle? */
export function ringNear(ring: readonly number[], r: Rect, by: number): boolean {
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < ring.length; i += 2) [x0, x1, z0, z1] = [Math.min(x0, ring[i]), Math.max(x1, ring[i]), Math.min(z0, ring[i + 1]), Math.max(z1, ring[i + 1])];
  return x0 < r.maxX + by && x1 > r.minX - by && z0 < r.maxZ + by && z1 > r.minZ - by;
}

// [guess] colours and names.
const KIOSK_COLOURS = [0xf2c230, 0x2563a6, 0xc0392b, 0x2e8b57, 0xe8e8e2, 0xe67e22, 0x7d3c98];
const UMBRELLA_COLOURS = [0xc0392b, 0xf1c40f, 0x1f6fb2, 0x27ae60, 0xe67e22, 0x8e44ad];
const TABLE_COLOURS = [0xffffff, 0xc9b79c, 0xe8d8bf, 0xa98f72, 0xd6c4a6]; // how weathered the wood is: multiplies the table's photo
const CHAIR_COLOURS = [0xffffff, 0xffffff, 0xffffff, 0xd2453a, 0x2f79c6, 0x3c9a63]; // the photo is white plastic
/** What table-top sellers heap up, as real models. */
type Produce = 'onion' | 'sweetPotato' | 'citrus' | 'avocado' | 'tomato' | 'pepper' | 'gardenEgg';
/** Tomatoes, onions and pepper most, as on any Ghanaian seller's table. */
const PRODUCE_KINDS: Produce[] = ['tomato', 'tomato', 'tomato', 'onion', 'onion', 'pepper', 'pepper', 'gardenEgg', 'sweetPotato', 'citrus', 'avocado'];
const ALUMINIUM = 0xc3c6ca;
const KIOSK_NAMES = ['MOBILE MONEY', 'AIRTIME & DATA', 'PHONE ACCESSORIES', 'PROVISIONS', 'PRINTING & LAMINATION', 'COLD WATER & MINERALS', 'SHOE REPAIRS', 'PHOTOCOPY'];
const FOOD_NAMES = ['WAAKYE', 'KENKEY & FISH', 'FRIED YAM', 'BANKU & TILAPIA', 'RED RED', 'KOKO & KOOSE', 'JOLLOF RICE', 'TEA & BREAD'];
const CHOP_NAMES = ['GOD IS GOOD CHOP BAR', "MAAME'S KITCHEN", 'HOME TOUCH CHOP BAR'];
const SPOT_NAMES = ['BLESSED SPOT', 'COOL CORNER SPOT', 'UNITY SPOT'];

/** Everything the stalls are made of, gathered by kind before it is baked into the street's meshes. */
interface Parts {
  solid: BoxSpec[];
  detail: BoxSpec[];
  glow: BoxSpec[];
  hidden: BoxSpec[];
  floors: FlatSpec[];
  /** Kiosk bodies: painted container steel (nature.ts containerMaterial). */
  containers: BoxSpec[];
  umbrellas: Placement[];
  drums: Placement[];
  roofs: { points: number[]; color: number }[];
  signs: Signboard[];
  seats: Seat[];
  smoke: SmokeSpot[];
}

/**
 * Where street.ts gathers the static parts of the whole street, to draw them in two draw calls: `opaque`,
 * `twoSided` (umbrellas and sheet roofs, seen from below too), and `blocks`, invisible boxes for collision.
 */
export interface StreetBatches {
  opaque: StaticBatch;
  twoSided: StaticBatch;
  blocks: BoxSpec[];
  seats: Seat[];
  /** Real models (Poly Haven), baked in when they have loaded. */
  props: RealProps;
}

/** Adds every stall to the street's batches and returns where their fires smoke. Fires and signs are drawn here. */
export function buildMarket(scene: THREE.Scene, stalls: readonly Stall[], b: StreetBatches): SmokeSpot[] {
  const p: Parts = { solid: [], detail: [], glow: [], hidden: [], floors: [], containers: [], umbrellas: [], drums: [], roofs: [], signs: [], seats: [], smoke: [] };
  const rand = seeded(717);
  for (const st of stalls) buildStall(st, p, rand, b.props);
  for (const s of p.solid) b.opaque.box(s);
  for (const s of p.detail) b.opaque.box(s);
  b.blocks.push(...p.solid, ...p.hidden);
  for (const f of p.floors) b.opaque.placed(UNIT_FLAT, { x: f.x, z: f.z, y: LAYER.paving, scale: [f.w, 1, f.d] }, 0x9a8f80);
  const umbrella = umbrellaGeometry();
  for (const u of p.umbrellas) b.twoSided.placed(umbrella, u);
  for (const d of p.drums) b.opaque.placed(DRUM, d, ALUMINIUM);
  for (const r of p.roofs) b.twoSided.triangles(r.points, r.color);
  b.seats.push(...p.seats);
  if (p.containers.length) {
    const kiosks = new StaticBatch();
    for (const k of p.containers) kiosks.box(k);
    scene.add(kiosks.mesh('kiosks', stage1ContainerMaterial(0xffffff, 1, true)));
  }
  if (p.glow.length) scene.add(boxes('stall fires', p.glow, 0xffffff, { material: new THREE.MeshBasicMaterial({ color: 0xffffff }) }));
  const signs = signboards('stall signs', p.signs);
  if (signs) scene.add(signs);
  return p.smoke;
}

function buildStall(st: Stall, p: Parts, rand: () => number, real: RealProps): void {
  const s = st.side;
  const front = s > 0 ? st.minX : st.maxX;
  const [z0, z1] = [st.minZ, st.maxZ];
  const zc = (z0 + z1) / 2;
  const X = (v: number) => front + s * v; // v: metres back from the front
  const box = (v0: number, v1: number, za: number, zb: number, h: number, y = 0, color?: number): BoxSpec => ({
    x: X((v0 + v1) / 2), z: (za + zb) / 2, w: Math.abs(v1 - v0), d: zb - za, h, y, color,
  });
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];
  const toRoad = (s * Math.PI) / 2; // yaw of someone facing the road
  const fromRoad = -toRoad;
  const sign = (v: number, y: number, z: number, w: number, h: number, text: string) => p.signs.push({ x: X(v), y, z, w, h, fx: -s, fz: 0, text });
  const stool = (v: number, z: number) => {
    p.hidden.push(box(v - 0.19, v + 0.19, z - 0.19, z + 0.19, 0.44));
    real.add('stool', { x: X(v), z, rotY: rand() * Math.PI * 2 });
    p.seats.push({ x: X(v), z, y: PROP_MODELS.stool.size[1], yaw: toRoad });
  };
  // A heap of one kind of produce: in an aluminium basin, or a woven basket. Sellers heap them in fives and sevens.
  const pile = (v: number, z: number, y: number, kind: Produce) => {
    const inBasket = rand() < 0.35;
    if (inBasket) real.add('basket', { x: X(v), z, y, rotY: rand() * Math.PI });
    else p.drums.push({ x: X(v), z, y, scale: [0.2, 0.05, 0.2], color: ALUMINIUM });
    const base = y + (inBasket ? 0.03 : 0.05);
    const r = PROP_MODELS[kind].size[0] * 0.55;
    const tint = kind === 'pepper' && rand() < 0.5 ? 0xff6a55 : 0xffffff; // red scotch bonnets as well as yellow
    const ring: [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1.4], [0, 1.4]];
    for (const [a, b] of ring) real.add(kind, { x: X(v) + a * r, z: z + b * r, y: base, rotY: rand() * 6, tilt: (rand() - 0.5) * 0.8, tint });
    real.add(kind, { x: X(v), z, y: base + PROP_MODELS[kind].size[1] * 0.7, rotY: rand() * 6, tilt: (rand() - 0.5) * 0.8, tint });
  };
  // The coal pot (Blender-made): its coals glowing round the edge of the pot sitting on it.
  const coalPot = (v: number, z: number) => {
    real.add('coalPot', { x: X(v), z, rotY: rand() * Math.PI * 2 });
    p.glow.push(box(v - 0.12, v + 0.12, z - 0.12, z + 0.12, 0.012, 0.262, 0xff6a1f));
    real.add('pot', { x: X(v), z, y: PROP_MODELS.coalPot.size[1] - 0.01, rotY: rand() * Math.PI * 2 });
    p.hidden.push(box(v - 0.25, v + 0.25, z - 0.25, z + 0.25, 0.6));
    p.smoke.push({ x: X(v), y: 0.6, z });
  };

  // Furniture: a real model filling the box v0..v1 by za..zb, its user facing the road (`yaw`), and the solid box itself.
  const piece = (name: PropName, v0: number, v1: number, za: number, zb: number, h: number, yaw = toRoad, tint?: number) => {
    const b = box(v0, v1, za, zb, h);
    p.hidden.push(b);
    real.fill(name, { x: b.x, z: b.z, rotY: yaw, w: b.d, h, d: b.w, tint });
  };

  switch (st.kind) {
    case 'kiosk': {
      const body = box(0.3, 2.3, z0 + 0.1, z1 - 0.1, 2.45, 0, pick(KIOSK_COLOURS));
      p.containers.push(body);
      p.hidden.push(body);
      // Stage 1: a kiosk is folded steel, not a smooth painted cube. Panel seams, corner posts, a hatch with a
      // surround, a counter with a lip and a roof edge with brackets. All into the street's existing opaque batch.
      for (let j = 1; j < 5; j++) {
        const zj = z0 + 0.1 + (j * (z1 - z0 - 0.2)) / 5;
        p.detail.push(box(0.28, 0.315, zj - 0.018, zj + 0.018, 2.36, 0.06, 0x7e7a72));
      }
      for (const zz of [z0 + 0.09, z1 - 0.09]) p.detail.push(box(0.26, 0.34, zz - 0.03, zz + 0.03, 2.45, 0, 0x6d6961));
      p.detail.push(box(0.12, 2.42, z0, z1, 0.08, 2.45, 0x8f9296)); // roof sheet, overhanging the front
      p.detail.push(box(0.06, 2.42, z0 + 0.06, z1 - 0.06, 0.05, 2.53, 0x7b7d7d)); // folded edge of the overhang
      for (const zz of [z0 + 0.32, z1 - 0.32]) p.detail.push(box(0.32, 0.95, zz - 0.03, zz + 0.03, 0.06, 2.4, 0x5d5a54));
      p.detail.push(box(0.2, 0.26, zc - 0.93, zc + 0.93, 1.17, 0.94, 0x55504a)); // hatch surround
      p.detail.push(box(0.26, 0.31, zc - 0.8, zc + 0.8, 1.05, 0.95, 0x2a2420)); // the open hatch
      p.detail.push(box(-0.05, 0.31, zc - 0.95, zc + 0.95, 0.06, 0.95, 0xd8d2c4)); // counter with a projecting lip
      // Provisions on the counter, washing liquid at its other end, and the carton they came in by the door.
      for (let i = 0; i < 3 * 2; i++) rand(); // the three plain boxes that stood here drew six: later stalls stay as they were
      real.add('provisions', { x: X(0.13), z: zc + 0.66, y: 1.01, rotY: fromRoad });
      for (const dz of [-0.9, -0.83]) real.add('cleaner', { x: X(0.12), z: zc + dz, y: 1.01, rotY: fromRoad, scale: 0.85 });
      for (const [k, dz] of [-0.42, -0.14, 0.14].entries()) real.add('bread', { x: X(0.1), z: zc + dz, y: 1.01, rotY: fromRoad + k * 0.4, scale: 1.9 });
      real.add('carton', { x: X(0.06), z: z1 - 0.3, rotY: fromRoad + 0.15, scale: 0.9 });
      p.hidden.push(box(-0.14, 0.26, z1 - 0.55, z1 - 0.05, 0.31));
      sign(0.27, 2.17, zc, st.maxZ - st.minZ - 0.5, 0.38, pick(KIOSK_NAMES));
      break;
    }
    case 'umbrella':
    case 'food': {
      piece('table', 0.2, 0.9, zc - 0.65, zc + 0.65, 0.78, toRoad, pick(TABLE_COLOURS));
      if (st.kind === 'umbrella') {
        for (const dz of [-0.42, 0, 0.42]) pile(0.55, zc + dz, 0.78, pick(PRODUCE_KINDS));
        // A sack of maize or gari beside the table.
        p.hidden.push(box(0.05, 0.9, zc + 0.73, zc + 1.27, 0.28));
        real.add('sack', { x: X(0.47), z: zc + 1.0, rotY: Math.PI / 2 });
        if (rand() < 0.5) {
          // Yam, laid on the ground in front of the table, three and two on top.
          p.hidden.push(box(0.02, 0.52, zc - 1.22, zc - 0.72, 0.26));
          for (let k = 0; k < 5; k++) {
            const top = k >= 3;
            real.add('yam', { x: X(top ? 0.21 + (k - 3) * 0.12 : 0.15 + k * 0.12), z: zc - 0.97, y: top ? 0.1 : 0, rotY: Math.PI / 2 + (rand() - 0.5) * 0.2 });
          }
        }
      } else {
        // Big enamel pots of waakye, rice and stew, lids on; a yellow gallon of water for washing by the table.
        for (const dz of [-0.32, 0.32]) real.add('pot', { x: X(0.55), z: zc + dz, y: 0.78, scale: 1.75, rotY: rand() * Math.PI * 2 });
        real.add('gallon', { x: X(0.35), z: zc + 0.95, rotY: rand() * Math.PI * 2 });
        p.hidden.push(box(0.17, 0.53, zc + 0.77, zc + 1.13, 0.32));
        coalPot(0.6, zc - 1.05);
        sign(0.97, 1.6, zc + 0.5, 0.9, 0.3, pick(FOOD_NAMES));
      }
      stool(1.42, zc);
      p.detail.push(box(0.98, 1.03, zc + 0.47, zc + 0.52, 2.25, 0, 0xdedede)); // umbrella pole
      p.umbrellas.push({ x: X(1.0), z: zc + 0.5, y: 2.2, scale: [1.45, 1.0, 1.45], rotY: rand() * Math.PI, color: pick(UMBRELLA_COLOURS) });
      break;
    }
    case 'grill': {
      // Two oil drums cut into stoves, side by side, the skewers laid across the coals.
      piece('drumStove', 0.3, 0.85, zc - 0.55, zc + 0.55, 0.85);
      for (const dz of [-0.275, 0.275]) p.glow.push(box(0.39, 0.76, zc + dz - 0.185, zc + dz + 0.185, 0.02, 0.83, 0xff5a1f));
      for (let i = 0; i < 6; i++) p.detail.push(box(0.38, 0.77, zc - 0.42 + i * 0.16, zc - 0.39 + i * 0.16, 0.03, 0.89, 0x6b3a1f)); // skewers
      sign(0.29, 0.55, zc, 0.9, 0.24, 'KHEBAB');
      stool(1.4, zc);
      p.smoke.push({ x: X(0.57), y: 1.0, z: zc });
      break;
    }
    case 'chop bar': {
      p.floors.push({ x: X(2.3), z: zc, w: 4.6, d: z1 - z0 });
      for (const v of [0.15, 4.45]) for (const z of [z0 + 0.15, z1 - 0.15]) p.solid.push(box(v - 0.06, v + 0.06, z - 0.06, z + 0.06, v < 1 ? 2.75 : 2.35, 0, 0x6b4f35));
      addRoof(p, X, -0.3, 4.75, z0 - 0.15, z1 + 0.15, 2.8, 2.38, rand() < 0.5 ? 0x8a6a4c : 0x9aa0a6);
      piece('counter', 3.75, 4.35, z0 + 0.7, z1 - 0.7, 0.95); // serving counter
      for (const z of [z0 + 1.6, zc, z1 - 1.6]) real.add('pot', { x: X(4.05), z, y: 0.95, scale: 2.1, rotY: rand() * Math.PI * 2 });
      // The gas cylinder they cook on, behind the counter's end, and water in yellow gallons.
      real.add('gas', { x: X(4.1), z: z1 - 0.45 });
      p.hidden.push(box(3.85, 4.35, z1 - 0.7, z1 - 0.2, 0.65));
      real.add('gallon', { x: X(4.47), z: z0 + 1.0, rotY: toRoad });
      real.add('gallon', { x: X(4.47), z: z0 + 1.35, rotY: toRoad + 0.3 });
      p.hidden.push(box(4.3, 4.6, z0 + 0.8, z0 + 1.55, 0.32));
      piece('table', 1.55, 2.15, z0 + 1.0, z1 - 1.0, 0.75, toRoad, 0xe8d8bf); // long table
      piece('bench', 1.0, 1.35, z0 + 1.0, z1 - 1.0, 0.45, fromRoad);
      piece('bench', 2.35, 2.7, z0 + 1.0, z1 - 1.0, 0.45);
      for (let z = z0 + 1.4; z <= z1 - 1.4 + 1e-9; z += 0.62) {
        p.seats.push({ x: X(1.18), z, y: 0.45, yaw: fromRoad }, { x: X(2.52), z, y: 0.45, yaw: toRoad });
      }
      coalPot(4.05, z0 + 0.35);
      p.detail.push(box(-0.36, -0.31, zc - 1.85, zc + 1.85, 0.6, 2.75, 0x2b2724)); // board behind the sign
      sign(-0.37, 3.05, zc, 3.6, 0.52, pick(CHOP_NAMES));
      break;
    }
    case 'drinking spot': {
      p.floors.push({ x: X(2.5), z: zc, w: 5.0, d: z1 - z0 });
      for (const v of [0.25, 4.75]) for (const z of [z0 + 0.25, z1 - 0.25]) p.solid.push(box(v - 0.04, v + 0.04, z - 0.04, z + 0.04, 2.45, 0, 0xd0d0d0));
      const canopy = pick([0x2b6cb0, 0xc0392b, 0x2e8b57]);
      p.detail.push(box(0.15, 4.85, z0 + 0.15, z1 - 0.15, 0.06, 2.45, canopy));
      p.detail.push(box(0.12, 0.17, z0 + 0.15, z1 - 0.15, 0.28, 2.2, 0xf4f4f0), box(4.83, 4.88, z0 + 0.15, z1 - 0.15, 0.28, 2.2, 0xf4f4f0));
      for (const tz of [z0 + 1.75, z1 - 1.75]) {
        const [tx, tc] = [X(2.4), pick(CHAIR_COLOURS)];
        p.drums.push({ x: tx, z: tz, y: 0.0, scale: [0.06, 0.7, 0.06], color: tc }, { x: tx, z: tz, y: 0.7, scale: [0.45, 0.04, 0.45], color: tc });
        p.hidden.push(...roundFootprint(tx, tz, 0.45));
        const a0 = Math.PI / 4 + rand() * 0.3;
        for (let i = 0; i < 4; i++) {
          const a = Math.atan2(Math.sin(a0 + (i * Math.PI) / 2), Math.cos(a0 + (i * Math.PI) / 2)); // -PI..PI
          const [cx, cz] = [tx + Math.sin(a) * 0.82, tz + Math.cos(a) * 0.82];
          real.add('chair', { x: cx, z: cz, rotY: a, tint: pick(CHAIR_COLOURS) });
          p.hidden.push(...roundFootprint(cx, cz, 0.18)); // a turned chair's own box would be loose; any wider and the stand-up spot 0.7 m behind is blocked at some angles
          p.seats.push({ x: cx, z: cz, y: 0.45, yaw: a });
        }
      }
      // Chest freezer against the back, out of the way of anyone getting up from the chairs.
      piece('freezer', 4.15, 4.8, zc - 0.5, zc + 0.5, 0.9);
      // Crates of minerals and beer, stacked three high, two deep.
      p.hidden.push(box(4.2, 4.75, z0 + 0.45, z0 + 1.0, 0.8));
      for (const dz of [0, 0.3]) for (let k = 0; k < 3; k++) {
        real.add('crate', { x: X(4.48), z: z0 + 0.58 + dz, y: k * PROP_MODELS.crate.size[1], rotY: Math.PI / 2 + (rand() - 0.5) * 0.08 });
      }
      piece('speaker', 4.3, 4.7, z1 - 1.0, z1 - 0.6, 1.0);
      p.detail.push(box(0.06, 0.11, zc - 1.7, zc + 1.7, 0.55, 2.5, 0x2b2724));
      const madeUp = pick(SPOT_NAMES); // always drawn, so naming one spot leaves every later stall as it was
      sign(0.05, 2.77, zc, 3.3, 0.5, st.name ?? madeUp);
      break;
    }
  }
}

/** A sloping sheet roof from v0 (front, height y0) to v1 (back, y1), z0..z1 along the road, as two triangles. */
function addRoof(p: Parts, X: (v: number) => number, v0: number, v1: number, z0: number, z1: number, y0: number, y1: number, color: number): void {
  const [a, b, c, d] = [[X(v0), y0, z0], [X(v1), y1, z0], [X(v1), y1, z1], [X(v0), y0, z1]];
  p.roofs.push({ points: [a, b, c, a, c, d].flat(), color });
}
