import * as THREE from 'three';
import { isDown, wasPressed, walkToggled, mouseMovingForward } from './input.ts';
import { moveWithCollision, overlapsAny, type CollisionContact } from './collision.ts';
import { stepLocomotion, hillPace, angleTo, type Locomotion, type MoveIntent, type Gait } from './locomotion.ts';
import {
  boardingOf,
  chooseWay,
  followCarrier,
  fromLocal,
  nearestSeat,
  onCarrier,
  onCarrier3,
  seatedRoot,
  standSpot,
  taken,
  walkRound,
  yawToward,
  type Boarding,
  type Carrier,
  type Seat,
  type Spot,
  type Way,
} from './seating.ts';
import { planSteps, sampleSteps, ANKLE_HEIGHT, type RootPose, type StepPlan, type Vec3 } from './steps.ts';
import { slideRound } from './crowd.ts';
import { climb } from './scene/hills.ts';
import { setScreenFade } from './ui/fade.ts';
import {
  AIR_CLEAR,
  CLIMB,
  CLIMB_IN,
  CLIMB_RATE,
  CROUCH,
  CROUCH_RATE,
  GRAVITY,
  JUMP_SPEED,
  RUN_UP_FROM,
  STEP_DOWN,
  STEP_UP,
  blocking,
  CLIMB_UP,
  climbPath,
  climbUpPath,
  floorUnder,
  ledgeAhead,
  type Ledge,
} from './jump.ts';
import type { Rect } from './collision.ts';
import { GESTURE_FADE, type CharacterBody, type Move } from './character.ts';
import type { WorldInfo } from './world.ts';

/** Half-size of the player's collision square (body capsule radius is 0.32, so this leaves a small margin). */
export const PLAYER_RADIUS = 0.35;

/**
 * A placeholder person: capsule body, sphere head, small nose to show the facing direction. Hidden by default so
 * the loading screen can hold the title/setup back until the real avatar is on; `?capsule` shows it for FPS
 * comparisons, and a failed avatar load falls back to it.
 */
export function createPlayer(showPlaceholder = true): THREE.Group {
  const group = new THREE.Group();
  const shirt = new THREE.MeshLambertMaterial({ color: 0x2f6fb3 });
  const skin = new THREE.MeshLambertMaterial({ color: 0x5a3a1e });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.8, 2, 8), shirt);
  body.position.y = 0.95;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), skin);
  head.position.y = 1.72;

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.12), skin);
  nose.position.set(0, 1.7, -0.26); // local -Z is the front

  for (const mesh of [body, head, nose]) mesh.visible = showPlaceholder;
  group.add(body, head, nose);
  return group;
}

/** Shows or hides the capsule placeholder on a player root (an attached avatar is separate, under its tilt). */
export function showPlayerPlaceholder(group: THREE.Group, show = true): void {
  for (const child of group.children) if ((child as THREE.Mesh).isMesh) child.visible = show;
}

/** A direction to walk in, in world space. Used by ?autowalk instead of the keyboard. */
export interface WalkDirection {
  dirX: number;
  dirZ: number;
}

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const INTERACT = 'KeyF';
/** Jump, or climb what's in front of you (jump.ts). */
const JUMP = 'Space';
/** Hold out a hand to shake (the fly model's Handshake). */
const HANDSHAKE = 'KeyH';
/** Moves done standing about, which walking off leaves behind. */
const STANDING_MOVES = new Set<Move | null>(['Wave', 'Talk', 'Handshake', 'Dance']);
const SETTLE = 0.6; // seconds to sit down or get up
const SLIDE = 1.1; // seconds to slide into a car's seat from its door, or out of it and up
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (k: number) => k * k * (3 - 2 * k);
const APPROACH_GIVE_UP = 3; // seconds: if the walk to a seat takes longer than this, sit from where you are
/** [guess] The slowest he gets round a vehicle to its door (m/s): allowed on top of APPROACH_GIVE_UP. */
const ROUND_PACE = 1.1;
/** Where the hips go when seated, before the model has loaded and measured its own. */
const DEFAULT_HIPS = { x: 0, y: 0.55, z: 0.1 };

type State = 'free' | 'approach' | 'boarding' | 'sitting' | 'seated' | 'rising' | 'alighting';

/** A pose of the player's root: where its feet are and which way it faces. */
interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** How fast the feet follow a floor stepped onto or off (m/s): a step up into a keke takes about a third of a second. */
const STEP_RATE = 1.2;
/**
 * Getting into or out of a vehicle, the view fades: dark over FADE_OUT s as the first step is taken, held FADE_HOLD
 * s while the rest of the steps are skipped, and clear again over FADE_IN s with the player inside (sitting down) or
 * out on the road.
 */
const FADE_OUT = 0.25;
const FADE_HOLD = 0.1;
const FADE_IN = 0.35;

/**
 * The player on foot: reads the keyboard (or ?autowalk), moves with momentum and collision, and sits down on
 * seats and gets up again. A seat on the ground is walked up to, turned to and sat on. A seat in a vehicle (a keke's
 * bench, its driver's seat) is boarded: walk to a door beside it, step up into it to stand in front of the seat,
 * turn your back to it and sit, ride along with it, and get out the same way backwards (seating.ts Boarding).
 */
export class PlayerController {
  readonly group: THREE.Group;
  readonly body: CharacterBody;
  readonly loco: Locomotion = { speed: 0, heading: 0 };
  private readonly world: WorldInfo;
  private state: State = 'free';
  private seat: Seat | null = null;
  private spot: Spot | null = null;
  /** The way into or out of a vehicle seat (its door and where you stand inside). */
  private way: Way | null = null;
  /** The steps in or out of a vehicle: from the door to the feet spot, or back (steps.ts). */
  private plan: StepPlan | null = null;
  /** Where the feet are put while stepping in or out, and while sitting down or getting up in a vehicle. */
  private readonly feet: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
  private readonly stepRoot: RootPose = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Seconds into the fade round getting in or out, or -1 when there's none. */
  private fadeClock = -1;
  private t = 0;
  /** Seconds this walk to a seat may take. */
  private patience = APPROACH_GIVE_UP;
  private readonly from = { x: 0, y: 0, z: 0, yaw: 0 };
  private interactTriggered = false;
  /** F was pressed while the vehicle was moving: the driver brakes to a stop, then gets out. */
  private wantsOut = false;
  /** The vehicles with seats in the world, for their raised floors and their roofs. */
  private readonly carriers: { carrier: Carrier; floor: number; roof: Boarding['roof']; solid: Boarding['solid'] }[];
  private readonly gripL = new THREE.Vector3();
  private readonly gripR = new THREE.Vector3();
  private readonly pegL = new THREE.Vector3();
  private readonly pegR = new THREE.Vector3();
  /** Reused contact buffer for the collision solve (no per-frame allocation). */
  private readonly contacts: CollisionContact[] = [];
  /** Off the ground (jump.ts): going up (or down) at vy m/s. Null with the feet on something. */
  private air: { vy: number } | null = null;
  /** Seconds of the crouch left before take-off, or -1. */
  private launchIn = -1;
  /** Climbing up onto a ledge: from where, which way, how far forward and up, and how far into the clip (s). */
  private climbing: { t: number; x: number; y: number; z: number; nx: number; nz: number; forward: number; rise: number; borrowed: boolean } | null = null;
  private jumpTriggered = false;
  /** The solids that block at the height of the feet this frame (reused). */
  private readonly solid: Rect[] = [];
  /** Townspeople round the player (crowd.ts): the player slides round them instead of walking through. */
  people: () => readonly { x: number; z: number }[] = () => [];
  /** How fast a vehicle is going (m/s; main.ts reads the kekes'): nobody gets out of one that's moving. */
  carrierSpeed: (c: Carrier) => number = () => 0;
  /**
   * Which fleet a carrier belongs to, so the car clips never take over a motorbike's or keke's own pose. main.ts
   * knows the fleets; the tests default to a car because that is the only fleet with these clips.
   */
  vehicleKind: (c: Carrier) => 'car' | 'keke' | 'bike' = () => 'car';
  /** Limits sprinting to jogging when fatigued (still allows full walking/jogging). */
  canSprint: () => boolean = () => true;

  constructor(group: THREE.Group, body: CharacterBody, world: WorldInfo) {
    this.group = group;
    this.body = body;
    this.world = world;
    this.loco.heading = group.rotation.y;
    const seen = new Set<Carrier>();
    this.carriers = [];
    for (const s of world.seats) {
      const b = boardingOf(s);
      if (b && !seen.has(b.carrier)) {
        seen.add(b.carrier);
        this.carriers.push({ carrier: b.carrier, floor: b.floor, roof: b.roof, solid: b.solid });
      }
    }
    // duck under a vehicle's roof, getting in or just walking into its cab
    if (this.carriers.some((c) => c.roof)) body.ceilingAt = (x, z) => this.ceilingAt(x, z);
    // each foot on whatever is under it: a step up into a cab is taken one foot at a time; over an edge too deep to
    // step down (standing at the edge of a table), the foot stays level with him
    body.groundAt = (x, z) => {
      const f = this.floorAt(x, z);
      const y = this.group.position.y;
      return f < y - STEP_DOWN ? y : f;
    };
  }

  /** True when the player is seated in a vehicle and requested to get out while it is still moving. */
  get wantsExit(): boolean {
    return this.state === 'seated' && this.wantsOut;
  }

  /** The seat the player is on or getting onto, or null. */
  get currentSeat(): Seat | null {
    return this.seat;
  }

  /** In the driver's seat (sat down, not getting in or out). */
  get isDriving(): boolean {
    return this.state === 'seated' && !!this.seat && !!boardingOf(this.seat)?.driver;
  }

  /** The vehicle whose driver's seat the player is in (sat down, not getting in or out), or null. */
  get driving(): Carrier | null {
    return this.isDriving ? boardingOf(this.seat!)!.carrier : null;
  }

  /** F pressed on the move: the driver is braking to a stop to get out (main.ts holds the brake on). */
  get stopping(): boolean {
    return this.wantsOut && this.isDriving;
  }

  /** In a vehicle that's moving: nobody gets out until it stops. */
  private get moving(): boolean {
    const b = this.seat && boardingOf(this.seat);
    return !!b && Math.abs(this.carrierSpeed(b.carrier)) > 0.3;
  }

  /** Triggers the interact action (e.g. from mobile tap on prompt or button). */
  triggerInteract(): void {
    this.interactTriggered = true;
  }

  /** Jumps (or climbs what's in front), as Space does: for a touch button, and the tests. */
  triggerJump(): void {
    this.jumpTriggered = true;
  }

  /** Off the ground: jumping, falling or climbing. */
  get inAir(): boolean {
    return !!this.air || this.launchIn >= 0 || !!this.climbing;
  }

  /** What pressing F would do now, for the on-screen prompt, or null. */
  get prompt(): string | null {
    if (this.state === 'free') {
      const seat = this.candidate();
      return seat ? (boardingOf(seat)?.driver ? 'Drive' : boardingOf(seat) ? 'Get in' : 'Sit') : null;
    }
    if (this.state === 'seated') return boardingOf(this.seat!) ? (this.moving ? null : 'Get out') : 'Stand up';
    return null;
  }

  get isSeated(): boolean {
    return this.state !== 'free';
  }

  /** True strictly while settled in the seat (after climbing/slide-in completes). */
  get seatedNow(): boolean {
    return this.state === 'seated';
  }

  /** Step out of the current seat (or signal exit if moving). */
  stepOut(): void {
    if (this.state !== 'seated') return;
    if (this.moving) this.wantsOut = true;
    else this.getUp();
  }

  /** Where the player is while getting into or out of a vehicle (the door there opens: vehicleFleets.ts), or null. */
  get atDoor(): { x: number; z: number } | null {
    if (this.state === 'free' || this.state === 'seated' || !this.seat || !boardingOf(this.seat)) return null;
    return { x: this.group.position.x, z: this.group.position.z };
  }

  /** While getting out of a vehicle: its seat and how far through the exit we are, for the camera's temporary room. */
  get exitingVehicle(): { seat: Seat; progress: number } | null {
    if (!this.seat || (this.state !== 'rising' && this.state !== 'alighting')) return null;
    const b = boardingOf(this.seat);
    if (!b) return null;
    const span = this.state === 'rising' ? (b.slide ? SLIDE : SETTLE) : (this.plan?.duration ?? 1);
    return { seat: this.seat, progress: span > 0 ? Math.max(0, Math.min(1, this.t / span)) : 1 };
  }

  /**
   * One frame. `cameraYaw` makes the keys move relative to the view; `auto` (?autowalk) replaces the keyboard.
   * `touchIntent` optionally provides analog touch joystick movement.
   * Returns true if a wall or the world edge stopped part of the move this frame.
   */
  update(dt: number, cameraYaw: number, auto: WalkDirection | null = null, touchIntent: MoveIntent | null = null): boolean {
    this.t += dt;
    const interact = wasPressed(INTERACT) || this.interactTriggered;
    this.interactTriggered = false;
    const jump = wasPressed(JUMP) || this.jumpTriggered;
    this.jumpTriggered = false;
    if (this.fadeClock >= 0) {
      this.fadeClock += dt;
      const c = this.fadeClock;
      const out = Math.min(1, c / FADE_OUT);
      const back = Math.min(1, Math.max(0, (c - FADE_OUT - FADE_HOLD) / FADE_IN));
      setScreenFade(out * out * (3 - 2 * out) * (1 - back * back * (3 - 2 * back)));
      if (back >= 1) this.fadeClock = -1;
    }

    switch (this.state) {
      case 'free': {
        if (this.climbing) {
          this.climb(dt);
          return false;
        }
        const grounded = !this.inAir;
        const seat = !auto && interact && grounded ? this.candidate() : null;
        if (seat && this.startApproach(seat)) return false;
        const rawIntent = auto ? { x: auto.dirX, z: auto.dirZ, gait: 'jog' as Gait } : (touchIntent ?? keyboardIntent(cameraYaw));
        const intent = rawIntent && rawIntent.gait === 'sprint' && !this.canSprint()
          ? { ...rawIntent, gait: 'jog' as Gait }
          : rawIntent;
        if (jump && grounded && this.jumpOrClimb(intent !== null || this.loco.speed > 1)) return false;
        if (grounded && wasPressed(HANDSHAKE)) this.body.playMove('Handshake');
        // walking off, he leaves a wave, a handshake, a chat or a dance behind
        if (intent && STANDING_MOVES.has(this.body.moveName)) this.body.stopMove();
        return this.walk(dt, intent);
      }
      case 'approach': {
        const seat = this.seat!;
        const b = boardingOf(seat);
        // a vehicle's door moves with it; a bench's spot doesn't
        // (round its nose or tail, when its body is in between)
        const round = b && walkRound(b, this.way!, this.group.position.x, this.group.position.z);
        const spot = round ?? this.spot!;
        const dx = spot.x - this.group.position.x;
        const dz = spot.z - this.group.position.z;
        const next = Math.hypot(dx, dz);
        const far = round ? round.left : next;
        if (wasPressed(...MOVE_KEYS) || interact) {
          this.release(); // changed your mind
          return false;
        }
        if (far < 0.15 || this.t > this.patience) {
          if (round?.corners) {
            this.release(); // couldn't get round to the door: nobody climbs in through the side
            return false;
          }
          if (b && !b.slide) this.startSteps('boarding', this.feetPose(b, this.way!, seat.yaw), 'back');
          else this.startSettle('sitting'); // a bench, or a car: crouch by its door and slide onto the seat
          return false;
        }
        this.walk(dt, { x: dx / next, z: dz / next, gait: far > 3 ? 'jog' : 'walk' });
        if (Math.hypot(seat.x - this.group.position.x, seat.z - this.group.position.z) > (b?.body ? 9 : 6)) this.release(); // pushed away
        return false;
      }
      case 'boarding':
        // once the view is dark, he's in: the rest of the steps are skipped
        if (this.fadeClock >= FADE_OUT) this.t = this.plan!.duration;
        if (this.followSteps()) this.startSettle('sitting'); // the feet stay where they stepped as he sits
        return false;
      case 'alighting':
        if (this.fadeClock >= FADE_OUT) this.t = this.plan!.duration; // and out
        if (this.followSteps()) {
          this.loco.heading = this.group.rotation.y;
          this.body.floorY = null;
          this.body.grips = this.body.pegs = null;
          this.body.scripted = false;
          this.release();
        }
        return false;
      case 'sitting':
      case 'rising':
        this.settle();
        return false;
      case 'seated': {
        this.sitOn(this.seat!); // follows the seat if it moves
        const b = boardingOf(this.seat!);
        // The driver's keys drive (driving.ts); everyone else gets up with any key. Nobody gets out on the move: F
        // then brakes to a stop first (a drive key changes your mind).
        if (b?.driver && wasPressed(...MOVE_KEYS)) this.wantsOut = false;
        const out = interact || this.wantsOut || (!b?.driver && wasPressed(...MOVE_KEYS));
        if (out && this.moving) this.wantsOut = !!b;
        else if (out) {
          this.wantsOut = false;
          this.getUp();
        }
        return false;
      }
    }
  }

  /** Gets up from the seat: to a clear spot beside a bench, or out of a vehicle by its nearest clear door. */
  private getUp(): void {
    const seat = this.seat!;
    const b = boardingOf(seat);
    if (b) {
      const way = chooseWay(b, seat.x, seat.z, (x, z) => this.isClear(x, z));
      if (!way) return; // every door blocked: stay put
      this.way = way;
      if (this.vehicleKind(b.carrier) === 'car') this.body.stopGesture(GESTURE_FADE); // let go of a held Driving pose
      if (b.slide) {
        // swing out through the door at seat height, then stand up outside, facing away from the car
        const door = this.doorSpot(b, way);
        const out = { x: door.x, y: this.floorAt(door.x, door.z), z: door.z, yaw: door.yaw + Math.PI };
        this.spot = { x: out.x, z: out.z, yaw: out.yaw };
        this.standFeet(out);
        this.body.feetAt = this.feet;
        this.startSettle('rising');
        return;
      }
      const feet = this.feetPose(b, way, seat.yaw);
      this.spot = { x: feet.x, z: feet.z, yaw: feet.yaw };
      // getting up, the feet come back to where he'd stand there
      this.standFeet(feet);
      this.body.feetAt = this.feet;
      this.startSettle('rising');
      return;
    }
    const spot = standSpot(seat, (x, z) => this.isClear(x, z));
    if (spot) {
      this.spot = spot;
      this.startSettle('rising');
    }
  }

  /** Where you stand beside a vehicle to get in (its door, on the ground), facing in. */
  private doorSpot(b: Boarding, way: Way): Spot {
    const d = onCarrier(b.carrier, way.door.x, way.door.z);
    const f = onCarrier(b.carrier, way.feet.x, way.feet.z);
    return { x: d.x, z: d.z, yaw: yawToward(f.x - d.x, f.z - d.z) };
  }

  /** Where you stand inside a vehicle, on its floor, facing `yaw`. */
  private feetPose(b: Boarding, way: Way, yaw: number): Pose {
    const f = onCarrier(b.carrier, way.feet.x, way.feet.z);
    return { x: f.x, y: (b.carrier.y ?? 0) + b.floor, z: f.z, yaw };
  }

  /** Plays a car-state clip only for a car seat; `playGesture` itself refuses a body whose rig does not fit. */
  private carGesture(name: 'Entering Car' | 'Exiting Car' | 'Driving', hold = false): void {
    const b = this.seat && boardingOf(this.seat);
    if (b && this.vehicleKind(b.carrier) === 'car') this.body.playGesture(name, { hold });
  }

  /**
   * Starts stepping from where the player stands to `to`: into a vehicle (the back foot first, up over the sill)
   * or out of one (the front foot first, down to the ground), placing each foot (steps.ts).
   */
  private startSteps(state: 'boarding' | 'alighting', to: Pose, first: 'back' | 'front'): void {
    const g = this.group;
    const v = new THREE.Vector3();
    const foot = (i: 0 | 1): Vec3 => {
      const p = this.body.footAt(i, v);
      return { x: p.x, y: p.y, z: p.z };
    };
    this.plan = planSteps({
      feet: [foot(0), foot(1)],
      start: { x: g.position.x, y: g.position.y, z: g.position.z, yaw: g.rotation.y },
      end: { x: to.x, z: to.z, yaw: to.yaw },
      stance: this.body.stance,
      groundAt: (x, z) => this.floorAt(x, z),
      first,
    });
    this.state = state;
    this.t = 0;
    this.fadeClock = 0;
    this.loco.speed = 0;
    // the feet are placed, so the walk clips stay out of it; the body stands (Idle) and ducks as it must
    this.body.scripted = true;
    this.body.seated = false;
    if (state === 'boarding') this.carGesture('Entering Car');
    this.followSteps();
    this.body.feetAt = this.feet;
  }

  /** One frame of the steps: the feet where the plan has them, the root following. True when it's done. */
  private followSteps(): boolean {
    const plan = this.plan!;
    sampleSteps(plan, this.t, this.feet, this.stepRoot);
    this.group.position.set(this.stepRoot.x, this.stepRoot.y, this.stepRoot.z);
    this.group.rotation.y = this.stepRoot.yaw;
    return this.t >= plan.duration;
  }

  /** The feet as they'd stand at `p`, on whatever is under them, into this.feet. */
  private standFeet(p: Pose): void {
    this.body.stance.forEach((s, i) => {
      const at = fromLocal(p.x, p.z, p.yaw, s.x, s.z);
      this.feet[i].set(at.x, this.floorAt(at.x, at.z) + ANKLE_HEIGHT, at.z);
    });
  }

  /** The seat F would sit on: the nearest free one in reach. */
  private candidate(): Seat | null {
    const p = this.group.position;
    return nearestSeat(this.world.seats, p.x, p.z);
  }

  private walk(dt: number, intent: MoveIntent | null): boolean {
    const w = this.world;
    const p = this.group.position;
    const m = stepLocomotion(this.loco, intent, dt, hillPace(climb(p.x, p.z, -Math.sin(this.loco.heading), -Math.cos(this.loco.heading))));
    const x0 = p.x;
    const z0 = p.z;
    const [dx, dz] = slideRound(p, m.dx, m.dz, PLAYER_RADIUS, this.people());
    // what blocks at the height of his feet: a kerb is stepped up onto, a table jumped over (jump.ts)
    const solid = blocking(w.colliders, p.y, this.air ? AIR_CLEAR : STEP_UP, this.solid);
    this.contacts.length = 0;
    const blocked = moveWithCollision(p, dx, dz, PLAYER_RADIUS, solid, w.bounds, w.walls, this.contacts);
    // Run straight into a wall and you stop: turn away and you build up speed again. (Sliding along one keeps it.)
    const moved = Math.hypot(p.x - x0, p.z - z0);
    if (blocked && dt > 0 && moved < 0.3 * Math.hypot(m.dx, m.dz)) this.loco.speed = moved / dt;
    else if (dt > 0 && this.contacts.length) {
      // A contact's outward normal tells us how much of the intended step was head-on. Cap the carried speed to
      // what actually happened, so you don't keep "running" at full speed against a wall you are sliding along.
      let into = 0;
      for (const c of this.contacts) into = Math.max(into, -(m.dx * c.nx + m.dz * c.nz));
      if (into > 0) this.loco.speed = Math.min(this.loco.speed, moved / dt);
    }
    this.group.rotation.y = this.loco.heading;
    this.rise(dt);
    return blocked;
  }

  /**
   * Up and down: the crouch before a jump, flying and coming down onto whatever is under him, falling off an edge,
   * and stepping up onto a kerb or a keke's floor (or down off one) over a third of a second.
   */
  private rise(dt: number): void {
    const p = this.group.position;
    if (this.launchIn >= 0) {
      this.launchIn -= dt;
      if (this.launchIn < 0) this.takeOff();
    }
    const floor = this.floorAt(p.x, p.z);
    if (this.air) {
      this.air.vy -= GRAVITY * dt;
      p.y += this.air.vy * dt;
      if (this.air.vy <= 0 && p.y <= floor) {
        p.y = floor;
        this.land();
      }
      return;
    }
    if (floor < p.y - STEP_DOWN) {
      this.fall();
      return;
    }
    p.y += Math.max(-STEP_RATE * 2 * dt, Math.min(STEP_RATE * 2 * dt, floor - p.y));
  }

  /**
   * Space: up onto the ledge in front of him if there is one (and his model can climb), else a jump: a crouch (the
   * whole of it from a standstill, quicker than the mocap's; on the move only its end), then take-off. True if he
   * climbs.
   */
  private jumpOrClimb(moving: boolean): boolean {
    const p = this.group.position;
    if (this.body.hasMove('Climb')) {
      const ledge = ledgeAhead(p.x, p.z, p.y, this.loco.heading, this.world.colliders, (x, z) => !this.world.walls.overlaps(x, z, 0.2));
      if (ledge) {
        this.startClimb(ledge);
        return true;
      }
    }
    const from = moving ? RUN_UP_FROM : 0;
    const crouched = this.body.playMove('JumpUp', { hold: true, speed: CROUCH_RATE, from, fade: 0.08 });
    // Take off as the crouch clip ends: the fly student's is CROUCH long, a borrowed one (character.ts) its own length.
    const crouch = this.body.borrowed('JumpUp') ? (this.body.moveDuration('JumpUp') ?? CROUCH) : CROUCH;
    this.launchIn = crouched ? ((1 - from) * crouch) / CROUCH_RATE : 0;
    return false;
  }

  private takeOff(): void {
    this.launchIn = -1;
    this.air = { vy: JUMP_SPEED };
    this.body.airborne = true;
    this.body.playMove('Fall', { hold: true, fade: 0.06 });
  }

  /** Walked off an edge: already at the top of a fall, so the clip from its peak. */
  private fall(): void {
    this.air = { vy: 0 };
    this.body.airborne = true;
    this.body.playMove('Fall', { hold: true, from: 0.45, fade: 0.15 });
  }

  /** Down on his feet. On the move he runs it off: only the end of the landing, quickly. */
  private land(): void {
    this.air = null;
    this.body.airborne = false;
    if (this.loco.speed > 1) this.body.playMove('Land', { speed: 2, from: 0.35, fade: 0.06 });
    else this.body.playMove('Land', { speed: 1.3, fade: 0.06 });
  }

  /** Starts the climb, turned square on to the ledge: he ends CLIMB_IN in from its edge, standing on top. */
  private startClimb(l: Ledge): void {
    const p = this.group.position;
    const yaw = Math.atan2(-l.nx, -l.nz);
    this.climbing = {
      t: 0, x: p.x, y: p.y, z: p.z, nx: l.nx, nz: l.nz, forward: l.edge + CLIMB_IN, rise: l.top - p.y,
      borrowed: this.body.borrowed('Climb'),
    };
    this.loco.speed = 0;
    this.loco.heading = yaw;
    this.group.rotation.y = yaw;
    this.body.scripted = true;
    this.body.playMove('Climb', { hold: true, speed: CLIMB_RATE, fade: 0.15 });
  }

  /**
   * One frame of the climb: the root along the clip's path, scaled to this ledge: the fly student's own (jump.ts CLIMB)
   * or the borrowed Mixamo climb's (CLIMB_UP).
   */
  private climb(dt: number): void {
    const c = this.climbing!;
    c.t += dt * CLIMB_RATE;
    const k = c.borrowed ? climbUpPath(c.t) : climbPath(c.t);
    this.group.position.set(c.x + c.nx * c.forward * k.forward, c.y + c.rise * k.up, c.z + c.nz * c.forward * k.forward);
    if (c.t < (c.borrowed ? CLIMB_UP.duration : CLIMB.duration)) return;
    this.climbing = null;
    this.body.scripted = false;
    this.body.stopMove(0.3);
  }

  /** The height of the floor under (x, z): a vehicle's cab, or the ground, or the top of something he's up on. */
  private floorAt(x: number, z: number): number {
    for (const { carrier: c, floor } of this.carriers) {
      const l = toCarrier(c, x, z, 2);
      if (l && Math.abs(l.x) < 0.62 && l.z > -0.3 && l.z < 0.66) return (c.y ?? 0) + floor;
    }
    const y = this.group.position.y;
    return floorUnder(x, z, y, this.world.colliders, this.world.ground(x, z), this.air ? AIR_CLEAR : STEP_UP);
  }

  /**
   * The lowest roof over (x, z), or null in the open. A vehicle's roof over its solid parts only counts for the one
   * he's getting into, sitting in or getting out of: the body looks ahead for roofs, and walking up to a car (or a
   * keke's nose) it found one inside the bodywork and bent him over beside it.
   */
  private ceilingAt(x: number, z: number): number | null {
    const aboard = this.state === 'free' || this.state === 'approach' ? null : this.seat && boardingOf(this.seat)?.carrier;
    let low: number | null = null;
    for (const { carrier: c, roof, solid } of this.carriers) {
      if (!roof) continue;
      const l = toCarrier(c, x, z, 2);
      if (l && c !== aboard && solid?.some((b) => l.x > b.minX && l.x < b.maxX && l.z > b.minZ && l.z < b.maxZ)) continue;
      const r = l && roof(l.x, l.z);
      const y = r == null ? null : (c.y ?? 0) + r;
      if (y !== null && (low === null || y < low)) low = y;
    }
    return low;
  }

  private isClear(x: number, z: number): boolean {
    const w = this.world;
    const b = w.bounds;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
    return !overlapsAny(x, z, PLAYER_RADIUS, w.colliders) && !w.walls.overlaps(x, z, PLAYER_RADIUS);
  }

  /** Starts walking to the seat (or to the door of its vehicle); false if there's nowhere clear to stand. */
  private startApproach(seat: Seat): boolean {
    const b = boardingOf(seat);
    let spot: Spot | null;
    if (b) {
      const p = this.group.position;
      this.way = chooseWay(b, p.x, p.z, (x, z) => this.isClear(x, z));
      spot = this.way && this.doorSpot(b, this.way);
    } else {
      spot = standSpot(seat, (x, z) => this.isClear(x, z));
    }
    if (!spot) return false;
    taken.add(seat);
    this.seat = seat;
    this.spot = spot;
    this.state = 'approach';
    this.t = 0;
    const round = b && walkRound(b, this.way!, this.group.position.x, this.group.position.z);
    this.patience = APPROACH_GIVE_UP + (round?.corners ? round.left / ROUND_PACE : 0);
    return true;
  }

  private release(): void {
    if (this.seat) taken.delete(this.seat);
    this.seat = null;
    this.spot = null;
    this.way = null;
    this.plan = null;
    this.body.feetAt = null;
    this.state = 'free';
  }

  private startSettle(state: 'sitting' | 'rising'): void {
    const g = this.group;
    this.from.x = g.position.x;
    this.from.y = g.position.y;
    this.from.z = g.position.z;
    this.from.yaw = g.rotation.y;
    this.state = state;
    this.t = 0;
    this.loco.speed = 0;
    this.body.scripted = true;
    this.body.seated = state === 'sitting';
    const b = this.seat && boardingOf(this.seat);
    if (b && this.vehicleKind(b.carrier) === 'car') this.carGesture(state === 'sitting' ? 'Entering Car' : 'Exiting Car');
    // through a car's door the view fades too, as stepping into a keke does: the body squeezing past the door and
    // the roof is never seen (settle skips the rest of the slide once it's dark)
    if (b?.slide) this.fadeClock = 0;
    if (state === 'sitting' && b) {
      // the feet go onto the vehicle's floor and the hands onto its grips as the seated pose blends in
      this.body.floorY = (b.carrier.y ?? 0) + b.floor;
      this.body.grips = b.grips ? { left: this.gripL, right: this.gripR } : null;
      this.body.pegs = b.pegs ? { left: this.pegL, right: this.pegR } : null;
      this.body.leanOn = b.lean ?? 0;
      this.placeGrips(b);
    }
  }

  /**
   * Sitting down or getting up: the hips go back and down onto the seat (or up and forward off it) while the pose
   * blends. In a vehicle you stand on its floor before and after, in front of your place.
   */
  private settle(): void {
    const b = boardingOf(this.seat!);
    const slide = !!b?.slide;
    if (slide && this.fadeClock >= FADE_OUT && this.t < SLIDE) {
      // dark: he's in (or out), and the clip that went with the slide stops with it
      this.t = SLIDE;
      this.body.stopGesture();
    }
    const k = Math.min(1, this.t / (slide ? SLIDE : SETTLE));
    const e = smooth(k);
    if (b) {
      followCarrier(this.seat!);
      this.placeGrips(b);
    }
    const standY = b && !slide ? (b.carrier.y ?? 0) + b.floor : slide ? this.floorAt(this.spot!.x, this.spot!.z) : 0;
    const to = this.state === 'sitting' ? { ...this.seatedRoot(this.seat!), yaw: this.seat!.yaw } : { ...this.spot!, y: standY };
    const g = this.group;
    if (slide) {
      // Into a car: down first (crouching by the door), then across onto the seat. Out of one: across first (at
      // seat height, through the door), then up, standing outside. The coach's way passes its entrance (via).
      const sitting = this.state === 'sitting';
      const across = smooth(sitting ? clamp01((k - 0.25) / 0.75) : clamp01(k / 0.6));
      const up = smooth(sitting ? clamp01(k / 0.55) : clamp01((k - 0.4) / 0.6));
      const via = this.way?.via && b ? onCarrier(b.carrier, this.way.via.x, this.way.via.z) : null;
      const along = (a: number, p: { x: number; z: number }, q: { x: number; z: number }) => ({ x: p.x + (q.x - p.x) * a, z: p.z + (q.z - p.z) * a });
      let at: { x: number; z: number };
      if (!via) at = along(across, this.from, to);
      else if (sitting) at = across < 0.4 ? along(across / 0.4, this.from, via) : along((across - 0.4) / 0.6, via, to);
      else at = across < 0.6 ? along(across / 0.6, this.from, via) : along((across - 0.6) / 0.4, via, to);
      g.position.set(at.x, this.from.y + (to.y - this.from.y) * up, at.z);
    } else {
      g.position.set(this.from.x + (to.x - this.from.x) * e, this.from.y + (to.y - this.from.y) * e, this.from.z + (to.z - this.from.z) * e);
    }
    g.rotation.y = this.from.yaw + angleTo(this.from.yaw, to.yaw) * e;
    if (k < 1) return;
    if (this.state === 'sitting') {
      this.state = 'seated';
      // Only a car's driver, seated on a seat with a wheel: the clip was baked to these very bones and grips.
      if (b?.driver && b.grips) {
        this.body.stopGesture(GESTURE_FADE); // the boarding clip hands over to the held wheel pose
        this.carGesture('Driving', true);
      }
    } else if (b && slide) {
      // out and standing on the road
      this.loco.heading = g.rotation.y;
      this.body.floorY = null;
      this.body.grips = this.body.pegs = null;
      this.body.scripted = false;
      this.release();
    } else if (b) {
      // out of the seat, standing in the vehicle: walk out by the door, stepping down to the ground
      const d = onCarrier(b.carrier, this.way!.door.x, this.way!.door.z);
      this.startSteps('alighting', { x: d.x, y: this.world.ground(d.x, d.z), z: d.z, yaw: yawToward(d.x - g.position.x, d.z - g.position.z) }, 'front');
    } else {
      this.loco.heading = g.rotation.y;
      this.body.scripted = false;
      this.release();
    }
  }

  /**
   * The grips where the vehicle has them now (they move as it moves, leans and steers), and its floor under the feet
   * (it rides up and down over the road).
   */
  private placeGrips(b: Boarding): void {
    if (this.body.floorY !== null) this.body.floorY = (b.carrier.y ?? 0) + b.floor;
    if (b.pegs) {
      const pl = onCarrier3(b.carrier, b.pegs.left.x, b.pegs.left.y, b.pegs.left.z);
      const pr = onCarrier3(b.carrier, b.pegs.right.x, b.pegs.right.y, b.pegs.right.z);
      this.pegL.set(pl.x, pl.y, pl.z);
      this.pegR.set(pr.x, pr.y, pr.z);
    }
    if (!b.grips) return;
    const l = onCarrier3(b.carrier, b.grips.left.x, b.grips.left.y, b.grips.left.z);
    const r = onCarrier3(b.carrier, b.grips.right.x, b.grips.right.y, b.grips.right.z);
    this.gripL.set(l.x, l.y, l.z);
    this.gripR.set(r.x, r.y, r.z);
  }

  private seatedRoot(seat: Seat): { x: number; y: number; z: number } {
    return seatedRoot(seat, this.body.sitHips ?? DEFAULT_HIPS);
  }

  private sitOn(seat: Seat): void {
    const b = boardingOf(seat);
    if (b) {
      followCarrier(seat);
      this.placeGrips(b);
    }
    const p = this.seatedRoot(seat);
    this.group.position.set(p.x, p.y, p.z);
    this.group.rotation.y = seat.yaw;
  }
}

/** (x, z) in a vehicle's own frame (front +z, left +x), or null if it's further than `near` (m) from its middle. */
function toCarrier(c: Carrier, x: number, z: number, near: number): { x: number; z: number } | null {
  const dx = x - c.x;
  const dz = z - c.z;
  if (dx * dx + dz * dz > near * near) return null;
  const cos = Math.cos(c.yaw);
  const sin = Math.sin(c.yaw);
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
}

/** The keys as a direction on the ground, relative to the camera's yaw, and the gait from Shift / Caps Lock. */
function keyboardIntent(cameraYaw: number): MoveIntent | null {
  let ix = 0;
  let iz = 0;
  if (isDown('KeyW', 'ArrowUp') || mouseMovingForward()) iz -= 1;
  if (isDown('KeyS', 'ArrowDown')) iz += 1;
  if (isDown('KeyA', 'ArrowLeft')) ix -= 1;
  if (isDown('KeyD', 'ArrowRight')) ix += 1;
  if (ix === 0 && iz === 0) return null;
  const len = Math.hypot(ix, iz);
  ix /= len;
  iz /= len;
  // Camera forward is (-sin yaw, 0, -cos yaw); camera right is (cos yaw, 0, -sin yaw).
  const s = Math.sin(cameraYaw);
  const c = Math.cos(cameraYaw);
  const gait = isDown('ShiftLeft', 'ShiftRight') ? 'sprint' : walkToggled() ? 'walk' : 'jog';
  return { x: s * iz + c * ix, z: c * iz - s * ix, gait };
}
