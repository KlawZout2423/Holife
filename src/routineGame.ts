// Browser-side owner for the anonymous people with jobs (design §3). crowd.ts already spawns the hour's roles from
// routine.ts; this adapter gives those bodies posts, runs and rides. It never owns the named cast, the player's fare
// job or wallet, or agents held by another system. Pure rules live in routine.ts / kekeAI.ts.
import { GESTURE_SECONDS } from './bodyEmotes.ts';
import type { DriveControls } from './driving.ts';
import { allowedModels, type Agent, type Crowd, type Mover } from './crowd.ts';
import { crowdRiders } from './crowdRiders.ts';
import { GUARD_ROOM } from './scene/gate.ts';
import type { KekeFleet } from './scene/keke.ts';
import type { VehicleFleet, VehiclePlan } from './scene/vehicleFleets.ts';
import { CAR_SPECS } from './scene/vehicleSpecs.ts';
import { newTrafficState, trafficControls, type TrafficState } from './vehicleTraffic.ts';
import type { StaffCars } from './scene/staffCars.ts';
import { inWindow, rosterFor, ROUTINE, type Place, type Roster, type Role } from './routine.ts';
import { kekeStep, newAIKeke, newRoad, driveToTarget, type AIKeke, type AIRoad, type Traffic } from './kekeAI.ts';
import { FARES } from './fares.ts';
import { driverSenses } from './kekeRoute.ts';
import { allRoads } from './scene/grounds.ts';
import { LAYER } from './scene/kit.ts';
import { ROUNDABOUT } from './scene/layout.ts';
import type { FaresGame } from './faresGame.ts';
import { isFemaleModel, worldFareStops } from './faresGame.ts';
import { DRAW_FAR } from './crowdView.ts';
import { SHOP_INTERIORS, SHOP_POSTS } from './scene/shops.ts';
import { lifestyleGoalFor } from './npcLife.ts';
import { boardingOf, taken, type Seat } from './seating.ts';
import type { WorldInfo } from './world.ts';

export interface RoutineGameOpts {
  crowd: Crowd;
  world: WorldInfo;
  fares: FaresGame | null;
  kekes: KekeFleet | null;
  /** The downloaded cars; their AI traffic is planned here, but their seats and fares are nobody's business. */
  vehicles?: VehicleFleet | null;
  staffCars: StaffCars;
  seed?: number;
}

/** What Task 8 needs each frame: AI keke controls, their engines, extra traffic and the NPC fare ledger. */
export interface RoutinePlan {
  /** One entry per keke: null means the caller keeps authority (the driven keke, or a parked spare). */
  controls: (DriveControls | null)[];
  engine: boolean[];
  /** One entry per downloaded car: null where the player is driving or the car is parked. */
  vehicles: VehiclePlan;
  /** The staff saloons actually on the move, for the crowd to step aside from. */
  traffic: Mover[];
  /** Pesewas earned by the AI drivers, keyed by keke id. Never the player's wallet. */
  earnings: ReadonlyMap<number, number>;
}

export interface PassengerDriveRequest {
  kekeIndex: number;
  target: { x: number; z: number } | null;
  braking?: boolean;
}

export interface RoutineGame {
  plan(hours: number, me: { x: number; z: number }, dt?: number, passengerRide?: PassengerDriveRequest | null): RoutinePlan;
  update(dt: number, hours: number, me: { x: number; z: number }): void;
  /** Hail and stop the nearest AI keke within 18 m so a walking player can board it. */
  hailKeke(x: number, z: number): boolean;
  /** Index of the nearest moving/active AI keke within 18 m that can be hailed right now, or null. */
  nearestHailableKeke(x: number, z: number): number | null;
  /** Index of the AI keke that owns a passenger seat, or null if it isn't an AI keke passenger seat. */
  kekeIndexOfSeat(seat: Seat | null): number | null;
}

/** Walking points on the map, used where a role stands or starts a run. */
export const PLACES = {
  gate: { x: 0, z: 4 },
  gateWalk: { x: 3, z: 4 },
  patrol: { x: 8.6, z: 2 },
  home: { x: 41.3, z: -389.9 },
  pitch: { x: 216, z: -475 },
  shuttle: { x: 254.9, z: -427 },
  lecture: { x: 104, z: -152 },
  jcr: { x: 140, z: -469 },
} as const;

/** Static posts are let go once the player is this far away; they come back when the player returns. */
const POST_FAR = 110;
const POST_NEAR = 100;

/** [guess] Only a duty guard strikes the alert pose, when you get close, and not again for a while. */
const GUARD_ALERT = { range: 5, again: 12 };

/** Real seconds a townsperson stands at the end of one errand before setting off on the next. */
export const ERRAND_DWELL = 8;

/** Nearby, walkable variations on a student's named place, used after the first errand so a crowd does not march in step. */
const ERRAND_OFFSETS = [
  { x: 3, z: 0 }, { x: -3, z: 0 }, { x: 0, z: 3 }, { x: 0, z: -3 },
  { x: 6, z: 0 }, { x: -6, z: 0 }, { x: 0, z: 6 }, { x: 0, z: -6 },
  { x: 3, z: 3 }, { x: -3, z: -3 }, { x: 3, z: -3 }, { x: -3, z: 3 },
] as const;

/** A stable, body-and-trip-specific start through those offsets: no shared random stream, so replays match. */
function errandOffset(id: number, trip: number): number {
  return (Math.imul(id ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(trip ^ 0xc2b2ae35, 0x27d4eb2f)) >>> 0;
}

/** [guess] The shopfronts and the fruit stall trade through the working day. */
const SHOP_HOURS = { start: 8, end: 18 };

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const parked: DriveControls = { pedal: 0, steer: 0, handbrake: true };
const h24 = (h: number) => ((h % 24) + 24) % 24;
const models = (role: Role, except: readonly number[] = []) => allowedModels(role).filter((m) => !except.includes(m));

/** Which kit a footballer-role body is wearing. Casual bodies keep the role so roster counts do not churn. */
export type KitWindow = 'night' | 'dawn' | 'lecture' | 'training' | 'jcr';

export function kitWindow(hour: number): KitWindow {
  const h = h24(hour);
  // Dawn overlaps night (05:30–06:00); the run to the pitch wins, as in rosterFor.
  if (inWindow(h, ROUTINE.windows.dawn.start, ROUTINE.windows.dawn.end)) return 'dawn';
  if (inWindow(h, ROUTINE.windows.night.start, ROUTINE.windows.night.end)) return 'night';
  if (inWindow(h, 13.5, 18.5)) return 'training';
  if (inWindow(h, ROUTINE.windows.jcr.start, ROUTINE.windows.jcr.end)) return 'jcr';
  return 'lecture';
}

interface Post {
  /** Stable id, so a post let go on one side of the map does not respawn until the player returns. */
  key: string;
  role: Role;
  station: string;
  at: { x: number; z: number };
  /** Fixed posts are pruned by distance; a running footballer or a moving keke driver is not. */
  fixed: boolean;
  kit?: boolean;
}

export function createRoutineGame(opts: RoutineGameOpts): RoutineGame {
  const { crowd, world, fares, kekes, vehicles, staffCars } = opts;
  const riders = crowdRiders(crowd, isFemaleModel);
  const me = { x: 0, z: 0 };
  const posts = new Map<number, Post>();
  const deferred = new Set<string>();
  const guards: (Agent | null)[] = [null, null, null];
  const guardStations: string[] = ['', '', ''];
  const casuals: Agent[] = [];
  const staff: (Agent | null)[] = staffCars.spots.map(() => null);
  const drivers: (Agent | null)[] = [];
  const ai: AIKeke[] = [];
  let passengerRoad: AIRoad = newRoad();
  let passengerGoalKey = '';
  const traffic: TrafficState[] = vehicles ? vehicles.spots.map(() => newTrafficState()) : [];
  const ledger = new Map<number, number>();
  // The AI drivers' sense of the town (kekeRoute.ts): a route grid round everything that never moves, and a look at
  // everything solid, other kekes and cars too. Made when a driver first needs it; each square is marked when first used.
  let senses: ReturnType<typeof driverSenses> | null = null;
  const solids = new Map<unknown, (x: number, z: number, r: number) => boolean>();
  const solidFor = (owner: unknown) => {
    // the rules of the road on the roads (tarmac and earth: not the paved and concrete footpaths) and the roundabout
    senses ??= driverSenses(
      world,
      allRoads().filter((r) => r.layer === LAYER.tarmac || r.layer === LAYER.earth),
      [{ x: 0, z: ROUNDABOUT.z, r: ROUNDABOUT.island + ROUNDABOUT.road }],
    );
    let s = solids.get(owner);
    if (!s) solids.set(owner, (s = senses.solidFor(owner)));
    return s;
  };
  const alertAt = new Map<number, number>();
  let alertClock = 0;
  // One errand at a time per free student: outbound while walking, then a short stand before the next one.
  const errands = new Map<number, { outbound: boolean; until: number; trips: number }>();
  let errandClock = 0;
  let lastDt = 0;
  let lastKit = '';
  const lastCar = staffCars.spots.map(() => '');
  let seed = opts.seed ?? 1;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  /** Ids shared by the two AI kekes; the player's keke and parked spares stay under the caller's control. */
  const aiIndices = () => (kekes ? [0, 1].filter((i) => i < kekes.spots.length && i !== kekes.driven) : []);
  let hailedIdx: number | null = null;
  let hailedTimer = 0;
  const findHailable = (x: number, z: number): number | null => {
    if (!kekes) return null;
    let best: number | null = null;
    let bestD = 18;
    for (const i of aiIndices()) {
      if (i === hailedIdx && hailedTimer > 0) continue;
      if (ai[i]?.state === 'carrying' || ai[i]?.state === 'boarding') continue;
      const s = kekes.spots[i];
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };
  const mine = (a: Agent | null) => !!a && posts.has(a.id) && crowd.agents.includes(a);
  const free = (role: Role) => crowd.agents.filter((a) => a.role === role && !a.held && !posts.has(a.id));

  /** Forget one of ours, or a generic unheld role body being retired at a window change. Never another system's. */
  const forget = (a: Agent | null, keepDeferred = false): void => {
    if (!a) return;
    if (a.held && !posts.has(a.id)) return;
    const post = posts.get(a.id);
    if (post && !keepDeferred) deferred.delete(post.key);
    posts.delete(a.id);
    errands.delete(a.id);
    for (const list of [guards, staff, drivers]) {
      const i = list.indexOf(a);
      if (i >= 0) list[i] = null;
    }
    const i = casuals.indexOf(a);
    if (i >= 0) casuals.splice(i, 1);
    crowd.dismiss(a);
  };

  const claim = (a: Agent | null, post: Post): Agent | null => {
    if (!a) return null;
    // placeWaiting/placeSeated make held bodies for us, so held is not a sign that somebody else owns this one.
    // Callers never pass a held body they did not just create: free(role) and the seat sweeps skip held agents.
    a.role = post.role;
    a.kit = post.kit;
    a.held = true; // a claimed post is a fixed duty, whether the body came from placeWaiting or the roster
    posts.set(a.id, post);
    errands.delete(a.id); // a duty post ends any errand this body was walking
    return a;
  };

  /** An earlier frame's body for this post, if it is still ours; otherwise drop the stale bookkeeping. */
  const owned = (key: string, seat?: Seat): Agent | null => {
    for (const [id, p] of posts) {
      if (p.key !== key) continue;
      const a = crowd.agents.find((x) => x.id === id) ?? null;
      if (mine(a) && (!seat || a!.seat === seat)) return a;
      posts.delete(id);
      deferred.delete(key);
    }
    return null;
  };

  /** Standing post: placeWaiting gives a held agent of the role's own body, facing the player. */
  const post = (spec: Post, pool: number[]): Agent | null => {
    const had = owned(spec.key);
    if (had) return had;
    if (deferred.has(spec.key)) {
      if (dist(me, spec.at) > POST_NEAR) return null;
      deferred.delete(spec.key);
    }
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = spec.at.x + dx;
      const z = spec.at.z + dz;
      const a = crowd.placeWaiting(x, z, me.x - x, me.z - z, (m) => pool.includes(m));
      if (a) return claim(a, { ...spec, at: { ...spec.at } });
    }
    return null;
  };

  /** Seated post: a guard-room chair, a JCR bench, or a keke's driver's seat. */
  const sit = (spec: Post, seat: Seat, model: number): Agent | null => {
    const had = owned(spec.key, seat);
    if (had) return had;
    if (deferred.has(spec.key)) {
      if (dist(me, spec.at) > POST_NEAR) return null;
      deferred.delete(spec.key);
    }
    return claim(crowd.placeSeated(seat, model), { ...spec, at: { x: seat.x, z: seat.z } });
  };

  const send = (a: Agent | null, at: { x: number; z: number }): boolean => (a ? crowd.sendTo(a, at.x, at.z) : false);

  /**
   * First errand goes to the roster's named place; later ones take a stable nearby point that is clear underfoot.
   * The named place stays the fallback when none of its variations can be reached.
   */
  const sendErrand = (a: Agent, at: { x: number; z: number }, trip: number): boolean => {
    if (trip === 1) return crowd.sendTo(a, at.x, at.z);
    const start = errandOffset(a.id, trip);
    for (let k = 0; k < ERRAND_OFFSETS.length; k++) {
      const o = ERRAND_OFFSETS[(start + k) % ERRAND_OFFSETS.length];
      const [x, z] = [at.x + o.x, at.z + o.z];
      if (crowd.canStand(x, z) && crowd.sendTo(a, x, z)) return true;
    }
    return crowd.sendTo(a, at.x, at.z);
  };

  /** Nearest free ordinary seats, for the two ex-footballers who sit in the JCR after 18:30. */
  const seatsNear = (at: { x: number; z: number }, n: number): Seat[] =>
    world.seats
      .filter((s) => !taken.has(s) && !boardingOf(s))
      .sort((a, b) => dist(a, at) - dist(b, at))
      .slice(0, n);

  /** Let go of held posts that have left their window or whose station is too far from the player (design §3). */
  const prune = (hours: number, roster: Roster): void => {
    const active = (role: Role) => roster.walkers[role] > 0 || roster.seated[role] > 0;
    for (const [id, p] of [...posts]) {
      const a = crowd.agents.find((x) => x.id === id);
      if (!a) {
        posts.delete(id);
        deferred.delete(p.key);
        continue;
      }
      const over = p.fixed && dist(me, p.at) > POST_FAR;
      if (over) deferred.add(p.key);
      if (over || (p.role !== 'guard' && !active(p.role))) forget(a, over);
    }
  };

  function guardsAt(h: number): void {
    const stations = ['gate', 'patrol', 'room'];
    const shift = Math.floor(h / ROUTINE.guardRotationHours) % stations.length;
    for (let i = 0; i < 3; i++) {
      const station = stations[(i + shift) % stations.length];
      let g = guards[i];
      if (guardStations[i] !== station || !mine(g)) {
        forget(g);
        const spec: Post = { key: `guard-${i}`, role: 'guard', station, at: station === 'patrol' ? PLACES.patrol : station === 'room' ? GUARD_ROOM.seat : PLACES.gate, fixed: station !== 'patrol' };
        if (station === 'room') {
          // A generic sitter may have found the new chair before the first guard arrived; it is ours to reassign.
          const occupant = crowd.agents.find((a) => a.seat === GUARD_ROOM.seat && !a.held);
          if (occupant) forget(occupant);
          const g2 = sit(spec, GUARD_ROOM.seat, models('guard')[0] ?? 0);
          if (g2) g2.held = true;
          g = g2;
        } else {
          // Use the roster's own guard walker where possible, so posting him doesn't add a fifth guard.
          const pool = free('guard');
          g = pool.length ? claim(pool[0], spec) : post(spec, models('guard'));
          if (g) send(g, spec.at);
        }
        guards[i] = g;
        guardStations[i] = station;
      }
      if (!g) continue;
      // The gate man shifts a few metres, the patrol man walks gate ↔ pedestrian opening and back.
      if (station === 'gate' && !g.goal && !g.route) send(g, Math.floor(h) % 2 ? PLACES.gateWalk : PLACES.gate);
      if (station === 'patrol' && !g.goal && !g.route) send(g, Math.floor(h * 2) % 2 ? PLACES.gate : PLACES.patrol);
    }
  }

  function footballersAt(h: number): void {
    const mode = kitWindow(h);
    if (mode !== lastKit) {
      // 07:30 kit → casual lectures, 13:30 casual → kit training, 18:30 kit → casual JCR, 22:00 off duty.
      // Held runners and casual sitters are posts too: clearing only the walkers leaves yesterday's kit on the street.
      for (const [id, p] of [...posts]) {
        if (p.role !== 'footballer') continue;
        const a = crowd.agents.find((x) => x.id === id);
        if (a) forget(a);
        else {
          posts.delete(id);
          deferred.delete(p.key);
        }
      }
      for (const a of [...crowd.agents]) if (a.role === 'footballer' && !a.held) forget(a);
      casuals.length = 0;
      if (mode === 'lecture') {
        for (let i = 0; i < 3; i++) {
          const at = { x: PLACES.lecture.x + i * 1.4, z: PLACES.lecture.z + (i % 2) * 1.4 };
          const a = post({ key: `football-lecture-${i}`, role: 'footballer', station: 'lecture', at, fixed: true, kit: false }, models('student'));
          if (a) casuals.push(a);
        }
      } else if (mode === 'jcr') {
        const seats = seatsNear(PLACES.jcr, 2);
        for (let i = 0; i < 2; i++) {
          const spec: Post = { key: `football-jcr-${i}`, role: 'footballer', station: 'jcr', at: PLACES.jcr, fixed: true, kit: false };
          const a = seats[i] ? sit(spec, seats[i], models('student')[i % models('student').length]) : post(spec, models('student'));
          if (a) casuals.push(a);
        }
      }
      lastKit = mode;
    }
    if (mode !== 'dawn' && mode !== 'training') return;
    // The crowd's own footballer walkers join the run; sending them to the pitch keeps kit off the town streets.
    // Only fill the shortfall with a post, so the three roster footballers never become six.
    const runners = free('footballer');
    for (let i = 0; i < (mode === 'dawn' ? 4 : 3); i++) {
      const at = { x: PLACES.pitch.x + i * 2, z: PLACES.pitch.z + i * 2 };
      const key = `football-run-${i}`; // stable: the runner's body may be replaced, the post may not be duplicated
      const a = runners[i] ?? post({ key, role: 'footballer', station: 'pitch', at, fixed: false, kit: true }, models('footballer'));
      if (!a) continue;
      claim(a, { key, role: 'footballer', station: mode === 'dawn' ? 'home' : 'pitch', at: PLACES.pitch, fixed: false, kit: true });
      a.kit = true;
      if (!a.goal && !a.route) send(a, mode === 'training' ? PLACES.shuttle : PLACES.pitch);
    }
  }

  function staffAt(h: number): void {
    const office = inWindow(h, 7, 12.5) || inWindow(h, 14, 17);
    const lunch = inWindow(h, 12.5, 14);
    if (h >= 17 || h < 7) {
      for (const a of staff) forget(a);
      staffCars.motions.forEach((m, i) => (lastCar[i] = m.state));
      return;
    }
    for (let i = 0; i < staff.length; i++) {
      const spot = staffCars.spots[i];
      const at = (where: 'office' | 'lunch') => {
        const p = spot[where];
        return { x: p.x + (i ? 1.4 : -1.4), z: p.z + 1.4 };
      };
      const state = staffCars.motions[i].state;
      if (state !== lastCar[i]) {
        if (state === 'to-lunch' || state === 'to-office') {
          forget(staff[i]); // in the car, out of sight until it arrives
          staff[i] = null;
        } else if (state === 'at-lunch' || state === 'at-office') {
          const where = state === 'at-lunch' ? 'lunch' : 'office';
          const a = free('staff')[0];
          staff[i] = a ? claim(a, { key: `staff-${i}-${where}`, role: 'staff', station: where, at: at(where), fixed: true }) : post({ key: `staff-${i}-${where}`, role: 'staff', station: where, at: at(where), fixed: true }, models('staff'));
          if (a) send(a, at(where));
        }
        lastCar[i] = state;
      }
      if (!mine(staff[i]) && (office || lunch)) {
        const where = lunch ? 'lunch' : 'office';
        const a = free('staff')[0];
        staff[i] = a ? claim(a, { key: `staff-${i}-${where}`, role: 'staff', station: where, at: at(where), fixed: true }) : post({ key: `staff-${i}-${where}`, role: 'staff', station: where, at: at(where), fixed: true }, models('staff'));
        if (a) send(a, at(where));
      }
    }
  }

  function driversAt(h: number): void {
    const active = inWindow(h, 6, 22) && !!kekes;
    for (const i of aiIndices()) {
      if (!active) {
        forget(drivers[i]);
        drivers[i] = null;
        ai[i] = newAIKeke();
        continue;
      }
      if (!ai[i]) ai[i] = newAIKeke();
      const seat0 = kekes!.seats[i][0];
      const spot = kekes!.spots[i];
      if (mine(drivers[i]) && seat0) continue;
      forget(drivers[i]);
      const a = post({ key: `keke-driver-${i}`, role: 'keke-rider', station: 'keke', at: { x: spot.x + 1.5, z: spot.z + 1.5 }, fixed: false }, models('keke-rider'));
      if (a && seat0 && crowd.boardSeat(a, seat0)) {
        a.role = 'keke-rider';
        drivers[i] = a;
      } else {
        // A blocked door is temporary. Keep the held waiter: `owned()` finds it next frame, so it retries the same
        // seat without a second body appearing. Deleting it here was why the keke often had no visible driver.
        drivers[i] = null;
      }
    }
    for (const i of kekes ? kekes.spots.map((_, k) => k).filter((k) => !aiIndices().includes(k)) : []) {
      if (drivers[i]) {
        forget(drivers[i]);
        drivers[i] = null;
      }
    }
  }

  /** Map the roster's named place to a real point: the same walking points, staff cars and keke stops other roles use. */
  const townPlace = (place: Place): { x: number; z: number } | null => {
    switch (place) {
      case 'gate':
        return PLACES.gate;
      case 'patrol':
        return PLACES.patrol;
      case 'home':
        return PLACES.home;
      case 'pitch':
        return PLACES.pitch;
      case 'jcr':
        return PLACES.jcr;
      case 'office':
        return staffCars.spots[0]?.office ?? null;
      case 'lunch':
        return staffCars.spots[0]?.lunch ?? null;
      case 'guard-room':
        return PLACES.gate; // a student does not report for guard duty
      case 'stop':
        return fares?.stops[0]?.wait ?? worldFareStops(world)[0]?.wait ?? null;
    }
  };

  /** A fixed stand post: reuse a free body where one fits, else put a fresh one on the post while it is off-screen. */
  const station = (spec: Post, pool: number[], fits: (model: number) => boolean): Agent | null => {
    const had = owned(spec.key);
    if (had) return had;
    if (deferred.has(spec.key)) {
      if (dist(me, spec.at) > POST_NEAR) return null;
      deferred.delete(spec.key);
    }
    // Only somebody on their feet and already near the post can take it: a sitter cannot be sent anywhere until
    // they stand, and somebody across town would leave the shop empty for the whole walk.
    const onFoot = (a: Agent) => !a.seat && ['walk', 'pause', 'toGoal', 'rejoin'].includes(a.state);
    const candidate = free('student').find((a) => fits(a.model) && onFoot(a) && dist(a, spec.at) < 12);
    if (!candidate) return post(spec, pool);
    const a = claim(candidate, { ...spec, at: { ...spec.at } });
    if (dist(candidate, me) > DRAW_FAR) {
      // Out of the draw range: put them straight on the post, so the shop is staffed as it comes into view.
      candidate.x = spec.at.x;
      candidate.z = spec.at.z;
      candidate.goal = null;
      candidate.route = null;
      candidate.state = 'wait';
      return a;
    }
    // In view: let them walk to the post rather than jump across the street. If there is no way there, drop the
    // claim and put a fresh body on the post instead of leaving an empty shop with a held sitter somewhere else.
    if (send(a, spec.at)) return a;
    forget(a);
    return post(spec, pool);
  };

  function shopkeepersAt(h: number): void {
    if (!inWindow(h, SHOP_HOURS.start, SHOP_HOURS.end)) {
      for (const [id, p] of [...posts]) {
        if (!p.key.startsWith('shop-')) continue;
        const a = crowd.agents.find((x) => x.id === id);
        if (a) forget(a);
        else {
          posts.delete(id);
          deferred.delete(p.key);
        }
      }
      return;
    }
    const women = [...models('student'), ...models('staff')].filter(isFemaleModel);
    SHOP_POSTS.forEach((p, i) => {
      const interior = SHOP_INTERIORS[i];
      const spec: Post = { key: `shop-${i}-${p.kind}`, role: 'student', station: p.kind, at: { x: p.x, z: p.z }, fixed: true };
      // Do not spend a body on a shop the player cannot see: keep it deferred until they come back down the street.
      if (dist(me, spec.at) > POST_NEAR) {
        deferred.add(spec.key);
        return;
      }
      const had = owned(spec.key);
      if (had) {
        // Small, deterministic day's work: mostly at the counter facing the doorway, now and then turning to the
        // stock at the other prevalidated inside point, then back. Both points are indoors and clear of colliders.
        const atStock = Math.floor(h * 6 + i * 2) % 5 === 0;
        const spot = atStock ? interior.stock : interior.stand;
        had.x = spot.x;
        had.z = spot.z;
        had.y = interior.floor;
        had.face = atStock ? { x: interior.stand.x, z: interior.stand.z } : { ...p.face };
        return;
      }
      // The outdoor graph has no nodes in these shops: place a fresh held body on the checked indoor floor rather
      // than sending a passer-by through the frontage. One call, one keeper, and the usual post bookkeeping below.
      claim(crowd.placeIndoor(p.x, p.z, p.face.x, p.face.z, (m) => women.includes(m) && isFemaleModel(m)), spec);
    });
  }

  /** Give the roster's free students a real destination, a stand at the end, then their household lifestyle errand. */
  function townspeopleAt(roster: Roster, h: number): void {
    const place = roster.places.student;
    const at = place ? townPlace(place) : null;
    for (const a of free('student')) {
      if (a.seat) continue;
      const previous = errands.get(a.id);
      if (a.goal || a.route) {
        errands.set(a.id, { outbound: true, until: 0, trips: previous?.trips ?? 1 });
        continue;
      }
      if (previous?.outbound) {
        // The crowd has just cleared their goal on arrival: stand a moment before the next errand.
        errands.set(a.id, { outbound: false, until: errandClock + ERRAND_DWELL, trips: previous.trips });
        continue;
      }
      if (previous && errandClock < previous.until) continue;
      const trip = (previous?.trips ?? 0) + 1;
      const target = trip === 1 ? at : lifestyleGoalFor(a.id, a.role ?? 'student', isFemaleModel(a.model), h);
      const sent = (target && sendErrand(a, target, trip)) || (at && target !== at && sendErrand(a, at, trip));
      if (sent) errands.set(a.id, { outbound: true, until: 0, trips: trip });
    }
    for (const id of errands.keys()) if (!crowd.agents.some((a) => a.id === id)) errands.delete(id);
  }

  /** The Taunt/alert clip is owned by the guards: no ordinary walker or fare copies it any more. */
  function alertGuards(dt: number, meNow: { x: number; z: number }): void {
    alertClock += dt;
    for (const candidate of guards) {
      if (!candidate) continue;
      const g = candidate;
      if (!mine(g) || g.still > 0 || g.seated || g.seat || dist(g, meNow) > GUARD_ALERT.range) continue;
      if (alertClock < (alertAt.get(g.id) ?? -Infinity)) continue;
      if (crowd.perform(g, 'Taunt', GESTURE_SECONDS.Taunt, meNow)) alertAt.set(g.id, alertClock + GUARD_ALERT.again);
    }
  }

  return {
    plan(hours, meNow, dt = lastDt, passengerRide = null): RoutinePlan {
      Object.assign(me, meNow);
      lastDt = dt;
      const h = h24(hours);
      const roster = rosterFor(hours, me);
      prune(hours, roster); // before crowd.update counts the next frame
      const controls: (DriveControls | null)[] = [];
      const engine: boolean[] = [];
      const n = kekes ? kekes.spots.length : 0;
      // Everything on the road as the AI drivers see it: each keke and car (a spare keke, or a car with no route and
      // nobody at the wheel, parked), and the staff cars on their way.
      const aiNow = aiIndices();
      const onRoad: { who: unknown; t: Traffic }[] = [];
      kekes?.spots.forEach((s, k) =>
        onRoad.push({ who: s, t: { x: s.x, z: s.z, yaw: s.yaw, speed: kekes.motions[k].speed, half: 1.33, parked: k !== kekes.driven && !aiNow.includes(k) } }),
      );
      vehicles?.spots.forEach((s, k) =>
        onRoad.push({ who: s, t: { x: s.x, z: s.z, yaw: s.yaw, speed: vehicles.motions[k].speed, half: CAR_SPECS[s.key].length / 2, parked: k !== vehicles.driven && !s.route?.length } }),
      );
      for (const m of staffCars.movers()) onRoad.push({ who: m, t: { ...m, half: 2.3 } });
      for (let i = 0; i < n; i++) {
        if (i === (kekes?.driven ?? -1)) {
          controls.push(null); // the player's controls stay authoritative
          engine.push(true);
          continue;
        }
        if (!aiIndices().includes(i)) {
          controls.push(null); // a parked spare
          engine.push(false);
          continue;
        }
        if (passengerRide && i === passengerRide.kekeIndex) {
          const cur = ai[i];
          if (cur && cur.rider !== null) {
            riders.alight(cur.rider);
            riders.release(cur.rider);
            ai[i] = newAIKeke();
          }
          const spot = kekes!.spots[i];
          const m = kekes!.motions[i];
          if (passengerRide.braking) {
            controls.push(Math.abs(m.speed) <= 0.2 ? parked : { pedal: m.speed > 0 ? -0.8 : 0.8, steer: 0, handbrake: false });
          } else if (!passengerRide.target) {
            passengerGoalKey = '';
            controls.push(parked);
          } else {
            const key = `${i}:${passengerRide.target.x.toFixed(1)},${passengerRide.target.z.toFixed(1)}`;
            if (key !== passengerGoalKey) {
              passengerGoalKey = key;
              passengerRoad = newRoad();
            }
            controls.push(
              driveToTarget(
                passengerRoad,
                {
                  id: i,
                  dt,
                  x: spot.x,
                  z: spot.z,
                  yaw: spot.yaw,
                  speed: m.speed,
                  hit: m.hit,
                  blocked: m.blocked,
                  bench: kekes!.seats[i],
                  obstacles: world.colliders,
                  solid: solidFor(spot),
                  routes: senses?.routes,
                  traffic: onRoad.filter((o) => o.who !== spot).map((o) => o.t),
                  active: true,
                },
                passengerRide.target,
                FARES.dropReach,
              ),
            );
          }
          engine.push(true);
          continue;
        }
        if (i === hailedIdx && hailedTimer > 0) {
          controls.push(parked);
          engine.push(true);
          continue;
        }
        const spot = kekes!.spots[i];
        const m = kekes!.motions[i];
        const result = kekeStep(ai[i] ?? (ai[i] = newAIKeke()), {
          id: i,
          dt,
          x: spot.x,
          z: spot.z,
          yaw: spot.yaw,
          speed: m.speed,
          hit: m.hit,
          blocked: m.blocked,
          bench: kekes!.seats[i],
          obstacles: world.colliders,
          solid: solidFor(spot),
          routes: senses?.routes,
          traffic: onRoad.filter((o) => o.who !== spot).map((o) => o.t),
          active: h >= 6 && h < 22,
        }, fares?.stops ?? [], riders, ledger, rand);
        controls.push(result.controls);
        engine.push(result.engine);
      }
      // The downloaded cars follow their own little road loops. A car the player has boarded keeps its controls
      // authoritative; one without a route stays parked. Neither touches keke controls, seats or fares.
      const carControls: (DriveControls | null)[] = [];
      const carEngine: boolean[] = [];
      vehicles?.spots.forEach((s, i) => {
        if (i === vehicles.driven) {
          carControls.push(null);
          carEngine.push(true);
          return;
        }
        if (!s.route?.length) {
          carControls.push(null);
          carEngine.push(false);
          return;
        }
        carControls.push(trafficControls(CAR_SPECS[s.key], traffic[i], s, vehicles.motions[i], s.route, world.colliders, dt));
        carEngine.push(true);
      });
      return { controls, engine, vehicles: { controls: carControls, engine: carEngine }, traffic: staffCars.movers(), earnings: ledger };
    },
    update(dt, hours, meNow): void {
      lastDt = dt;
      Object.assign(me, meNow);
      if (hailedTimer > 0) {
        hailedTimer = Math.max(0, hailedTimer - dt);
        const s = hailedIdx !== null ? kekes?.spots[hailedIdx] : undefined;
        if (hailedTimer <= 0 || !s || hailedIdx === kekes?.driven || Math.hypot(s.x - meNow.x, s.z - meNow.z) > 26) {
          hailedIdx = null;
          hailedTimer = 0;
        }
      }
      const h = h24(hours);
      errandClock += dt;
      guardsAt(h);
      footballersAt(h);
      staffAt(h);
      driversAt(h);
      shopkeepersAt(h);
      townspeopleAt(rosterFor(hours, me), h);
      alertGuards(dt, meNow);
    },
    hailKeke(x, z): boolean {
      const idx = findHailable(x, z);
      if (idx === null) return false;
      hailedIdx = idx;
      hailedTimer = 9;
      return true;
    },
    nearestHailableKeke(x, z): number | null {
      return findHailable(x, z);
    },
    kekeIndexOfSeat(seat): number | null {
      if (!seat || !kekes) return null;
      const b = boardingOf(seat);
      if (!b || b.driver) return null;
      for (const i of aiIndices()) {
        if (kekes.seats[i]?.includes(seat)) return i;
      }
      return null;
    },
  };
}
