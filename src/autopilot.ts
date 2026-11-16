// Steering for ?autowalk: walk towards the current waypoint, move on when close, loop forever.

export interface Point {
  x: number;
  z: number;
}

export interface Steering {
  /** Unit direction to walk in (world space). Zero if already standing on the waypoint. */
  dirX: number;
  dirZ: number;
  /** Index of the waypoint being walked to. */
  index: number;
}

export function steer(pos: Point, route: readonly Point[], index: number, reach: number): Steering {
  let i = index;
  // Skip every waypoint already within reach (at most once round the loop).
  for (let n = 0; n < route.length; n++) {
    const w = route[i];
    if (Math.hypot(w.x - pos.x, w.z - pos.z) > reach) break;
    i = (i + 1) % route.length;
  }
  const dx = route[i].x - pos.x;
  const dz = route[i].z - pos.z;
  const len = Math.hypot(dx, dz);
  return len > 1e-9 ? { dirX: dx / len, dirZ: dz / len, index: i } : { dirX: 0, dirZ: 0, index: i };
}
