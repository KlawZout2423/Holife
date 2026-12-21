// Driving a keke. The Bajaj RE as the game drives it: an engine that pulls as hard as the tyres allow and then as
// hard as its 7.6 kW allows, four gears and a reverse, drum brakes, a handlebar turning the one front wheel, and a
// body that leans out of turns, squats as it pulls away and dives when it brakes; and its footprint kept out of
// everything solid. Pure (no three.js, no keyboard), so the tests can drive it, and townspeople drivers can later.
//
// The model: a bicycle (one steered wheel in front, a rear axle that rolls straight), which a tricycle is exactly.
// The keke's spot (its Carrier: x, z, yaw, plus y, pitch, roll) is moved in place; seats, outlines and the model
// follow it (keke.ts KekeFleet).
//
// The tyres grip as well as the ground lets them (TYRE_GRIP): past that the keke slides wide of the line the bars ask
// for, its nose a few degrees into the turn, and straightens up when you ease off. It never spins. Near its tipping
// limit the inside back wheel lifts; it never rolls over (the steering keeps it under the limit on level ground).
import type { Rect } from './collision.ts';
import type { GroundKind } from './ground.ts';
import type { Walls } from './walls.ts';
import type { Carrier } from './seating.ts';
import { BIKE } from './scene/bikeSpec.ts';
import { rise } from './scene/hills.ts';

const G = 9.81;

/**
 * How well tyres grip each kind of ground (μ). [guess] game feel, from ChatGPT's table (2026-11-24): dry tarmac
 * 0.90; concrete paving a little less; red laterite, dusty in the dry season, about half; short grass less again.
 */
export const TYRE_GRIP: Record<GroundKind, number> = { asphalt: 0.9, concrete: 0.8, earth: 0.45, grass: 0.38 };

/**
 * [guess] How rough each kind of ground rides: the height (m) of its bumps, and how much harder it is to roll over
 * than tarmac (rolling resistance on gravel and dirt runs two to four times tarmac's, grass more). Ho's untarred roads
 * are stony laterite, washed into ruts and ridges by the rains.
 */
export const ROUGH: Record<GroundKind, { bump: number; rolling: number }> = {
  asphalt: { bump: 0, rolling: 1 },
  concrete: { bump: 0.004, rolling: 1.15 },
  earth: { bump: 0.03, rolling: 3 },
  grass: { bump: 0.035, rolling: 5 },
};

/** [guess] game feel: at this speed (m/s) the wheel takes twice as long to come on as at a standstill. */
const STEER_EASE = 36;

/** Everything the driving model needs to know about one vehicle. See `RE` and `scene/vehicleSpecs.ts`. */
export interface VehicleSpec {
  name: string;
  wheelbase: number;
  frontAxle: number;
  rearAxle: number;
  track: number;
  tyre: number;
  mass: number;
  passenger: number;
  power: number;
  pull: number;
  drag: number;
  rolling: number;
  engineBrake: number;
  brake: number;
  handbrake: number;
  reverse: { top: number; pull: number };
  steerMax: number;
  steerRate: number;
  steerBack: number;
  grip: number;
  idle: number;
  shiftUp: number;
  shiftDown: number;
  gears: readonly number[];
  shiftTime: number;
  rollPer: number;
  pitchPer: number;
  cgBack: number;
  cgHeight: number;
  seatBack: number;
  seatHeight: number;
  slideGain: number;
  slideDamp: number;
  slideMax: number;
  liftFrom: number;
  liftMax: number;
  /** Circles along its middle that must stay out of everything solid, in the vehicle's frame. */
  footprint: { r: number; z: readonly number[] };
  /**
   * Anti-lock brakes and stability control (the cars; a keke has neither): hard braking or pulling away leaves the
   * tyres enough grip to keep turning, so a car braking into a bend still follows the wheel instead of sliding on.
   */
  abs?: boolean;
  /**
   * Pulled round on the handbrake (the cars): the locked back wheels keep only `grip` of their sideways grip, so the
   * tail steps out `gain` times as eagerly as in a slide, up to `max` rad from the way it's going. When the tyres catch
   * it again the car carries on the way its nose points: it comes out of a handbrake turn facing the new way.
   */
  drift?: { grip: number; gain: number; max: number };
  /**
   * A motorbike leans *into* the corner: the roll target is `-side * per`, capped at `max`, with an optional spring
   * stiffness/damping (the car/keke defaults). Leave it unset for every two-/three-wheeled car and tricycle.
   */
  lean?: { per: number; max: number; stiffness?: number; damping?: number };
}

/**
 * The Bajaj RE 4S. [spec] from Bajaj's spec sheets (bajajauto.com, globalbajaj.com: 65 km/h, 4 forward gears and
 * reverse, 2.88 m turning circle radius, 7.6 kW, kerb weight 348-362 kg by market); [model] from keke.glb; [guess]
 * the rest, chosen to land on the [spec] figures.
 */
export const RE: VehicleSpec = {
  name: 'Bajaj RE',
  wheelbase: 2.0, // [spec]
  /** z of the axles in the keke's frame. [model] */
  frontAxle: 0.95,
  rearAxle: -1.05,
  /** Between the rear wheels. [model] */
  track: 1.15,
  /** Tyre radius: 4.00-8. [spec] */
  tyre: 0.204,
  /** Kerb weight [spec] and the driver [guess]. */
  mass: 355 + 75,
  /** Each passenger [guess]: a full keke pulls away slower. */
  passenger: 70,
  /** At the rear wheels: 7.6 kW at the crank [spec], 85% of it through chain, gears and differential [guess]. */
  power: 7600 * 0.85,
  /** The most push the rear tyres give in first gear, N [guess]: about 2.3 m/s² pulling away with only the driver. */
  pull: 1000,
  /** ½ρ·CdA, N per (m/s)² [guess: CdA 1.45 m², a 1.7 m tall box with open sides]: with `power`, tops out at 65 km/h. */
  drag: 0.5 * 1.2 * 1.45,
  /** Tyres on tarmac [guess]. */
  rolling: 0.015,
  /** Off the throttle in gear, the engine holds it back, m/s² [guess]. */
  engineBrake: 0.45,
  /** Drum brakes on all three wheels, m/s² [guess: about 0.55 g]. */
  brake: 5.4,
  /** The parking brake, rear wheels only, m/s² [guess]. */
  handbrake: 3.2,
  /** Reverse gear: how fast at most (m/s) and how hard it pulls (N) [guess]. */
  reverse: { top: 3.6, pull: 700 },
  /** Front wheel at full lock: a 2.88 m turning circle radius [spec] for the front wheel is asin(2.0 / 2.88). */
  steerMax: Math.asin(2.0 / 2.88),
  /** How fast the bars turn while held (rad/s), and come back when let go (the trail straightens them) [guess]. */
  steerRate: 1.7,
  steerBack: 2.8,
  /**
   * The most sideways pull the steering asks for at speed, m/s²: a keke tips over at about 0.6 g, so the bars only
   * turn as far as keeps it near 0.45 g [guess]. At 50 km/h that's a 43 m curve; walking pace, full lock.
   */
  grip: 4.5,
  /** Engine speeds [guess]: idle, and where the gears change up. */
  idle: 1300,
  shiftUp: 5300,
  shiftDown: 2100,
  /** Road speed (km/h) in each gear at 5500 rpm [guess, spread up to the 65 km/h top]. */
  gears: [19, 33, 48, 66],
  /** Seconds the drive is off while changing gear (the clutch in, the twist grip turned, the clutch out). [guess] */
  shiftTime: 0.28,
  /** How far it leans: radians of roll per m/s² sideways and of pitch per m/s² along [guess: about 3° at 0.45 g]. */
  rollPer: 0.012,
  pitchPer: 0.007,
  /** The centre of mass with the driver aboard: how far behind the front axle, and how high [guess]. */
  cgBack: 1.2,
  cgHeight: 0.65,
  /** Where a passenger's weight sits on the back bench: behind the front axle, and how high [guess]. */
  seatBack: 1.7,
  seatHeight: 1.0,
  /** Seconds of slide per m/s² the turn asks for beyond the grip: how far the nose swings in [guess]. */
  slideGain: 1.5,
  /** How fast (per second, per unit of grip) the tyres pull a slide straight once there's grip to spare [guess]. */
  slideDamp: 4,
  /** The most a slide turns it from the way it's going (rad, about 26°) [guess]: it drifts, it never spins. */
  slideMax: 0.45,
  /** The inside back wheel starts to lift at this share of the tipping limit, and lifts at most this far (rad). [guess] */
  liftFrom: 0.7,
  liftMax: 0.12,
  footprint: { r: 0.65, z: [-0.68, -0.23, 0.23, 0.68] },
};

/**
 * The sideways pull (m/s²) at which the keke goes up on two wheels. A delta tricycle tips over the line from its front
 * wheel to a back wheel, so what holds it up is half the back track scaled by how far back its weight is, against how
 * high that weight is: about 0.53 g with the driver alone. Passengers sit further back (wider) but higher (worse).
 */
export function tipAccel(passengers = 0, spec: VehicleSpec = RE): number {
  const m0 = spec.mass;
  const mp = Math.max(0, passengers) * spec.passenger;
  const back = (m0 * spec.cgBack + mp * spec.seatBack) / (m0 + mp);
  const high = (m0 * spec.cgHeight + mp * spec.seatHeight) / (m0 + mp);
  return (G * (spec.track / 2) * (back / spec.wheelbase)) / high;
}

/** Circles that cover the keke's footprint (1.30 × 2.66 m), in its frame: four along its middle. */
export const FOOTPRINT = RE.footprint;

/** Somebody on foot the keke must not run into. */
export interface Person {
  x: number;
  z: number;
}
const PERSON_R = 0.3;

/** What the keke needs to know of the world. */
export interface DriveWorld {
  colliders: readonly Rect[];
  walls: Walls;
  bounds: Rect;
  /** Height of the surface at (x, z) (WorldInfo.ground). */
  ground: (x: number, z: number) => number;
  /** What the ground is at (x, z) (WorldInfo.surface); tarmac everywhere without it. */
  surface?: (x: number, z: number) => GroundKind;
}

/** The driver's hands and feet: the pedal (W / S, or the stick), the handlebar (A / D) and the parking brake. */
export interface DriveControls {
  /** -1..1. Forward speeds up when going forward (or at a stop), back brakes; at a stop, back is reverse. */
  pedal: number;
  /** -1..1, left positive. */
  steer: number;
  handbrake: boolean;
}

/** How a keke is moving: everything a frame needs beyond where it is. */
export interface Motion {
  /** m/s along its front; negative reversing. */
  speed: number;
  /** The front wheel's angle, radians, left positive. */
  steer: number;
  /** How far the wheels have turned (radians), for drawing them. */
  spin: number;
  /** The gear: -1 reverse, 1-4. */
  gear: number;
  /** Engine speed, rpm; 0 when it isn't running. */
  rpm: number;
  /** How hard the engine is working, 0..1 (for its sound). */
  load: number;
  /** Seconds left of a gear change. */
  shifting: number;
  /** Running (somebody's in the driver's seat). */
  engine: boolean;
  /** Seconds since it was started, for the starter's whirr. */
  started: number;
  /** The lean from moving, and how fast it's changing (a spring: it rocks a little). */
  roll: number;
  rollV: number;
  pitch: number;
  pitchV: number;
  /** Height of its base, following the road on a spring (a kerb is a jolt). */
  y: number;
  yV: number;
  /** How hard it hit something this step, m/s into it (0 if nothing). */
  hit: number;
  /** It stopped for somebody in the way this step. */
  blocked: boolean;
  /** Against something last step (scraping along it, not a fresh hit). */
  touching: boolean;
  /** Seconds it has been standing still: back (S) only selects reverse after a moment at a stop. */
  still: number;
  /** How fast it's sliding sideways at the back axle, m/s, left positive (0 while the tyres grip). */
  slip: number;
  /** The sideways pull the tyres are giving, m/s², left positive (what it leans and lifts with). */
  side: number;
  /** How grippy the ground under it is (TYRE_GRIP). */
  grip: number;
  /** The inside back wheel lifting: extra roll, radians, left side up positive; and how fast it's changing. */
  lift: number;
  liftV: number;
  /** How sound it is, 1 new down to DAMAGE.least: crashes dent it, and a battered keke pulls weaker. */
  condition: number;
  /** True while service or parking brakes are actively slowing the vehicle (for brake lights). */
  braking?: boolean;
}

export function newMotion(y = 0): Motion {
  return {
    speed: 0, steer: 0, spin: 0, gear: 1, rpm: 0, load: 0, shifting: 0, engine: false, started: 0,
    roll: 0, rollV: 0, pitch: 0, pitchV: 0, y, yV: 0, hit: 0, blocked: false, touching: false, still: 0,
    slip: 0, side: 0, grip: TYRE_GRIP.asphalt, lift: 0, liftV: 0, condition: 1, braking: false,
  };
}

/**
 * [guess] What crashes do: nothing under `from` m/s into something (a nudge), then `per` of its condition for every
 * m/s over (30 km/h into a wall: about a quarter), never below `least`. A battered keke keeps `weakest` of its pull.
 */
export const DAMAGE = { from: 2.5, per: 0.04, least: 0.2, weakest: 0.4 };

/** [guess] Mending it, pesewas per point (1%) of condition lost: GH₵1 a point, GH₵80 for a wreck. */
export const REPAIR = { perPoint: 100 };

/** What mending a keke in `condition` costs, in pesewas. */
export function repairCost(condition: number): number {
  return Math.round((1 - Math.min(1, Math.max(0, condition))) * 100) * REPAIR.perPoint;
}

/** Seconds at a stop with back (S) held before reverse goes in: braking to a stop doesn't roll you backwards. */
const REVERSE_AFTER = 0.35;
/** Scraping along a wall slows it, m/s² [guess]. */
const SCRAPE = 3;

/** Whether a keke has settled: not rolling, not rocking. Settled kekes needn't be stepped. */
export function settled(m: Motion): boolean {
  return (
    Math.abs(m.speed) < 1e-3 &&
    Math.abs(m.rollV) + Math.abs(m.pitchV) + Math.abs(m.yV) + Math.abs(m.liftV) < 1e-3 &&
    Math.abs(m.roll) + Math.abs(m.pitch) + Math.abs(m.lift) + Math.abs(m.slip) < 1e-3
  );
}

/** The handlebar's limit at speed v (m/s): full lock at walking pace, less as the speed builds (spec.grip). */
export function steerLimit(v: number, spec: VehicleSpec = RE): number {
  const v2 = v * v;
  return v2 < 1e-6 ? spec.steerMax : Math.min(spec.steerMax, Math.atan((spec.grip * spec.wheelbase) / v2));
}

/** The radius (m) the rear axle's middle turns on for a front wheel angle (rad): wheelbase / tan(angle). */
export function turnRadius(steer: number, spec: VehicleSpec = RE): number {
  return spec.wheelbase / Math.tan(Math.abs(steer));
}

/**
 * Steps a keke by dt: the controls (null: nobody driving, the brake held), its speed, steering, movement with
 * collision, and its lean and ride height. `people` AI drivers stop for; `passengers` slow it. `player` is the
 * player driving: it takes no automatic braking.
 */
export function stepVehicle(
  spec: VehicleSpec,
  c: Carrier,
  m: Motion,
  controls: DriveControls | null,
  world: DriveWorld,
  dt: number,
  people: readonly Person[] = [],
  passengers = 0,
  player = false,
): void {
  m.hit = 0;
  m.blocked = false;
  if (dt <= 0) return;
  const mass = spec.mass + passengers * spec.passenger;
  const near = nearBoxes(c, world.colliders, Math.abs(m.speed) * dt + 3, spec);
  m.grip = gripUnder(c, world, spec);
  const rolling = rollingUnder(c, world, spec);
  const slope = underWheels(c, world.ground, spec).pitch + hillUnder(c, spec); // up the way it faces is positive
  const drifting = !!(spec.drift && controls?.handbrake && Math.abs(m.speed) > 2);
  const tip = tipAccel(passengers, spec);
  // Somebody in the road ahead: an AI driver brakes to stop short of them (hitting them is still never allowed:
  // move()). The player drives their own vehicle: no automatic braking, so people near the road never grab the pedals.
  // Backing away is the player's too, so the brake is never held on either.
  const hold = player || (controls && controls.pedal < 0 && m.speed <= 0.05) ? 0 : brakeFor(c, m.speed, people, spec);
  if (hold > 0) m.blocked = true;
  // Short steps: no more than 20 cm a step (a third of a footprint circle, so nothing thin is driven through).
  const n = Math.max(1, Math.ceil(dt / (1 / 60)), Math.ceil((Math.abs(m.speed) * dt) / 0.2));
  const h = dt / n;
  let impact = 0;
  for (let i = 0; i < n; i++) {
    const v0 = m.speed;
    longitudinal(m, controls, mass, m.grip, h, hold, spec, rolling, slope);
    steering(m, controls, h, spec);
    const aLong = (m.speed - v0) / h;
    move(c, m, world, near, people, aLong, h, spec, drifting);
    impact = Math.max(impact, m.hit); // a later short step against the same wall mustn't wipe the hit out
    // The lean: a bike rolls into the turn, a car or keke out of it; pulling away squats it, braking dips its nose.
    const roll = spec.lean
      ? clamp(-m.side * spec.lean.per, -spec.lean.max, spec.lean.max)
      : clamp(m.side * spec.rollPer, -0.07, 0.07);
    spring(m, 'roll', 'rollV', roll, spec.lean?.stiffness ?? 9, spec.lean?.damping ?? 0.55, h);
    spring(m, 'pitch', 'pitchV', clamp(aLong * spec.pitchPer, -0.05, 0.03), 9, 0.6, h);
    // Near the tipping limit the weight comes off the inside back wheel and it lifts (the left side up in a left
    // turn, as the lean). A bike has no inside wheel, so its liftMax is 0 and this spring stays still.
    if (spec.liftMax > 0) {
      const share = Math.abs(m.side) / tip;
      const lift = Math.sign(m.side) * spec.liftMax * clamp((share - spec.liftFrom) / (1 - spec.liftFrom), 0, 1);
      spring(m, 'lift', 'liftV', lift, 12, 0.7, h);
    }
    m.spin += (m.speed * h) / spec.tyre;
  }
  m.spin %= Math.PI * 2;
  m.hit = impact;
  if (impact > DAMAGE.from) m.condition = Math.max(DAMAGE.least, m.condition - (impact - DAMAGE.from) * DAMAGE.per);
  ride(c, m, world, dt, spec);
  engine(m, controls, dt, spec);
}

/** Steps a keke with the Bajaj RE spec; the entry point main.ts and the keke tests use. */
export function stepKeke(
  c: Carrier,
  m: Motion,
  controls: DriveControls | null,
  world: DriveWorld,
  dt: number,
  people: readonly Person[] = [],
  passengers = 0,
  player = false,
): void {
  stepVehicle(RE, c, m, controls, world, dt, people, passengers, player);
}

/** Steps the generated commuter bike; `player` turns off the AI auto-brake just as it does for cars. */
export function stepMotorbike(
  c: Carrier,
  m: Motion,
  controls: DriveControls | null,
  world: DriveWorld,
  dt: number,
  people: readonly Person[] = [],
  player = false,
): void {
  stepVehicle(BIKE, c, m, controls, world, dt, people, 0, player);
}

/**
 * Speeding up, slowing down: the engine (or reverse), the brakes, the air and the tyres. The brakes can't stop it
 * harder than the ground grips (`grip`, μ): on laterite or grass the wheels lock and it takes longer.
 */
function longitudinal(m: Motion, k: DriveControls | null, mass: number, grip: number, h: number, hold = 0, spec: VehicleSpec = RE, rolling = 1, slope = 0): void {
  const v = m.speed;
  const pedal = hold > 0 ? Math.min(0, k ? clamp(k.pedal, -1, 1) : 0) : k ? clamp(k.pedal, -1, 1) : 0; // off the throttle
  let force = 0;
  let brake = k ? (k.handbrake ? spec.handbrake : 0) : spec.handbrake; // nobody driving: the parking brake is on
  brake = Math.max(brake, hold);
  if (pedal > 0) {
    if (v < -0.2) brake = Math.max(brake, pedal * spec.brake);
    else if (m.shifting <= 0 && m.engine) {
      const sound = DAMAGE.weakest + (1 - DAMAGE.weakest) * m.condition;
      force = pedal * sound * Math.min(spec.pull, spec.power / Math.max(v, 0.5));
    }
  } else if (pedal < 0) {
    // Only wait REVERSE_AFTER when shifting down from forward/neutral; once already in reverse gear, keep pulling.
    if (v > 0.2 || (v >= 0 && m.gear >= 0 && m.still < REVERSE_AFTER)) brake = Math.max(brake, -pedal * spec.brake);
    else if (m.engine) force = pedal * spec.reverse.pull * Math.max(0, 1 - -v / spec.reverse.top);
  }
  brake = Math.min(brake, grip * G);
  m.braking = !!k && brake > 0 && (Math.abs(v) > 0.08 || pedal < 0);
  // Progressive braking: ease initial bite so tapping slows smoothly instead of snapping to a halt.
  const effBrake = brake * (0.65 + 0.35 * Math.min(1, Math.abs(v) / 6));
  // Up a slope gravity holds it back, down one it runs on (and a car let go on a hill rolls, unless the brakes hold it).
  let next = v + ((force - spec.drag * v * Math.abs(v)) / mass - G * Math.sin(slope)) * h;
  // Don't let downhill gravity creep a stopped vehicle forward while the driver is actively holding reverse.
  if (pedal < 0 && brake === 0 && hold === 0 && v <= 0.05 && next > 0) next = 0;
  // What only ever slows it, never pushes it back the other way: the brakes, the tyres, the engine off the throttle.
  // (So with the parking brake on, first gear can't pull it away: 3.2 m/s² against 2.3.)
  const slow = (effBrake + spec.rolling * rolling * G + (pedal === 0 && m.engine ? spec.engineBrake : 0)) * h;
  if (next !== 0) {
    const s = Math.sign(next);
    next -= s * slow;
    if (Math.sign(next) !== s) next = 0;
  }
  m.speed = next;
  m.still = Math.abs(next) < 0.05 ? m.still + h : 0;
}

/**
 * The handlebar: towards where the driver turns it, as far as the speed allows; back to straight when let go. At a
 * standstill it turns at the rack's own rate; at speed it takes longer to sweep its (smaller) limit, so a key held down
 * eases the car into a bend rather than snapping it there, and lets it back out as smoothly.
 */
function steering(m: Motion, k: DriveControls | null, h: number, spec: VehicleSpec = RE): void {
  const lim = steerLimit(m.speed, spec); // its own lock and grip, not a keke's
  const want = (k ? clamp(k.steer, -1, 1) : 0) * lim;
  const back = Math.abs(want) < Math.abs(m.steer) || Math.sign(want) !== Math.sign(m.steer);
  const sweep = (spec.steerMax / spec.steerRate) * (1 + Math.abs(m.speed) / STEER_EASE); // s to sweep the limit
  const eased = Math.min(spec.steerRate, lim / sweep);
  // beyond what the speed allows (it sped up with the wheel over): straight back to the limit at the rack's rate
  const rate = (back ? (Math.abs(m.steer) > lim ? spec.steerBack : (eased * spec.steerBack) / spec.steerRate) : eased) * h;
  m.steer += clamp(want - m.steer, -rate, rate);
}

/**
 * One short step along the road: the rear axle rolls straight ahead while the front wheel's angle swings the keke
 * round it, then the footprint is pushed out of anything it went into. Hitting something head-on stops it; at a
 * glance it loses the speed it had into the wall, then scrapes along it, swinging round to run alongside. It stops
 * dead for people.
 *
 * The tyres give the sideways pull the bars ask for while the ground's grip lasts (less whatever is going on speeding
 * up or braking: a friction circle). Ask for more and the way it goes curves only as much as they can manage: it
 * runs wide, the back stepping out in proportion to what was asked beyond the grip (the nose a few degrees into the
 * turn, at most spec.slideMax), and the tyres pull it straight again once there's grip to spare. `aLong` is how hard
 * it's speeding up this step (m/s²).
 */
function move(c: Carrier, m: Motion, world: DriveWorld, near: readonly Rect[], people: readonly Person[], aLong: number, h: number, spec: VehicleSpec = RE, drifting = false): void {
  const v = m.speed;
  if (v === 0) {
    m.touching = false;
    m.slip = 0;
    m.side = 0;
    return;
  }
  const prev = { x: c.x, z: c.z, yaw: c.yaw };
  const want = (v * v * Math.tan(m.steer)) / spec.wheelbase; // the pull to follow the bars' arc: v × yaw rate
  const d = drifting ? spec.drift! : null; // the back wheels locked by the handbrake
  const most = m.grip * G * (d ? d.grip : 1);
  // a friction circle: what speeding up or braking uses isn't there for turning (with ABS, never more than 60% of it);
  // on the handbrake it's the back wheels that stop it, and the front ones still steer
  const along = d ? 0 : spec.abs ? Math.min(Math.abs(aLong), most * 0.5) : aLong * Math.sign(v) > 0 ? Math.min(Math.abs(aLong), most * 0.7) : aLong;
  const room = Math.sqrt(Math.max(0, most * most - along * along));
  const side = clamp(want, -room, room);
  const slip0 = m.slip;
  // Braking past the grip locks the wheels: with nothing left to steer with it ploughs straight on rather than
  // stepping its tail out (under power it's the back wheels that let go, and it does).
  const steerable = !d && aLong * Math.sign(v) < 0 && most > 0 ? room / most : 1;
  const slipTo = v > 0.5 ? -(want - side) * steerable * spec.slideGain * (d ? d.gain : 1) : 0; // never sliding backwards
  // Past the usual limit (just out of a handbrake turn) a slide may only die away, as the tyres pull it straight.
  const usual = Math.tan(spec.slideMax) * Math.abs(v);
  const lim = d ? Math.tan(d.max) * Math.abs(v) : spec.drift ? Math.max(usual, Math.min(Math.abs(slip0), Math.tan(spec.drift.max) * Math.abs(v))) : usual;
  m.slip = clamp(slip0 + (slipTo - slip0) * (1 - Math.exp(-spec.slideDamp * m.grip * h)), -lim, lim);
  m.side = side;
  // The way it's going turns at side / v; its nose turns that, less however much more the slide has just swung it.
  // A car's tyres catching a handbrake slide (one past the usual limit) bend the way it's going round to its nose,
  // rather than swinging the nose back.
  const catching = !d && !!spec.drift && Math.abs(slip0) > usual && Math.abs(m.slip) < Math.abs(slip0);
  const yawRate = side / v - (catching ? 0 : (Math.atan(m.slip / v) - Math.atan(slip0 / v)) / h);
  const yaw = c.yaw + yawRate * h;
  const mid = c.yaw + (yawRate * h) / 2;
  // forward is (sin yaw, cos yaw); its left is (cos yaw, -sin yaw)
  const rx = c.x + Math.sin(c.yaw) * spec.rearAxle + (Math.sin(mid) * v + Math.cos(mid) * m.slip) * h;
  const rz = c.z + Math.cos(c.yaw) * spec.rearAxle + (Math.cos(mid) * v - Math.sin(mid) * m.slip) * h;
  c.yaw = wrap(yaw);
  c.x = rx - Math.sin(c.yaw) * spec.rearAxle;
  c.z = rz - Math.cos(c.yaw) * spec.rearAxle;

  // Somebody in the way: stop (never push people about).
  if (intoPeople(c, prev, people, spec)) {
    restore(c, prev);
    m.speed = 0;
    m.slip = 0;
    m.side = 0;
    m.blocked = true;
    m.touching = false;
    return;
  }
  let pushX = 0;
  let pushZ = 0;
  for (let round = 0; round < 4; round++) {
    const p = worstPush(c, world, near, spec);
    if (!p) break;
    c.x += p.x;
    c.z += p.z;
    pushX += p.x;
    pushZ += p.z;
  }
  if (!footprintClear(c, world, near, spec)) {
    restore(c, prev); // wedged: stay where it was
    m.hit = m.touching ? 0 : Math.abs(v);
    m.speed = 0;
    m.slip = 0;
    m.side = 0;
    m.touching = true;
    return;
  }
  const len = Math.hypot(pushX, pushZ);
  const touching = len > 1e-9;
  if (touching) {
    m.slip = 0; // up against something, it isn't sliding along the road
    const nx = pushX / len;
    const nz = pushZ / len;
    // The way it's going (backwards when reversing), and how square on to the wall: -1 head-on, 0 alongside.
    const dir = Math.sign(v);
    const tx = dir * Math.sin(c.yaw);
    const tz = dir * Math.cos(c.yaw);
    const into = tx * nx + tz * nz;
    if (into < 0) {
      if (!m.touching) {
        // a fresh hit: the speed it had into the wall is gone
        m.hit = Math.abs(v * into);
        m.speed = v * (1 - into * into);
      } else {
        m.speed -= dir * Math.min(Math.abs(m.speed), SCRAPE * -into * h);
      }
      // swing round to run alongside the wall, as the corner that hit it drags
      const ax = tx - nx * into;
      const az = tz - nz * into;
      if (Math.hypot(ax, az) > 0.05) {
        const along = Math.atan2(dir * ax, dir * az);
        const turn = angleDiff(along, c.yaw);
        c.yaw = wrap(c.yaw + clamp(turn, -1, 1) * Math.min(1, Math.abs(v) * h * 0.8));
        if (!footprintClear(c, world, near, spec)) c.yaw = wrap(c.yaw - clamp(turn, -1, 1) * Math.min(1, Math.abs(v) * h * 0.8));
      }
      // Pinned head-on or tail-on with virtually no movement: stop phantom speed so wheels don't spin in place.
      if (into < -0.7 && Math.hypot(c.x - prev.x, c.z - prev.z) < Math.abs(v * h) * 0.15) m.speed = 0;
    }
  }
  m.touching = touching;
}

function restore(c: Carrier, p: { x: number; z: number; yaw: number }): void {
  c.x = p.x;
  c.z = p.z;
  c.yaw = p.yaw;
}

/** The footprint circles' middles, in the world. */
export function footprint(c: Carrier, spec: VehicleSpec = RE): { x: number; z: number }[] {
  const s = Math.sin(c.yaw);
  const k = Math.cos(c.yaw);
  return spec.footprint.z.map((z) => ({ x: c.x + s * z, z: c.z + k * z }));
}

/** Whether a keke at c overlaps nothing solid and is inside the world (its own outlines don't count). */
export function footprintClear(c: Carrier, world: DriveWorld, boxes: readonly Rect[] = world.colliders, spec: VehicleSpec = RE): boolean {
  const r = spec.footprint.r;
  const b = world.bounds;
  for (const p of footprint(c, spec)) {
    if (p.x - r < b.minX - 1e-6 || p.x + r > b.maxX + 1e-6 || p.z - r < b.minZ - 1e-6 || p.z + r > b.maxZ + 1e-6) return false;
    if (world.walls.overlaps(p.x, p.z, r, c)) return false;
    for (const box of boxes) if (circleIntoBox(p.x, p.z, r, box) > 1e-3) return false;
  }
  return true;
}

/** The biggest push any footprint circle needs to get out of walls, boxes and the world's edge; null if none does. */
function worstPush(c: Carrier, world: DriveWorld, near: readonly Rect[], spec: VehicleSpec = RE): { x: number; z: number } | null {
  const r = spec.footprint.r;
  const b = world.bounds;
  let best: { x: number; z: number } | null = null;
  let bestLen = 1e-6;
  for (const p of footprint(c, spec)) {
    const q = { x: p.x, z: p.z };
    world.walls.pushOut(q, r, c);
    for (const box of near) pushOutOfBox(q, r, box);
    q.x = clamp(q.x, b.minX + r, b.maxX - r);
    q.z = clamp(q.z, b.minZ + r, b.maxZ - r);
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    if (len > bestLen) {
      bestLen = len;
      best = { x: q.x - p.x, z: q.z - p.z };
    }
  }
  return best;
}

/** Whether the move from `prev` to `c` takes the footprint further into somebody it's touching. */
function intoPeople(c: Carrier, prev: { x: number; z: number; yaw: number }, people: readonly Person[], spec: VehicleSpec = RE): boolean {
  if (!people.length) return false;
  const reach = spec.footprint.r + PERSON_R;
  const now = footprint(c, spec);
  const before = footprint(prev, spec);
  for (const person of people) {
    if (Math.abs(person.x - c.x) > 3 || Math.abs(person.z - c.z) > 3) continue;
    for (let i = 0; i < now.length; i++) {
      const d = Math.hypot(person.x - now[i].x, person.z - now[i].z);
      if (d < reach && d < Math.hypot(person.x - before[i].x, person.z - before[i].z)) return true;
    }
  }
  return false;
}

/** How far ahead (m) the driver watches the road for people, and how far short of them it stops. [guess] */
const STOP_SHORT = 1.2;
/** Needing less braking than EASY (m/s²) and further than `near` (m), stopping can wait: they may step aside. */
const EASY = 1;
/** [guess] An AI driver watches 30 m ahead for people in its lane. */
const AI_WATCH = { look: 30, near: 10 };

/**
 * The braking (m/s², EASY to the brakes' spec.brake) that somebody standing in the keke's way calls for, enough to stop
 * STOP_SHORT short of them, and to wait there; 0 if nobody's in the way or there's room to leave it yet. Not reversing.
 */
function brakeFor(c: Carrier, v: number, people: readonly Person[], spec: VehicleSpec = RE, watch = AI_WATCH): number {
  if (v < -0.05) return 0;
  const s = Math.sin(c.yaw);
  const k = Math.cos(c.yaw);
  const nose = spec.footprint.z[spec.footprint.z.length - 1] + spec.footprint.r;
  let need = 0;
  for (const p of people) {
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const ahead = dx * s + dz * k;
    if (ahead <= 0 || ahead > watch.look + nose || Math.abs(dx * k - dz * s) > spec.footprint.r + PERSON_R + 0.3) continue;
    const room = ahead - nose - PERSON_R - STOP_SHORT;
    const want = room <= 0.05 ? spec.brake : (v * v) / (2 * room);
    if (want >= EASY || room < watch.near) need = Math.max(need, EASY, want * 1.25);
  }
  return Math.min(spec.brake, need);
}

/** The boxes within `reach` (m) of the keke: the only ones a step can meet. */
function nearBoxes(c: Carrier, boxes: readonly Rect[], reach: number, spec: VehicleSpec = RE): Rect[] {
  const r = reach + Math.max(1.4, spec.footprint.r * 2);
  return boxes.filter((b) => c.x + r > b.minX && c.x - r < b.maxX && c.z + r > b.minZ && c.z - r < b.maxZ);
}

/** How deep (m) a circle cuts into a box; 0 if it doesn't. */
function circleIntoBox(x: number, z: number, r: number, b: Rect): number {
  const cx = clamp(x, b.minX, b.maxX);
  const cz = clamp(z, b.minZ, b.maxZ);
  if (cx === x && cz === z) return r + Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z); // centre inside
  return Math.max(0, r - Math.hypot(x - cx, z - cz));
}

/** Pushes a circle at q out of a box: from the nearest point, or out through the nearest side if it's inside. */
function pushOutOfBox(q: { x: number; z: number }, r: number, b: Rect): void {
  const cx = clamp(q.x, b.minX, b.maxX);
  const cz = clamp(q.z, b.minZ, b.maxZ);
  if (cx === q.x && cz === q.z) {
    const sides = [q.x - b.minX, b.maxX - q.x, q.z - b.minZ, b.maxZ - q.z];
    const i = sides.indexOf(Math.min(...sides));
    if (i === 0) q.x = b.minX - r;
    else if (i === 1) q.x = b.maxX + r;
    else if (i === 2) q.z = b.minZ - r;
    else q.z = b.maxZ + r;
    return;
  }
  const dx = q.x - cx;
  const dz = q.z - cz;
  const d = Math.hypot(dx, dz);
  if (d >= r) return;
  q.x = cx + (dx / d) * (r + 1e-4);
  q.z = cz + (dz / d) * (r + 1e-4);
}

/**
 * The keke on the road surface: its base at the height under its wheels, tipped to match them (a kerb under one
 * rear wheel tilts it), plus the lean from moving. The height follows on a stiff spring, so a kerb is a jolt.
 */
function ride(c: Carrier, m: Motion, world: DriveWorld, dt: number, spec: VehicleSpec = RE): void {
  const t = underWheels(c, bumpy(world), spec);
  // a kerb can't be sunk into: never below the road, however the spring swings
  spring(m, 'y', 'yV', t.base, 22, 0.75, dt);
  if (m.y < t.base - 0.01) {
    m.y = t.base - 0.01;
    m.yV = Math.max(0, m.yV);
  }
  // A wheel lifting tips it about the other back wheel, so its middle rises too.
  c.y = m.y + (spec.track / 2) * Math.sin(Math.abs(m.lift));
  c.pitch = t.pitch + m.pitch;
  c.roll = t.roll + m.roll + m.lift;
}

/** How well the ground under its three wheels grips, on average (TYRE_GRIP); tarmac in a world without surfaces. */
function gripUnder(c: Carrier, world: DriveWorld, spec: VehicleSpec = RE): number {
  const surface = world.surface;
  if (!surface) return TYRE_GRIP.asphalt;
  const s = Math.sin(c.yaw);
  const k = Math.cos(c.yaw);
  const at = (lx: number, lz: number) => TYRE_GRIP[surface(c.x + lx * k + lz * s, c.z - lx * s + lz * k)] ?? TYRE_GRIP.asphalt;
  return (at(0, spec.frontAxle) + at(spec.track / 2, spec.rearAxle) + at(-spec.track / 2, spec.rearAxle)) / 3;
}

/** How much harder than tarmac the ground under its wheels is to roll over, on average (ROUGH). */
function rollingUnder(c: Carrier, world: DriveWorld, spec: VehicleSpec = RE): number {
  const surface = world.surface;
  if (!surface) return 1;
  const s = Math.sin(c.yaw);
  const k = Math.cos(c.yaw);
  const at = (lx: number, lz: number) => ROUGH[surface(c.x + lx * k + lz * s, c.z - lx * s + lz * k)]?.rolling ?? 1;
  return (at(0, spec.frontAxle) + at(spec.track / 2, spec.rearAxle) + at(-spec.track / 2, spec.rearAxle)) / 3;
}

/**
 * The ground as the wheels feel it: its height plus the bumps of rough ground (ROUGH), the same at the same spot every
 * time, so driving over laterite or grass rocks and shakes the body and tarmac doesn't.
 */
function bumpy(world: DriveWorld): (x: number, z: number) => number {
  const surface = world.surface;
  if (!surface) return world.ground;
  return (x, z) => {
    const amp = ROUGH[surface(x, z)]?.bump ?? 0;
    return amp ? world.ground(x, z) + amp * bump(x, z) : world.ground(x, z);
  };
}

/** Smooth ruts and stones, -1..1, a metre or two across: a few sine ridges at odd angles and lengths, summed. */
export function bump(x: number, z: number): number {
  return (
    0.45 * Math.sin(x * 2.31 + z * 1.17) +
    0.3 * Math.sin(x * -1.43 + z * 3.07 + 1.7) +
    0.25 * Math.sin(x * 4.9 - z * 3.3 + 0.4)
  );
}

/** Stands a keke still on the ground under its wheels, at rest (a parked one, before anybody drives it). */
export function restOn(c: Carrier, m: Motion, ground: (x: number, z: number) => number, spec: VehicleSpec = RE): void {
  const t = underWheels(c, ground, spec);
  m.y = t.base;
  m.yV = 0;
  c.y = t.base;
  c.pitch = t.pitch + m.pitch;
  c.roll = t.roll + m.roll;
}

/** How steeply the hill it stands on climbs, the way it faces (radians). It is drawn leaning with it; here it pulls. */
function hillUnder(c: Carrier, spec: VehicleSpec): number {
  const [s, k] = [Math.sin(c.yaw), Math.cos(c.yaw)];
  const at = (lz: number) => rise(c.x + lz * s, c.z + lz * k);
  return Math.atan2(at(spec.frontAxle) - at(spec.rearAxle), spec.wheelbase);
}

/** The height of the road under the keke's middle, and how its three wheels' heights tip it. */
function underWheels(c: Carrier, ground: (x: number, z: number) => number, spec: VehicleSpec = RE): { base: number; pitch: number; roll: number } {
  const s = Math.sin(c.yaw);
  const k = Math.cos(c.yaw);
  const at = (lx: number, lz: number) => ground(c.x + lx * k + lz * s, c.z - lx * s + lz * k);
  const front = at(0, spec.frontAxle);
  const left = at(spec.track / 2, spec.rearAxle);
  const right = at(-spec.track / 2, spec.rearAxle);
  const rear = (left + right) / 2;
  return {
    base: rear + ((front - rear) * (0 - spec.rearAxle)) / spec.wheelbase,
    pitch: Math.atan2(front - rear, spec.wheelbase),
    roll: Math.atan2(left - right, spec.track),
  };
}

/**
 * The engine, for its sound and the speedometer: idling, the revs rising through each gear and dropping at each
 * change, the clutch slipping as it pulls away, reverse. Changing gear cuts the drive for a moment (longitudinal).
 */
function engine(m: Motion, k: DriveControls | null, dt: number, spec: VehicleSpec = RE): void {
  if (!m.engine) {
    m.rpm = Math.max(0, m.rpm - 4000 * dt);
    m.load = 0;
    m.started = 0;
    return;
  }
  m.started += dt;
  const pedal = k ? k.pedal : 0;
  const kmh = Math.abs(m.speed) * 3.6;
  if (m.speed < -0.05 || (pedal < 0 && m.speed <= 0.05 && (m.gear < 0 || m.still >= REVERSE_AFTER))) m.gear = -1;
  else if (m.gear < 1) m.gear = 1;
  m.shifting = Math.max(0, m.shifting - dt);
  const reverseTop = Math.max(14, spec.reverse.top * 3.6 * 1.05); // km/h at 5500 rpm in reverse
  const inGear = (g: number) => (g < 0 ? (kmh / reverseTop) * 5500 : (kmh / spec.gears[g - 1]) * 5500);
  if (m.gear >= 1 && m.shifting === 0) {
    if (inGear(m.gear) > spec.shiftUp && m.gear < spec.gears.length && pedal > 0) {
      m.gear++;
      m.shifting = spec.shiftTime;
    } else if (inGear(m.gear) < spec.shiftDown && m.gear > 1) {
      m.gear--;
      m.shifting = spec.shiftTime * 0.6;
    }
  }
  const throttle = m.shifting > 0 ? 0 : Math.abs(pedal);
  const slip = throttle * 2000 * Math.max(0, 1 - kmh / 10); // pulling away, the clutch lets the revs up first
  const want = m.started < 0.7 ? spec.idle * (m.started / 0.7) ** 2 : Math.max(spec.idle, inGear(m.gear) + slip, spec.idle + slip);
  m.rpm += (want - m.rpm) * Math.min(1, dt * (want > m.rpm ? 9 : 6));
  m.load += (throttle - m.load) * Math.min(1, dt * 10);
}

/** A damped spring pulling m[key] to `target`: `w` its stiffness (rad/s), `z` its damping (1 = no overshoot). */
function spring<K extends 'roll' | 'pitch' | 'y' | 'lift', V extends 'rollV' | 'pitchV' | 'yV' | 'liftV'>(m: Motion, key: K, vel: V, target: number, w: number, z: number, h: number): void {
  // semi-implicit Euler, in short steps so a long frame can't make it blow up
  const n = Math.max(1, Math.ceil(h / (1 / 120)));
  const s = h / n;
  for (let i = 0; i < n; i++) {
    m[vel] += (-(w * w) * (m[key] - target) - 2 * z * w * m[vel]) * s;
    m[key] += m[vel] * s;
  }
}

/** The difference a - b between two angles, -PI..PI. */
export function angleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function wrap(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
