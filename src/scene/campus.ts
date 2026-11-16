// A small piece of campus inside the gate.
// [photo] from the aerial and gate photos: the long boulevard with a planted median running straight in
//   from the gate; on the left a white building with a pale green pitched roof and a round blue-glass
//   stair tower; on the right a big white four-storey block with a car park in front; lawns and palms;
//   (older photo) red-roofed stalls and a flag just inside on the left, a long blue-roofed building on the right.
// [guess] every size and distance, and anything not listed above.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxes, canvasTexture, fitText, flats, lambert, placed, single, type BoxSpec, type Placement } from './kit.ts';
import { BOULEVARD } from './layout.ts';

const WHITE = 0xf2f0ea;
const LAWN = 0x5f8a3a;
const GREEN_ROOF = 0x8fcaa6; // [photo] pale green roofs
const GLASS_BLUE = 0x9fc0e6; // [photo] round stair tower
const WINDOWS = 0x3d4b5a;

export function buildCampus(scene: THREE.Scene): void {
  const b = BOULEVARD;

  // Tarmac: the boulevard straight in from the gate, and the car park on the right.
  scene.add(flats('campus tarmac', [
    { x: 0, z: -30, w: 13.4, d: 60 },
    { x: 15.85, z: -30, w: 18.3, d: 24 },
  ], 0x3d3e40, 0.01));
  const bays: { x: number; z: number; w: number; d: number }[] = [];
  for (let x = 8.25; x <= 22.25; x += 3.5) bays.push({ x, z: -35.2, w: 0.1, d: 4.4 }, { x, z: -24.8, w: 0.1, d: 4.4 });
  scene.add(flats('parking lines', bays, 0xe9e6dc, 0.02));
  scene.add(flats('lawns', [
    { x: -32.85, z: -30, w: 52.3, d: 56 },
    { x: 42.5, z: -30, w: 35, d: 56 },
    { x: 15.85, z: -50, w: 18.3, d: 16 },
    { x: 15.85, z: -10, w: 18.3, d: 16 },
  ], LAWN, 0.006));

  // Planted median down the middle of the boulevard (solid kerb), with a gap for the car park.
  const segments: [number, number][] = [[b.gapTo, b.medianFrom], [b.medianTo, b.gapFrom]];
  scene.add(boxes('boulevard median', segments.map(([n, s]) => ({ x: 0, z: (n + s) / 2, w: b.medianWidth, d: s - n, h: 0.3 })), 0xd8d4c8, { solid: true }));
  scene.add(boxes('boulevard median grass', segments.map(([n, s]) => ({ x: 0, z: (n + s) / 2, w: b.medianWidth - 0.2, d: s - n - 0.2, h: 0.02, y: 0.3 })), LAWN));
  // Double-armed lamps standing in the median (inside its solid kerb, so not solid themselves).
  const lampZ = [-9, -21, -41, -52];
  scene.add(boxes('median lamp posts', lampZ.map((z) => ({ x: 0, z, w: 0.15, d: 0.15, h: 6.5 })), 0x6b6b6b));
  scene.add(boxes('median lamp arms', lampZ.map((z) => ({ x: 0, z, w: 2.6, d: 0.1, h: 0.1, y: 6.4 })), 0x6b6b6b));

  // Buildings.
  const blocks: BoxSpec[] = [
    { x: -26, z: -22, w: 24, d: 16, h: 10, color: WHITE }, // left, near the gate: green pitched roof
    { x: -25, z: -50, w: 22, d: 12, h: 10.5, color: 0xeeeae0 }, // left, further in
    { x: 33, z: -36, w: 14, d: 40, h: 14, color: WHITE }, // right: big four-storey block behind the car park
    { x: 36, z: -9.5, w: 24, d: 9, h: 3.4, color: 0xf3efe6 }, // right, near the wall: long blue-roofed building
  ];
  scene.add(boxes('campus buildings', blocks, 0xffffff, { solid: true }));
  scene.add(single('green roof', gable(-26, -22, 25.2, 17.2, 10, 3.2), lambert({ color: GREEN_ROOF, flatShading: true })));
  scene.add(boxes('blue roof', [{ x: 36, z: -9.5, w: 25.2, d: 10.2, h: 0.35, y: 3.4 }], 0x2f6fae));
  scene.add(single('stair tower', new THREE.CylinderGeometry(2.2, 2.2, 12, 14).translate(-14, 6, -14), lambert({ color: GLASS_BLUE }), { solid: true }));

  // Window bands on the sides that face the boulevard and the gate.
  const bands: BoxSpec[] = [];
  for (const y of [1.0, 4.2, 7.4]) {
    bands.push({ x: -14 + 0.02, z: -22, w: 0.04, d: 13, h: 1.4, y }); // green-roofed building, facing the boulevard
    bands.push({ x: -26, z: -14 + 0.02, w: 20, d: 0.04, h: 1.4, y }); // ... and facing the gate
    bands.push({ x: -25, z: -44 + 0.02, w: 20.8, d: 0.04, h: 1.5, y }); // left block further in
  }
  for (const y of [1.0, 4.4, 7.8, 11.2]) {
    bands.push({ x: 26 - 0.02, z: -36, w: 0.04, d: 38.8, h: 1.5, y }); // big block, facing the car park
    bands.push({ x: 33, z: -16 + 0.02, w: 12.8, d: 0.04, h: 1.5, y }); // ... and facing the gate
  }
  bands.push({ x: 36, z: -5 + 0.02, w: 21, d: 0.04, h: 1.2, y: 1.0 }); // blue-roofed building
  scene.add(boxes('window bands', bands, WINDOWS));

  // Two small red-roofed stalls just inside the wall on the left.
  const stalls: BoxSpec[] = [-18.5, -14].map((x) => ({ x, z: -6, w: 3.5, d: 2.5, h: 2.4 }));
  scene.add(boxes('stalls', stalls, 0xf2f0ea, { solid: true }));
  scene.add(boxes('stall roofs', stalls.map((s) => ({ x: s.x, z: s.z + 0.4, w: s.w + 0.6, d: s.d + 1.2, h: 0.15, y: s.h })), 0xc8322b));

  addFlag(scene, -9.5, -15);
  addStopSign(scene, -7.8, -2.6);
  addTrees(scene);
  addCars(scene);
}

/** Shade trees (solid trunk, leafy crown overhead) and palms, inside and just outside the wall. */
function addTrees(scene: THREE.Scene): void {
  const shade: [number, number][] = [
    [-21, 6], [-33, 9], [-50, 6], [22, 5], [36, 8], [52, 6], // outside the wall
    [-46, -8], [-50, -36], [-10, -38], [-9.5, -26], [50, -28], [52, -52], [46, -1.5], // inside
  ];
  const greens = [0x2f5f2a, 0x3b6e2e, 0x4a7a34, 0x355f30];
  scene.add(boxes('tree trunks', shade.map(([x, z]) => ({ x, z, w: 0.5, d: 0.5, h: 3.4 })), 0x5a4030, { solid: true }));
  const crowns: Placement[] = shade.map(([x, z], i) => ({ x, z, y: 5.2, scale: [3.4 + (i % 3) * 0.5, 2.6, 3.4 + (i % 2) * 0.6], rotY: i, color: greens[i % greens.length] }));
  scene.add(placed('tree crowns', new THREE.IcosahedronGeometry(1, 1), crowns, greens[0], { material: lambert({ flatShading: true }) }));

  const palms: [number, number][] = [[-9.6, -8], [-9.6, -48], [-9.6, -56], [9.6, -8], [9.6, -48], [9.6, -56]];
  scene.add(boxes('palm trunks', palms.map(([x, z]) => ({ x, z, w: 0.35, d: 0.35, h: 6.5 })), 0x8a7356, { solid: true }));
  const fronds: Placement[] = palms.map(([x, z], i) => ({ x, z, y: 6.6, scale: [2.6, 0.9, 2.6], rotY: i * 0.7, color: 0x3f7d2a }));
  scene.add(placed('palm crowns', new THREE.IcosahedronGeometry(1, 0), fronds, 0x3f7d2a, { material: lambert({ flatShading: true }) }));
}

/** Parked cars in the car park, two rows either side of the aisle: solid body, darker cabin on top. */
function addCars(scene: THREE.Scene): void {
  const cars: [number, number, number][] = [
    [10, -35.2, 0xb8bcc2], [13.5, -35.2, 0x2d2f33], [17, -35.2, 0xa8312b], [20.5, -35.2, 0xf2f2f2],
    [11.5, -24.8, 0x2b5c9e], [15, -24.8, 0xe8e8e8], [22, -24.8, 0x9a9ea4],
  ];
  scene.add(boxes('cars', cars.map(([x, z, color]) => ({ x, z, w: 1.8, d: 4.4, h: 0.8, y: 0.25, color })), 0xffffff, { solid: true }));
  scene.add(boxes('car cabins', cars.map(([x, z]) => ({ x, z: z - 0.2, w: 1.6, d: 2.3, h: 0.6, y: 1.05 })), 0x2b3540));
}

/** Flagpole with the Ghana flag. */
function addFlag(scene: THREE.Scene, x: number, z: number): void {
  scene.add(boxes('flagpole', [{ x, z, w: 0.12, d: 0.12, h: 9 }], 0xd0d0d0, { solid: true }));
  const tex = canvasTexture(300, 200, (ctx) => {
    ctx.fillStyle = '#ce1126';
    ctx.fillRect(0, 0, 300, 67);
    ctx.fillStyle = '#fcd116';
    ctx.fillRect(0, 67, 300, 66);
    ctx.fillStyle = '#006b3f';
    ctx.fillRect(0, 133, 300, 67);
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 30 : 12;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.lineTo(150 + r * Math.cos(a), 100 + r * Math.sin(a));
    }
    ctx.closePath();
    ctx.fill();
  });
  const flag = new THREE.PlaneGeometry(1.8, 1.2).translate(x + 0.96, 8.2, z);
  scene.add(single('flag', flag, lambert({ map: tex, color: tex ? 0xffffff : 0xce1126, side: THREE.DoubleSide })));
}

/** A red stop sign just inside the gate on the left, facing incoming traffic. Decoration only. */
function addStopSign(scene: THREE.Scene, x: number, z: number): void {
  const tex = canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(0, 0, 128, 128);
    fitText(ctx, 'STOP', 64, 66, 100, 40, '#ffffff');
  });
  const face = new THREE.CircleGeometry(0.35, 8, Math.PI / 8).translate(x, 2.3, z + 0.04);
  scene.add(single('stop sign', face, lambert({ map: tex, color: tex ? 0xffffff : 0xc0392b })));
  scene.add(single('stop sign pole', mergeGeometries([new THREE.BoxGeometry(0.06, 2.3, 0.06).translate(x, 1.15, z)]), lambert({ color: 0x8a8a8a })));
}

/** A pitched roof: ridge running along x, spanning `spanZ`, rising `rise` above baseY. */
function gable(cx: number, cz: number, lenX: number, spanZ: number, baseY: number, rise: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-spanZ / 2, 0);
  s.lineTo(spanZ / 2, 0);
  s.lineTo(0, rise);
  s.lineTo(-spanZ / 2, 0);
  return new THREE.ExtrudeGeometry(s, { depth: lenX, bevelEnabled: false }).rotateY(Math.PI / 2).translate(cx - lenX / 2, baseY, cz);
}
