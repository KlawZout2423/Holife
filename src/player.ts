import * as THREE from 'three';
import { isDown, wasPressed, walkToggled, mouseMovingForward } from './input.ts';
import { moveWithCollision, overlapsAny } from './collision.ts';
import { stepLocomotion, angleTo, type Locomotion, type MoveIntent, type Gait } from './locomotion.ts';
import { nearestSeat, seatedRoot, standSpot, taken, type Seat, type Spot } from './seating.ts';
import { slideRound } from './crowd.ts';
import type { CharacterBody } from './character.ts';
import type { WorldInfo } from './world.ts';

/** Half-size of the player's collision square (body capsule radius is 0.32, so this leaves a small margin). */
export const PLAYER_RADIUS = 0.35;

/** A placeholder person: capsule body, sphere head, small nose to show the facing direction. */
export function createPlayer(): THREE.Group {
  const group = new THREE.Group();
  const shirt = new THREE.MeshLambertMaterial({ color: 0x2f6fb3 });
  const skin = new THREE.MeshLambertMaterial({ color: 0x5a3a1e });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.8, 2, 8), shirt);
  body.position.y = 0.95;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), skin);
  head.position.y = 1.72;

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.12), skin);
  nose.position.set(0, 1.7, -0.26); // local -Z is the front

  group.add(body, head, nose);
  return group;
}

/** A direction to walk in, in world space. Used by ?autowalk instead of the keyboard. */
export interface WalkDirection {
  dirX: number;
  dirZ: number;
}

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const INTERACT = 'KeyF';
const SETTLE = 0.6; // seconds to sit down or get up
const APPROACH_GIVE_UP = 3; // seconds: if the walk to a seat takes longer than this, sit from where you are
/** Where the hips go when seated, before the model has loaded and measured its own. */
const DEFAULT_HIPS = { x: 0, y: 0.55, z: 0.1 };

type State = 'free' | 'approach' | 'sitting' | 'seated' | 'rising';

/**
 * The player on foot: reads the keyboard (or ?autowalk), moves with momentum and collision, and sits down on
 * seats and gets up again. Sitting is the same thing a passenger will do in a taxi or keke: walk to the seat, turn,
 * settle onto it, ride along with it, get up to a clear spot beside it.
 */
export class PlayerController {
  readonly group: THREE.Group;
  readonly body: CharacterBody;
  readonly loco: Locomotion = { speed: 0, heading: 0 };
  private readonly world: WorldInfo;
  private state: State = 'free';
  private seat: Seat | null = null;
  private spot: Spot | null = null;
  private t = 0;
  private readonly from = { x: 0, y: 0, z: 0, yaw: 0 };
  private interactTriggered = false;
  /** Townspeople round the player (crowd.ts): the player slides round them instead of walking through. */
  people: () => readonly { x: number; z: number }[] = () => [];

  constructor(group: THREE.Group, body: CharacterBody, world: WorldInfo) {
    this.group = group;
    this.body = body;
    this.world = world;
    this.loco.heading = group.rotation.y;
  }

  /** Triggers the interact action (e.g. from mobile tap on prompt or button). */
  triggerInteract(): void {
    this.interactTriggered = true;
  }

  /** What pressing F would do now, for the on-screen prompt, or null. */
  get prompt(): string | null {
    if (this.state === 'free') return this.candidate() ? 'Sit' : null;
    if (this.state === 'seated') return 'Stand up';
    return null;
  }

  get isSeated(): boolean {
    return this.state !== 'free';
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

    switch (this.state) {
      case 'free': {
        const seat = !auto && interact ? this.candidate() : null;
        if (seat && this.startApproach(seat)) return false;
        const intent = auto ? { x: auto.dirX, z: auto.dirZ, gait: 'jog' as Gait } : (touchIntent ?? keyboardIntent(cameraYaw));
        return this.walk(dt, intent);
      }
      case 'approach': {
        const seat = this.seat!;
        const spot = this.spot!;
        const dx = spot.x - this.group.position.x;
        const dz = spot.z - this.group.position.z;
        const far = Math.hypot(dx, dz);
        if (wasPressed(...MOVE_KEYS) || interact) {
          this.release(); // changed your mind
          return false;
        }
        if (far < 0.15 || this.t > APPROACH_GIVE_UP) {
          this.startSettle('sitting');
          return false;
        }
        this.walk(dt, { x: dx / far, z: dz / far, gait: far > 3 ? 'jog' : 'walk' });
        if (Math.hypot(seat.x - this.group.position.x, seat.z - this.group.position.z) > 6) this.release(); // pushed away
        return false;
      }
      case 'sitting':
      case 'rising':
        this.settle();
        return false;
      case 'seated': {
        this.sitOn(this.seat!); // follows the seat if it moves
        if (interact || wasPressed(...MOVE_KEYS)) {
          const spot = standSpot(this.seat!, (x, z) => this.isClear(x, z));
          if (spot) {
            this.spot = spot;
            this.startSettle('rising');
          }
        }
        return false;
      }
    }
  }

  /** The seat F would sit on: the nearest free one in reach. */
  private candidate(): Seat | null {
    const p = this.group.position;
    return nearestSeat(this.world.seats, p.x, p.z);
  }

  private walk(dt: number, intent: MoveIntent | null): boolean {
    const m = stepLocomotion(this.loco, intent, dt);
    const w = this.world;
    const p = this.group.position;
    const x0 = p.x;
    const z0 = p.z;
    const [dx, dz] = slideRound(p, m.dx, m.dz, PLAYER_RADIUS, this.people());
    const blocked = moveWithCollision(p, dx, dz, PLAYER_RADIUS, w.colliders, w.bounds, w.walls);
    // Run straight into a wall and you stop: turn away and you build up speed again. (Sliding along one keeps it.)
    const moved = Math.hypot(p.x - x0, p.z - z0);
    if (blocked && dt > 0 && moved < 0.3 * Math.hypot(m.dx, m.dz)) this.loco.speed = moved / dt;
    this.group.rotation.y = this.loco.heading;
    return blocked;
  }

  private isClear(x: number, z: number): boolean {
    const w = this.world;
    const b = w.bounds;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
    return !overlapsAny(x, z, PLAYER_RADIUS, w.colliders) && !w.walls.overlaps(x, z, PLAYER_RADIUS);
  }

  /** Starts walking to the seat; false if there's nowhere clear to stand next to it. */
  private startApproach(seat: Seat): boolean {
    const spot = standSpot(seat, (x, z) => this.isClear(x, z));
    if (!spot) return false;
    taken.add(seat);
    this.seat = seat;
    this.spot = spot;
    this.state = 'approach';
    this.t = 0;
    return true;
  }

  private release(): void {
    if (this.seat) taken.delete(this.seat);
    this.seat = null;
    this.spot = null;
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
  }

  /** Sitting down or getting up: glide the feet between the seat and the spot beside it while the pose blends. */
  private settle(): void {
    const k = Math.min(1, this.t / SETTLE);
    const e = k * k * (3 - 2 * k);
    const to = this.state === 'sitting' ? { ...this.seatedRoot(this.seat!), yaw: this.seat!.yaw } : { ...this.spot!, y: 0 };
    const g = this.group;
    g.position.set(this.from.x + (to.x - this.from.x) * e, this.from.y + (to.y - this.from.y) * e, this.from.z + (to.z - this.from.z) * e);
    g.rotation.y = this.from.yaw + angleTo(this.from.yaw, to.yaw) * e;
    if (k < 1) return;
    if (this.state === 'sitting') {
      this.state = 'seated';
    } else {
      this.loco.heading = g.rotation.y;
      this.body.scripted = false;
      this.release();
    }
  }

  private seatedRoot(seat: Seat): { x: number; y: number; z: number } {
    return seatedRoot(seat, this.body.sitHips ?? DEFAULT_HIPS);
  }

  private sitOn(seat: Seat): void {
    const p = this.seatedRoot(seat);
    this.group.position.set(p.x, p.y, p.z);
    this.group.rotation.y = seat.yaw;
  }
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
