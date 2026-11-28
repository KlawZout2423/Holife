// Shopfronts on Poly Road, nearer Nogora Junction: [satellite] the strip between Poly Road and Wudake Avenue is
// packed with small buildings; [guess] every shop. They stand on the -x side (the right as you walk out of the
// gate), fronts facing the road from behind its earth walkway, and step with the road's slight bend.
// Generic names only; no real businesses.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { roadCentreX } from './approach.ts';
import { atlasPlane, boxes, canvasTexture, fitText, flatRing, seeded, single, type BoxSpec } from './kit.ts';
import { APPROACH } from './layout.ts';
import type { Stall, StallKind } from './market.ts';
import { stage1SurfaceMaterial } from './stage1Materials.ts';

const SHOP_NAMES = [
  'PHONE ZONE — Sales & Repairs',
  'HO — OUR HOME, OUR PRIDE',
  'SAMSUNG OFFICIAL AGENT',
  'TECNO & ITEL PHONES',
  'MTN MOBILE MONEY & AIRTIME',
  'HO POLY COLD STORE',
  'GLORY BE TO GOD PROVISIONS',
  'MAMA VICKY CHOP BAR',
  'EXECUTIVE BARBING SALON',
  'FASHION DESIGN & TAILORING',
  'PHOTOCOPY & PRINTING HUB',
  'WAAKYE SPECIAL & JOINT',
  'QUALITY AUTO SPARE PARTS',
  'FRESH FRUITS & VEGETABLES',
  'STUDENT HOSTEL ENQUIRIES',
  'SUPERIOR LAUNDRY SERVICE',
];
const SIGN_COLOURS: [string, string][] = [
  ['#0d233a', '#ffffff'], // Phone Zone: deep navy & crisp white
  ['#ffffff', '#1b5e20'], // Ho Our Home: white with green
  ['#007a33', '#ffffff'], // Samsung: vibrant green & white
  ['#b71c1c', '#ffffff'], // Tecno: red & white
  ['#ffcc00', '#0a192f'], // MTN: yellow & dark navy
  ['#1565c0', '#ffffff'], // Cold store: rich blue & white
  ['#e65100', '#ffffff'], // Chop bar: warm orange & white
  ['#263238', '#ffffff'], // Barbers: dark charcoal & white
];
const SHOP_WALLS = [0xf2e3c6, 0xd8e6ef, 0xf3d36b, 0xe7b7a4, 0xc9dfb3, 0xf0f0ea, 0xe39b5b];
const AWNINGS = [0x1f4e79, 0xb83a28, 0x247343, 0xd49b28, 0x4f5b66];
const SHUTTERS = [0x506275, 0x22446d, 0x26543b, 0x763228, 0x7e6136, 0x454b52, 0x6e7884];
const TIMBER = 0x4d3e33;
const PLINTH = 0x9c978e;
const TRIM = 0xe4dfd7;

const walkwayEdge = (z: number) => roadCentreX(z) - APPROACH.roadWidth / 2 - APPROACH.shoulder;
/** Three real shops: provisions, produce and prepared food. The rest stay shut. [guess] which businesses these are. */
const STAFFED_BAYS = new Set([1, 5, 7]);
const isOpenShop = (i: number) => STAFFED_BAYS.has(i);
const SHOP_FLOOR = 0.3; // the same plinth height as the walk-in interiors (entrances.ts)
const SHOP_WALL = 0.18;
const TRADE_KINDS: readonly StallKind[] = ['kiosk', 'produce', 'food'];

interface Sign {
  x: number;
  y: number;
  z: number;
  w: number;
  slot: number;
}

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

/** Usable insides of the three open bays. All points are checked against the built floors/colliders in tests. */
export const SHOP_INTERIORS: readonly ShopInterior[] = shopBays()
  .filter((b) => isOpenShop(b.i))
  .map((b, idx) => {
    const doorW = Math.min(2.5, b.w * 0.55);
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
      ceiling: b.h - 0.2,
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

/** A row of one- and two-storey shops, 4–8 m wide, along APPROACH.shopStrip. Adds the solid mesh 'shops'. */
export function buildShops(scene: THREE.Scene): void {
  const strip = APPROACH.shopStrip;
  const bodies: BoxSpec[] = [];
  const plinths: BoxSpec[] = [];
  const awnings: BoxSpec[] = [];
  const posts: BoxSpec[] = [];
  const doorways: BoxSpec[] = [];
  const doorFrames: BoxSpec[] = [];
  const uppers: BoxSpec[] = [];
  const upperTrims: BoxSpec[] = [];
  /** Stage 1: the shop strip is the measured facade. Jambs, lintel, damp course and roof edge give it depth. */
  const facadeDetail: BoxSpec[] = [];
  const counters: BoxSpec[] = [];
  const stock: BoxSpec[] = [];
  const floorRings: THREE.BufferGeometry[] = [];
  const signs: Sign[] = [];
  const fronts: number[] = []; // z of the middle of every shop, for the gutter slabs (street.ts)
  for (const bay of shopBays()) {
    const { i, z, w, front, cz, twoStorey, h } = bay;
    const wallColour = SHOP_WALLS[i % SHOP_WALLS.length];
    const interior = SHOP_INTERIORS.find((s) => s.bay === i);
    if (!interior) {
      bodies.push({ x: front - strip.depth / 2, z: cz, w: strip.depth, d: w, h, color: wallColour });
    } else {
      // A shallow open-front shell: solid wall strips, a walkable floor, and a counter leaving a way in.
      const t = SHOP_WALL;
      const doorW = Math.min(2.5, w * 0.55);
      const a = cz - doorW / 2;
      const b = cz + doorW / 2;
      bodies.push(
        { x: front - strip.depth + t / 2, z: cz, w: t, d: w, h, color: wallColour },
        { x: front - t / 2, z: (z + a) / 2, w: t, d: a - z, h, color: wallColour },
        { x: front - t / 2, z: (b + z + w) / 2, w: t, d: z + w - b, h, color: wallColour },
        { x: front - strip.depth / 2, z: z + t / 2, w: strip.depth - 2 * t, d: t, h, color: wallColour },
        { x: front - strip.depth / 2, z: z + w - t / 2, w: strip.depth - 2 * t, d: t, h, color: wallColour },
      );
      floorRings.push(flatRing(interior.ring as number[], interior.floor));
      counters.push({ x: interior.counter.x, z: interior.counter.z, w: 0.5, d: 1.1, h: 0.82, y: interior.floor + 0.41, color: TIMBER });
      counters.push({ x: interior.counter.x + 0.26, z: interior.counter.z, w: 0.05, d: 1.2, h: 0.06, y: interior.floor + 0.85, color: TRIM });
      for (let k = 0; k < 3; k++) {
        stock.push({
          x: front - strip.depth + 0.65 + k * 0.22,
          z: interior.stock.z - 0.6 + k * 0.6,
          w: 0.38,
          d: 0.42,
          h: 0.28 + k * 0.08,
          y: interior.floor,
          color: [0x9b5b32, 0xc9a227, 0x3f7d3a][k],
        });
      }
    }

    // Concrete shopfront apron / plinth
    plinths.push({ x: front + 0.65, z: cz, w: 1.3, d: w, h: 0.08, y: 0.04, color: PLINTH });

    // Awnings with front fascia
    awnings.push({ x: front + 0.7, z: cz, w: 1.4, d: w - 0.2, h: 0.12, y: 2.65, color: AWNINGS[i % AWNINGS.length] });

    // Timber / steel support posts
    posts.push({ x: front + 1.34, z: cz - (w - 0.5) / 2, w: 0.08, d: 0.08, h: 2.6, y: 1.3, color: TIMBER });
    posts.push({ x: front + 1.34, z: cz + (w - 0.5) / 2, w: 0.08, d: 0.08, h: 2.6, y: 1.3, color: TIMBER });

    // A few shutters are rolled up: dark reveal, shutter band above it, and a low counter behind the awning.
    // Closed shops keep the original full-height shutter. All boxes join the existing batches: no new draw call.
    const doorW = Math.min(2.5, w * 0.55);
    const shutter = SHUTTERS[i % SHUTTERS.length];
    if (isOpenShop(i)) {
      // The reveal is open all the way through to the shop floor; only the rolled-up shutter band remains.
      doorways.push({ x: front + 0.035, z: cz, w: 0.05, d: doorW, h: 0.22, y: 2.19, color: shutter });
    } else {
      doorways.push({ x: front + 0.02, z: cz, w: 0.04, d: doorW, h: 2.3, color: shutter });
    }
    doorFrames.push({ x: front + 0.015, z: cz, w: 0.025, d: doorW + 0.2, h: 2.45, y: 1.225, color: TRIM });

    // The shutter sits in a recess: solid jambs and a lintel stand proud of it, so the opening has a shadow line.
    for (const dz of [-doorW / 2 - 0.07, doorW / 2 + 0.07]) {
      facadeDetail.push({ x: front + 0.03, z: cz + dz, w: 0.1, d: 0.13, h: 2.42, color: TRIM });
    }
    facadeDetail.push({ x: front + 0.035, z: cz, w: 0.12, d: doorW + 0.34, h: 0.14, y: 2.38, color: TRIM });
    // A dark damp-proof course where the wall meets the pavement, and a concrete edge along the flat roof.
    facadeDetail.push({ x: front + 0.02, z: cz, w: 0.05, d: w - 0.12, h: 0.12, y: 0.08, color: 0x8b8377 });
    facadeDetail.push({ x: front + 0.07, z: cz, w: 0.2, d: w + 0.08, h: 0.16, y: h - 0.16, color: TRIM });

    if (twoStorey) {
      const upW = w * 0.65;
      uppers.push({ x: front + 0.02, z: cz, w: 0.04, d: upW, h: 1.1, y: 4.3 });
      upperTrims.push({ x: front + 0.015, z: cz, w: 0.025, d: upW + 0.16, h: 1.25, y: 4.3, color: TRIM });
    }

    // Sign placed on the front fascia of the awning, facing the road
    // Bay 5 is the produce shop; keep every other generated sign as before.
    const slot = i === 5 ? 13 : (i + 4) % SHOP_NAMES.length;
    signs.push({ x: front + 1.41, y: 2.65, z: cz, w: Math.min(w - 0.4, 4.2), slot });
    fronts.push(cz);
  }
  // Stage 1: the whole shop strip is the measured facade. One shared PBR material, so this costs no extra draws.
  const surface = stage1SurfaceMaterial(THREE.FrontSide, 0.88, 0.32, true); // instanced boxes: coloured per box
  const shops = boxes('shops', bodies, 0xffffff, { solid: true, material: surface });
  shops.userData.fronts = fronts;
  scene.add(shops);
  scene.add(boxes('shop plinths', plinths, 0xffffff, { material: surface }));
  scene.add(boxes('shop awnings', awnings, 0xffffff, { material: surface }));
  scene.add(boxes('shop posts', posts, 0xffffff, { material: surface }));
  scene.add(boxes('shop door frames', doorFrames, 0xffffff, { material: surface }));
  scene.add(boxes('shop doorways', doorways, 0xffffff, { material: surface }));
  scene.add(boxes('shop upper trims', upperTrims, 0xffffff, { material: surface }));
  scene.add(boxes('shop upper windows', uppers, 0x25323d, { material: surface }));
  scene.add(boxes('shop facade detail', facadeDetail, 0xffffff, { material: surface }));
  scene.add(boxes('shop counters', counters, 0xffffff, { solid: true, material: surface }));
  scene.add(boxes('shop stock', stock, 0xffffff, { material: surface }));

  // Walkable shop floors and the indoor outlines used by world.indoors()/ground().
  const floorGeometry = mergeGeometries(floorRings);
  if (floorGeometry) {
    const floors = single('shop floors', floorGeometry, surface);
    floors.userData.floor = true;
    floors.userData.indoors = SHOP_INTERIORS.map((s) => ({ ring: s.ring, floor: s.floor, ceiling: s.ceiling }));
    scene.add(floors);
  }

  addSigns(scene, signs);
}

/** All shop signs share one texture (16 names in a 2 × 16 grid) and one draw call. They face +x, towards the road. */
function addSigns(scene: THREE.Scene, signs: readonly Sign[]): void {
  const cols = 2;
  const rows = 16;
  const atlas = canvasTexture(1024, 1024, (ctx) => {
    SHOP_NAMES.forEach((name, k) => {
      const [bg, fg] = SIGN_COLOURS[k % SIGN_COLOURS.length];
      const sx = (k % cols) * 512;
      const sy = Math.floor(k / cols) * 64;
      ctx.fillStyle = bg;
      ctx.fillRect(sx, sy, 512, 64);
      // Subtle top highlight border for 3D sign effect
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.fillRect(sx, sy, 512, 4);
      fitText(ctx, name, sx + 256, sy + 36, 480, 42, fg, 2);
    });
  });
  if (!atlas) return; // no canvas in the Node tests; signs are decoration only

  const planes = signs.map((s) => {
    const col = s.slot % cols;
    const row = Math.floor(s.slot / cols);
    return atlasPlane(s.w, 0.75, col / cols, 1 - (row + 1) / rows, (col + 1) / cols, 1 - row / rows)
      .rotateY(Math.PI / 2)
      .translate(s.x, s.y, s.z);
  });
  scene.add(single('shop signs', mergeGeometries(planes), new THREE.MeshBasicMaterial({ map: atlas })));
}
