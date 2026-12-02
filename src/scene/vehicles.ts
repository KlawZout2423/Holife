// Traffic on Poly Road outside the gate: kekes (keke.ts) and the downloaded cars (vehicleFleets.ts), all kept to
// the right as in Ghana, each in the middle of its lane and lined up with the road. The two sports cars stand parked
// on the outbound carriageway for the player to get into; the three HTU buses wait at their bus park by Defiat
// Hostel, and their drivers (busLineGame.ts) take them out on the line's runs.
import type * as THREE from 'three';
import { buildKekes, KEKE_YELLOWS, type KekeSpot } from './keke.ts';
import { buildVehicleFleet } from './vehicleFleets.ts';
import { buildBikes } from './bikes.ts';
import { ACCESS_HALF_WIDTH } from './layout.ts';
import { BAYS } from '../busRoute.ts';

/**
 * [guess] Three kekes waiting at the gate and three on Poly Road. `centreX(z)` is the road's centreline
 * (approach.ts roadCentreX); `lane` is how far a lane's middle is from it.
 */
export function buildStreetVehicles(scene: THREE.Scene, centreX: (z: number) => number, lane = 1.85): void {
  /** A place in a lane of Poly Road: heading out to Nogora Junction (+z) or back towards the gate. */
  const onLane = (z: number, towardsJunction: boolean, offset = lane) => {
    const heading = Math.atan2(centreX(z + 1) - centreX(z - 1), 2); // the road's direction, as a yaw for +z
    const yaw = towardsJunction ? heading : heading + Math.PI;
    // the right-hand side of a vehicle heading `yaw` is (-cos yaw, sin yaw)
    return { x: centreX(z) - Math.cos(yaw) * offset, z: z + Math.sin(yaw) * offset, yaw };
  };

  // Kekes. [guess] where: a rank of three on the outbound side just outside the gate, waiting for students (the -x
  // carriageway is the one leaving, as traffic keeps right), nose to tail by the kerb and facing out to Poly Road;
  // two in Poly Road's traffic, one each way; one pulled in by the shops to drop somebody.
  let n = 0;
  const keke = (p: { x: number; z: number; yaw: number }): KekeSpot => {
    const i = n++;
    return { ...p, color: KEKE_YELLOWS[(i * 3) % KEKE_YELLOWS.length], variant: i };
  };
  const kerbX = -(ACCESS_HALF_WIDTH - 1.0); // the keke's middle, a hand's width off the kerb
  buildKekes(scene, [
    keke({ x: kerbX, z: 12, yaw: 0 }),
    keke({ x: kerbX, z: 15.4, yaw: 0 }),
    keke({ x: kerbX, z: 18.8, yaw: 0 }),
    keke(onLane(84, true)),
    keke(onLane(104, false)),
    keke(onLane(128, true, 2.9)), // in view from where you start (world.ts SPAWN), clear of the ?autowalk route
  ]);

  // The downloaded cars: [guess] the R8 and GT500 parked nose to tail on the outbound verge beyond the keke rank,
  // easy to walk up to from the gate. The buses: one in each bay of the bus park (busRoute.ts BAYS), no `route` of
  // their own (routineGame.ts leaves them parked; the bus line drives them). [guess] the yellow of HTU's buses.
  buildVehicleFleet(scene, [
    { key: 'r8', x: kerbX, z: 28, yaw: 0, color: 0xc82828 },
    { key: 'gt500', x: kerbX, z: 40, yaw: 0, color: 0x2850c8 },
    ...BAYS.map((b) => ({ key: 'bus' as const, x: b.x, z: b.z, yaw: b.yaw, color: 0xd8a828 })),
  ]);

  // The rideable motor, its own fleet in the same lay-by beyond the cars. No route, fare or static collider.
  buildBikes(scene);
}
