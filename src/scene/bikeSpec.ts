// The downloaded Ducati XDiavel S (tools/build_ducati_glb.py) as the game drives it. Its size, axles, seat, grips and
// lamps come from the GLB's own nodes; the handling numbers are [guess] values for a 118 kW sportbike in the
// same bicycle model as the keke and cars (driving.ts). It is its own fleet: RE and CAR_SPECS stay authority for the
// tricycles and cars.
import type { VehicleSpec } from '../driving.ts';

export interface BikeSpec extends VehicleSpec {
  key: 'motor';
  model: string;
  length: number;
  width: number;
  height: number;
  triangles: number;
  /** The one straddled seat: the rider's hips in the bike's frame (x left, y up, z forward). */
  seat: { x: number; y: number; z: number };
  /** Where the rider's eyes are in first-person view. */
  eye: { x: number; y: number; z: number };
  /** Top of the footrest/ground a sitter stands on before swinging a leg over. */
  floor: number;
  /** The narrow body: a moving outline for crowds, never a static collider. */
  solid: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[];
  /** The handlebar ends where a rider's hands close (grip_left / grip_right in the GLB). */
  grips: { left: { x: number; y: number; z: number }; right: { x: number; y: number; z: number } };
  /** The tops of the footpegs, under the rider's arches (peg_left / peg_right in the GLB). */
  pegs: { left: { x: number; y: number; z: number }; right: { x: number; y: number; z: number } };
  /** How far (radians) the rider leans forward from the hips to reach the bars. */
  riderLean: number;
  /** Lamp lens centres, in front of the light when lit. */
  lamps: { head: { x: number; y: number; z: number }; tail: { x: number; y: number; z: number } };
  /** [guess] Paint variants kept from the earlier prototype; the GLB carries the red XDiavel livery. */
  colors: readonly number[];
}

export const BIKE: BikeSpec = {
  key: 'motor',
  model: '/models/motorbike.glb',
  name: 'Motor',
  length: 2.27, // [measured] the model; the real XDiavel is 2.24 m. It was 2.70 while the lamp's beam was modelled as metal
  width: 1.00,
  height: 1.27,
  triangles: 31303,

  // [guess] The XDiavel's real 1.61 m wheelbase and 0.30 m tyres, with sportbike handling kept playable in town.
  wheelbase: 1.61,
  frontAxle: 0.807,
  rearAxle: -0.808,
  /** Effective contact width, not a second wheel: used only for the ride-height spring. */
  track: 0.18,
  tyre: 0.33,
  mass: 315,
  passenger: 75,
  power: 118000,
  pull: 1200,
  drag: 0.32,
  rolling: 0.018,
  engineBrake: 0.9,
  brake: 8.5,
  handbrake: 5,
  reverse: { top: 2.8, pull: 450 },
  steerMax: 0.48,
  steerRate: 2.6,
  steerBack: 3.2,
  grip: 6.2,
  idle: 1800,
  shiftUp: 11000,
  shiftDown: 4500,
  gears: [14, 25, 38, 52, 70, 92],
  shiftTime: 0.12,
  /** The lean hook below replaces rollPer for the bike; the field is unused but required by VehicleSpec. */
  rollPer: 0,
  pitchPer: 0.004,
  cgBack: 0.82,
  cgHeight: 0.72,
  seatBack: 0.6,
  seatHeight: 0.95,
  slideGain: 1.6,
  slideDamp: 4.2,
  slideMax: 0.32,
  /** No inside wheel: keep the lift spring still and skip the tipping calculation altogether. */
  liftFrom: 2,
  liftMax: 0,
  footprint: { r: 0.36, z: [-0.80, -0.30, 0.30, 0.80] },

  // [guess] A bike leans *into* a turn: left tyre pull (m.side > 0) rolls it left (negative roll).
  lean: { per: 0.075, max: 0.5, stiffness: 9, damping: 0.55 },

  // From motorbike.glb's empties: seat_rider, grip_left/right, peg_left/right, lamp_head and lamp_tail. [measured] on
  // the model's own faces: the saddle dips to 0.76 m at z -0.45 (the tank starts at -0.3), the rubber of the grips runs
  // x 0.31-0.46, and the forward pegs stick out at z 0.19. The seat used to be in the tank and the grips 0.4 m ahead.
  seat: { x: 0, y: 0.765, z: -0.4 },
  // [measured] where a man's eyes are in that pose (tests/bikeRide.test.ts)
  eye: { x: 0, y: 1.53, z: -0.05 },
  floor: 0.30,
  grips: { left: { x: 0.385, y: 1.08, z: 0.18 }, right: { x: -0.385, y: 1.08, z: 0.18 } },
  pegs: { left: { x: 0.3, y: 0.335, z: 0.19 }, right: { x: -0.3, y: 0.335, z: 0.19 } },
  riderLean: 0.5,
  lamps: { head: { x: 0, y: 0.82, z: 0.78 }, tail: { x: 0, y: 0.78, z: -0.96 } },
  solid: [{ minX: -0.32, maxX: 0.32, minZ: -0.75, maxZ: 0.75 }],
  colors: [0xc81018, 0x1b1d20, 0xb00012],
};
