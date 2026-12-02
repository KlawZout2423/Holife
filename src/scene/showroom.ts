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
  const officeSolid: BoxSpec[] = [
    // L-shaped oak desk + side return
    { x: deskX, z: deskZ, w: 1.7, d: 0.78, h: 0.75, y: floorY, color: 0x8b5a2b },
    { x: deskX - 0.55, z: deskZ - 0.72, w: 0.6, d: 0.7, h: 0.75, y: floorY, color: 0x8b5a2b },
    // Tall filing cabinet against south wall
    { x: x0 + 0.85, z: z0 + 0.55, w: 0.65, d: 0.52, h: 1.65, y: floorY, color: 0x475569 },
  ];
  scene.add(boxes('showroom office furniture', officeSolid, 0x8b5a2b, { solid: true }));

  // Computer setup (dual monitor, keyboard, mouse, desk lamp, binders, potted plant)
  scene.add(boxes('showroom office computer', [
    // Monitor stand + dual screens
    { x: deskX - 0.22, z: deskZ - 0.18, w: 0.52, d: 0.05, h: 0.34, y: floorY + 0.86, color: 0x111827 },
    { x: deskX + 0.34, z: deskZ - 0.16, w: 0.44, d: 0.05, h: 0.30, y: floorY + 0.86, color: 0x111827 },
    { x: deskX - 0.22, z: deskZ - 0.18, w: 0.10, d: 0.10, h: 0.11, y: floorY + 0.75, color: 0x334155 },
    { x: deskX + 0.34, z: deskZ - 0.16, w: 0.08, d: 0.08, h: 0.11, y: floorY + 0.75, color: 0x334155 },
    // Glowing monitor screens
    { x: deskX - 0.22, z: deskZ - 0.15, w: 0.48, d: 0.01, h: 0.30, y: floorY + 0.88, color: 0x38bdf8 },
    { x: deskX + 0.34, z: deskZ - 0.13, w: 0.40, d: 0.01, h: 0.26, y: floorY + 0.88, color: 0x34d399 },
    // Keyboard & mouse
    { x: deskX - 0.05, z: deskZ + 0.14, w: 0.42, d: 0.14, h: 0.02, y: floorY + 0.75, color: 0x1e293b },
    { x: deskX + 0.28, z: deskZ + 0.14, w: 0.07, d: 0.11, h: 0.02, y: floorY + 0.75, color: 0x1e293b },
    // Desk lamp + binders
    { x: deskX - 0.68, z: deskZ - 0.22, w: 0.14, d: 0.14, h: 0.38, y: floorY + 0.75, color: 0xf59e0b },
    { x: deskX + 0.65, z: deskZ - 0.20, w: 0.22, d: 0.26, h: 0.28, y: floorY + 0.75, color: 0x2563eb },
  ], 0x111827));

  // Office swivel chair + dedicated Seat facing the computer (-z).
  const chairX = deskX;
  const chairZ = deskZ + 0.72;
  const officeChair = boxes('showroom office chair', [
    { x: chairX, z: chairZ, w: 0.52, d: 0.52, h: 0.08, y: floorY + 0.42, color: 0x1e293b },
    { x: chairX, z: chairZ + 0.22, w: 0.50, d: 0.08, h: 0.54, y: floorY + 0.48, color: 0x1e293b },
    { x: chairX, z: chairZ, w: 0.10, d: 0.10, h: 0.42, y: floorY, color: 0x64748b },
  ], 0x1e293b, { solid: true }); // the seat marker needs a solid chair under it
  const agencySeat: Seat = { x: chairX, z: chairZ, y: floorY + 0.50, yaw: 0 }; // faces -z (toward monitor)
  withSeats(officeChair, [agencySeat]);
  scene.add(officeChair);

  // ── 2. Modern Living Lounge (north-west / centre) ────────────────────────────────────────────────
  const lx = x0 + 2.4;
  const lz = z1 - 2.3;
  scene.add(flats('showroom lounge rug', [{ x: lx + 0.4, z: lz - 0.3, w: 3.4, d: 2.6 }], 0xc2b29b, floorY + 0.01));
  const sofa = boxes('showroom lounge sofa', [
    // L-sofa base + back + chaise
    { x: lx, z: lz + 0.65, w: 2.4, d: 0.85, h: 0.40, y: floorY, color: 0x334155 },
    { x: lx, z: lz + 1.0, w: 2.4, d: 0.18, h: 0.42, y: floorY + 0.40, color: 0x334155 },
    { x: lx - 0.8, z: lz - 0.15, w: 0.8, d: 0.85, h: 0.40, y: floorY, color: 0x334155 },
    // Coffee table
    { x: lx + 0.35, z: lz - 0.35, w: 1.1, d: 0.62, h: 0.38, y: floorY, color: 0x9a6b3f },
    // Media console & wall TV
    { x: lx + 0.4, z: lz - 1.55, w: 1.8, d: 0.42, h: 0.48, y: floorY, color: 0x6b4423 },
  ], 0x334155, { solid: true });
  const loungeSeats: Seat[] = [
    { x: lx - 0.45, z: lz + 0.90, y: floorY + 0.42, yaw: 0 },
    { x: lx + 0.45, z: lz + 0.90, y: floorY + 0.42, yaw: 0 },
  ];
  withSeats(sofa, loungeSeats);
  scene.add(sofa);
  // Flatscreen TV + cushions + indoor plant
  scene.add(boxes('showroom lounge decor', [
    { x: lx + 0.4, z: lz - 1.55, w: 1.35, d: 0.06, h: 0.78, y: floorY + 0.62, color: 0x0f172a },
    { x: lx - 0.7, z: lz + 0.72, w: 0.35, d: 0.16, h: 0.30, y: floorY + 0.40, color: 0xf59e0b },
    { x: lx + 0.7, z: lz + 0.72, w: 0.35, d: 0.16, h: 0.30, y: floorY + 0.40, color: 0x10b981 },
    // Potted plant near entrance/lounge
    { x: x0 + 0.65, z: z1 - 0.65, w: 0.42, d: 0.42, h: 0.44, y: floorY, color: 0xb45309 },
    { x: x0 + 0.65, z: z1 - 0.65, w: 0.56, d: 0.56, h: 0.75, y: floorY + 0.44, color: 0x2f7d4f },
  ], 0x10b981));

  // ── 3. Kitchenette (back-south corner, under/beside loft) ────────────────────────────────────────
  const kx = x1 - 1.6;
  const kz = z0 + 1.0;
  scene.add(boxes('showroom kitchen', [
    { x: kx, z: kz, w: 2.6, d: 0.7, h: 0.88, y: floorY, color: 0xe2e8f0 },
    { x: x1 - 0.75, z: kz + 1.1, w: 0.7, d: 0.7, h: 1.68, y: floorY, color: 0x94a3b8 }, // fridge
  ], 0xe2e8f0, { solid: true }));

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
    // Bed frame + headboard
    { x: bedX, z: bedZ, w: 1.6, d: 2.05, h: 0.34, y: loftY, color: 0x7c4d2b },
    { x: bedX, z: bedZ + 0.98, w: 1.65, d: 0.10, h: 1.05, y: loftY, color: 0x5c3820 },
    // Duvet + pillows
    { x: bedX, z: bedZ - 0.12, w: 1.52, d: 1.65, h: 0.18, y: loftY + 0.34, color: 0xe2e8f0 },
    { x: bedX - 0.35, z: bedZ + 0.72, w: 0.55, d: 0.32, h: 0.12, y: loftY + 0.52, color: 0xf8fafc },
    { x: bedX + 0.35, z: bedZ + 0.72, w: 0.55, d: 0.32, h: 0.12, y: loftY + 0.52, color: 0xf8fafc },
    // Bedside table + warm lamp
    { x: bedX - 1.05, z: bedZ + 0.72, w: 0.44, d: 0.44, h: 0.50, y: loftY, color: 0x8b5a2b },
    { x: bedX - 1.05, z: bedZ + 0.72, w: 0.18, d: 0.18, h: 0.32, y: loftY + 0.50, color: 0xfde047 },
    // Study desk + laptop
    { x: x1 - 0.85, z: z0 + 2.0, w: 0.70, d: 1.35, h: 0.74, y: loftY, color: 0x8b5a2b },
    { x: x1 - 0.85, z: z0 + 2.0, w: 0.28, d: 0.38, h: 0.03, y: loftY + 0.74, color: 0x1e293b },
    // Built-in wardrobe
    { x: x1 - 0.65, z: cz + 0.2, w: 0.65, d: 1.4, h: 2.1, y: loftY, color: 0xd6d3d1 },
    // Balcony glass railing along loft edge
    { x: loftX0 + 0.04, z: z0 + 2.0, w: 0.06, d: 3.6, h: 0.95, y: loftY, color: 0x475569 },
  ], 0x8b5a2b);
  const loftSeat: Seat = { x: bedX, z: bedZ - 0.82, y: loftY + 0.50, yaw: Math.PI };
  // The bed is upstairs, so its visible mesh is non-solid; this small invisible box gives the seat a support
  // without turning the whole loft into a ground-floor obstacle.
  scene.add(blockers('showroom loft seat support', [{ x: loftSeat.x, z: loftSeat.z, w: 0.55, d: 0.3, h: 0.4, y: loftY }]));
  withSeats(loftFurn, [loftSeat]);
  scene.add(loftFurn);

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
