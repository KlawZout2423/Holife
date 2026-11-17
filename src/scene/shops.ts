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
  'MOBILE MONEY', 'CHOP BAR', 'PROVISIONS STORE', 'PRINTING & PHOTOCOPY',
  'PHONE REPAIRS', "GOD'S GRACE ENTERPRISE", 'WAAKYE JOINT', 'BARBERING SALON',
  'FASHION & TAILORING', 'INTERNET CAFE', 'STATIONERY', 'SPARE PARTS',
  'FRESH FRUITS', 'HOSTEL ENQUIRIES', 'LAUNDRY SERVICES', 'COLD STORE',
];
const SIGN_COLOURS: [string, string][] = [
  ['#f4f1e8', '#c0392b'], ['#f2c94c', '#1d1d1d'], ['#1f5fa8', '#ffffff'],
  ['#c0392b', '#ffffff'], ['#2e7d32', '#ffffff'], ['#ffffff', '#1f5fa8'],
];
const SHOP_WALLS = [0xf2e3c6, 0xd8e6ef, 0xf3d36b, 0xe7b7a4, 0xc9dfb3, 0xf0f0ea, 0xe39b5b];
const AWNINGS = [0x2f7d4f, 0x2b5f9e, 0xb8432f, 0xd9a441, 0x6b6b6b];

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
  const awnings: BoxSpec[] = [];
  const doorways: BoxSpec[] = [];
  const uppers: BoxSpec[] = [];
  const signs: Sign[] = [];
  let z = strip.fromZ;
  for (let i = 0; strip.toZ - z >= 4; i++) {
    const w = Math.min(4 + Math.round(rand() * 8) / 2, strip.toZ - z); // 4–8 m along the road
    const front = Math.min(walkwayEdge(z), walkwayEdge(z + w)); // the whole front stays behind the walkway
    const cz = z + w / 2;
    const twoStorey = rand() < 0.3;
    const h = twoStorey ? 6.6 + rand() * 0.6 : 3.3 + rand() * 0.6;
    bodies.push({ x: front - strip.depth / 2, z: cz, w: strip.depth, d: w, h, color: SHOP_WALLS[i % SHOP_WALLS.length] });
    awnings.push({ x: front + 0.7, z: cz, w: 1.4, d: w - 0.3, h: 0.12, y: 2.55, color: AWNINGS[i % AWNINGS.length] });
    doorways.push({ x: front + 0.02, z: cz, w: 0.04, d: Math.min(2.4, w * 0.5), h: 2.3 });
    if (twoStorey) uppers.push({ x: front + 0.02, z: cz, w: 0.04, d: w * 0.7, h: 1.1, y: 4.3 });
    signs.push({ x: front + 0.03, y: 3.0, z: cz, w: w - 0.8, slot: (i + 4) % SHOP_NAMES.length });
    z += w;
  }
  scene.add(boxes('shops', bodies, 0xffffff, { solid: true }));
  scene.add(boxes('shop awnings', awnings, 0xffffff));
  scene.add(boxes('shop doorways', doorways, 0x2b2724));
  scene.add(boxes('shop upper windows', uppers, 0x3a4652));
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
      fitText(ctx, name, sx + 256, sy + 34, 480, 44, fg, 2);
    });
  });
  if (!atlas) return; // no canvas in the Node tests; signs are decoration only

  const planes = signs.map((s) => {
    const col = s.slot % cols;
    const row = Math.floor(s.slot / cols);
    return atlasPlane(s.w, 0.55, col / cols, 1 - (row + 1) / rows, (col + 1) / cols, 1 - row / rows)
      .rotateY(Math.PI / 2)
      .translate(s.x, s.y, s.z);
  });
  scene.add(single('shop signs', mergeGeometries(planes), new THREE.MeshBasicMaterial({ map: atlas })));
}
