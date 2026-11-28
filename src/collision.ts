// Lightweight player collision on the ground plane (x/z). No physics engine.
//
// Most solids are axis-aligned boxes (never rotated), so each one is a rectangle on the
// ground. The player is a square of half-size `radius`. Movement is done one axis at a
// time: X first, then Z. That gives wall sliding for free (a diagonal move into a wall
// loses only the blocked axis), and because each axis is swept against every box "ahead"
// of the player, even a huge step cannot tunnel through a thin wall.
//
// Building outlines at other angles are rings of wall segments (walls.ts). Against those
// the player is a circle of the same radius, pushed back out after each box sweep.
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

// Gap left between the player and a wall after stopping, and the tolerance used when
// deciding whether two shapes overlap. Stops float rounding from making walls "sticky".
const SKIN = 1e-4;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** How far along X the player can go from x by dx before hitting a box (at the current z). */
function sweepX(x: number, z: number, dx: number, r: number, boxes: readonly Rect[]): number {
  let nx = x + dx;
  if (dx === 0) return nx;
  for (const b of boxes) {
    if (z + r <= b.minZ + SKIN || z - r >= b.maxZ - SKIN) continue; // not level with this box
    if (dx > 0 && b.minX >= x + r - SKIN) nx = Math.min(nx, b.minX - r - SKIN);
    else if (dx < 0 && b.maxX <= x - r + SKIN) nx = Math.max(nx, b.maxX + r + SKIN);
  }
  return nx;
}

/** Same as sweepX for the Z axis (at the current x). */
function sweepZ(x: number, z: number, dz: number, r: number, boxes: readonly Rect[]): number {
  let nz = z + dz;
  if (dz === 0) return nz;
  for (const b of boxes) {
    if (x + r <= b.minX + SKIN || x - r >= b.maxX - SKIN) continue;
    if (dz > 0 && b.minZ >= z + r - SKIN) nz = Math.min(nz, b.minZ - r - SKIN);
    else if (dz < 0 && b.maxZ <= z - r + SKIN) nz = Math.max(nz, b.maxZ + r + SKIN);
  }
  return nz;
}

/**
 * Moves  by (dx, dz), stopping at buildings and at the world edge, sliding along both.
 * Mutates pos.x / pos.z only. Returns true if any part of the move was blocked.
 *
 * With `walls`, the move is cut into steps of at most half the radius; each step sweeps the boxes,
 * then pushes the player out of any wall it touches. A step that would still end inside something
 * (a push into a box, or a tight corner that does not settle) is undone and the move stops there.
 */
export function moveWithCollision(
  pos: GroundPosition,
  dx: number,
  dz: number,
  radius: number,
  boxes: readonly Rect[],
  bounds: Rect,
  walls?: Walls,
): boolean {
  const wantX = pos.x + dx;
  const wantZ = pos.z + dz;

  const steps = walls ? Math.max(1, Math.ceil(Math.hypot(dx, dz) / (radius * 0.5))) : 1;
  for (let k = 0; k < steps; k++) {
    const fromX = pos.x;
    const fromZ = pos.z;
    pos.x = clamp(sweepX(pos.x, pos.z, dx / steps, radius, boxes), bounds.minX, bounds.maxX);
    pos.z = clamp(sweepZ(pos.x, pos.z, dz / steps, radius, boxes), bounds.minZ, bounds.maxZ);
    if (!walls || !walls.pushOut(pos, radius)) continue;
    pos.x = clamp(pos.x, bounds.minX, bounds.maxX);
    pos.z = clamp(pos.z, bounds.minZ, bounds.maxZ);
    if (walls.overlaps(pos.x, pos.z, radius) || overlapsAny(pos.x, pos.z, radius, boxes)) {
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
