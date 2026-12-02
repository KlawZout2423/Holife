// Where the downloaded Ducati XDiavel stands: one red/black sportbike in the outbound kerb lay-by beyond the parked
// cars and before the split carriageways merge (z = 48). It is outside the gate lanes, bus lanes and the ?autowalk
// route; its solid body is a moving outline in walls.ts, never a static collider.
import type * as THREE from 'three';
import { buildBikeFleet, type BikeSpot } from './bikeFleet.ts';
import { ACCESS_HALF_WIDTH } from './layout.ts';

/** [guess] The one bike: a hand's width off the outbound kerb, facing out to Poly Road like the keke rank. */
export const BIKE_SPOTS: readonly BikeSpot[] = [
  { x: -(ACCESS_HALF_WIDTH - 1.0), z: 48, yaw: 0, color: 0x2f6fbd, variant: 0 },
];

/** Parks the bike in a scene before world.ts discovers it. */
export function buildBikes(scene: THREE.Scene): void {
  buildBikeFleet(scene, BIKE_SPOTS);
}
