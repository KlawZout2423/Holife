// Traffic on Poly Road outside the gate: taxis and a trotro (a HiAce-type minibus), as cars.ts models. They
// keep to the right, as in Ghana, each in the middle of its lane and lined up with the road.
import type * as THREE from 'three';
import { buildCars, type CarKind } from './cars.ts';

/**
 * [guess] Two taxis and a trotro on Poly Road. `centreX(z)` is the road's centreline (approach.ts roadCentreX);
 * `lane` is how far a lane's middle is from it.
 */
export function buildStreetVehicles(scene: THREE.Scene, centreX: (z: number) => number, lane = 1.85): void {
  const spot = (z: number, towardsJunction: boolean, kind: CarKind, color: number) => {
    const heading = Math.atan2(centreX(z + 1) - centreX(z - 1), 2); // the road's direction, as a yaw for +z
    const yaw = towardsJunction ? heading : heading + Math.PI;
    // the right-hand side of a car heading `yaw` is (-cos yaw, sin yaw)
    return { x: centreX(z) - Math.cos(yaw) * lane, z: z + Math.sin(yaw) * lane, yaw, kind, color };
  };
  scene.add(
    buildCars('street vehicles', [
      spot(118, true, 'taxi', 0xd6d8dc), // heading out towards Nogora Junction, outside the shops
      spot(70, true, 'trotro', 0xeef0f2),
      spot(92, false, 'taxi', 0x9aa0a8), // coming back towards the gate
    ]),
  );
}
