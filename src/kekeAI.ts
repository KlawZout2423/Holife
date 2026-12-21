// The keke drivers who are not the player (routineGame.ts owns their bodies): a small fare state machine of their
// own. It borrows the fare prices, reach and rider contract from fares.ts but never touches FareJob, the player's
// Wallet or the fare HUD; its earnings go into a plain NPC ledger. Pure: no three.js, no DOM.
import type { Rect } from './collision.ts';
import { RE, steerLimit, type DriveControls } from './driving.ts';
import { FARES, farePrice, expectedTime, tipFor, type FareStop, type Riders } from './fares.ts';
import type { DriveGrid, Pt, RouteJob } from './kekeRoute.ts';
import { boardingOf, taken, type Seat } from './seating.ts';

export type KekeAIState = 'idle' | 'toStop' | 'boarding' | 'carrying' | 'dropping';

/** How the driver is getting where it's going (drive): its route, the search for one, and getting unstuck. */
export interface AIRoad {
  /** The stop the route is for, the route (kekeRoute.ts), and the search while it runs. */
  target: Pt | null;
  route: Pt[] | null;
  job: RouteJob | null;
  /** The route's segment the keke is on. */
  along: number;
  /** The least distance left along the route so far, and seconds since it last came down. */
  best: number;
  noGain: number;
  /** Seconds it has been pushing at something without moving. */
  pinned: number;
  /** Seconds left backing away (or swinging round), the metres it means to, the bars; times stuck this trip. */
  backing: number;
  backLeft: number;
  backSteer: number;
  tries: number;
  /** The way it picked when the one it wanted was shut (choose), and seconds before it weighs them again. */
  way: Way | null;
  wayFor: number;
  /** Seconds before it may look for a way round what's in the way again (detour). */
  detourCool: number;
  /** Seconds it has sat behind something stopped in its lane (it goes round once that's long enough). */
  waiting: number;
  /** No route there at all, even over the whole town: it heads straight for the stop (and gives a pickup up). */
  lost: boolean;
}

/** One AI driver's trip, held by the caller (one per AI keke). */
export interface AIKeke {
  state: KekeAIState;
  from: FareStop | null;
  to: FareStop | null;
  rider: number | null;
  seat: Seat | null;
  /** Seconds in this state, and seconds on the road with a passenger. */
  time: number;
  rideTime: number;
  bumps: number;
  bumpCool: number;
  road: AIRoad;
}

export function newRoad(): AIRoad {
  return { target: null, route: null, job: null, along: 0, best: Infinity, noGain: 0, pinned: 0, backing: 0, backLeft: 0, backSteer: 0, tries: 0, way: null, wayFor: 0, detourCool: 0, waiting: 0, lost: false };
}

/** Drives a keke towards `target` along roads when `solid` is provided, else obstacle-avoiding straight steer. */
export function driveToTarget(road: AIRoad, input: KekeAIInput, target: Pt, reach: number): DriveControls {
  if (input.solid) return drive(road, input, target, reach);
  return avoidObstacles(input, controlsTo(input, target, reach));
}

export function newAIKeke(): AIKeke {
  return { state: 'idle', from: null, to: null, rider: null, seat: null, time: 0, rideTime: 0, bumps: 0, bumpCool: 0, road: newRoad() };
}

/** What the controller needs from a keke and the hour. */
export interface KekeAIInput {
  id?: number;
  dt: number;
  x: number;
  z: number;
  yaw: number;
  /** m/s, negative reversing. */
  speed: number;
  /** How hard it hit something this step, m/s. */
  hit?: number;
  /** Passenger bench, driver's seat first (keke.ts seats[i]). */
  bench: readonly Seat[];
  /** Solid ground-level boxes (world.colliders): looked into before the keke drives into one. */
  obstacles: readonly Rect[];
  /**
   * Everything solid, not just the boxes: true where a circle of radius r at (x, z) would cut into a wall, a building's
   * outline, a tree, a box or another keke or car (never this keke itself). Given this, the driver follows a route
   * (`routes`), looks ahead along it and backs out of tight spots (drive); without it, it heads straight for the
   * stop past `obstacles` only (the old driver, avoidObstacles).
   */
  solid?: (x: number, z: number, r: number) => boolean;
  /** The town's route grid (kekeRoute.ts), shared by every driver. Without it the route is a straight line. */
  routes?: DriveGrid | null;
  /** Up against something it can't drive through, or holding for somebody in the way (driving.ts Motion.blocked). */
  blocked?: boolean;
  /**
   * The other kekes and cars (never this one), as they are this frame: the driver keeps its distance behind one
   * going its way in its lane, and only goes round one that has stopped there (or is parked).
   */
  traffic?: readonly Traffic[];
  /** The caller's hour rule: 06:00–22:00. */
  active: boolean;
}

/** Another vehicle as an AI driver sees it: where, which way, how fast (m/s), how long (half, m), and whether parked. */
export interface Traffic {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  half?: number;
  parked?: boolean;
}

export type KekeEvent =
  | { kind: 'hail'; rider: number; from: FareStop }
  | { kind: 'aboard'; rider: number }
  | { kind: 'left'; rider: number; why: 'waited' | 'gaveUp' }
  | { kind: 'paid'; rider: number; price: number; tip: number };

export interface KekeAIResult {
  controls: DriveControls;
  engine: boolean;
  events: KekeEvent[];
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const parked: DriveControls = { pedal: 0, steer: 0, handbrake: true };

/** [guess] How far ahead an AI driver looks, and how far sideways it searches for a way past. */
const AVOID = { look: 12, from: 2, step: 1, half: 0.8, side: 0.85, scan: 3.2, ease: 9 };

/**
 * Steers out of a solid box before the keke reaches it. The corridor is sampled in the keke's own frame; the side
 * with more room wins, and a near blockage eases the throttle. This is only a bias — driving.ts still handles the
 * actual footprint, braking for people, and last-resort collision.
 */
export function avoidObstacles(input: KekeAIInput, controls: DriveControls): DriveControls {
  const boxes = input.obstacles;
  if (!boxes.length) return controls;
  const fx = Math.sin(input.yaw);
  const fz = Math.cos(input.yaw);
  // Turning to +yaw goes left (+x at yaw 0), so this is the keke's left, in world x/z.
  const lx = Math.cos(input.yaw);
  const lz = -Math.sin(input.yaw);
  const reach = AVOID.look + AVOID.scan + 2;
  const near = boxes.filter(
    (b) => input.x + reach > b.minX && input.x - reach < b.maxX && input.z + reach > b.minZ && input.z - reach < b.maxZ,
  );
  if (!near.length) return controls;

  // A point is blocked if a box, grown by half a keke plus a little margin, covers it.
  const blocked = (forward: number, lateral: number): boolean => {
    const x = input.x + fx * forward + lx * lateral;
    const z = input.z + fz * forward + lz * lateral;
    return near.some(
      (b) => x + AVOID.half > b.minX && x - AVOID.half < b.maxX && z + AVOID.half > b.minZ && z - AVOID.half < b.maxZ,
    );
  };
  const room = (forward: number, sign: number): number => {
    for (let off = AVOID.side; off <= AVOID.scan; off += 0.4) if (!blocked(forward, sign * off)) return off;
    return 0; // nowhere to go on this side: less room, not more
  };

  let nearest = Infinity;
  let left = 0;
  let right = 0;
  let hits = 0;
  for (let forward = AVOID.from; forward <= AVOID.look; forward += AVOID.step) {
    if (!blocked(forward, 0)) continue;
    hits++;
    nearest = Math.min(nearest, forward);
    left += room(forward, 1);
    right += room(forward, -1);
  }
  if (!hits) return controls;

  const side = left === right ? (controls.steer >= 0 ? 1 : -1) : left > right ? 1 : -1;
  const bias = clamp(0.75 + Math.min(2, Math.abs(left - right) / hits) * 0.125, 0.75, 1);
  return {
    pedal: nearest < 4 ? Math.min(controls.pedal, 0) : nearest < AVOID.ease ? Math.min(controls.pedal, 0.25) : controls.pedal,
    steer: side * bias,
    handbrake: controls.handbrake,
  };
}

/** Pick from a list with a seeded random number; an empty list picks nothing. */
function pick<T>(list: readonly T[], rand: () => number): T | null {
  return list.length ? list[Math.min(list.length - 1, Math.floor(rand() * list.length))] : null;
}

/** Drive to a stop in a straight line, slowing down and braking alongside it. */
function controlsTo(input: KekeAIInput, target: { x: number; z: number }, reach: number): DriveControls {
  const dx = target.x - input.x;
  const dz = target.z - input.z;
  const d = Math.hypot(dx, dz);
  const error = wrap(Math.atan2(dx, dz) - input.yaw); // front is (sin yaw, cos yaw); +steer turns left (+yaw)
  const steer = clamp(error / 0.8, -1, 1);
  if (d <= reach) {
    return Math.abs(input.speed) <= FARES.stopSpeed
      ? { pedal: 0, steer, handbrake: true }
      : { pedal: -0.8, steer, handbrake: false };
  }
  return { pedal: Math.abs(error) > 0.8 ? 0.35 : 0.7, steer, handbrake: false };
}

/** [guess] game feel: how the AI drivers drive (drive). */
export const DRIVE = {
  /** m/s: about 23 km/h, a keke on campus roads. */
  cruise: 6.5,
  /** m/s round a sharp corner, and the slowing (m/s²) it plans on for corners, stops and things ahead. */
  corner: 2.8,
  brake: 2.6,
  /** m it looks ahead: more the faster it goes. */
  look: { min: 5, max: 13, perSpeed: 1.3 },
  /**
   * How it looks: its whole footprint (driving.ts RE.footprint) and this margin (m), swept along the arc the bars
   * would take it round, a step (m) at a time.
   */
  margin: 0.08,
  step: 0.4,
  fine: 0.1,
  chunk: 2,
  /** m of room it wants ahead at walking pace (more when faster: what it takes to stop, and a little). */
  room: 2.5,
  /**
   * When the way it wants is shut, the bars it weighs (shares of full lock), forwards and back; how many m along its
   * route the point it weighs them against is; how many m being a radian off facing that point counts as; what each
   * m backed up costs, in m; how far back it looks (m); how far short of what's in the way it means to stop (m, less
   * in a tight spot); the least worth going (m); and how long (s) it sticks to a way before weighing them again.
   */
  bars: [-1, -0.7, -0.4, -0.15, 0, 0.15, 0.4, 0.7, 1],
  goal: 14,
  turnCost: 3,
  backCost: 0.5,
  backFar: 3,
  short: 0.4,
  least: 0.15,
  rethink: 0.25,
  /** s pushing at something without moving, or without getting any nearer, before it backs off and tries again. */
  pinned: 0.7,
  noGain: 7,
  /** s backing away at most, the most it reverses at (m/s), and how fast it creeps through a tight spot. */
  back: 2.5,
  crawl: 0.8,
  backSpeed: 1.6,
  /** Route squares looked at a frame while it plans (kekeRoute.ts). */
  budget: 3000,
  /**
   * m on along its route that a way round something in its way joins it again (on a grid this many m each way and
   * a few more), and how often (s) at most it looks for one.
   */
  detour: 22,
  detourEvery: 2,
  /**
   * Following another vehicle in its lane: the gap it keeps standing (m), and more for each m/s (s); how hard it
   * closes up or drops back (per s); how wide its lane is looked down (m each side of its way) and how far (m); and how
   * long (s) it waits behind something stopped before going round it (a parked one: hardly at all).
   */
  follow: { gap: 2.5, time: 1.2, k: 0.8, side: 1.6, far: 30, pass: 4, passParked: 0.5 },
  /** m off its route before it plans again from where it is. */
  off: 6,
};

/** A keke's middle and heading, for looking ahead. */
interface Pose {
  x: number;
  z: number;
  yaw: number;
}

/**
 * Where a keke is once its rear axle has run `s` metres (dir 1 forwards, -1 backwards) with the front wheel turned
 * `angle` rad: the rear axle goes round a circle of radius wheelbase / tan(angle), as in driving.ts move (less the
 * tyres sliding, which an AI driver going this slowly never asks for).
 */
export function arcPose(from: Pose, angle: number, dir: number, s: number): Pose {
  const curv = Math.tan(angle) / RE.wheelbase;
  const turn = dir * curv * s;
  const chord = Math.abs(curv) < 1e-6 ? s : (2 * Math.sin((curv * s) / 2)) / curv;
  const mid = from.yaw + turn / 2;
  const rx = from.x + Math.sin(from.yaw) * RE.rearAxle + Math.sin(mid) * chord * dir;
  const rz = from.z + Math.cos(from.yaw) * RE.rearAxle + Math.cos(mid) * chord * dir;
  const yaw = from.yaw + turn;
  return { x: rx - Math.sin(yaw) * RE.rearAxle, z: rz - Math.cos(yaw) * RE.rearAxle, yaw };
}

/** Whether a keke's footprint circles (grown to radius r) at this pose touch nothing solid. */
function clearAt(solid: (x: number, z: number, r: number) => boolean, p: Pose, r: number): boolean {
  const s = Math.sin(p.yaw);
  const c = Math.cos(p.yaw);
  for (const f of RE.footprint.z) if (solid(p.x + s * f, p.z + c * f, r)) return false;
  return true;
}

/**
 * How far (m) a keke gets with the bars at `k` (a share of `lock` rad), forwards or back, before its footprint would
 * touch anything: far + 1 if it gets all `far` m.
 */
export function sweep(
  solid: (x: number, z: number, r: number) => boolean,
  from: Pose,
  k: number,
  lock: number,
  dir: number,
  far: number,
  r: number = RE.footprint.r + DRIVE.margin,
): number {
  const angle = k * lock;
  const curv = Math.abs(Math.tan(angle) / RE.wheelbase);
  const half = RE.footprint.z[RE.footprint.z.length - 1];
  let done = 0;
  while (done < far - 1e-6) {
    // A stretch at a time (the first metre on its own): one circle round everything the keke covers over it first,
    // and only where that touches something, pose by pose (finely in the first metre: in a rank a few cm count).
    const len = Math.min(done < 1 - 1e-6 ? 1 - done : DRIVE.chunk, far - done);
    const mid = arcPose(from, angle, dir, done + len / 2);
    const cover = (len / 2) * (1 + 1.75 * curv) + half + r;
    if (solid(mid.x, mid.z, cover)) {
      const step = done < 1 - 1e-6 ? DRIVE.fine : DRIVE.step;
      for (let s = done + step; s < done + len + step - 1e-6; s += step) {
        const at = Math.min(s, done + len);
        if (!clearAt(solid, arcPose(from, angle, dir, at), r)) return at - step < done ? done : at - step;
      }
    }
    done += len;
  }
  return far + 1;
}

/** A way to go: the bars, forwards (1) or back (-1), how far it is clear and how far the driver means to go. */
interface Way {
  k: number;
  dir: number;
  clear: number;
  travel: number;
  score: number;
}

/**
 * The best way to go from `pose` towards `goal` when the one it wants is shut: every setting of the bars, forwards
 * and (or only, `only`) backwards, each taken as far as it's clear (less a little), and scored by how much nearer the
 * goal it leaves the keke and how much more it faces it, backing up costing a little. Null if nothing gets it any
 * better off (unless `only` is given: then the best of those, if any has room at all).
 */
function choose(
  solid: (x: number, z: number, r: number) => boolean,
  pose: Pose,
  lock: number,
  r: number,
  goal: Pt,
  look: number,
  only?: number,
): Way | null {
  const cost = (p: Pose) =>
    Math.hypot(goal.x - p.x, goal.z - p.z) + DRIVE.turnCost * Math.abs(wrap(Math.atan2(goal.x - p.x, goal.z - p.z) - p.yaw));
  const now = cost(pose);
  let best: Way | null = null;
  for (const dir of only ? [only] : [1, -1]) {
    const far = dir > 0 ? look : DRIVE.backFar;
    const turns = dir > 0 ? lock : RE.steerMax; // backing, it goes slowly enough for full lock
    for (const k of DRIVE.bars) {
      const clear = sweep(solid, pose, k, turns, dir, far, r);
      const travel = Math.min(far, clear - Math.min(DRIVE.short, 0.1 + clear * 0.25));
      if (travel < DRIVE.least) continue;
      const end = arcPose(pose, k * turns, dir, travel);
      const score = now - cost(end) - (dir < 0 ? DRIVE.backCost * travel : 0) + Math.min(clear, far) * 0.05;
      if (!best || score > best.score) best = { k, dir, clear, travel, score };
    }
  }
  return best && (only || best.score > 0) ? best : null;
}

/** Distance from p to segment a-b, and how far along it (0..1) the nearest point is. */
function toSegment(p: Pt, a: Pt, b: Pt): [number, number] {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const t = len2 < 1e-9 ? 0 : clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / len2, 0, 1);
  return [Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z), t];
}

/**
 * The point `ahead` metres on along the route from segment `seg` at `t`, the segment it's on, and the metres left
 * to the route's end from (seg, t).
 */
function along(route: readonly Pt[], seg: number, t: number, ahead: number): { aim: Pt; at: number; left: number } {
  let left = 0;
  for (let k = seg; k < route.length - 1; k++) left += dist(route[k], route[k + 1]) * (k === seg ? 1 - t : 1);
  let need = ahead;
  let a = { x: route[seg].x + (route[seg + 1].x - route[seg].x) * t, z: route[seg].z + (route[seg + 1].z - route[seg].z) * t };
  for (let k = seg; k < route.length - 1; k++) {
    const b = route[k + 1];
    const d = dist(a, b);
    if (d >= need) return { aim: { x: a.x + ((b.x - a.x) * need) / d, z: a.z + ((b.z - a.z) * need) / d }, at: k, left };
    need -= d;
    a = b;
  }
  return { aim: route[route.length - 1], at: route.length - 2, left };
}

/**
 * A way round whatever is in the way now (a parked keke, a car stopped in the road: things the town's route grid
 * leaves out because they move), on a small grid that sees them, back onto the route `DRIVE.detour` m on. True if
 * it found one (the route is then that, and the rest of the old one).
 */
function detour(road: AIRoad, input: KekeAIInput, route: readonly Pt[], seg: number, t: number): boolean {
  if (!input.routes || !input.solid) return false;
  const me = { x: input.x, z: input.z };
  const join = along(route, seg, t, DRIVE.detour);
  const grid = input.routes.around(input.x, input.z, DRIVE.detour + 6, input.solid);
  const job = grid.search(me, join.aim);
  if (job.step(20000) !== 'found' || job.path.length < 2) return false;
  road.route = [...job.path, ...route.slice(join.at + 1)];
  road.along = 0;
  road.way = null;
  road.best = Infinity;
  return true;
}

/**
 * The vehicle next ahead in the keke's lane: the nearest of `traffic` within DRIVE.follow.side m of its route over
 * the next DRIVE.follow.far m, as the gap to it (bumper to bumper, m), its speed along the route (m/s, none if it's
 * coming the other way) and whether it's parked. Null if the lane is clear.
 */
function leader(
  input: KekeAIInput,
  route: readonly Pt[],
  seg: number,
  t: number,
  left: number,
): { gap: number; speed: number; parked: boolean } | null {
  const traffic = input.traffic;
  if (!traffic?.length) return null;
  const f = DRIVE.follow;
  const reachOut = Math.min(f.far, left + 2);
  // the route ahead as short pieces: where each starts, its way, how far along the route it starts
  const pieces: { x: number; z: number; dx: number; dz: number; len: number; from: number }[] = [];
  let a = { x: route[seg].x + (route[seg + 1].x - route[seg].x) * t, z: route[seg].z + (route[seg + 1].z - route[seg].z) * t };
  let from = 0;
  for (let k = seg; k < route.length - 1 && from < reachOut; k++) {
    const b = route[k + 1];
    const len = dist(a, b);
    if (len > 1e-6) pieces.push({ x: a.x, z: a.z, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len, len, from });
    from += len;
    a = b;
  }
  if (!pieces.length) return null;
  const me = { x: input.x, z: input.z };
  let best: { gap: number; speed: number; parked: boolean } | null = null;
  for (const o of traffic) {
    if (Math.abs(o.x - me.x) > reachOut + 3 || Math.abs(o.z - me.z) > reachOut + 3) continue;
    for (const p of pieces) {
      const u = (o.x - p.x) * p.dx + (o.z - p.z) * p.dz;
      if (u < -1 || u > p.len + 1) continue;
      const lat = Math.abs((o.x - p.x) * p.dz - (o.z - p.z) * p.dx);
      if (lat > f.side) continue;
      const ahead = p.from + u;
      if (ahead < 0.5 || ahead > reachOut) continue;
      const gap = ahead - RE.footprint.z[RE.footprint.z.length - 1] - RE.footprint.r - (o.half ?? 1.33);
      const along = o.speed * (Math.sin(o.yaw) * p.dx + Math.cos(o.yaw) * p.dz);
      if (!best || gap < best.gap) best = { gap, speed: Math.max(0, along), parked: !!o.parked };
      break;
    }
  }
  return best;
}

/**
 * The driver who knows the town: along a route round the buildings (kekeRoute.ts), looking ahead for whatever is in
 * the way (a wall, a parked keke, another driver) and steering for the heading with room nearest the one it wants,
 * slowing for corners, the stop and anything close, and when it is pinned (pushing at something, or getting no
 * nearer), backing off with the bars turned the other way so the nose swings out towards the open side, then going
 * again: a three-point turn out of a rank, round a car stopped in the road. `solid` must be given.
 */
export function drive(road: AIRoad, input: KekeAIInput, target: Pt, reach: number): DriveControls {
  const solid = input.solid!;
  const { x, z, yaw, dt } = input;
  const v = input.speed;
  const me = { x, z };
  if (road.target !== target) {
    Object.assign(road, newRoad(), { target });
    road.job = input.routes ? input.routes.search(me, target) : null;
    if (!road.job) road.route = [me, { x: target.x, z: target.z }];
  }
  if (road.job) {
    const s = road.job.step(DRIVE.budget);
    if (s === 'failed' && !road.job.wide && input.routes) {
      // nothing round the trip itself: the way out of here goes further round, so look over the whole town
      road.job = input.routes.search(me, target, true);
    } else if (s !== 'searching') {
      const found = s === 'found' && road.job.path.length >= 2;
      road.route = found ? road.job.path : [me, { x: target.x, z: target.z }];
      road.lost = !found;
      road.job = null;
      road.along = 0;
    }
  }
  road.detourCool = Math.max(0, road.detourCool - dt);
  const pose: Pose = { x, z, yaw };
  // The body it looks with: its footprint and a margin, or just the footprint where it's already that close to
  // something (parked tight in a rank), so the margin doesn't leave it nowhere to go.
  const r = clearAt(solid, pose, RE.footprint.r + DRIVE.margin) ? RE.footprint.r + DRIVE.margin : RE.footprint.r - 0.03;

  if (road.backing > 0) {
    road.backing -= dt;
    road.backLeft -= Math.abs(v) * dt;
    // Backed as far as it meant to, or something close behind: stop, and drive on out the way the nose now points.
    const behind = sweep(solid, pose, road.backSteer, RE.steerMax, -1, 0.6, r) < 0.1 + (v * v) / 8;
    if (!behind && road.backing > 0 && road.backLeft > 0) {
      return { pedal: v > -DRIVE.backSpeed ? -0.75 : 0, steer: road.backSteer, handbrake: false };
    }
    road.backing = 0;
    road.way = null;
  }

  const route = road.route;
  if (!route) {
    // still working out the way: wait where it is
    return Math.abs(v) <= 0.3 ? { pedal: 0, steer: 0, handbrake: true } : { pedal: v > 0 ? -0.6 : 0.6, steer: 0, handbrake: false };
  }

  // Where on the route it is: the nearest point on the next few segments.
  let seg = road.along;
  let t = 0;
  let off = Infinity;
  for (let k = road.along; k < Math.min(route.length - 1, road.along + 4); k++) {
    const [d, tt] = toSegment(me, route[k], route[k + 1]);
    if (d < off - 1e-9) {
      off = d;
      seg = k;
      t = tt;
    }
  }
  road.along = seg;
  if (off > DRIVE.off && input.routes && !road.job) road.job = input.routes.search(me, target); // well off it: plan again

  const look = clamp(DRIVE.look.min + Math.abs(v) * DRIVE.look.perSpeed, DRIVE.look.min, DRIVE.look.max);
  const { aim, left } = along(route, seg, t, clamp(3 + Math.abs(v) * 0.7, 3.5, 8));
  const err = wrap(Math.atan2(aim.x - x, aim.z - z) - yaw); // +: to the left
  const dTarget = dist(me, target);

  // How fast: the cruise, less for a sharp corner coming up, the stop, and a heading far off the one it wants.
  let vT = DRIVE.cruise;
  if (seg + 2 < route.length) {
    const a = route[seg];
    const b = route[seg + 1];
    const c = route[seg + 2];
    const turn = Math.abs(wrap(Math.atan2(c.x - b.x, c.z - b.z) - Math.atan2(b.x - a.x, b.z - a.z)));
    if (turn > 0.5) vT = Math.min(vT, Math.sqrt(DRIVE.corner ** 2 + 2 * DRIVE.brake * Math.max(0, dist(me, b) - 2)));
  }
  vT = Math.min(vT, Math.sqrt(2 * DRIVE.brake * Math.max(0, left - 1.5)));
  vT = Math.min(vT, Math.abs(err) > 1.2 ? 1.5 : DRIVE.cruise * (1 - (Math.abs(err) / 1.6) * 0.6));

  // The bars that would carry it round to the aim (pure pursuit: the arc through the aim from where it is), as far
  // as they turn at this speed; and how far it gets along that arc, its whole body swept along it, before it would
  // touch anything.
  const lock = steerLimit(Math.abs(v));
  const ld = Math.max(1, dist(me, aim));
  let steer = Math.abs(err) > Math.PI / 2 ? Math.sign(err) : clamp(Math.atan2(2 * RE.wheelbase * Math.sin(err), ld) / lock, -1, 1);
  const stopIn = (v * v) / (2 * DRIVE.brake);
  const need = Math.max(DRIVE.room, stopIn + 1.2);
  const far = Math.min(look, left + 1);
  let clear = sweep(solid, pose, steer, lock, 1, far, r);
  let creep = false;

  // Keeping its place in the traffic: whatever is next ahead in its lane (along its route), it stays a safe gap
  // behind, going at its speed. It doesn't pass one that's going its way; one stopped there (a keke picking somebody
  // up, a car parked in the road) it waits behind a while, then goes round.
  const lead = leader(input, route, seg, t, left);
  let mayPass = true;
  if (lead) {
    const f = DRIVE.follow;
    const keep = f.gap + f.time * Math.max(0, v);
    vT = Math.min(vT, Math.max(0, lead.speed + f.k * (lead.gap - keep)), lead.speed + Math.sqrt(2 * DRIVE.brake * Math.max(0, lead.gap - 1)));
    const stopped = lead.speed < 0.3 && lead.gap < keep + 4;
    road.waiting = stopped && Math.abs(v) < 0.5 ? road.waiting + dt : stopped ? road.waiting : 0;
    mayPass = road.waiting >= (lead.parked ? f.passParked : f.pass);
    // what it's held up by is that vehicle (not a wall): no hunting for another way, it waits its turn
    if (!mayPass && clear <= far && lead.gap < clear + 3) clear = far + 1;
  } else road.waiting = 0;

  if (clear <= far && clear < need && road.detourCool <= 0 && !road.job) {
    // Something in the way the route didn't know of (a keke parked ahead in the rank, a car stopped in the road): a
    // way round it, taken from the next frame on.
    road.detourCool = DRIVE.detourEvery;
    detour(road, input, route, seg, t);
  }
  if (clear <= far && clear < need) {
    // Not enough room that way: weigh every way the bars go, forwards and back, by how much nearer (and how much
    // more towards it) it would leave the keke to a point a little further on along its route.
    // (the one it picked a moment ago, while that still has room: weighing them all is the dear part)
    road.wayFor -= dt;
    let best = road.way && road.wayFor > 0 && road.way.dir > 0 ? road.way : null;
    if (best) best = { ...best, clear: sweep(solid, pose, best.k, lock, 1, far, r) };
    if (!best || best.clear < 0.25) {
      best = choose(solid, pose, lock, r, along(route, seg, t, Math.min(left, DRIVE.goal)).aim, look);
      road.way = best;
      road.wayFor = DRIVE.rethink;
    }
    if (best && best.dir < 0) {
      // the way out is backwards first (out of a rank, the first leg of a three-point turn)
      backUp(road, best);
      return { pedal: v > 0.2 ? -1 : -0.75, steer: best.k, handbrake: false };
    }
    if (best) {
      steer = best.k;
      clear = best.clear;
      creep = true;
    }
  } else road.way = null;
  // As fast as it can still stop short of what's ahead; picking its way through a tight spot, at a crawl.
  const stopping = Math.sqrt(2 * DRIVE.brake * Math.max(0, clear - 1.2));
  const crawl = creep && clear > 0.2 ? Math.min(DRIVE.crawl, Math.sqrt(8 * (clear - 0.2))) : 0;
  vT = Math.min(vT, Math.max(stopping, crawl));

  // At the stop: stand.
  if (dTarget <= reach && left <= reach + 2 && Math.abs(v) <= FARES.stopSpeed) return { pedal: 0, steer, handbrake: true };

  // Pinned (pushing at something, nowhere to go), or getting no nearer: back off, the bars turned whichever way
  // backing gets it furthest and best turned, then go again, round whatever held it up.
  const going = vT > 0.6 || (vT <= 0.6 && left > reach);
  const slow = going && Math.abs(v) < 0.3;
  road.pinned = slow && (clear < 1.5 || (input.hit ?? 0) > 0 || sweep(solid, pose, 0, lock, 1, 1.2, r) < 1) ? road.pinned + dt : 0;
  if (left < road.best - 0.5) {
    road.best = left;
    road.noGain = 0;
  } else if (left > reach && !(lead && !mayPass)) road.noGain += dt; // waiting its turn behind somebody is no failing
  if (road.pinned > DRIVE.pinned || road.noGain > DRIVE.noGain) {
    const goal = along(route, seg, t, Math.min(left, DRIVE.goal)).aim;
    const back = choose(solid, pose, lock, r, goal, look, -1);
    backUp(road, back ?? { k: -Math.sign(err || 1), dir: -1, clear: 1, travel: 1, score: 0 });
    road.tries++;
    road.pinned = 0;
    road.noGain = 0;
    road.best = left;
    // a way round what it's stuck on; failing that, every second time, the whole route again from here
    const round = !road.job && detour(road, input, route, seg, t);
    if (!round && input.routes && !road.job && road.tries % 2 === 0) road.job = input.routes.search(me, target);
    return { pedal: v > 0.2 ? -1 : -0.75, steer: road.backSteer, handbrake: false };
  }

  const dv = vT - v;
  let pedal: number;
  if (v < -0.2) pedal = 0.8; // still rolling back: the brakes first
  else if (dv >= -0.3) pedal = clamp(0.2 + dv * 0.35, 0, 0.9);
  else pedal = v > 0.2 ? clamp(dv * 0.4, -1, -0.15) : 0;
  return { pedal, steer, handbrake: vT < 0.2 && Math.abs(v) < 0.3 };
}

/** Starts backing up the way `way` goes, as far as it means to (or until something is close behind). */
function backUp(road: AIRoad, way: Way): void {
  road.backSteer = way.k;
  road.backLeft = way.travel;
  road.backing = clamp(Math.sqrt((2 * way.travel) / 1.4) + 0.5, 0.6, DRIVE.back);
  road.way = null;
}

function release(state: AIKeke, riders: Riders, alight: boolean): void {
  if (state.rider === null) return;
  if (alight) riders.alight(state.rider);
  riders.release(state.rider);
  state.rider = null;
  state.seat = null;
}

/**
 * One frame for one AI keke. `ledger` is keyed by input.id and holds pesewas the NPC drivers have earned; the caller
 * keeps it across frames. `rand` is the caller's seeded generator, so a run repeats exactly.
 */
export function kekeStep(
  state: AIKeke,
  input: KekeAIInput,
  stops: readonly FareStop[],
  riders: Riders,
  ledger: Map<number, number>,
  rand: () => number,
): KekeAIResult {
  const events: KekeEvent[] = [];
  if (!input.active) {
    release(state, riders, true);
    Object.assign(state, newAIKeke());
    return { controls: parked, engine: false, events };
  }

  state.time += input.dt;
  state.bumpCool = Math.max(0, state.bumpCool - input.dt);
  const me = { x: input.x, z: input.z };

  if (state.state === 'idle') {
    const inReach = stops.filter((s) => dist(me, s) >= FARES.hailNear);
    const from = pick(inReach.length ? inReach : stops, rand);
    Object.assign(state, newAIKeke());
    if (!from) return { controls: parked, engine: true, events };
    state.from = from;
    state.state = 'toStop';
  } else if (state.state === 'toStop' && state.from) {
    if (dist(me, state.from) <= FARES.pickupReach && Math.abs(input.speed) <= FARES.stopSpeed) {
      // The caller passes the keke's whole seat list, driver's seat first; only the bench may carry a fare.
      const seat = input.bench.find((s) => !taken.has(s) && !boardingOf(s)?.driver) ?? null;
      if (!seat) {
        state.from = null;
        state.state = 'idle';
        state.time = 0;
      } else {
        const w = riders.wait(state.from.wait.x, state.from.wait.z, state.from.x, state.from.z);
        if (w && riders.board(w.id, seat)) {
          state.rider = w.id;
          state.seat = seat;
          state.state = 'boarding';
          state.time = 0;
          events.push({ kind: 'hail', rider: w.id, from: state.from });
        } else {
          if (w) riders.release(w.id); // a failed board must not leave a held waiter behind
          state.from = null;
          state.state = 'idle';
          state.time = 0;
        }
      }
    }
  } else if (state.state === 'boarding' && state.rider !== null) {
    if (riders.seated(state.rider)) {
      const candidates = stops.filter((s) => s !== state.from && dist(s, state.from!) >= FARES.minTrip && dist(s, state.from!) <= FARES.maxTrip);
      state.to = pick(candidates, rand);
      state.state = 'carrying';
      state.time = 0;
      state.rideTime = 0;
      events.push({ kind: 'aboard', rider: state.rider });
    } else if (state.time > FARES.boardTime || !riders.where(state.rider)) {
      events.push({ kind: 'left', rider: state.rider, why: 'gaveUp' });
      release(state, riders, true);
      Object.assign(state, newAIKeke());
    }
  } else if (state.state === 'carrying' && state.rider !== null && state.to) {
    state.rideTime += input.dt;
    if ((input.hit ?? 0) >= FARES.bumpHit && state.bumpCool <= 0) {
      state.bumps++;
      state.bumpCool = FARES.bumpEvery;
    }
    if (dist(me, state.to) <= FARES.dropReach && Math.abs(input.speed) <= FARES.stopSpeed) {
      riders.alight(state.rider);
      state.state = 'dropping';
      state.time = 0;
    }
  } else if (state.state === 'dropping' && state.rider !== null && state.from && state.to) {
    if (riders.standing(state.rider)) {
      const distance = dist(state.from, state.to);
      const price = farePrice(distance);
      const tip = state.rideTime <= expectedTime(distance) && state.bumps === 0 ? tipFor(price) : 0;
      const id = input.id ?? 0;
      ledger.set(id, Math.max(0, (ledger.get(id) ?? 0) + price + tip));
      events.push({ kind: 'paid', rider: state.rider, price, tip });
      release(state, riders, false);
      Object.assign(state, newAIKeke());
    }
  }

  const target = state.state === 'toStop' ? state.from : state.state === 'carrying' ? state.to : null;
  const reach = state.state === 'carrying' ? FARES.dropReach : FARES.pickupReach;
  let controls = parked;
  if (target && input.solid) {
    controls = drive(state.road, input, target, reach);
    // Tried every way it can think of to reach a pickup and still can't: try another stop. A passenger aboard is
    // never given up on; it keeps working its way there.
    if (state.state === 'toStop' && (state.road.tries > 8 || state.road.lost)) {
      Object.assign(state, newAIKeke());
      controls = { pedal: input.speed > 0.2 ? -0.6 : 0, steer: 0, handbrake: Math.abs(input.speed) <= 0.2 };
    }
  } else if (target) controls = avoidObstacles(input, controlsTo(input, target, reach));
  return { controls, engine: true, events };
}
