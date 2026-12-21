// The three downloaded cars as the game drives them. Dimensions, axles and wheel centres come from the GLBs built by
// tools/build_vehicle_glbs.py (its "SPEC" log lines); the seats are its SEATS, measured on the models' own cushions
// and steering wheels (all three are left-hand drive, as in Ghana: the driver sits on the left, +x). The engine and
// handling numbers are [guess] values chosen so each feels like the thing it is (a mid-engined supercar, a heavy
// muscle car, a slow coach) inside the bicycle model in driving.ts.
// Nothing here changes the keke: RE in driving.ts stays the authority for fares and existing tests.
import type { VehicleSpec } from '../driving.ts';

export interface CarSeat {
  /** The empty node's name in the GLB. */
  name: string;
  /** Metres in the vehicle's frame: x left, y up from the road, z forward. */
  x: number;
  y: number;
  z: number;
  /** True for a door seat: it needs a clear place to stand outside the body. */
  door?: boolean;
}

export interface CarSpec extends VehicleSpec {
  key: 'r8' | 'gt500' | 'bus';
  model: string;
  length: number;
  width: number;
  height: number;
  seats: readonly CarSeat[];
  /** Top of the floor the sitter stands on, over the road. */
  floor: number;
  /** Solid rectangles in the vehicle's frame (the body shell): people walk round these to a door. [guess] */
  solid: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[];
  /** Where the driver's eyes are, for the first-person view. */
  eye: { x: number; y: number; z: number };
  /**
   * The doors (the GLB's door_l / door_r, hinged at their front edge): which side (+1 left), the hinge's x and z, the
   * door's rear edge z, how far it swings open (rad), and whether it opens for anybody getting in anywhere (the coach's
   * one door) rather than only for whoever is beside it. From the build's "DOOR" log lines.
   */
  doors: readonly { side: 1 | -1; x: number; z: number; rear: number; swing: number; any?: boolean }[];
  /** Where the driver's hands hold the steering wheel: its 9 and 3 o'clock, measured on the model. */
  grips: { left: { x: number; y: number; z: number }; right: { x: number; y: number; z: number } };
  lamps: { front: readonly { x: number; y: number; z: number }[]; rear: readonly { x: number; y: number; z: number }[] };
  triangles: number;
  /** [guess] How eagerly AI traffic uses this vehicle. */
  traffic: { throttle: number; steerGain: number; maxSpeed: number };
}

export const CAR_SPECS: Record<'r8' | 'gt500' | 'bus', CarSpec> = {
  r8: {
    key: 'r8',
    model: '/models/r8.glb',
    name: 'Audi R8',
    length: 4.42,
    width: 1.97,
    height: 1.21,
    triangles: 67420,
    wheelbase: 2.64,
    frontAxle: 1.22,
    rearAxle: -1.43,
    track: 1.63,
    tyre: 0.31,
    mass: 1600 + 75,
    passenger: 75,
    power: 280000,
    pull: 6500,
    drag: 1.1,
    rolling: 0.012,
    engineBrake: 0.8,
    brake: 9.5,
    handbrake: 5,
    reverse: { top: 9, pull: 5000 }, // [guess] game feel: backs up briskly, about 2.5 m/s², to 32 km/h
    steerMax: 0.42,
    steerRate: 1.9, // a quick rack: full lock in under a quarter of a second
    steerBack: 3,
    grip: 7,
    idle: 800,
    shiftUp: 6800,
    shiftDown: 2600,
    gears: [40, 70, 105, 145, 185, 220],
    shiftTime: 0.22,
    rollPer: 0.003,
    pitchPer: 0.003,
    cgBack: 1.45, // mid-engined: the weight is 56% on the rear axle
    cgHeight: 0.48,
    seatBack: 1.24,
    seatHeight: 0.5,
    slideGain: 1.2,
    slideDamp: 5,
    slideMax: 0.28,
    liftFrom: 0.95,
    liftMax: 0.03,
    abs: true,
    drift: { grip: 0.5, gain: 6, max: 1.3 }, // [guess] game feel: the front wheels still steer, the tail swings out up to 75°
    footprint: { r: 1.0, z: [-1.2, -0.4, 0.4, 1.2] },
    // a two-seater: the V10 sits behind the seats
    seats: [
      // set into the bucket seats, so an upright sitter's head stays under the 1.2 m roof
      { name: 'seat_driver', x: 0.35, y: 0.3, z: -0.02, door: true },
      { name: 'seat_passenger_0', x: -0.35, y: 0.3, z: -0.02, door: true },
    ],
    floor: 0.2,
    solid: [{ minX: -0.93, maxX: 0.93, minZ: -2.15, maxZ: 2.15 }],
    eye: { x: 0.35, y: 1.0, z: -0.08 },
    doors: [
      { side: 1, x: 0.98, z: 0.78, rear: -0.36, swing: 1.1 },
      { side: -1, x: -0.98, z: 0.78, rear: -0.36, swing: 1.1 },
    ],
    // the download has no steering wheel; the build makes one, centred at (0.35, 0.80, 0.34), 0.17 m across the rim
    grips: { left: { x: 0.52, y: 0.8, z: 0.33 }, right: { x: 0.18, y: 0.8, z: 0.33 } },
    lamps: {
      front: [{ x: -0.62, y: 0.55, z: 2.05 }, { x: 0.62, y: 0.55, z: 2.05 }],
      rear: [{ x: -0.62, y: 0.76, z: -2.13 }, { x: 0.62, y: 0.76, z: -2.13 }],
    },
    traffic: { throttle: 0.6, steerGain: 1.2, maxSpeed: 17 },
  },

  gt500: {
    key: 'gt500',
    model: '/models/gt500.glb',
    name: 'Mustang GT500',
    // the real car's size: the download was modelled 1.4x too big, so the build fits its wheelbase to 2.72 m
    length: 4.78,
    width: 2.06,
    height: 1.37,
    triangles: 99791,
    wheelbase: 2.72,
    frontAxle: 1.66,
    rearAxle: -1.06,
    track: 1.66,
    tyre: 0.35,
    mass: 1800 + 75,
    passenger: 75,
    power: 260000,
    pull: 7000,
    drag: 1.25,
    rolling: 0.013,
    engineBrake: 0.8,
    brake: 9,
    handbrake: 5,
    reverse: { top: 8.5, pull: 5600 }, // [guess] game feel: backs up briskly, about 2.5 m/s², to 31 km/h
    steerMax: 0.5,
    steerRate: 1.6,
    steerBack: 2.6,
    grip: 6.5,
    idle: 850,
    shiftUp: 6200,
    shiftDown: 2400,
    gears: [45, 75, 110, 150, 190],
    shiftTime: 0.25,
    rollPer: 0.003,
    pitchPer: 0.003,
    cgBack: 1.3, // front-engined, about 52% of the weight on the front axle
    cgHeight: 0.5,
    seatBack: 1.9,
    seatHeight: 0.55,
    slideGain: 1.1,
    slideDamp: 4.5,
    slideMax: 0.3,
    liftFrom: 0.96,
    liftMax: 0.03,
    abs: true,
    drift: { grip: 0.5, gain: 6, max: 1.3 }, // [guess] game feel: the front wheels still steer, the tail swings out up to 75°
    footprint: { r: 1.0, z: [-1.25, -0.2, 0.85, 1.75] }, // its nose is 2.61 m ahead of the middle, its tail 2.17 behind
    seats: [
      { name: 'seat_driver', x: 0.41, y: 0.36, z: 0.06, door: true },
      { name: 'seat_passenger_0', x: -0.41, y: 0.36, z: 0.06, door: true },
      { name: 'seat_passenger_1', x: 0.33, y: 0.57, z: -0.55, door: true },
      { name: 'seat_passenger_2', x: -0.33, y: 0.57, z: -0.55, door: true },
    ],
    floor: 0.25,
    solid: [{ minX: -0.96, maxX: 0.96, minZ: -2.15, maxZ: 2.58 }],
    eye: { x: 0.41, y: 1.08, z: -0.02 },
    grips: { left: { x: 0.56, y: 0.86, z: 0.48 }, right: { x: 0.2, y: 0.86, z: 0.48 } }, // the wheel at (0.38, 0.86, 0.5)
    doors: [
      { side: 1, x: 1.03, z: 0.98, rear: -0.45, swing: 1.1 },
      { side: -1, x: -1.03, z: 0.98, rear: -0.45, swing: 1.1 },
    ],
    lamps: {
      front: [{ x: -0.68, y: 0.72, z: 2.48 }, { x: 0.68, y: 0.72, z: 2.48 }],
      rear: [{ x: -0.7, y: 0.86, z: -2.12 }, { x: 0.7, y: 0.86, z: -2.12 }],
    },
    traffic: { throttle: 0.5, steerGain: 1, maxSpeed: 16 },
  },

  bus: {
    key: 'bus',
    model: '/models/bus.glb',
    name: 'Bus',
    length: 8.98,
    width: 2.39,
    height: 2.7,
    triangles: 46214,
    wheelbase: 4.65,
    frontAxle: 2.44,
    rearAxle: -2.21,
    track: 1.76,
    tyre: 0.44,
    mass: 8500 + 80,
    passenger: 80,
    power: 140000,
    pull: 18500,
    drag: 3.2,
    rolling: 0.016,
    engineBrake: 1.2,
    brake: 5.5,
    handbrake: 4,
    reverse: { top: 5, pull: 15000 },
    steerMax: 0.42,
    steerRate: 1.0, // a big flat wheel: slower, but not sluggish
    steerBack: 1.7,
    grip: 4.5,
    idle: 650,
    shiftUp: 4200,
    shiftDown: 1900,
    gears: [22, 38, 55, 72, 90],
    shiftTime: 0.25,
    rollPer: 0.0015,
    pitchPer: 0.0015,
    cgBack: 2.3,
    cgHeight: 1.3,
    seatBack: 3.2,
    seatHeight: 1.9, // a high-floor coach: the cushions are 1.6 m up
    slideGain: 0.8,
    slideDamp: 3,
    slideMax: 0.18,
    liftFrom: 2, // a bus never lifts a wheel in a turn
    liftMax: 0,
    abs: true,
    footprint: { r: 1.3, z: [-3.4, -1.8, -0.2, 1.4, 2.95] }, // its tail is 4.71 m behind the middle, its nose 4.27 ahead
    seats: [
      // the driver sits upright on the left behind the flat steering wheel (0.61, 1.53, 3.78)
      { name: 'seat_driver', x: 0.62, y: 1.48, z: 3.38, door: true },
      ...([2.4, 1.4, 0.4, -0.6] as const).flatMap((z, row) => [
        { name: `seat_passenger_${row * 2}`, x: 0.6, y: 1.6, z, door: true },
        { name: `seat_passenger_${row * 2 + 1}`, x: -0.6, y: 1.6, z, door: true },
      ]),
    ],
    floor: 1.3,
    solid: [{ minX: -1.05, maxX: 1.05, minZ: -4.65, maxZ: 4.22 }],
    eye: { x: 0.62, y: 2.18, z: 3.35 },
    grips: { left: { x: 0.84, y: 1.55, z: 3.74 }, right: { x: 0.38, y: 1.55, z: 3.74 } }, // the flat wheel at (0.61, 1.53, 3.78)
    // the passenger door, front right (the kerb side), ahead of the front wheel: it opens whenever anybody boards
    // [measured] the model's own shut lines (tools/build_vehicle_glbs.py `outline`)
    doors: [{ side: -1, x: -1.07, z: 4.01, rear: 3.215, swing: 1.2, any: true }],
    lamps: {
      front: [{ x: -0.85, y: 0.85, z: 4.25 }, { x: 0.85, y: 0.85, z: 4.25 }],
      rear: [{ x: -0.85, y: 1.0, z: -4.68 }, { x: 0.85, y: 1.0, z: -4.68 }],
    },
    traffic: { throttle: 0.4, steerGain: 0.8, maxSpeed: 12 },
  },
};

export const CAR_KEYS = ['r8', 'gt500', 'bus'] as const;
