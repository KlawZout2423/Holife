// The downloaded cars that drive themselves. A tiny waypoint follower that borrows kekeAI.ts's obstacle avoidance,
// so an AI car does not need a fare job, a wallet or a crowd body of its own. Pure: no three.js, no DOM.
import type { Point } from './autopilot.ts';
import type { Rect } from './collision.ts';
import type { DriveControls } from './driving.ts';
import { avoidObstacles, type KekeAIInput } from './kekeAI.ts';
import type { CarSpec } from './scene/vehicleSpecs.ts';

/** One AI car's bookkeeping: which leg it is on, and whether it has been stuck against something. */
export interface TrafficState {
  waypoint: number;
  /** Seconds it has not made progress; at two it reverses out of the corner for a moment. */
  stuck: number;
  /** Seconds of backing out left. */
  backoff: number;
}

export function newTrafficState(): TrafficState {
  return { waypoint: 0, stuck: 0, backoff: 0 };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const parked: DriveControls = { pedal: 0, steer: 0, handbrake: true };
/** [guess] How near a waypoint counts as arrived, how slow counts as stopped, and when to back out of a jam. */
const REACH = 4;
const STOPPED = 0.35;
const BACK_AFTER = 2;
const BACK_FOR = 0.9;

/**
 * One frame of controls for one AI car. `route` is a loop of points in world space; `obstacles` is world.colliders.
 * The preset in vehicleSpecs.ts sets how briskly that kind of car drives. Nothing here changes the keke AI.
 *
 * A two-point route is a shuttle on a narrow road: the bus stops at each end and reverses back down its lane (a
 * nine-metre bus cannot turn round on a 7.5 m road). Longer routes are followed forwards as a loop. In either case
 * the car brakes to a stop before handing over to the next leg, so it cannot overshoot a corner and wander off.
 */
export function trafficControls(
  spec: CarSpec,
  state: TrafficState,
  spot: { x: number; z: number; yaw: number },
  motion: { speed: number; hit?: number },
  route: readonly Point[],
  obstacles: readonly Rect[],
  dt = 1 / 60,
): DriveControls {
  if (!route.length) return parked;
  const target = route[state.waypoint % route.length];
  const dx = target.x - spot.x;
  const dz = target.z - spot.z;
  const d = Math.hypot(dx, dz);

  // Arrive, don't fly past: keep braking on this leg until the car has actually stopped, then change target.
  if (d <= REACH) {
    if (Math.abs(motion.speed) > STOPPED) return { pedal: motion.speed > 0 ? -0.8 : 0.8, steer: 0, handbrake: false };
    state.waypoint = (state.waypoint + 1) % route.length;
    state.stuck = 0;
    state.backoff = 0;
    return parked; // next leg starts next frame, from where the car actually is
  }

  // Front is (sin yaw, cos yaw). Behind the car means the shuttle's reverse leg; steer and pedal signs follow the
  // direction of travel, while the front wheels still do the steering.
  const reverse = dx * Math.sin(spot.yaw) + dz * Math.cos(spot.yaw) < 0;
  const travelYaw = reverse ? wrap(spot.yaw + Math.PI) : spot.yaw;
  const error = wrap(Math.atan2(dx, dz) - travelYaw);
  const steer = clamp(error * spec.traffic.steerGain, -1, 1);

  let magnitude = reverse ? Math.min(1, spec.traffic.throttle * 2.5) : spec.traffic.throttle;
  if (reverse) {
    if (motion.speed < -2.2) magnitude = 0.35; // reverse is slow; don't pick up speed backing down the lane
  } else {
    if (motion.speed > spec.traffic.maxSpeed) magnitude = 0;
    if (Math.abs(error) > 0.8) magnitude = Math.min(magnitude, spec.traffic.throttle * 0.5);
  }

  const moving = Math.abs(motion.speed) > 0.15 && (motion.hit ?? 0) <= 1;
  state.stuck = moving ? Math.max(0, state.stuck - dt * 2) : state.stuck + dt;
  if (state.stuck >= BACK_AFTER) {
    state.stuck = 0;
    state.backoff = BACK_FOR;
  }
  if (state.backoff > 0) {
    state.backoff = Math.max(0, state.backoff - dt);
    return { pedal: reverse ? 0.6 : -0.6, steer: -steer, handbrake: false };
  }

  const input: KekeAIInput = {
    dt,
    x: spot.x,
    z: spot.z,
    yaw: travelYaw,
    speed: Math.abs(motion.speed),
    hit: motion.hit,
    bench: [], // a car has no fare bench; its seats are just seats
    obstacles,
    active: true,
  };
  const avoid = avoidObstacles(input, { pedal: magnitude, steer, handbrake: false });
  // avoidObstacles thinks in the direction of travel; turn its signs back into the front wheels' frame on a reverse leg.
  return {
    pedal: clamp(avoid.pedal, 0, 1) * (reverse ? -1 : 1),
    steer: clamp(avoid.steer * (reverse ? -1 : 1), -1, 1),
    handbrake: false,
  };
}
