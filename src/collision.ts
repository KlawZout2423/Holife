// Lightweight player collision on the ground plane (x/z). No physics engine.
//
// Most solids are axis-aligned boxes (never rotated), so each one is a rectangle on the
// ground. Against boxes the player is a square of half-size `radius`, swept one axis at
// a time (X then Z), which gives wall sliding and cannot tunnel through a thin wall even
// on a huge step. Against building outlines at other angles the player is a circle of
// the same radius, pushed out of their wall segments (walls.ts).
//
// The solve borrows the shape of Rapier's KinematicCharacterController without bringing
// in a physics world: a small character offset, a shape sweep, depenetration rounds that
// settle corners, and a slide that re-applies the part of the move a wall refused along
// the wall's tangent. Contacts are reported so callers can react to a bump.
import type { Walls } from './walls.ts';

/** A rectangle on the ground: x/z extents in metres. */
export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** World height of the top of what it was made from, if known: something low can be stood on or climbed (jump.ts). */
  top?: number;
}

/** Anything with x and z (a THREE.Vector3 works). y is never touched, so the player stays grounded. */
export interface GroundPosition {
  x: number;
  z: number;
}

/** One contact from a step: the point on the obstacle, its outward normal, and the overlap depth (m). */
export interface CollisionContact {
  x: number;
  z: number;
  nx: number;
  nz: number;
  depth: number;
}

// Gap left between the player and a wall after stopping, and the tolerance used when
// deciding whether two shapes overlap. Stops float rounding from making walls "sticky".
const SKIN = 1e-4;
/** Rapier calls this the character offset: the invisible gap that keeps the solve numerically stable. */
const OFFSET = SKIN;
/** Enough rounds for an inside corner to settle; walls.ts uses the same order of magnitude. */
const SETTLE = 4;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function record(contacts: CollisionContact[] | undefined, x: number, z: number, nx: number, nz: number, depth: number): void {
  if (contacts) contacts.push({ x, z, nx, nz, depth });
}

/** How far along X the player can go from x by dx before hitting a box (at the current z). */
function sweepX(x: number, z: number, dx: number, r: number, boxes: readonly Rect[], contacts?: CollisionContact[]): number {
  let nx = x + dx;
  if (dx === 0) return nx;
  for (const b of boxes) {
    if (z + r <= b.minZ + SKIN || z - r >= b.maxZ - SKIN) continue; // not level with this box
    if (dx > 0 && b.minX >= x + r - SKIN) {
      const hit = b.minX - r - SKIN;
      if (hit < nx) {
        nx = hit;
        record(contacts, b.minX, z, -1, 0, Math.max(0, x + r - b.minX));
      }
    } else if (dx < 0 && b.maxX <= x - r + SKIN) {
      const hit = b.maxX + r + SKIN;
      if (hit > nx) {
        nx = hit;
        record(contacts, b.maxX, z, 1, 0, Math.max(0, b.maxX - (x - r)));
      }
    }
  }
  return nx;
}

/** Same as sweepX for the Z axis (at the current x). */
function sweepZ(x: number, z: number, dz: number, r: number, boxes: readonly Rect[], contacts?: CollisionContact[]): number {
  let nz = z + dz;
  if (dz === 0) return nz;
  for (const b of boxes) {
    if (x + r <= b.minX + SKIN || x - r >= b.maxX - SKIN) continue;
    if (dz > 0 && b.minZ >= z + r - SKIN) {
      const hit = b.minZ - r - SKIN;
      if (hit < nz) {
        nz = hit;
        record(contacts, x, b.minZ, 0, -1, Math.max(0, z + r - b.minZ));
      }
    } else if (dz < 0 && b.maxZ <= z - r + SKIN) {
      const hit = b.maxZ + r + SKIN;
      if (hit > nz) {
        nz = hit;
        record(contacts, x, b.maxZ, 0, 1, Math.max(0, b.maxZ - (z - r)));
      }
    }
  }
  return nz;
}

/** Pushes a square player out of any box it ended up inside, like the circle/wall round in walls.ts. */
function depenetrateBoxes(pos: GroundPosition, r: number, boxes: readonly Rect[], contacts?: CollisionContact[]): void {
  for (let round = 0; round < SETTLE; round++) {
    let pushed = false;
    for (const b of boxes) {
      // The box solve uses a square, so leave by the least-overlapped axis, not a radial corner push.
      const left = pos.x + r - b.minX;
      const right = b.maxX - (pos.x - r);
      const back = pos.z + r - b.minZ;
      const front = b.maxZ - (pos.z - r);
      if (left <= SKIN || right <= SKIN || back <= SKIN || front <= SKIN) continue;
      const ox = Math.min(left, right);
      const oz = Math.min(back, front);
      let nx: number;
      let nz: number;
      let depth: number;
      let cx: number;
      let cz: number;
      if (ox <= oz) {
        nx = left <= right ? -1 : 1;
        nz = 0;
        depth = ox;
        cx = nx < 0 ? b.minX : b.maxX;
        cz = clamp(pos.z, b.minZ, b.maxZ);
      } else {
        nx = 0;
        nz = back <= front ? -1 : 1;
        depth = oz;
        cx = clamp(pos.x, b.minX, b.maxX);
        cz = nz < 0 ? b.minZ : b.maxZ;
      }
      pos.x += nx * (depth + OFFSET);
      pos.z += nz * (depth + OFFSET);
      pushed = true;
      record(contacts, cx, cz, nx, nz, depth);
    }
    if (!pushed) break;
  }
}

/**
 * Moves by (dx, dz), stopping at buildings and at the world edge, sliding along both.
 * Mutates pos.x / pos.z only. Returns true if any part of the move was blocked. Pass an
 * array as `contacts` to collect the obstacles met (reused and cleared by the caller).
 *
 * With `walls`, the move is cut into steps of at most half the radius; each step sweeps the
 * boxes, settles out of any overlap, then pushes out of the angled walls. A wall hit is
 * retried along the wall's tangent, so an angled wall slides instead of sticking. A step
 * that still ends inside something is undone and the move stops there.
 */
export function moveWithCollision(
  pos: GroundPosition,
  dx: number,
  dz: number,
  radius: number,
  boxes: readonly Rect[],
  bounds: Rect,
  walls?: Walls,
  contacts?: CollisionContact[],
): boolean {
  const wantX = pos.x + dx;
  const wantZ = pos.z + dz;

  const steps = walls ? Math.max(1, Math.ceil(Math.hypot(dx, dz) / (radius * 0.5))) : 1;
  const sx = dx / steps;
  const sz = dz / steps;
  for (let k = 0; k < steps; k++) {
    const fromX = pos.x;
    const fromZ = pos.z;
    pos.x = clamp(sweepX(pos.x, pos.z, sx, radius, boxes, contacts), bounds.minX, bounds.maxX);
    pos.z = clamp(sweepZ(pos.x, pos.z, sz, radius, boxes, contacts), bounds.minZ, bounds.maxZ);
    const sweptX = pos.x;
    const sweptZ = pos.z;
    depenetrateBoxes(pos, radius, boxes, contacts);
    if (walls) {
      const beforeX = pos.x;
      const beforeZ = pos.z;
      if (walls.pushOut(pos, radius)) {
        const px = pos.x - beforeX;
        const pz = pos.z - beforeZ;
        const len = Math.hypot(px, pz);
        if (len > SKIN) {
          const nx = px / len;
          const nz = pz / len;
          record(contacts, beforeX - nx * radius, beforeZ - nz * radius, nx, nz, len);
          // Re-apply only what the wall refused, projected onto its tangent.
          let remX = sx - (sweptX - fromX);
          let remZ = sz - (sweptZ - fromZ);
          const into = remX * nx + remZ * nz;
          if (into < 0) {
            remX -= nx * into;
            remZ -= nz * into;
            pos.x = clamp(sweepX(pos.x, pos.z, remX, radius, boxes, contacts), bounds.minX, bounds.maxX);
            pos.z = clamp(sweepZ(pos.x, pos.z, remZ, radius, boxes, contacts), bounds.minZ, bounds.maxZ);
            depenetrateBoxes(pos, radius, boxes, contacts);
            walls.pushOut(pos, radius);
          }
        }
      }
    }
    pos.x = clamp(pos.x, bounds.minX, bounds.maxX);
    pos.z = clamp(pos.z, bounds.minZ, bounds.maxZ);
    if (walls?.overlaps(pos.x, pos.z, radius) || overlapsAny(pos.x, pos.z, radius, boxes)) {
      pos.x = fromX;
      pos.z = fromZ;
      break;
    }
  }

  return Math.abs(pos.x - wantX) > SKIN || Math.abs(pos.z - wantZ) > SKIN;
}

/** True if a player square at (x, z) overlaps any box by more than the skin. Used for runtime checks. */
export function overlapsAny(x: number, z: number, radius: number, boxes: readonly Rect[]): boolean {
  for (const b of boxes) {
    if (x + radius > b.minX + SKIN && x - radius < b.maxX - SKIN && z + radius > b.minZ + SKIN && z - radius < b.maxZ - SKIN) {
      return true;
    }
  }
  return false;
}
