// Vehicles other players drive. Every client builds the same town, so a keke or car has the same index in everybody's
// world: a player's ride (protocol.ts RideState) moves the local copy of that vehicle along with them, wheels
// turning, leaning as it leans, its horn sounding. Without this, somebody driving past looked like a seated body
// sliding down the road while their car stood parked where it had always been.
import type { Motion } from '../driving.ts';
import type { Carrier } from '../seating.ts';
import type { RideState } from './protocol.ts';

/** A fleet as rides need it (KekeFleet, VehicleFleet, BikeFleet). */
export interface RideFleet {
  readonly spots: readonly Carrier[];
  readonly motions: readonly Motion[];
  readonly driven: number;
  /** After vehicle i has moved: its seats, outline, wheels and lamps follow (both fleets have it). */
  moved(i: number): void;
}

/** The ride to send while driving vehicle `i` of `fleet` (-1: on foot, null). */
export function myRide(kind: RideState['fleet'], fleet: RideFleet | null, i: number, horn: boolean): RideState | null {
  if (!fleet || i < 0) return null;
  const s = fleet.spots[i];
  const m = fleet.motions[i];
  return {
    fleet: kind,
    index: i,
    x: s.x,
    y: s.y ?? 0,
    z: s.z,
    yaw: s.yaw,
    pitch: s.pitch ?? 0,
    roll: s.roll ?? 0,
    speed: m.speed,
    steer: m.steer,
    horn,
  };
}

/** Further than this between two updates (m), and the vehicle is put there at once instead of easing (a respawn). */
const JUMP = 20;
/** How quickly a remote vehicle eases to where it was said to be: the same as the remote players' bodies. */
const EASE = 16;

/**
 * Moves every vehicle another player drives towards where they say it is, after the local fleets have run. The
 * vehicle the local player is driving is theirs on this screen and is left alone. `tyre(fleet, i)` is a wheel's
 * radius, for turning the wheels as it rolls.
 */
export function followRides(
  rides: Iterable<RideState>,
  fleets: { keke: RideFleet | null; car: RideFleet | null; bike: RideFleet | null },
  tyre: (fleet: RideState['fleet'], i: number) => number,
  dt: number,
): void {
  const k = 1 - Math.exp(-EASE * dt);
  for (const r of rides) {
    const fleet = fleets[r.fleet];
    if (!fleet || r.index >= fleet.spots.length || r.index === fleet.driven) continue;
    const s = fleet.spots[r.index] as Carrier & { y?: number; pitch?: number; roll?: number };
    const m = fleet.motions[r.index];
    const far = Math.hypot(r.x - s.x, r.z - s.z) > JUMP;
    const ease = far ? 1 : k;
    s.x += (r.x - s.x) * ease;
    s.z += (r.z - s.z) * ease;
    s.y = (s.y ?? 0) + (r.y - (s.y ?? 0)) * ease;
    s.yaw += Math.atan2(Math.sin(r.yaw - s.yaw), Math.cos(r.yaw - s.yaw)) * ease;
    s.pitch = (s.pitch ?? 0) + (r.pitch - (s.pitch ?? 0)) * ease;
    s.roll = (s.roll ?? 0) + (r.roll - (s.roll ?? 0)) * ease;
    m.speed = r.speed;
    m.steer = r.steer;
    m.engine = true; // its lamps come on at dusk, as with anybody driving
    m.spin = (m.spin + (r.speed * dt) / Math.max(0.1, tyre(r.fleet, r.index))) % (Math.PI * 2);
    fleet.moved(r.index);
  }
}
