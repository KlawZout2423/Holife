// Shopfronts on Poly Road, nearer Nogora Junction: [satellite] the strip between Poly Road and Wudake Avenue is
// packed with small buildings; [guess] every shop. They stand on the -x side (the right as you walk out of the
// gate), fronts facing the road from behind its earth walkway, and step with the road's slight bend.
// Generic names only; no real businesses.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { roadCentreX } from './approach.ts';
import { atlasPlane, boxes, canvasTexture, fitText, seeded, single, type BoxSpec } from './kit.ts';
import { APPROACH } from './layout.ts';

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

interface Sign {
  x: number;
  y: number;
  z: number;
  w: number;
  slot: number;
}

/** A row of one- and two-storey shops, 4–8 m wide, along APPROACH.shopStrip. Adds the solid mesh 'shops'. */
export function buildShops(scene: THREE.Scene): void {
  const strip = APPROACH.shopStrip;
  const walkwayEdge = (z: number) => roadCentreX(z) - APPROACH.roadWidth / 2 - APPROACH.shoulder;
  const rand = seeded(314);
  const bodies: BoxSpec[] = [];
  const plinths: BoxSpec[] = [];
  const awnings: BoxSpec[] = [];
  const posts: BoxSpec[] = [];
  const doorways: BoxSpec[] = [];
  const doorFrames: BoxSpec[] = [];
  const uppers: BoxSpec[] = [];
  const upperTrims: BoxSpec[] = [];
  const signs: Sign[] = [];
  const fronts: number[] = []; // z of the middle of every shop, for the gutter slabs (street.ts)
  let z = strip.fromZ;
  for (let i = 0; strip.toZ - z >= 4; i++) {
    const w = Math.min(4 + Math.round(rand() * 8) / 2, strip.toZ - z); // 4–8 m along the road
    const front = Math.min(walkwayEdge(z), walkwayEdge(z + w)); // the whole front stays behind the walkway
    const cz = z + w / 2;
    const twoStorey = rand() < 0.3;
    const h = twoStorey ? 6.6 + rand() * 0.6 : 3.3 + rand() * 0.6;
    bodies.push({ x: front - strip.depth / 2, z: cz, w: strip.depth, d: w, h, color: SHOP_WALLS[i % SHOP_WALLS.length] });

    // Concrete shopfront apron / plinth
    plinths.push({ x: front + 0.65, z: cz, w: 1.3, d: w, h: 0.08, y: 0.04, color: PLINTH });

    // Awnings with front fascia
    awnings.push({ x: front + 0.7, z: cz, w: 1.4, d: w - 0.2, h: 0.12, y: 2.65, color: AWNINGS[i % AWNINGS.length] });

    // Timber / steel support posts
    posts.push({ x: front + 1.34, z: cz - (w - 0.5) / 2, w: 0.08, d: 0.08, h: 2.6, y: 1.3, color: TIMBER });
    posts.push({ x: front + 1.34, z: cz + (w - 0.5) / 2, w: 0.08, d: 0.08, h: 2.6, y: 1.3, color: TIMBER });

    // Roller shutter doors with realistic commercial tones and outer concrete trim
    const doorW = Math.min(2.5, w * 0.55);
    doorways.push({ x: front + 0.02, z: cz, w: 0.04, d: doorW, h: 2.3, color: SHUTTERS[i % SHUTTERS.length] });
    doorFrames.push({ x: front + 0.015, z: cz, w: 0.025, d: doorW + 0.2, h: 2.45, y: 1.225, color: TRIM });

    if (twoStorey) {
      const upW = w * 0.65;
      uppers.push({ x: front + 0.02, z: cz, w: 0.04, d: upW, h: 1.1, y: 4.3 });
      upperTrims.push({ x: front + 0.015, z: cz, w: 0.025, d: upW + 0.16, h: 1.25, y: 4.3, color: TRIM });
    }

    // Sign placed on the front fascia of the awning, facing the road
    signs.push({ x: front + 1.41, y: 2.65, z: cz, w: Math.min(w - 0.4, 4.2), slot: (i + 4) % SHOP_NAMES.length });
    fronts.push(cz);
    z += w;
  }
  const shops = boxes('shops', bodies, 0xffffff, { solid: true });
  shops.userData.fronts = fronts;
  scene.add(shops);
  scene.add(boxes('shop plinths', plinths, 0xffffff));
  scene.add(boxes('shop awnings', awnings, 0xffffff));
  scene.add(boxes('shop posts', posts, 0xffffff));
  scene.add(boxes('shop door frames', doorFrames, 0xffffff));
  scene.add(boxes('shop doorways', doorways, 0xffffff));
  scene.add(boxes('shop upper trims', upperTrims, 0xffffff));
  scene.add(boxes('shop upper windows', uppers, 0x25323d));

  // Authentic roadside fruit vendor table with fresh produce and sun umbrella
  const vFront = walkwayEdge(136);
  const vendorX = vFront + 1.3;
  const vendorBoxes: BoxSpec[] = [
    // Wooden produce table
    { x: vendorX, z: 136, w: 0.85, d: 1.5, h: 0.72, y: 0.36, color: 0x5e4533 },
    // Yellow bananas / plantains and green mangoes on display
    { x: vendorX, z: 135.5, w: 0.65, d: 0.55, h: 0.16, y: 0.8, color: 0xebba28 },
    { x: vendorX, z: 136.3, w: 0.65, d: 0.55, h: 0.16, y: 0.8, color: 0x3d7d38 },
    // Vendor wooden stool
    { x: vendorX - 0.7, z: 136, w: 0.4, d: 0.4, h: 0.42, y: 0.21, color: 0x483425 },
    // Sun umbrella pole and canopy (red & cream segments)
    { x: vendorX, z: 136, w: 0.06, d: 0.06, h: 2.3, y: 1.15, color: 0x7a868e },
    { x: vendorX, z: 136, w: 2.3, d: 2.3, h: 0.35, y: 2.35, color: 0xbe3328 },
  ];
  scene.add(boxes('roadside fruit stall', vendorBoxes, 0xffffff));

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
