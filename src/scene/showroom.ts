/**
 * Poly Road Modern Hostel & Housing Agency ("Ho Living"):
 * A 2-level modern architectural show-building on the east side of Poly Road (clear of OSM buildings and Mirage),
 * featuring:
 *  - Ground Floor: Decorated Housing Agency Office (L-desk, dual monitor, keyboard/mouse, lamp, binders,
 *    filing cabinet, seated worker spot), Modern Living Lounge (sofa, rug, coffee table, TV, plants), Kitchenette.
 *  - Intentional Floating Staircase: 12 walkable timber treads + landing + glass/steel balustrade climbing to 2.65 m.
 *  - Upper Loft Bedroom: Cozy modern bed, headboard, duvet/pillows, bedside lamps, study desk + laptop, wardrobe.
 *  - Double-height indoor space so FollowCamera works cleanly on stairs and loft, plus curated Room Camera presets.
 */
import * as THREE from 'three';
import { blockers, boxes, flats, lambert, single, withSeats, type BoxSpec, type Seat } from './kit.ts';
import { INSIDE } from './interiors.ts';
import { PROP_MODELS, RealProps } from './realProps.ts';

/** Centre & dimensions of the Ho Living showroom building (east side of Poly Road, z = 420). */
export const SHOWROOM = {
  cx: 31.5,
  cz: 420,
  w: 10.4, // along x: 26.3 .. 36.7
  d: 11.6, // along z: 414.2 .. 425.8
  floorY: INSIDE.floor,
  loftY: 2.65,
  roofY: 5.8,
  /** Agent Kojo stands just outside the glass entrance facing Poly Road (-x). */
  agentPos: { x: 24.4, z: 420.2, faceX: 16.0, faceZ: 420.2 },
  /** Architectural corner camera presets inside the showroom. */
  cameras: [
    {
      name: 'Agency & Lounge',
      pos: { x: 27.1, y: 2.35, z: 415.0 },
      look: { x: 33.5, y: 1.05, z: 422.5 },
    },
    {
      name: 'Floating Staircase',
      pos: { x: 27.2, y: 2.55, z: 424.8 },
      look: { x: 34.8, y: 1.85, z: 419.5 },
    },
    {
      name: 'Upper Loft Bedroom',
      pos: { x: 31.4, y: 4.55, z: 415.2 },
      look: { x: 34.8, y: 3.35, z: 422.8 },
    },
  ],
} as const;

export interface ShowroomInfo {
  agencySeat: Seat;
  loftSeat: Seat;
  loungeSeats: Seat[];
}

function quadRing(x0: number, z0: number, x1: number, z1: number): number[] {
  return [x0, z0, x1, z0, x1, z1, x0, z1];
}

function floorMesh(name: string, specs: readonly BoxSpec[], color: number, solid = false): THREE.InstancedMesh {
  const m = boxes(name, specs, color, { solid });
  m.userData.floor = true;
  return m;
}

export function buildShowroom(scene: THREE.Scene): ShowroomInfo {
  const { cx, cz, w, d, floorY, loftY, roofY } = SHOWROOM;
  const x0 = cx - w / 2; // 26.3 (front facing Poly Road)
  const x1 = cx + w / 2; // 36.7 (back)
  const z0 = cz - d / 2; // 414.2 (south)
  const z1 = cz + d / 2; // 425.8 (north)
  const wt = 0.22; // wall thickness

  // Keep trees off the showroom plot & forecourt apron.
  const keepClear = new THREE.Object3D();
  keepClear.name = 'showroom treesOut';
  keepClear.userData.treesOut = [quadRing(x0 - 3.5, z0 - 2.0, x1 + 1.5, z1 + 2.0)];
  scene.add(keepClear);

  // Register double-height indoor space so FollowCamera stays clear on stairs and upper loft.
  const indoors = new THREE.Object3D();
  indoors.name = 'showroom indoors';
  indoors.userData.indoors = [{ ring: quadRing(x0 + wt, z0 + wt, x1 - wt, z1 - wt), floor: floorY, ceiling: roofY - 0.15 }];
  scene.add(indoors);

  // Paved forecourt & entry step.
  scene.add(floorMesh('showroom forecourt', [{ x: x0 - 1.6, z: cz, w: 3.4, d: d + 1.2, h: 0.05, y: 0 }], 0x9c968d));
  scene.add(floorMesh('showroom entry step', [{ x: x0 - 0.35, z: cz, w: 0.9, d: 2.8, h: floorY, y: 0 }], 0xb8b0a4));

  // Ground floor slab (warm terrazzo / light oak base).
  scene.add(floorMesh('showroom ground floor', [{ x: cx, z: cz, w: w - wt, d: d - wt, h: floorY, y: 0 }], 0xd8cbb8));

  // Exterior walls with a wide 2.4 m glass-framed entrance on the west (-x) front.
  const doorHalf = 1.2;
  const doorH = 2.4;
  const wallSpecs: BoxSpec[] = [
    // Back wall (+x)
    { x: x1 - wt / 2, z: cz, w: wt, d, h: roofY, y: 0 },
    // South wall (-z)
    { x: cx, z: z0 + wt / 2, w: w, d: wt, h: roofY, y: 0 },
    // North wall (+z)
    { x: cx, z: z1 - wt / 2, w: w, d: wt, h: roofY, y: 0 },
    // Front wall (-x) south of entrance
    { x: x0 + wt / 2, z: (z0 + (cz - doorHalf)) / 2, w: wt, d: cz - doorHalf - z0, h: roofY, y: 0 },
    // Front wall (-x) north of entrance
    { x: x0 + wt / 2, z: (z1 + (cz + doorHalf)) / 2, w: wt, d: z1 - (cz + doorHalf), h: roofY, y: 0 },
  ];
  // Transom above entrance door (non-solid so 2D ground colliders don't block the doorway).
  scene.add(boxes('showroom transom', [
    { x: x0 + wt / 2, z: cz, w: wt, d: doorHalf * 2, h: roofY - doorH, y: doorH },
  ], 0xf2ede4));
  const wallsMesh = boxes('showroom walls', wallSpecs, 0xf2ede4, { solid: true });
  wallsMesh.userData.solidRings = [
    quadRing(x1 - wt, z0, x1, z1),
    quadRing(x0, z0, x1, z0 + wt),
    quadRing(x0, z1 - wt, x1, z1),
    quadRing(x0, z0, x0 + wt, cz - doorHalf),
    quadRing(x0, cz + doorHalf, x0 + wt, z1),
  ];
  wallsMesh.userData.occluders = wallsMesh.userData.solidRings.map((ring: number[]) => ({ ring, top: roofY }));
  scene.add(wallsMesh);

  // Modern timber cladding accent + roof overhang + fascia sign.
  scene.add(boxes('showroom timber trim', [
    { x: x0 - 0.04, z: z0 + 1.6, w: 0.08, d: 2.6, h: roofY - 0.4, y: 0.2 },
    { x: x0 - 0.04, z: z1 - 1.6, w: 0.08, d: 2.6, h: roofY - 0.4, y: 0.2 },
    { x: cx, z: cz, w: w + 0.8, d: d + 0.8, h: 0.28, y: roofY },
    { x: x0 - 0.45, z: cz, w: 0.9, d: 3.4, h: 0.14, y: doorH + 0.1 },
  ], 0x7c4d2b));

  // Glass storefront windows (decorative, non-solid).
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.38 });
  scene.add(boxes('showroom glass', [
    { x: x0 + wt / 2, z: z0 + 2.4, w: 0.06, d: 1.8, h: 2.0, y: 0.9 },
    { x: x0 + wt / 2, z: z1 - 2.4, w: 0.06, d: 1.8, h: 2.0, y: 0.9 },
  ], 0x93c5fd, { material: glassMat }));

  // ── 1. Housing Agency Office Zone (front-south corner) ───────────────────────────────────────────
  const deskX = x0 + 2.2;
  const deskZ = z0 + 2.1;
  // Real models (realProps.ts) where there are any, standing in invisible solid boxes. A yaw of 0 faces -z.
  const real = new RealProps();
  const [SOUTH, WEST] = [Math.PI, Math.PI / 2]; // facing +z, facing -x
  const officeSolid: BoxSpec[] = [
    // L-shaped desk + side return
    { x: deskX, z: deskZ, w: 1.7, d: 0.78, h: 0.75, y: floorY },
    { x: deskX - 0.55, z: deskZ - 0.72, w: 0.6, d: 0.7, h: 0.75, y: floorY },
  ];
  scene.add(blockers('showroom office desk', officeSolid));
  real.fill('table', { x: deskX, z: deskZ, y: floorY, w: 1.7, h: 0.75, d: 0.78 });
  real.fill('table', { x: deskX - 0.55, z: deskZ - 0.72, y: floorY, rotY: WEST, w: 0.7, h: 0.75, d: 0.6 });
  // Tall steel filing cabinet against the south wall: four drawers with their handles.
  const cab = { x: x0 + 0.85, z: z0 + 0.55 };
  scene.add(boxes('showroom filing cabinet', [{ ...cab, w: 0.65, d: 0.52, h: 1.65, y: floorY, color: 0x56657a }], 0x56657a, { solid: true }));
  scene.add(boxes('showroom filing cabinet drawers', [0, 1, 2, 3].flatMap((k) => [
    { x: cab.x, z: cab.z + 0.264, w: 0.59, d: 0.012, h: 0.375, y: floorY + 0.05 + k * 0.395, color: 0x66778e },
    { x: cab.x, z: cab.z + 0.28, w: 0.16, d: 0.025, h: 0.025, y: floorY + 0.3 + k * 0.395, color: 0xc9ced6 },
  ]), 0x66778e));

  // On the desk: two monitors, the keyboard and mouse, and a stack of binders.
  real.add('monitor', { x: deskX - 0.24, z: deskZ - 0.2, y: floorY + 0.75, rotY: SOUTH + 0.12 });
  real.add('monitor', { x: deskX + 0.32, z: deskZ - 0.2, y: floorY + 0.75, rotY: SOUTH - 0.2 });
  scene.add(boxes('showroom office computer', [
    { x: deskX - 0.05, z: deskZ + 0.14, w: 0.42, d: 0.14, h: 0.02, y: floorY + 0.75, color: 0x1e293b },
    { x: deskX + 0.28, z: deskZ + 0.14, w: 0.07, d: 0.11, h: 0.02, y: floorY + 0.75, color: 0x1e293b },
  ], 0x111827));
  for (let k = 0; k < 4; k++) real.add('binder', { x: deskX + 0.62, z: deskZ + 0.12, y: floorY + 0.75 + k * PROP_MODELS.binder.size[1], rotY: 0.2 - k * 0.13 });

  // The worker's chair + dedicated Seat facing the computer (-z).
  const chairX = deskX;
  const chairZ = deskZ + 0.72;
  const officeChair = blockers('showroom office chair', [{ x: chairX, z: chairZ, w: 0.52, d: 0.52, h: 0.46, y: floorY }]); // the seat marker needs something solid under it
  real.add('chair', { x: chairX, z: chairZ, y: floorY, rotY: 0, tint: 0x3a4250 });
  const agencySeat: Seat = { x: chairX, z: chairZ, y: floorY + 0.46, yaw: 0 }; // faces -z (toward monitor)
  withSeats(officeChair, [agencySeat]);
  scene.add(officeChair);

  // ── 2. Modern Living Lounge (north-west / centre) ────────────────────────────────────────────────
  const lx = x0 + 2.4;
  const lz = z1 - 2.3;
  scene.add(flats('showroom lounge rug', [{ x: lx + 0.4, z: lz - 0.3, w: 3.4, d: 2.6 }], 0xc2b29b, floorY + 0.01));
  const sofa = blockers('showroom lounge sofa', [
    { x: lx, z: lz + 1.07, w: 2.2, d: 0.86, h: 0.42, y: floorY },
    { x: lx + 0.35, z: lz - 0.55, w: 1.1, d: 0.62, h: 0.38, y: floorY }, // coffee table, room to stand up in front of the sofa
    { x: lx + 0.4, z: lz - 1.55, w: 1.8, d: 0.46, h: 0.5, y: floorY }, // media console
  ]);
  real.fill('sofa', { x: lx, z: lz + 1.07, y: floorY, w: 2.2, h: 0.8, d: 0.86 });
  real.fill('bench', { x: lx + 0.35, z: lz - 0.55, y: floorY, w: 1.1, h: 0.38, d: 0.62 });
  real.fill('counter', { x: lx + 0.4, z: lz - 1.55, y: floorY, rotY: SOUTH, w: 1.8, h: 0.5, d: 0.46 });
  const loungeSeats: Seat[] = [
    { x: lx - 0.45, z: lz + 0.97, y: floorY + 0.45, yaw: 0 }, // on the cushions, clear of the backrest
    { x: lx + 0.45, z: lz + 0.97, y: floorY + 0.45, yaw: 0 },
  ];
  withSeats(sofa, loungeSeats);
  scene.add(sofa);
  // A flat television on the console, cushions, magazines on the table and a potted aloe by the entrance.
  real.add('flatTv', { x: lx + 0.4, z: lz - 1.57, y: floorY + 0.5, rotY: SOUTH, scale: 1.3 });
  real.add('pillows', { x: lx + 0.62, z: lz + 1.18, y: floorY + 0.42, scale: 0.7 });
  real.add('plant', { x: x0 + 0.65, z: z1 - 0.65, y: floorY, scale: 3.2 });

  // ── 3. Kitchenette (back-south corner, under/beside loft) ────────────────────────────────────────
  const kx = x1 - 1.6;
  const kz = z0 + 1.0;
  scene.add(blockers('showroom kitchen counter', [{ x: kx, z: kz, w: 2.6, d: 0.7, h: 0.88, y: floorY }]));
  real.fill('counter', { x: kx, z: kz, y: floorY, rotY: SOUTH, w: 2.6, h: 0.88, d: 0.7 });
  real.add('pot', { x: kx - 0.5, z: kz, y: floorY + 0.88, scale: 1.3, rotY: 0.6 });
  // The fridge, its freezer door above and its handles (no library has a plain one).
  const fridge = { x: x1 - 0.75, z: kz + 1.1 };
  scene.add(boxes('showroom fridge', [{ ...fridge, w: 0.66, d: 0.7, h: 1.68, y: floorY, color: 0xb9c0c8 }], 0xb9c0c8, { solid: true }));
  scene.add(boxes('showroom fridge doors', [
    { x: fridge.x - 0.35, z: fridge.z, w: 0.04, d: 0.68, h: 1.12, y: floorY + 0.06, color: 0xd5dae0 },
    { x: fridge.x - 0.35, z: fridge.z, w: 0.04, d: 0.68, h: 0.46, y: floorY + 1.2, color: 0xd5dae0 },
    { x: fridge.x - 0.385, z: fridge.z + 0.27, w: 0.03, d: 0.03, h: 0.42, y: floorY + 0.72, color: 0x6b7280 },
    { x: fridge.x - 0.385, z: fridge.z + 0.27, w: 0.03, d: 0.03, h: 0.24, y: floorY + 1.24, color: 0x6b7280 },
  ], 0xd5dae0));

  // ── 4. Intentional Floating Staircase (climbs +z along x ≈ 32.0 from z=418.2 to z=423.0) ──────────
  const stairX = cx + 0.4;
  const stairW = 1.3;
  const steps = 12;
  const stepZ0 = z0 + 4.0;
  const stepRun = 0.38;
  const stepRise = (loftY - floorY) / steps;
  const stairSpecs: BoxSpec[] = [];
  for (let i = 0; i < steps; i++) {
    stairSpecs.push({
      x: stairX,
      z: stepZ0 + i * stepRun,
      w: stairW,
      d: stepRun + 0.04,
      h: 0.10,
      y: floorY + (i + 1) * stepRise - 0.10,
      color: 0x9a6b3f,
    });
  }
  scene.add(floorMesh('showroom stairs', stairSpecs, 0x9a6b3f));
  // Steel stringer & glass handrail along stair (-x side)
  scene.add(boxes('showroom stair rail', [
    { x: stairX - stairW / 2 - 0.04, z: stepZ0 + (steps * stepRun) / 2, w: 0.05, d: steps * stepRun, h: 0.9, y: floorY + 0.8, color: 0x334155 },
  ], 0x334155));

  // ── 5. Upper Loft / Modern Hostel Bedroom (east half, x = 32.8..36.4, z = 414.4..425.6) ──────────
  const loftX0 = cx + 1.1; // 32.6
  const loftW = x1 - wt - loftX0;
  const loftCx = (loftX0 + x1 - wt) / 2;
  scene.add(floorMesh('showroom loft floor', [{ x: loftCx, z: cz, w: loftW, d: d - wt * 2, h: 0.16, y: loftY - 0.16 }], 0xcbb799));

  // Modern Bed + headboard + duvet + pillows + bedside tables + study desk + wardrobe
  const bedX = x1 - 1.35;
  const bedZ = z1 - 1.65;
  const loftFurn = boxes('showroom loft furniture', [
    { x: x1 - 0.85, z: z0 + 2.0, w: 0.28, d: 0.38, h: 0.03, y: loftY + 0.74, color: 0x1e293b }, // a closed laptop on the desk
    // Balcony glass railing along loft edge
    { x: loftX0 + 0.04, z: z0 + 2.0, w: 0.06, d: 3.6, h: 0.95, y: loftY, color: 0x475569 },
  ], 0x8b5a2b);
  real.fill('bed', { x: bedX, z: bedZ, y: loftY, w: 1.6, h: 1.05, d: 2.05 });
  real.add('stool', { x: bedX - 1.05, z: bedZ + 0.72, y: loftY }); // by the bed
  for (const [k, name] of (['bookHardcover', 'magazine'] as const).entries()) real.add(name, { x: bedX - 1.07 + k * 0.05, z: bedZ + 0.72, y: loftY + PROP_MODELS.stool.size[1] });
  real.fill('table', { x: x1 - 0.85, z: z0 + 2.0, y: loftY, rotY: WEST, w: 1.35, h: 0.74, d: 0.7 }); // study desk
  real.fill('wardrobe', { x: x1 - 0.65, z: cz + 0.2, y: loftY, rotY: WEST, w: 1.4, h: 2.1, d: 0.65 });
  const loftSeat: Seat = { x: bedX, z: bedZ - 0.82, y: loftY + 0.50, yaw: 0 }; // on the foot of the bed, facing away from its head
  // The bed is upstairs, so its visible mesh is non-solid; this small invisible box gives the seat a support
  // without turning the whole loft into a ground-floor obstacle.
  scene.add(blockers('showroom loft seat support', [{ x: loftSeat.x, z: loftSeat.z, w: 0.55, d: 0.3, h: 0.4, y: loftY }]));
  withSeats(loftFurn, [loftSeat]);
  scene.add(loftFurn);

  real.addTo(scene, 'showroom', 60);

  // Fascia sign outside above the door
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 1024, 128);
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 48px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('HO LIVING · HOSTEL & AGENCY', 512, 64);
      const tex = new THREE.CanvasTexture(canvas);
      const board = new THREE.PlaneGeometry(3.8, 0.56).rotateY(-Math.PI / 2).translate(x0 - 0.08, doorH + 0.55, cz);
      scene.add(single('showroom sign', board, new THREE.MeshBasicMaterial({ map: tex })));
    }
  }

  return { agencySeat, loftSeat, loungeSeats };
}
