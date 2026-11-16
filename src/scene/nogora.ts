// Nogora road outside the gate: the road, open drains, walkways, kiosks and a row of shops.
// Everything here is [guess]: plausible for a Ho roadside, not verified on site.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { atlasPlane, boxes, canvasTexture, fitText, flats, seeded, single, type BoxSpec, type FlatSpec } from './kit.ts';
import { ACCESS_HALF_WIDTH, NOGORA } from './layout.ts';

const ROAD_LENGTH = 400;

/** Generic names only; no real businesses. */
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
  facing: 1 | -1; // +1 faces south (+z), -1 faces north (-z)
  slot: number;
}

export function buildNogora(scene: THREE.Scene): void {
  const n = NOGORA;
  const north = n.centreZ - n.width / 2; // road edge nearest the gate
  const south = n.centreZ + n.width / 2;
  const half = ROAD_LENGTH / 2;
  const a = ACCESS_HALF_WIDTH;

  // Tarmac: Nogora road, plus the access road up to the gate (it crosses the drain on a slab).
  scene.add(flats('tarmac', [
    { x: 0, z: n.centreZ, w: ROAD_LENGTH, d: n.width },
    { x: 0, z: north / 2, w: 2 * a, d: north },
  ], 0x37383a, 0.01));

  // White edge lines (broken at the junction) and centre dashes.
  const marks: FlatSpec[] = [
    { x: -(half + a) / 2, z: north + 0.25, w: half - a, d: 0.12 },
    { x: (half + a) / 2, z: north + 0.25, w: half - a, d: 0.12 },
    { x: 0, z: south - 0.25, w: ROAD_LENGTH, d: 0.12 },
  ];
  for (let x = -half; x < half; x += 9) marks.push({ x: x + 1.5, z: n.centreZ, w: 3, d: 0.12 });
  scene.add(flats('road markings', marks, 0xe9e6dc, 0.02));

  // Open concrete drains along both sides, as on most Ho roads.
  const drains: FlatSpec[] = [];
  const edges: FlatSpec[] = [];
  const drain = (x0: number, x1: number, z0: number) => {
    const w = x1 - x0;
    const cx = (x0 + x1) / 2;
    drains.push({ x: cx, z: z0 + n.drain / 2, w, d: n.drain });
    edges.push({ x: cx, z: z0 + 0.06, w, d: 0.12 }, { x: cx, z: z0 + n.drain - 0.06, w, d: 0.12 });
  };
  drain(-half, -a, north - n.drain);
  drain(a, half, north - n.drain);
  drain(-half, half, south);
  scene.add(flats('drains', drains, 0x1c1d1a, 0.015));
  scene.add(flats('drain edges', edges, 0xb8b4aa, 0.02));

  // Packed-earth walkways.
  const northWalk = { from: 15.5, to: north - n.drain };
  const southFront = south + n.drain + n.walkway; // shop fronts
  scene.add(flats('walkways', [
    { x: -(half + a) / 2, z: (northWalk.from + northWalk.to) / 2, w: half - a, d: northWalk.to - northWalk.from },
    { x: (half + a) / 2, z: (northWalk.from + northWalk.to) / 2, w: half - a, d: northWalk.to - northWalk.from },
    { x: 0, z: south + n.drain + n.walkway / 2, w: ROAD_LENGTH, d: n.walkway },
  ], 0xb07448, 0.005));

  const signs: Sign[] = [];

  // Container kiosks on the gate side of the road, facing the road.
  const kioskColours = [0xe7c34a, 0x2f7cc1, 0xc8502f, 0x3f9b5a];
  const kiosks: BoxSpec[] = [-41, -31, 31, 41].map((x, i) => ({ x, z: 14.0, w: 6, d: 2.6, h: 2.6, color: kioskColours[i] }));
  scene.add(boxes('kiosks', kiosks, 0xffffff, { solid: true }));
  scene.add(boxes('kiosk hatches', kiosks.map((k) => ({ x: k.x, z: k.z + k.d / 2 + 0.02, w: 3.2, d: 0.04, h: 1.0, y: 1.0 })), 0x2a2522));
  kiosks.forEach((k, i) => signs.push({ x: k.x, y: 2.28, z: k.z + k.d / 2 + 0.03, w: 4.4, facing: 1, slot: i }));

  // A continuous row of one- and two-storey shops across the road, facing the gate.
  const rand = seeded(314);
  const bodies: BoxSpec[] = [];
  const awnings: BoxSpec[] = [];
  const doorways: BoxSpec[] = [];
  const uppers: BoxSpec[] = [];
  let x = -90;
  for (let i = 0; x < 90; i++) {
    const w = 4 + Math.round(rand() * 8) / 2; // 4–8 m wide
    const twoStorey = rand() < 0.3;
    const h = twoStorey ? 6.6 + rand() * 0.6 : 3.3 + rand() * 0.6;
    const cx = x + w / 2;
    bodies.push({ x: cx, z: southFront + n.shopDepth / 2, w, d: n.shopDepth, h, color: SHOP_WALLS[i % SHOP_WALLS.length] });
    awnings.push({ x: cx, z: southFront - 0.7, w: w - 0.3, d: 1.4, h: 0.12, y: 2.55, color: AWNINGS[i % AWNINGS.length] });
    doorways.push({ x: cx, z: southFront - 0.02, w: Math.min(2.4, w * 0.5), d: 0.04, h: 2.3 });
    if (twoStorey) uppers.push({ x: cx, z: southFront - 0.02, w: w * 0.7, d: 0.04, h: 1.1, y: 4.3 });
    signs.push({ x: cx, y: 3.0, z: southFront - 0.03, w: w - 0.8, facing: -1, slot: (i + 4) % SHOP_NAMES.length });
    x += w;
  }
  scene.add(boxes('shops', bodies, 0xffffff, { solid: true }));
  scene.add(boxes('shop awnings', awnings, 0xffffff));
  scene.add(boxes('shop doorways', doorways, 0x2b2724));
  scene.add(boxes('shop upper windows', uppers, 0x3a4652));

  addSigns(scene, signs);
}

/** All shop signs share one texture (16 names in a 2 × 16 grid) and one draw call. */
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
    const g = atlasPlane(s.w, 0.55, col / cols, 1 - (row + 1) / rows, (col + 1) / cols, 1 - row / rows);
    if (s.facing === -1) g.rotateY(Math.PI);
    return g.translate(s.x, s.y, s.z);
  });
  scene.add(single('shop signs', mergeGeometries(planes), new THREE.MeshBasicMaterial({ map: atlas })));
}
