// Compound walls round the houses in town, as most homes in Ho have: a block wall a couple of metres out from
// the house, with a gate towards the nearest road, a black polytank on a stand in a back corner (yellow water
// gallons under it), and washing on a line down one side. [osm] the houses; [guess] everything here (see STREET.compound in layout.ts).
//
// planCompounds() decides (testable on its own); buildCompounds() draws them: a few draw calls for the whole town.
import * as THREE from 'three';
import type { Rect } from '../collision.ts';
import { distanceToRing, pointInRing, shoelace, type Ring } from '../walls.ts';
import { approachRoads } from './approach.ts';
import type { Footprint } from './footprints.ts';
import { roadDistance, type RoadLine } from './grounds.ts';
import { seeded, type BoxSpec, type Placement } from './kit.ts';
import { APPROACH, BOUNDS, STREET } from './layout.ts';
import { OSM_CAMPUS } from './osmData.ts';
import { roadNear, type StreetBatches } from './market.ts';
import { alongYaw, StaticBatch, UNIT_BOX, washingLines, type Washing } from './props.ts';
import { blockMaterial, plasterMaterial } from './nature.ts';

export interface Compound {
  houseId: number;
  /** The middle of the compound. */
  cx: number;
  cz: number;
  /** The wall's centreline: four corners, as a ring. */
  outline: number[];
  /** The two ends of the gate opening, [ax, az, bx, bz], on the wall's centreline. */
  gate: [number, number, number, number];
  /** Inside the walkable world: solid, and the tests walk through its gate. */
  walkable: boolean;
  margin: number;
  colour: number;
  tank: { x: number; z: number; yaw: number } | null;
  line: { ax: number; az: number; bx: number; bz: number } | null;
}

const WALL_COLOURS = [0xb3aea5, 0xa9a49a, 0xb3aea5, 0xe8dcc0, 0xefefe8, 0xd9b77a, 0xc5d6b0, 0xe2bfb5, 0xbfd2dc]; // raw block more than any paint
const GATE_COLOURS = [0x1f3a5f, 0x2d2d2d, 0x6b1f1f, 0x2f5d3a, 0x1f3a5f];
/** The bare-block greys in WALL_COLOURS: those walls get the sandcrete photo, the rest painted plaster. */
const BARE_BLOCK = new Set([0xb3aea5, 0xa9a49a]);

type Pt = [number, number];

/**
 * A compound for every town house that has room for one: tries each margin in STREET.compound.margins and keeps
 * the first whose wall misses every road, every other house and compound, anything solid in `solids`, and the
 * campus. The gate goes in the side nearest a road where it opens onto clear ground both ways.
 */
export function planCompounds(buildings: readonly Footprint[], roads: readonly RoadLine[], solids: readonly Rect[]): Compound[] {
  const S = STREET.compound;
  const rand = seeded(808);
  const reach = 60; // past the walkable world: town seen from it, up to the fog
  const b = BOUNDS;
  const out: Compound[] = [];
  const keepOff: Pt[] = []; // in front of every gate so far: later walls stay clear of these
  // Poly Road and its side roads with their earth walkways: a public strip no compound wall stands on.
  const walkways: RoadLine[] = approachRoads().map(([line, width]) => ({ line, width: width + 2 * APPROACH.shoulder, color: 0, layer: 0 }));
  for (const f of [...buildings].sort((p, q) => p.id - q.id)) {
    const r = f.roofRect;
    if (f.campus || !r || f.name || f.kind !== 'yes') continue;
    if (Math.abs(shoelace(f.ring)) / 2 > S.maxArea) continue;
    if (r.cx < b.minX - reach || r.cx > b.maxX + reach || r.cz < b.minZ - reach || r.cz > b.maxZ + reach) continue;
    const box = { minX: r.cx - r.halfL - 4, maxX: r.cx + r.halfL + 4, minZ: r.cz - r.halfL - 4, maxZ: r.cz + r.halfL + 4 };
    const near = {
      houses: buildings.filter((o) => o !== f && ringBoxNear(o.ring, box)),
      roads: roads.filter((rd) => roadNear(rd, box, 2)),
      solids: solids.filter((s) => s.minX < box.maxX && s.maxX > box.minX && s.minZ < box.maxZ && s.maxZ > box.minZ),
      compounds: out.filter((c) => ringBoxNear(c.outline, box)),
      walkways: walkways.filter((rd) => roadNear(rd, box, 2)),
    };
    const gates = keepOff.filter(([x, z]) => x > box.minX - 2 && x < box.maxX + 2 && z > box.minZ - 2 && z < box.maxZ + 2);
    for (const m of S.margins) {
      const c = tryCompound(f, m, near, gates, rand);
      if (!c) continue;
      out.push(c);
      const [ax, az, bx, bz] = c.gate;
      const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
      const [nx, nz] = outward(c, mx, mz, ax, az, bx, bz);
      for (const d of [0, 0.7, 1.4, 2.1]) keepOff.push([mx + nx * d, mz + nz * d]);
      break;
    }
  }
  return out;
}

interface Near {
  houses: Footprint[];
  roads: RoadLine[];
  solids: Rect[];
  compounds: Compound[];
  walkways: RoadLine[];
}

function tryCompound(f: Footprint, m: number, near: Near, keepOff: readonly Pt[], rand: () => number): Compound | null {
  const S = STREET.compound;
  const { cx, cz, ux, uz, halfL, halfW } = f.roofRect!;
  const [wx, wz] = [-uz, ux];
  const [L, W] = [halfL + m, halfW + m];
  const at = (a: number, b: number): Pt => [cx + ux * a + wx * b, cz + uz * a + wz * b];
  const corners = [at(L, W), at(L, -W), at(-L, -W), at(-L, W)];
  const outline = corners.flat();

  // The wall itself.
  for (let i = 0; i < 4; i++) {
    const [p, q] = [corners[i], corners[(i + 1) % 4]];
    const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.4);
    for (let k = 0; k <= n; k++) {
      const [x, z] = [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n];
      if (!clearOfAll(x, z, 0.6, near) || roadDistance(near.roads, x, z) < 0.5 || roadDistance(near.walkways, x, z) < 0.2 || pointInRing(x, z, OSM_CAMPUS)) return null;
      if (pointInRing(x, z, f.ring) || distanceToRing(x, z, f.ring) < 1.0 || !offApron(f, x, z)) return null;
      if (keepOff.some(([kx, kz]) => Math.hypot(x - kx, z - kz) < 0.9)) return null;
    }
  }
  for (const c of near.compounds) for (let i = 0; i < 8; i += 2) if (pointInRing(c.outline[i], c.outline[i + 1], outline)) return null;

  // The gate: in the side nearest a road, with room to walk in and out.
  const sides = [0, 1, 2, 3]
    .map((i) => {
      const [p, q] = [corners[i], corners[(i + 1) % 4]];
      const mid: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      return { i, p, q, mid, len: Math.hypot(q[0] - p[0], q[1] - p[1]), road: roadDistance(near.roads, mid[0], mid[1]) };
    })
    .sort((a, c) => a.road - c.road);
  for (const side of sides) {
    const gap = side.len >= 7 ? S.gate : side.len >= 3.2 ? S.smallGate : 0;
    if (!gap) continue;
    const [dx, dz] = [(side.q[0] - side.p[0]) / side.len, (side.q[1] - side.p[1]) / side.len];
    const [mx, mz] = side.mid;
    const [ax, az, bx, bz] = [mx - (dx * gap) / 2, mz - (dz * gap) / 2, mx + (dx * gap) / 2, mz + (dz * gap) / 2];
    const probe: Compound = { houseId: f.id, cx, cz, outline, gate: [ax, az, bx, bz], walkable: false, margin: m, colour: 0, tank: null, line: null };
    const [nx, nz] = outward(probe, mx, mz, ax, az, bx, bz);
    const inner: Pt = [mx - nx * 0.9, mz - nz * 0.9];
    const outer: Pt[] = [[mx + nx * 0.7, mz + nz * 0.7], [mx + nx * 1.4, mz + nz * 1.4]];
    if (pointInRing(inner[0], inner[1], f.ring) || distanceToRing(inner[0], inner[1], f.ring) < 0.5 || !clearOfAll(inner[0], inner[1], 0.5, near)) continue;
    if (outer.some(([x, z]) => !clearOfAll(x, z, 0.5, near) || near.compounds.some((c) => pointInRing(x, z, c.outline) || distanceToRing(x, z, c.outline) < 0.5))) continue;
    const walkable = corners.every(([x, z]) => x > BOUNDS.minX + 1 && x < BOUNDS.maxX - 1 && z > BOUNDS.minZ + 1 && z < BOUNDS.maxZ - 1);
    const c: Compound = { ...probe, walkable, colour: WALL_COLOURS[Math.floor(rand() * WALL_COLOURS.length)] };
    c.tank = m >= 2.2 && rand() < 0.6 ? placeTank(f, corners, side.mid, near) : null;
    c.line = m >= 1.7 && rand() < 0.55 ? placeLine(f, m, side.i, near) : null;
    return c;
  }
  return null;
}

/** Off every nearby house (by `gap`) and the ground in front of its door, out of anything solid and every other compound. */
function clearOfAll(x: number, z: number, gap: number, near: Near): boolean {
  for (const h of near.houses) {
    if (pointInRing(x, z, h.ring) || distanceToRing(x, z, h.ring) < gap) return false;
    if (!offApron(h, x, z)) return false;
  }
  for (const s of near.solids) if (x > s.minX - gap && x < s.maxX + gap && z > s.minZ - gap && z < s.maxZ + gap) return false;
  for (const c of near.compounds) if (pointInRing(x, z, c.outline) || distanceToRing(x, z, c.outline) < 0.5) return false;
  return true;
}

/** Not on the ground in front of the house's door (0.3 m round it too), if it has one. */
function offApron(f: Footprint, x: number, z: number): boolean {
  const a = f.interior?.apron;
  return !a || (!pointInRing(x, z, a) && distanceToRing(x, z, a) >= 0.3);
}

/** Unit normal of the gate line pointing out of the compound. */
function outward(c: Compound, mx: number, mz: number, ax: number, az: number, bx: number, bz: number): Pt {
  let [nx, nz] = [-(bz - az), bx - ax];
  const len = Math.hypot(nx, nz);
  [nx, nz] = [nx / len, nz / len];
  return (mx - c.cx) * nx + (mz - c.cz) * nz < 0 ? [-nx, -nz] : [nx, nz];
}

/** The polytank stand in the corner farthest from the gate that has room, 0.95 m in from both walls. */
function placeTank(f: Footprint, corners: Pt[], gate: Pt, near: Near): Compound['tank'] {
  const { cx, cz, ux, uz } = f.roofRect!;
  const order = [...corners].sort((a, b) => Math.hypot(b[0] - gate[0], b[1] - gate[1]) - Math.hypot(a[0] - gate[0], a[1] - gate[1]));
  for (const [x0, z0] of order) {
    const [dx, dz] = [cx - x0, cz - z0];
    // Step in along the house's own axes, towards the middle.
    const su = Math.sign(dx * ux + dz * uz);
    const sw = Math.sign(dx * -uz + dz * ux);
    const [x, z] = [x0 + (ux * su - uz * sw) * 0.95, z0 + (uz * su + ux * sw) * 0.95];
    if (pointInRing(x, z, f.ring) || distanceToRing(x, z, f.ring) < 0.95 || !offApron(f, x, z) || !clearOfAll(x, z, 0.8, near)) continue;
    return { x, z, yaw: alongYaw(ux, uz) };
  }
  return null;
}

/** A washing line down the middle of a long side's yard (not the gate's), about three quarters of the house long. */
function placeLine(f: Footprint, m: number, gateSide: number, near: Near): Compound['line'] {
  const { cx, cz, ux, uz, halfL, halfW } = f.roofRect!;
  if (halfL * 1.5 < 2.5) return null;
  const [wx, wz] = [-uz, ux];
  // Sides 0 and 2 run across the house (constant u); 3 and 1 are the long sides at +W and -W.
  for (const [side, sw] of [[3, 1], [1, -1]] as const) {
    if (side === gateSide) continue;
    const off = sw * (halfW + m * 0.5);
    const [ax, az] = [cx - ux * halfL * 0.75 + wx * off, cz - uz * halfL * 0.75 + wz * off];
    const [bx, bz] = [cx + ux * halfL * 0.75 + wx * off, cz + uz * halfL * 0.75 + wz * off];
    let ok = true;
    for (let t = 0; t <= 1 && ok; t += 0.1) {
      const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
      ok = !pointInRing(x, z, f.ring) && distanceToRing(x, z, f.ring) >= 0.5 && offApron(f, x, z) && clearOfAll(x, z, 0.4, near);
    }
    if (ok) return { ax, az, bx, bz };
  }
  return null;
}

const ringBoxNear = (ring: readonly number[], r: Rect): boolean => {
  for (let i = 0; i < ring.length; i += 2) if (ring[i] > r.minX - 8 && ring[i] < r.maxX + 8 && ring[i + 1] > r.minZ - 8 && ring[i + 1] < r.maxZ + 8) return true;
  return false;
};

/** A rectangle along a wall: from (ax, az) to (bx, bz), `t` thick, `ext` longer at each end. */
function strip(ax: number, az: number, bx: number, bz: number, t: number, ext = 0): number[] {
  const len = Math.hypot(bx - ax, bz - az);
  const [dx, dz] = [(bx - ax) / len, (bz - az) / len];
  const [nx, nz] = [-dz * (t / 2), dx * (t / 2)];
  const [px, pz, qx, qz] = [ax - dx * ext, az - dz * ext, bx + dx * ext, bz + dz * ext];
  return [px + nx, pz + nz, qx + nx, qz + nz, qx - nx, qz - nz, px - nx, pz - nz];
}

/**
 * Adds every compound's walls, piers, gates, polytanks and line poles to the street's batch (one draw call
 * for the lot). Walls in the walkable world are solid (thin rings, for walls.ts) and the camera stays in front
 * of them. Returns the rings trees must keep off (the walls, and the ground in front of every gate) and the
 * washing lines, as line segments [x0, y0, z0, x1, y1, z1, ...] for street.ts to draw with the power lines.
 */
export function buildCompounds(scene: THREE.Scene, compounds: readonly Compound[], b: StreetBatches): { keepClear: Ring[]; lines: number[] } {
  const S = STREET.compound;
  const [h, t] = [S.height, S.thickness];
  const rand = seeded(909);
  // Walls and piers: bare block ones and painted ones, each a batch with its photo (nature.ts), red earth
  // splashed up their feet by the shader.
  const bare = new StaticBatch();
  const painted = new StaticBatch();
  const wallBatch = (c: Compound) => (BARE_BLOCK.has(c.colour) ? bare : painted);
  const wallColour = (c: Compound) => (BARE_BLOCK.has(c.colour) ? 0xffffff : c.colour);
  const leaves: Placement[] = [];
  const stands: Placement[] = [];
  const poles: Placement[] = [];
  const washing: Washing[] = [];
  const hidden: BoxSpec[] = [];
  const solidRings: number[][] = [];
  const occluders: { ring: number[]; top: number }[] = [];
  const keepClear: Ring[] = [];
  const lineVerts: number[] = [];

  const run = (c: Compound, ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) return;
    const yaw = alongYaw(bx - ax, bz - az);
    const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
    wallBatch(c).placed(UNIT_BOX, { x: mx, z: mz, rotY: yaw, scale: [len + t, h, t], color: wallColour(c) });
    if (c.walkable) {
      const ring = strip(ax, az, bx, bz, t, t / 2);
      solidRings.push(ring);
      occluders.push({ ring, top: h });
    }
  };
  const pier = (c: Compound, x: number, z: number, yaw: number) => {
    wallBatch(c).placed(UNIT_BOX, { x, z, rotY: yaw, scale: [0.34, h + 0.15, 0.34], color: wallColour(c) });
    if (c.walkable) solidRings.push(strip(x - Math.cos(yaw) * 0.17, z + Math.sin(yaw) * 0.17, x + Math.cos(yaw) * 0.17, z - Math.sin(yaw) * 0.17, 0.34));
  };

  for (const c of compounds) {
    const o = c.outline;
    const [gax, gaz, gbx, gbz] = c.gate;
    const [gmx, gmz] = [(gax + gbx) / 2, (gaz + gbz) / 2];
    for (let i = 0; i < 8; i += 2) {
      const [ax, az, bx, bz] = [o[i], o[i + 1], o[(i + 2) % 8], o[(i + 3) % 8]];
      const yaw = alongYaw(bx - ax, bz - az);
      pier(c, ax, az, yaw);
      // Is the gate in this side? (Its middle lies on the segment.)
      const len = Math.hypot(bx - ax, bz - az);
      const along = ((gmx - ax) * (bx - ax) + (gmz - az) * (bz - az)) / len;
      const off = Math.abs((gmx - ax) * (bz - az) - (gmz - az) * (bx - ax)) / len;
      if (off < 0.01 && along > 0 && along < len) {
        // Order the gate's ends from a to b along the side.
        const [p, q] = Math.hypot(gax - ax, gaz - az) < Math.hypot(gbx - ax, gbz - az) ? [[gax, gaz], [gbx, gbz]] : [[gbx, gbz], [gax, gaz]];
        run(c, ax, az, p[0], p[1]);
        run(c, q[0], q[1], bx, bz);
        pier(c, p[0], p[1], yaw);
        pier(c, q[0], q[1], yaw);
        // The two leaves stand open, folded back flat against the inside of the wall either side of the opening.
        const gap = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const [dx, dz] = [(bx - ax) / len, (bz - az) / len];
        const [nx, nz] = outward(c, gmx, gmz, gax, gaz, gbx, gbz);
        const inset = t / 2 + 0.05;
        const colour = GATE_COLOURS[Math.floor(rand() * GATE_COLOURS.length)];
        for (const [ex, ez, sgn] of [[p[0], p[1], -1], [q[0], q[1], 1]] as const) {
          const [lx, lz] = [ex + sgn * dx * (gap / 4) - nx * inset, ez + sgn * dz * (gap / 4) - nz * inset];
          leaves.push({ x: lx, z: lz, y: 0.08, rotY: yaw, scale: [gap / 2 - 0.05, h - 0.2, 0.04], color: colour });
        }
        keepClear.push(strip(gmx - nx * 0.9, gmz - nz * 0.9, gmx + nx * 2.2, gmz + nz * 2.2, gap));
      } else {
        run(c, ax, az, bx, bz);
      }
    }
    if (c.tank) {
      const { x, z, yaw } = c.tank;
      const [cs, sn] = [Math.cos(yaw), Math.sin(yaw)];
      for (const [a, b] of [[-0.45, -0.45], [0.45, -0.45], [0.45, 0.45], [-0.45, 0.45]]) {
        stands.push({ x: x + a * cs + b * sn, z: z - a * sn + b * cs, rotY: yaw, scale: [0.07, 1.9, 0.07], color: 0x55595e });
      }
      stands.push({ x, z, y: 1.9, rotY: yaw, scale: [1.1, 0.1, 1.1], color: 0x55595e });
      b.props.add('polytank', { x, z, y: 2.0, rotY: yaw }); // Blender-made, ribbed (realProps.ts)
      if (c.walkable) hidden.push({ x, z, w: 1.0, d: 1.0, h: 3.3 });
      // Yellow gallons filled at the tank's tap, standing under the stand (realProps.ts).
      for (const k of [-1, 1]) b.props.add('gallon', { x: x + k * 0.2 * cs, z: z - k * 0.2 * sn, rotY: yaw + k * 0.4 + rand() * 0.3 });
    }
    if (c.line) {
      const { ax, az, bx, bz } = c.line;
      const len = Math.hypot(bx - ax, bz - az);
      const [dx, dz] = [(bx - ax) / len, (bz - az) / len];
      for (const [x, z] of [[ax, az], [bx, bz]]) poles.push({ x, z, rotY: alongYaw(dx, dz), scale: [0.05, 1.95, 0.05], color: 0x6b5a45 });
      const sag = (s: number) => 1.88 - 0.12 * 4 * s * (1 - s);
      for (let k = 0; k < 6; k++) {
        const [s0, s1] = [k / 6, (k + 1) / 6];
        lineVerts.push(ax + (bx - ax) * s0, sag(s0), az + (bz - az) * s0, ax + (bx - ax) * s1, sag(s1), az + (bz - az) * s1);
      }
      for (let s = 0.35; s < len - 0.3; s += 0.55 + rand() * 0.25) {
        if (rand() < 0.2) continue;
        const w = 0.38 + rand() * 0.24;
        washing.push({ x: ax + dx * s, y: sag(s / len) - 0.02, z: az + dz * s, dx, dz, w, h: 0.45 + rand() * 0.4, print: Math.floor(rand() * 8) });
        s += w * 0.5;
      }
    }
  }

  for (const p of [...leaves, ...stands, ...poles]) b.opaque.placed(UNIT_BOX, p);
  if (!bare.empty) scene.add(bare.mesh('compound walls: bare blocks', blockMaterial(0xffffff, 1.05, true)));
  if (!painted.empty) scene.add(painted.mesh('compound walls: painted', plasterMaterial(0xffffff, 1, true)));
  b.blocks.push(...hidden);
  // The walls are drawn with everything else in the street; their outlines ride on an empty object.
  const outlines = new THREE.Object3D();
  outlines.name = 'compound wall outlines';
  outlines.userData.solidRings = solidRings;
  outlines.userData.occluders = occluders;
  scene.add(outlines);
  if (washing.length) scene.add(washingLines(washing));
  return { keepClear: [...solidRings, ...keepClear], lines: lineVerts };
}
