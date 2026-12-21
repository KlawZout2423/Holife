// Shopfronts on Poly Road, nearer Nogora Junction: [satellite] the strip between Poly Road and Wudake Avenue is
// packed with small buildings; [guess] every shop. They stand on the -x side (the right as you walk out of the
// gate), fronts facing the road from behind its earth walkway, and step with the road's slight bend.
//
// They are built as such a row is in Ho [guess]: rendered walls painted some years ago (wallKit.ts: a little streaked by
// rain and dusty at the foot, some tiled), piers between the shops, a roll-up steel shutter in its box and
// guide rails, a lean-to of roofing sheets on thin steel posts or a cast slab over the door, the name board, barred
// windows with a sill and a hood, a parapet with a coping, a downpipe, an air conditioner upstairs, a water tank on
// the roof, and what the shop puts out on its apron. The walls the player bumps into are plain boxes; the front the eye
// sees is a second wall 12 cm thick in front of them, with real holes in it for the windows and doors (realOpenings.ts).
// Everything drawn is one mesh, the glass another, the signs a third; the shutters and the goods are models.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { roadCentreX } from './approach.ts';
import { blockers, boxes, canvasTexture, fitText, flatRing, lambert, seeded, single, type BoxSpec } from './kit.ts';
import { APPROACH } from './layout.ts';
import type { Stall, StallKind } from './market.ts';
import { pavementMaterial } from './nature.ts';
import { QuadBatch } from './quadBatch.ts';
import { BARS, buildDoor, buildWindow, glazingMaterial, TIMBER as PAINTED_TIMBER, WallFrame, type BuiltWindow, type Hole } from './realOpenings.ts';
import { PROP_MODELS, RealProps } from './realProps.ts';
import { setWallLooks, wallMaterial, type WallKind, type WallLook } from './wallKit.ts';

/** One shop's front, in the order they stand from the gate end. [guess] all of it. */
interface ShopLook {
  name: string;
  /** The smaller line under the name. */
  line: string;
  sign: [background: string, letters: string];
  wall: number;
  kind: WallKind;
  /** Which colour the lower metre is painted: an index into wallKit.ts DADO, 0 for none. */
  dado: number;
  /** Glazed tiles round the shutter, in this colour, as phone shops and chemists face theirs. */
  tiles?: number;
  shutter: number;
  /** Over the door: roofing sheets on steel posts, in this colour, or a cast concrete slab. */
  canopy: { sheets: number } | 'slab';
  window: BuiltWindow;
  /** A steel door beside the shutter, to the rooms upstairs, in this colour. */
  door?: number;
  aircon?: boolean;
  tank?: boolean;
  /** What stands out on the apron, left and right of the door. */
  outside?: readonly [Goods | null, Goods | null];
}
type Goods = 'freezer' | 'gas' | 'bench' | 'fruit' | 'stove' | 'spares' | 'gallons' | 'cartons';
const SHOPS: readonly ShopLook[] = [
  { name: 'MTN MOBILE MONEY & AIRTIME', line: 'Send · Receive · Pay bills', sign: ['#ffcc00', '#0a192f'], wall: 0xefe2c8, kind: 'paint', dado: 0, tiles: 0xe9e4d8, shutter: 0x9ba8b7, canopy: { sheets: 0xb9bcbd }, window: 'sliding' },
  { name: 'HO POLY COLD STORE', line: 'Frozen fish · Chicken · Ice blocks', sign: ['#1565c0', '#ffffff'], wall: 0xd3dfe4, kind: 'aged', dado: 3, shutter: 0x4673a8, canopy: { sheets: 0x4d7396 }, window: 'louvre', tank: true, outside: ['freezer', 'gallons'] },
  { name: 'GLORY BE TO GOD PROVISIONS', line: 'Wholesale & retail', sign: ['#e65100', '#ffffff'], wall: 0xe6c987, kind: 'paint', dado: 2, shutter: 0x4a8460, canopy: { sheets: 0x94705a }, window: 'louvre', outside: ['gas', null] },
  { name: 'MAMA VICKY CHOP BAR', line: 'Fufu · Banku · Akple · Rice balls', sign: ['#263238', '#ffffff'], wall: 0xd9b3a3, kind: 'aged', dado: 1, shutter: 0xad5846, canopy: { sheets: 0x9aa0a3 }, window: 'shutter', outside: ['bench', null] },
  { name: 'EXECUTIVE BARBING SALON', line: 'Hair cuts · Dye · Shaving', sign: ['#0d233a', '#ffffff'], wall: 0xc9d6b8, kind: 'paint', dado: 0, tiles: 0xd9dde0, shutter: 0xaf8a53, canopy: 'slab', window: 'sliding', aircon: true, outside: ['bench', null] },
  { name: 'FRESH FRUITS & VEGETABLES', line: 'From the farm every morning', sign: ['#1565c0', '#ffffff'], wall: 0xe9e6dc, kind: 'paint', dado: 5, shutter: 0x7c858e, canopy: 'slab', window: 'louvre', outside: ['fruit', 'cartons'] },
  { name: 'PHOTOCOPY & PRINTING HUB', line: 'Typing · Binding · Lamination · Passport photos', sign: ['#ffffff', '#1b5e20'], wall: 0xd7aa7c, kind: 'aged', dado: 1, shutter: 0x9ba8b7, canopy: 'slab', window: 'sliding', door: 0x4473ba, aircon: true, tank: true, outside: ['bench', null] },
  { name: 'WAAKYE SPECIAL & JOINT', line: 'Egg · Fish · Gari · Spaghetti', sign: ['#b71c1c', '#ffffff'], wall: 0xefe2c8, kind: 'aged', dado: 2, shutter: 0x748ba4, canopy: { sheets: 0xa4a29b }, window: 'shutter', tank: true, outside: ['stove', 'gallons'] },
  { name: 'QUALITY AUTO SPARE PARTS', line: 'Brake pads · Filters · Batteries · Oil', sign: ['#ffcc00', '#0a192f'], wall: 0xc4d4dc, kind: 'aged', dado: 3, shutter: 0xa54e41, canopy: 'slab', window: 'louvre', door: 0x9b3c3c, aircon: true, outside: ['spares', null] },
];
const TRIM = 0xe4dfd7;
const STEEL = 0x7f878d;
const CONCRETE = 0xb3ada1;
const TIMBER = 0x6b5137;

const walkwayEdge = (z: number) => roadCentreX(z) - APPROACH.roadWidth / 2 - APPROACH.shoulder;
/** Three real shops: provisions, produce and prepared food. The rest stay shut. [guess] which businesses these are. */
const STAFFED_BAYS = new Set([1, 5, 7]);
const isOpenShop = (i: number) => STAFFED_BAYS.has(i);
const SHOP_FLOOR = 0.3; // the same plinth height as the walk-in interiors (entrances.ts)
const SHOP_WALL = 0.18;
/** Heights on a front: the top of the doorway, the ceiling of the ground floor, how far the parapet stands over the roof. */
const DOOR_TOP = 2.3;
const SHOP_CEILING = 2.9;
const PARAPET = 0.34;
/** How thick the drawn front is over the walls behind it: how deep the windows and doors are set back. */
const SKIN = 0.12;
/** How far a lean-to reaches over the apron. */
const LEAN_TO = 1.42;
/** The piers at both ends of a front. */
const PIER = 0.26;
const TRADE_KINDS: readonly StallKind[] = ['kiosk', 'produce', 'food'];

interface ShopBay {
  i: number;
  z: number;
  w: number;
  front: number;
  cz: number;
  twoStorey: boolean;
  h: number;
}

/** One bay's usable inside, derived from the same seeded walk as the facade. */
export interface ShopInterior {
  readonly bay: number;
  readonly z: number;
  readonly w: number;
  readonly front: number;
  readonly floor: number;
  readonly ceiling: number;
  /** Clear opening through the shopfront: its centre along the road and fully usable width. */
  readonly door: { readonly z: number; readonly width: number };
  readonly ring: readonly number[];
  readonly stand: { readonly x: number; readonly z: number };
  readonly stock: { readonly x: number; readonly z: number };
  readonly counter: { readonly x: number; readonly z: number };
  readonly approach: { readonly x: number; readonly z: number };
}

/** A small trade patch on a real shop counter, with the customer's spot on the open apron. */
export interface ShopTradePatch extends Stall {
  readonly approach: { readonly x: number; readonly z: number };
}

/** A held shopkeeper's fixed indoor position, facing the customer outside. */
export interface ShopPost {
  readonly x: number;
  readonly z: number;
  readonly face: { readonly x: number; readonly z: number };
  readonly kind: 'shop';
}

/** The same seeded walk the facade uses, so open-shutter boxes and stand points agree with the built shops. */
function shopBays(): ShopBay[] {
  const strip = APPROACH.shopStrip;
  const rand = seeded(314);
  const bays: ShopBay[] = [];
  let z = strip.fromZ;
  for (let i = 0; strip.toZ - z >= 4; i++) {
    const w = Math.min(4 + Math.round(rand() * 8) / 2, strip.toZ - z); // 4–8 m along the road
    const front = Math.min(walkwayEdge(z), walkwayEdge(z + w)); // the whole front stays behind the walkway
    const cz = z + w / 2;
    const twoStorey = rand() < 0.3;
    const h = twoStorey ? 6.6 + rand() * 0.6 : 3.3 + rand() * 0.6;
    bays.push({ i, z, w, front, cz, twoStorey, h });
    z += w;
  }
  return bays;
}

/** The clear width of a shop's doorway. */
const shopDoor = (w: number) => Math.min(2.5, w * 0.55);

/** Usable insides of the three open bays. All points are checked against the built floors/colliders in tests. */
export const SHOP_INTERIORS: readonly ShopInterior[] = shopBays()
  .filter((b) => isOpenShop(b.i))
  .map((b, idx) => {
    const doorW = shopDoor(b.w);
    const counterZ = b.cz + doorW / 2 - 0.65; // leaves a clear way past the counter into the shop
    const counterX = b.front - 1.0;
    const backX = b.front - APPROACH.shopStrip.depth + SHOP_WALL + 0.05;
    const innerFrontX = b.front - SHOP_WALL - 0.05;
    const minZ = b.z + SHOP_WALL + 0.05;
    const maxZ = b.z + b.w - SHOP_WALL - 0.05;
    return {
      bay: b.i,
      z: b.cz,
      w: b.w,
      front: b.front,
      floor: SHOP_FLOOR,
      ceiling: SHOP_CEILING,
      door: { z: b.cz, width: doorW },
      ring: [backX, minZ, innerFrontX, minZ, innerFrontX, maxZ, backX, maxZ],
      stand: { x: b.front - 1.8, z: counterZ },
      stock: { x: b.front - 4.2, z: b.cz - doorW / 2 + 0.9 },
      counter: { x: counterX, z: counterZ },
      approach: { x: b.front + 0.9, z: counterZ },
    };
  });

export const SHOP_POSTS: readonly ShopPost[] = SHOP_INTERIORS.map((s) => ({
  x: s.stand.x,
  z: s.stand.z,
  face: { ...s.approach },
  kind: 'shop' as const,
}));

export const SHOP_TRADE_PATCHES: readonly ShopTradePatch[] = SHOP_INTERIORS.map((s, idx) => ({
  kind: TRADE_KINDS[idx],
  stretch: 'poly west',
  side: -1,
  minX: s.counter.x - 0.25,
  maxX: s.counter.x + 0.25,
  minZ: s.counter.z - 0.55,
  maxZ: s.counter.z + 0.55,
  approach: { ...s.approach },
}));

/** The open shops whose back wall has a real shelf or display (nov29Decor.ts) where the others have plain boxes. */
const MODEL_STOCK: ReadonlySet<number> = new Set([0, 1]);

/** A row of one- and two-storey shops, 4–8 m wide, along APPROACH.shopStrip. Adds the solid mesh 'shops'. */
export function buildShops(scene: THREE.Scene): void {
  const depth = APPROACH.shopStrip.depth;
  const bodies: BoxSpec[] = [];
  const looks: WallLook[] = [];
  const counters: BoxSpec[] = [];
  const floorRings: THREE.BufferGeometry[] = [];
  const parts: Parts = { fronts: new QuadBatch(), glass: new QuadBatch(), signs: new QuadBatch(), props: new RealProps() };
  const bays = shopBays();
  for (const bay of bays) {
    const { i, z, w, front, cz, h } = bay;
    const s = SHOPS[i % SHOPS.length];
    const seed = ((i * 0.381966) % 1 + 1) % 1;
    const wall: WallLook = { kind: s.kind, base: 0, top: h + PARAPET, seed, dado: s.dado };
    const add = (b: BoxSpec, look: WallLook) => {
      bodies.push({ ...b, color: s.wall });
      looks.push(look);
    };
    const doorW = shopDoor(w);
    const interior = SHOP_INTERIORS.find((q) => q.bay === i);
    if (!interior) {
      add({ x: front - depth / 2, z: cz, w: depth, d: w, h }, wall);
    } else {
      // An open shop: wall strips round a walkable floor, and a counter leaving a way in. Inside no rain has run down
      // the walls, so they are plain paint; the weathered front is laid over their outside face (drawFront).
      const t = SHOP_WALL;
      const [a, b] = [cz - doorW / 2, cz + doorW / 2];
      const dry: WallLook = { kind: 'paint', base: -20, top: 60, seed };
      add({ x: front - depth + t / 2, z: cz, w: t, d: w, h }, dry);
      add({ x: front - t / 2, z: (z + a) / 2, w: t, d: a - z, h }, dry);
      add({ x: front - t / 2, z: (b + z + w) / 2, w: t, d: z + w - b, h }, dry);
      add({ x: front - depth / 2, z: z + t / 2, w: depth - 2 * t, d: t, h }, dry);
      add({ x: front - depth / 2, z: z + w - t / 2, w: depth - 2 * t, d: t, h }, dry);
      floorRings.push(flatRing(interior.ring as number[], interior.floor));
      floorRings.push(flatRing([front - t - 0.05, a, front + 0.02, a, front + 0.02, b, front - t - 0.05, b], interior.floor)); // the sill
      furnish(interior, counters, parts.props);
    }
    drawFront(bay, s, wall, doorW, interior !== undefined, parts);
    putOut(bay, s, doorW, counters, parts.props);
  }
  const shops = boxes('shops', bodies, 0xffffff, { solid: true, material: wallMaterial() });
  setWallLooks(shops, looks);
  shops.userData.fronts = bays.map((b) => b.cz); // z of the middle of every shop, for the gutter slabs (street.ts)
  shops.userData.lamps = bays.map((b) => ({ front: b.front, z: b.cz, w: b.w })); // a tube under each canopy (world.ts)
  scene.add(shops);
  scene.add(single('shop fronts', parts.fronts.geometry(), wallMaterial(true)));
  scene.add(single('shop glass', parts.glass.geometry(), glazingMaterial()));
  scene.add(blockers('shop counters', counters)); // and the goods outside, where they are big enough to bump into
  parts.props.addTo(scene, 'shop props', 110);

  // Walkable shop floors and the indoor outlines used by world.indoors()/ground().
  const floorGeometry = mergeGeometries(floorRings);
  if (floorGeometry) {
    const floors = single('shop floors', floorGeometry, pavementMaterial('concrete', 0xd8cfc0));
    floors.userData.floor = true;
    floors.userData.indoors = SHOP_INTERIORS.map((q) => ({ ring: q.ring, floor: q.floor, ceiling: q.ceiling }));
    scene.add(floors);
  }
  addSigns(scene, parts.signs, bays.length);
}

interface Parts {
  fronts: QuadBatch;
  glass: QuadBatch;
  signs: QuadBatch;
  props: RealProps;
}

/** A shop's front in its own measure: u is z, d is x. */
const FRONT = new WallFrame([0, 0], [0, 1], [1, 0]);

/** A shop faces +x: the yaw of somebody (or an air conditioner) looking out at the road, as for a seat (kit.ts). */
const TO_ROAD = -Math.PI / 2;

/** What stands in an open shop besides the real shelves (nov29Decor.ts): its counter, and cartons where there is no shelf. */
function furnish(s: ShopInterior, counters: BoxSpec[], props: RealProps): void {
  counters.push({ x: s.counter.x, z: s.counter.z, w: 0.5, d: 1.1, h: 0.82, y: s.floor });
  props.fill('counter', { x: s.counter.x, z: s.counter.z, y: s.floor, rotY: TO_ROAD, w: 1.1, h: 0.82, d: 0.5 });
  if (MODEL_STOCK.has(SHOP_INTERIORS.indexOf(s))) return;
  const back = s.front - APPROACH.shopStrip.depth + SHOP_WALL;
  for (const [dz, y, turn] of [[-0.6, 0, 0.1], [0.02, 0, -0.15], [-0.3, 0.342, 0.3]] as const) {
    props.add('carton', { x: back + 0.36, z: s.stock.z + dz, y: s.floor + y, rotY: TO_ROAD + turn });
  }
}

/** Everything on one shop's front and roof that stands out from its wall. */
function drawFront(bay: ShopBay, s: ShopLook, wall: WallLook, doorW: number, open: boolean, { fronts: f, glass, signs, props }: Parts): void {
  const { i, z, w, front, cz, twoStorey, h } = bay;
  const depth = APPROACH.shopStrip.depth;
  const z1 = z + w;
  const top = h + PARAPET;
  const seed = wall.seed ?? 0;
  const [a, b] = [cz - doorW / 2, cz + doorW / 2];
  /** Clean or rough material that rain and dust leave alone (too small to show it, or under cover). */
  const plain = (kind: WallKind): WallLook => ({ kind, base: -20, top: 60, seed });
  const pier = PIER;
  const face = front + SKIN;

  // Where the holes are: the doorway (a shut one up to the top of its shutter's box), a window either side of it where
  // there is room or the door to the rooms upstairs, and the windows of the upper floor.
  const doorway: Hole = { u0: a, u1: b, y0: 0, y1: open ? DOOR_TOP : DOOR_TOP + SHUTTER_BOX };
  const windows: Hole[] = [];
  const hole = (u: number, y: number, wide: number, high: number): Hole => ({ u0: u - wide / 2, u1: u + wide / 2, y0: y, y1: y + high });
  let side: Hole | null = null;
  const room = a - 0.16 - (z + pier);
  const wide = Math.min(1.2, room - 0.2);
  for (const [k, q] of [(z + pier + a - 0.16) / 2, (b + 0.16 + z1 - pier) / 2].entries()) {
    if (k === 1 && s.door !== undefined && room >= 1.1) side = hole(q, 0.12, 1, 2.12);
    else if (wide >= 0.8) windows.push(hole(q, 1.05, wide, 1.15));
    else if (k === 1 && room >= 0.35) props.add('meterBox', { x: face + PROP_MODELS.meterBox.size[2] / 2, z: q, y: 1.45, rotY: TO_ROAD });
  }
  if (twoStorey) {
    const n = w > 5 ? 3 : 2;
    const gap = (w - 2 * pier) / n;
    for (let k = 0; k < n; k++) windows.push(hole(z + pier + (k + 0.5) * gap, 4.25, Math.min(1.25, gap - (s.aircon ? 1.05 : 0.4)), 1.25));
    if (s.aircon) props.add('aircon', { x: face + PROP_MODELS.aircon.size[2] / 2, z: z + pier + gap, y: 3.95, rotY: TO_ROAD });
  }
  const holes = [doorway, ...windows, ...(side ? [side] : [])];

  // The front the eye sees, and over an open shop's doorway the wall behind it.
  f.wear(wall);
  FRONT.sheet(f, z + pier, z1 - pier, 0, top, face, holes, s.wall);
  f.wear(plain('paint'));
  // Only a window has a sill: the doorway's floor is the shop's, and the side door's is the apron, at the same height.
  for (const h of holes) FRONT.reveal(f, h, front, face, TRIM, h !== doorway && h !== side);
  if (open) {
    f.wear(wall);
    f.box(front - SHOP_WALL, front, DOOR_TOP, h, a, b, s.wall, ['+x', '+y', '-z', '+z']);
    f.wear(plain('paint'));
    f.box(front - depth + SHOP_WALL, front - SHOP_WALL, SHOP_CEILING, SHOP_CEILING + 0.12, z + SHOP_WALL, z1 - SHOP_WALL, TRIM, ['-x', '+x', '-z', '+z']);
  }

  // The roof, its parapet (the wall carried up) and the coping on it.
  f.wear(plain('cement'));
  f.quad([front - depth, h + 0.01, z, front, h + 0.01, z, front, h + 0.01, z1, front - depth, h + 0.01, z1], [0, 1, 0], CONCRETE);
  f.wear(wall);
  const t = 0.15;
  f.box(front - t, front, h, top, z, z1, s.wall, ['-y', '+y', '+x']);
  f.box(front - depth, front - depth + t, h, top, z, z1, s.wall, ['-y', '+y']);
  for (const q of [z, z1 - t]) f.box(front - depth + t, front - t, h, top, q, q + t, s.wall, ['-y', '+y', '-x', '+x']);
  f.wear({ kind: 'cement', base: -20, top: top + 0.4, seed });
  f.box(front - t - 0.04, face + 0.07, top, top + 0.07, z, z1, CONCRETE);
  f.box(front - depth - 0.04, front - depth + t + 0.04, top, top + 0.07, z, z1, CONCRETE);
  for (const q of [z, z1 - t]) f.box(front - depth + t, front - t, top, top + 0.07, q, q + t, CONCRETE, ['-x', '+x']);

  // Piers at both ends, a beam over the door and, on two storeys, the edge of the floor between them.
  f.wear({ ...wall, kind: 'paint' });
  for (const q of [z, z1 - pier]) f.box(front, face + 0.05, 0, top, q, q + pier, TRIM, ['-x', '+y', '-y']);
  if (twoStorey) f.box(face, face + 0.045, 3.06, 3.26, z + pier, z1 - pier, TRIM, ['-x', '-z', '+z']);

  // The concrete apron people stand on, and the step at the door.
  f.wear({ kind: 'cement', base: -0.3, top: 60, seed });
  f.box(front, front + 1.3, 0, 0.12, z, z1, CONCRETE, ['-y', '-x']);

  // Tiles round the door, up to its head.
  if (s.tiles !== undefined) {
    f.wear({ kind: 'tiles', base: 0, top: 60, seed });
    for (const [q0, q1] of [[z + pier, a], [b, z1 - pier]]) FRONT.sheet(f, q0, q1, 0.12, DOOR_TOP + 0.1, face + 0.012, holes, s.tiles);
  }

  if (open) {
    f.wear(plain('cement'));
    f.box(front - SHOP_WALL - 0.05, front + 0.02, 0, SHOP_FLOOR, a, b, CONCRETE, ['-x', '+y', '-y', '-z', '+z']); // under the sill of its doorway
  }
  drawShutter(f, props, s, front, a, b, open, seed);
  drawCanopy(f, s, front, z, z1, seed);
  drawSign(signs, f, i, s, bay);

  for (const [k, h] of windows.entries()) {
    const paint = s.window === 'shutter' ? PAINTED_TIMBER.green : [BARS.dark, BARS.white, BARS.green][i % 3];
    buildWindow(FRONT, f, glass, h, front, face, s.window, (seed + k * 0.37) % 1, paint);
    drawSurround(f, h, face, seed);
  }
  if (side && s.door !== undefined) {
    buildDoor(FRONT, f, side, front, s.door, seed);
    f.wear(plain('cement'));
    f.box(face, face + 0.3, 0.12, 0.2, side.u0 - 0.05, side.u1 + 0.05, CONCRETE, ['-x', '-y']);
  }

  // A plastic downpipe beside the pier, out of the parapet's foot.
  f.wear(plain('paint'));
  f.box(face + 0.02, face + 0.1, 0.2, h + 0.05, z1 - pier - 0.14, z1 - pier - 0.06, i % 2 === 0 ? 0xc9c6bd : 0x8f9296, ['-y']);
  if (s.tank) {
    const x = front - 1.7;
    for (const dz of [-0.45, 0.45]) f.box(x - 0.6, x + 0.6, h, h + 0.3, cz + dz - 0.1, cz + dz + 0.1, CONCRETE, ['-y']);
    props.add('polytank', { x, z: cz, y: h + 0.3 });
  }
}

/** A quad facing the road on the plane x, corners in the order the signs lay their pictures. */
const facing = (x: number, z: number, w: number, y0: number, y1: number): number[] => [x, y0, z - w / 2, x, y0, z + w / 2, x, y1, z + w / 2, x, y1, z - w / 2];

/** A paint as light as a model takes it (a tint can only darken its photo), and a little chalky, as sun leaves it. */
function sunned(color: number): number {
  const c = [16, 8, 0].map((k) => (color >> k) & 255);
  const by = 200 / Math.max(...c);
  return c.reduce((all, v) => all * 256 + Math.round(v * by + 30), 0);
}

/** How far a roll-up shutter's box stands over its doorway. */
const SHUTTER_BOX = 0.3;

/** A shut shop's roll-up shutter is a model, standing in its doorway; an open one shows only its rails and the box it is rolled into. */
function drawShutter(f: QuadBatch, props: RealProps, s: ShopLook, front: number, a: number, b: number, open: boolean, seed: number): void {
  const dry = (kind: WallKind): WallLook => ({ kind, base: -20, top: 60, seed });
  const face = front + SKIN;
  const head = open ? DOOR_TOP : DOOR_TOP + SHUTTER_BOX;
  f.wear(dry('paint'));
  for (const q of [a - 0.12, b]) f.box(face, face + 0.03, 0.12, head, q, q + 0.12, TRIM, ['-x', '-y', '+y']);
  if (!open) {
    const [deep, foot] = [0.3, 0.2];
    props.fill('shutter', { x: front + deep / 2, z: (a + b) / 2, y: foot, rotY: Math.PI / 2, w: b - a, h: head - foot, d: deep, tint: sunned(s.shutter) });
    f.wear(dry('cement'));
    f.box(front, face + 0.2, 0.12, foot, a, b, CONCRETE, ['-x', '-y']);
    return;
  }
  for (const q of [a, b - 0.05]) f.box(front + 0.02, front + 0.08, SHOP_FLOOR, DOOR_TOP, q, q + 0.05, STEEL, ['-y', '+y']);
  f.wear({ kind: 'shutter', base: -20, top: 60, seed });
  f.box(face, face + 0.2, DOOR_TOP, DOOR_TOP + SHUTTER_BOX, a - 0.12, b + 0.12, s.shutter, ['-x']);
}

/** A lean-to of roofing sheets on two steel posts, or a cast slab. */
function drawCanopy(f: QuadBatch, s: ShopLook, front: number, z: number, z1: number, seed: number): void {
  const [q0, q1] = [z + 0.06, z1 - 0.06];
  if (s.canopy === 'slab') {
    f.wear({ kind: 'cement', base: -20, top: 2.98, seed });
    f.box(front, front + 1.15, 2.72, 2.86, q0, q1, s.wall, ['-x']);
    return;
  }
  const out = front + LEAN_TO;
  const [yWall, yEdge] = [2.98, 2.66];
  const run = Math.hypot(LEAN_TO, yWall - yEdge);
  const up: [number, number, number] = [(yWall - yEdge) / run, LEAN_TO / run, 0];
  const sheet = [front, yWall, q0, out, yEdge, q0, out, yEdge, q1, front, yWall, q1];
  f.wear({ kind: 'sheet', base: -20, top: 60, seed });
  f.quad(sheet, up, s.canopy.sheets);
  f.quad(sheet.map((v, k) => (k % 3 === 1 ? v - 0.02 : v)), [-up[0], -up[1], 0], s.canopy.sheets);
  f.wear({ kind: 'paint', base: -20, top: 60, seed });
  f.box(out - 0.14, out - 0.06, yEdge - 0.1, yEdge, q0, q1, TIMBER); // the beam the sheets end on
  for (let k = 0; k <= 4; k++) {
    // rafters, sloping with the sheets
    const q = q0 + 0.05 + ((q1 - q0 - 0.16) * k) / 4;
    const side = (zz: number, n: number) => f.quad([front, yWall - 0.02, zz, out - 0.1, yEdge, zz, out - 0.1, yEdge - 0.08, zz, front, yWall - 0.1, zz], [0, 0, n], TIMBER);
    side(q, -1);
    side(q + 0.06, 1);
    f.quad([front, yWall - 0.1, q, out - 0.1, yEdge - 0.08, q, out - 0.1, yEdge - 0.08, q + 0.06, front, yWall - 0.1, q + 0.06], [-up[0], -up[1], 0], TIMBER);
  }
  for (const q of [q0 + 0.2, q1 - 0.27]) f.box(out - 0.13, out - 0.06, 0.12, yEdge - 0.1, q, q + 0.07, STEEL, ['-y', '+y']);
}

/** The plaster band round a window, its concrete sill and the hood that keeps the rain off it. */
function drawSurround(f: QuadBatch, { u0, u1, y0, y1 }: Hole, face: number, seed: number): void {
  f.wear({ kind: 'paint', base: -20, top: 60, seed });
  for (const q of [u0 - 0.08, u1]) f.box(face, face + 0.025, y0, y1, q, q + 0.08, TRIM, ['-x', '-y', '+y']);
  f.box(face - 0.04, face + 0.07, y0 - 0.07, y0, u0 - 0.12, u1 + 0.12, TRIM, ['-x']);
  f.box(face, face + 0.2, y1, y1 + 0.08, u0 - 0.15, u1 + 0.15, TRIM, ['-x']);
}

/**
 * What a shop puts out on its apron, back against the wall and clear of its door. [guess] all of it. The big things are
 * solid: they go into `solid`, the invisible boxes the counters are.
 */
function putOut(bay: ShopBay, s: ShopLook, doorW: number, solid: BoxSpec[], props: RealProps): void {
  if (!s.outside) return;
  const { z, w, front, cz, i } = bay;
  const wall = front + SKIN + 0.05;
  const y = 0.12;
  const rand = seeded(4100 + i);
  const turn = (by: number) => TO_ROAD + (rand() - 0.5) * by;
  const free: readonly [number, number][] = [[z + PIER + 0.05, cz - doorW / 2 - 0.22], [cz + doorW / 2 + 0.22, z + w - PIER - 0.2]];
  for (const [k, what] of s.outside.entries()) {
    const [q0, q1] = free[k];
    const [mid, room] = [(q0 + q1) / 2, q1 - q0];
    /** A model against the wall, as solid as it is big. */
    const stand = (name: Parameters<RealProps['add']>[0], q: number, high = y): number => {
      const [mw, mh, md] = PROP_MODELS[name].size;
      const x = wall + md / 2;
      props.add(name, { x, z: q, y: high, rotY: TO_ROAD });
      if (high === y) solid.push({ x, z: q, w: md, d: mw, h: mh, y });
      return high + mh;
    };
    if (what === 'freezer' && room >= 1) stand('freezer', mid);
    if (what === 'bench' && room >= 1.2) props.fill('bench', { x: wall + 0.2, z: mid, y, rotY: TO_ROAD, w: Math.min(1.7, room), h: 0.44, d: 0.36 });
    if (what === 'stove') {
      // A cut-down oil drum where there is room for one, else a coal pot.
      const on = room >= 0.7 ? 'drumStove' : 'coalPot';
      props.add('pot', { x: wall + PROP_MODELS[on].size[2] / 2, z: mid, y: stand(on, mid) - 0.02, rotY: turn(1), scale: room >= 0.7 ? 1.7 : 1.35 });
    }
    if (what === 'gas') {
      for (let n = 0; n < Math.min(4, Math.floor(room / 0.45)); n++) stand('gas', q0 + 0.22 + n * 0.45);
    }
    if (what === 'gallons') {
      for (let n = 0; n < Math.min(5, Math.floor(room / 0.33)); n++) {
        props.add('gallon', { x: wall + 0.2 + rand() * 0.04, z: q0 + 0.18 + n * 0.33, y, rotY: turn(0.5), tint: [0xfff2a8, 0xffffff, 0xf3d04e][n % 3] });
      }
    }
    if (what === 'cartons') {
      for (const [dz, level] of [[-0.24, 0], [0.24, 0], [0.02, 1]] as const) {
        if (room >= 0.95) props.add('carton', { x: wall + 0.27, z: mid + dz, y: y + level * PROP_MODELS.carton.size[1], rotY: turn(0.25) });
      }
    }
    if (what === 'spares') {
      const [, across, thick] = PROP_MODELS.rim.size;
      for (let n = 0; n < 4; n++) {
        // Laid flat, a wheel turns about its edge: moved back by half of it, so the stack stands straight.
        const rotY = turn(3);
        props.add('rim', { x: wall + 0.2 + (across / 2) * Math.sin(rotY), z: q0 + 0.25 + (across / 2) * Math.cos(rotY), y: y + (n + 0.5) * thick, tilt: -Math.PI / 2, rotY });
      }
      if (room >= 0.9) props.add('crate2', { x: wall + 0.22, z: q0 + 0.25 + across + 0.22, y, rotY: turn(0.3) });
    }
    if (what === 'fruit' && room >= 0.9) {
      const [long, top, deep] = [Math.min(1.13, room), y + PROP_MODELS.table.size[1], 0.66];
      props.fill('table', { x: wall + deep / 2, z: mid, y, rotY: TO_ROAD, w: long, h: top - y, d: deep });
      solid.push({ x: wall + deep / 2, z: mid, w: deep, d: long, h: top - y, y });
      const heap = [['gardenEgg', 0xffffff], ['pepper', 0xff6a55], ['tomato', 0xffffff]] as const;
      const basket = long * 0.3 / PROP_MODELS.basket.size[0];
      for (const [n, [fruit, tint]] of heap.entries()) {
        const at = mid + (n - 1) * long * 0.32;
        const x = wall + deep * 0.55;
        props.add('basket', { x, z: at, y: top, rotY: TO_ROAD, scale: basket });
        // Heaped in it: a ring round its edge, fewer on those, a few on top. A basket is longer along the table.
        const size = PROP_MODELS[fruit].size[0];
        const floor = top + PROP_MODELS.basket.size[1] * basket * 0.45;
        for (const [r, up] of [[0.11, 0], [0.05, 0], [0.085, 0.75], [0.03, 0.8], [0.04, 1.5]] as const) {
          const count = Math.max(1, Math.round((2 * Math.PI * r * 0.85) / size));
          for (let m = 0; m < count; m++) {
            const t = (m / count) * 2 * Math.PI + n + up * 9;
            props.add(fruit, { x: x + 0.75 * r * Math.cos(t), z: at + r * Math.sin(t), y: floor + up * size, rotY: rand() * 6, tilt: (rand() - 0.5) * 0.8, tint });
          }
        }
      }
    }
  }
}

const SIGN = { h: 0.8, columns: 2, rows: 8, cell: [1024, 192] as const };

/** The name board: printed sheet stretched in a steel frame, stayed back to the wall from the lean-to's edge, or bolted on over a slab. */
function drawSign(signs: QuadBatch, f: QuadBatch, i: number, s: ShopLook, { front, cz, w }: ShopBay): void {
  const wide = signWidth(w);
  const face = front + SKIN;
  const slab = s.canopy === 'slab';
  const [x, y] = slab ? [face + 0.06, 3.3] : [front + LEAN_TO + 0.02, 2.6];
  const thick = 0.05;
  const [q0, q1, top] = [cz - wide / 2, cz + wide / 2, y + SIGN.h];
  f.wear({ kind: 'paint', base: -20, top: 60, seed: 0 });
  f.box(x, x + thick, y, top, q0, q1, STEEL, ['+x']);
  // The frame stands 2 cm proud of the print, all round it.
  const [e, out] = [0.035, x + thick + 0.02];
  f.box(x + thick, out, y, y + e, q0, q1, STEEL, ['-x']);
  f.box(x + thick, out, top - e, top, q0, q1, STEEL, ['-x']);
  for (const q of [q0, q1 - e]) f.box(x + thick, out, y + e, top - e, q, q + e, STEEL, ['-x', '-y', '+y']);
  for (const q of [q0 + wide * 0.15, q0 + wide * 0.85]) f.box(face, x, top - 0.14, top - 0.1, q - 0.02, q + 0.02, STEEL, ['-x', '+x']);
  const [u0, v1] = [(i % SIGN.columns) / SIGN.columns, 1 - Math.floor(i / SIGN.columns) / SIGN.rows];
  const [u1, v0] = [u0 + 1 / SIGN.columns, v1 - 1 / SIGN.rows];
  signs.quad(facing(x + thick + 0.002, cz, wide, y, y + SIGN.h), [1, 0, 0], 0xffffff, [u1, v0, u0, v0, u0, v1, u1, v1]);
}
const signWidth = (w: number) => Math.min(w - 0.7, 4.6);

/** The painted boards: one picture for them all, faded and streaked like the walls they hang on, lit up after dark. */
function addSigns(scene: THREE.Scene, signs: QuadBatch, count: number): void {
  const [cw, ch] = SIGN.cell;
  const bays = shopBays();
  const rand = seeded(2718);
  const atlas = canvasTexture(cw * SIGN.columns, ch * SIGN.rows, (ctx) => {
    for (let i = 0; i < count; i++) {
      const s = SHOPS[i % SHOPS.length];
      const [bg, fg] = s.sign;
      // Drawn in centimetres of the real board, so letters keep their shape on a short board.
      const [W, H] = [signWidth(bays[i].w) * 100, SIGN.h * 100];
      ctx.save();
      ctx.translate((i % SIGN.columns) * cw, Math.floor(i / SIGN.columns) * ch);
      ctx.beginPath();
      ctx.rect(0, 0, cw, ch);
      ctx.clip();
      ctx.scale(cw / W, ch / H);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(4, 4, W - 8, H - 8);
      fitText(ctx, s.name, W / 2, H * 0.4, W - 24, 34, fg, 0.6);
      fitText(ctx, s.line, W / 2, H * 0.77, W - 40, 13, fg, 0.3);
      // Sun and rain: a paler middle, dirt run down from the top edge and the fixings, dust along the foot.
      ctx.fillStyle = 'rgba(255, 250, 235, 0.09)';
      ctx.fillRect(0, 0, W, H);
      for (let k = 0; k < W / 9; k++) {
        const g = ctx.createLinearGradient(0, 0, 0, H * (0.25 + 0.75 * rand()));
        g.addColorStop(0, `rgba(48, 38, 28, ${0.02 + 0.07 * rand()})`);
        g.addColorStop(1, 'rgba(48, 38, 28, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(rand() * W, 0, 0.6 + 2.4 * rand(), H);
      }
      const dust = ctx.createLinearGradient(0, H, 0, H * 0.7);
      dust.addColorStop(0, 'rgba(120, 68, 38, 0.16)');
      dust.addColorStop(1, 'rgba(120, 68, 38, 0)');
      ctx.fillStyle = dust;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  });
  if (!atlas) return; // no canvas in the Node tests; signs are decoration only
  const mesh = single('shop signs', signs.geometry(true), lambert({ map: atlas, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: 0 }));
  mesh.userData.nightGlow = { on: 0.4, strength: 0.5 };
  scene.add(mesh);
}
