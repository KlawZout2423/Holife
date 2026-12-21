import * as THREE from 'three';
import { isDown } from './input.ts';
import type { Occluders } from './occluders.ts';
import { DampedFollow } from './smoothing.ts';
import { rise } from './scene/hills.ts';

const EYE = 1.6; // the line of sight is checked from the player's head
const PIVOT = 1.5; // the camera orbits a point at shoulder height...
const SHOULDER = 0.4; // ...this far to the player's right at the default zoom, so you look past the shoulder (m)
const MARGIN = 0.6; // how far in front of a wall the camera stops (more than the near plane, 0.3)
const CLOSEST = 1.8; // nearer than this the camera starts rising over the player's head...
const RISE = 1.6; // ...up to this far above the head when there's no room at all
export const ZOOM = { default: 3.6, min: 1.6, max: 12 }; // distance from the pivot (m)
export const PITCH = { default: 0.18, min: -0.45, max: 1.25 }; // radians, positive looks down
const MOUSE = 0.0026; // radians per pixel of mouse movement
const TURN_SPEED = 1.8; // radians per second for Q / E
const EASE_OUT = 3; // how quickly the camera backs out again once a wall is out of the way
const HEADROOM = 0.35; // indoors the camera stays this far under the ceiling (the near plane reaches ~0.25 m out)
const LOWEST = 0.35; // and this far above the floor or the ground, however far you look up
const WIDER = 10; // degrees added to the field of view indoors, where rooms are 3-5 m across
const STEP = 0.5; // metres between checks along the camera's line for leaving or entering a building

/** The room at a point: its floor and ceiling heights. Null outdoors (WorldInfo.indoors). */
export interface Room {
  floor: number;
  ceiling: number;
}
export type IndoorsAt = (x: number, z: number) => Room | null;

/**
 * Third-person camera close behind the player's right shoulder, like the open-world games: the mouse turns it and
 * looks up and down, the wheel zooms, Q / E also turn it. With `occluders` it never ends up behind or inside a
 * building: when one comes between it and the player's head it moves straight in, in front of the wall, and eases
 * back out once the view is clear. Backed right up to a wall, it rises over the player's head and looks down.
 * With `indoors`, inside a building it stays under the ceiling, widens its view, and never slips out through a
 * doorway (nor in through one when you're outside): walls are drawn one-sided, so from the wrong side of one you'd
 * see straight through it.
 */
export class FollowCamera {
  yaw = 0;
  pitch = PITCH.default;
  distance = ZOOM.default;
  readonly cam: THREE.PerspectiveCamera;
  private readonly occluders: Occluders | null;
  private readonly indoors: IndoorsAt | null;
  private readonly baseFov: number;
  private readonly head = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private readonly chest = new THREE.Vector3();
  private reach = ZOOM.default; // how far out the camera is now, after walls
  /** Critically damped boom: backs out smoothly when a wall clears, snaps in at once when one appears. */
  private readonly boom = new DampedFollow(ZOOM.default, EASE_OUT);
  private wall = Infinity; // raw distance to the first wall, before MARGIN

  constructor(cam: THREE.PerspectiveCamera, occluders: Occluders | null = null, indoors: IndoorsAt | null = null) {
    this.cam = cam;
    this.occluders = occluders;
    this.indoors = indoors;
    this.baseFov = cam.fov;
  }

  /** Mouse movement (pixels) and wheel notches since the last frame. */
  steer(dx: number, dy: number, zoom: number): void {
    this.yaw -= dx * MOUSE;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * MOUSE, PITCH.min, PITCH.max);
    this.distance = THREE.MathUtils.clamp(this.distance * Math.pow(1.15, zoom), ZOOM.min, ZOOM.max);
  }

  /** Jump straight to the follow position (at start, and after a teleport). */
  snapTo(target: THREE.Vector3): void {
    this.place(target, 0, true);
  }

  update(target: THREE.Vector3, dt: number): void {
    if (isDown('KeyQ')) this.yaw += TURN_SPEED * dt;
    if (isDown('KeyE')) this.yaw -= TURN_SPEED * dt;
    this.place(target, dt, false);
  }

  private place(target: THREE.Vector3, dt: number, snap: boolean): void {
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    // Over the shoulder up close; centred when zoomed out, where the offset would only look odd.
    const side = SHOULDER * THREE.MathUtils.clamp((7 - this.distance) / (7 - ZOOM.default), 0, 1.2);
    // back = (sin yaw · cos pitch, sin pitch, cos yaw · cos pitch); right = (cos yaw, 0, -sin yaw)
    this.goal.set(
      target.x + cy * side + sy * cp * this.distance,
      target.y + PIVOT + sp * this.distance,
      target.z - sy * side + cy * cp * this.distance,
    );
    this.head.set(target.x, target.y + EYE, target.z);
    const room = this.indoors?.(target.x, target.z) ?? null;
    // Under a ceiling, and above the floor or the ground when looking up: shorten the boom rather than squash it flat.
    const top = room ? room.ceiling - HEADROOM : Infinity;
    const bottom = (room ? room.floor : target.y) + LOWEST;
    const over = this.goal.y - this.head.y;
    const limit = over > 0 ? top : bottom;
    if ((over > 0 && this.goal.y > top) || (over < 0 && this.goal.y < bottom)) {
      this.goal.lerpVectors(this.head, this.goal, Math.max(0.15, (limit - this.head.y) / over));
    }
    const full = this.head.distanceTo(this.goal);
    this.dir.subVectors(this.goal, this.head).normalize();
    const clear = this.clearance(full, room !== null);
    // Straight in when a wall is in the way; back out gently when it isn't. Catching up never overshoots into a wall,
    // because the next frame's `clear` is checked first and pulls the boom straight back if it shrank.
    if (snap || clear < this.reach) {
      this.reach = clear;
      this.boom.reset(clear);
    } else this.reach = this.boom.step(clear, dt);
    const p = this.cam.position;
    // At least 0.3 m back so "forward" stays up the screen, unless that would put it on the other side of a doorway
    // you're standing in (it would look at the wall over the door): then only just behind the head.
    let back = Math.max(0.3, this.reach);
    // An occluder-only outline (an open walkway, with no collision) can be closer than the player's radius: never
    // put the camera on the far side of it just to keep the usual 0.3 m over the shoulder.
    if (this.wall < back) back = Math.max(0.08, this.wall);
    if (this.reach < 0.3 && this.indoors && !this.sameSpace(0.3, room !== null)) back = Math.max(0.08, this.reach);
    // On the threshold itself (the head a centimetre or two from the door line) even 8 cm crosses it, into the wall
    // over the door: then only as far as the line allows, which is all but straight over the head.
    if (this.indoors && !this.sameSpace(back, room !== null)) back = this.edge(back, room !== null);
    p.copy(this.head).addScaledVector(this.dir, back);
    // Squeezed by a wall: the less room, the higher over the head it goes and the more it looks down at the player's
    // chest, gradually, so there's no sudden jump. Never closer than 0.3 m (still short of the wall, which is at least
    // the player's radius away), so "forward" stays up the screen. With room, it looks at the point over the shoulder
    // it orbits, which is exactly the mouse's yaw and pitch.
    const lift = THREE.MathUtils.clamp(1 - this.reach / CLOSEST, 0, 1);
    p.y = Math.min(p.y + RISE * lift, top);
    this.aim.set(target.x + cy * side, target.y + PIVOT, target.z - sy * side);
    this.aim.lerp(this.chest.set(target.x, target.y + 1.2, target.z), lift);
    // Both are drawn raised by the ground under them (hillShader.ts): on a slope it looks up or down along it.
    this.aim.y += rise(this.aim.x, this.aim.z) - rise(p.x, p.z);
    this.cam.lookAt(this.aim);

    // A wider view indoors, eased so walking through a doorway doesn't jolt.
    const fov = this.baseFov + (room ? WIDER : 0);
    const next = snap ? fov : this.cam.fov + (fov - this.cam.fov) * (1 - Math.exp(-3 * dt));
    if (Math.abs(next - this.cam.fov) > 1e-3) {
      this.cam.fov = next;
      this.cam.updateProjectionMatrix();
    }
  }

  /**
   * How far from the head, along the line to the goal, the camera can be: short of the first wall in the way, and
   * (with `indoors`) short of the point where the line leaves the building the head is in, or enters one from outside.
   */
  private clearance(full: number, inside: boolean): number {
    let d = full;
    if (this.occluders) {
      const hit = this.occluders.firstHit(this.head, this.goal);
      this.wall = hit < 1 ? hit * full : Infinity;
      if (hit < 1) d = Math.max(0, hit * full - MARGIN);
    } else this.wall = Infinity;
    if (!this.indoors || d <= 0) return d;
    // Walk out along the line to the first point on the wrong side, then narrow down where the boundary is.
    let good = 0;
    for (let t = Math.min(STEP, d); ; t = Math.min(t + STEP, d)) {
      if (!this.sameSpace(t, inside)) {
        let bad = t;
        for (let i = 0; i < 8; i++) {
          const m = (good + bad) / 2;
          if (this.sameSpace(m, inside)) good = m;
          else bad = m;
        }
        return Math.max(0, good - MARGIN);
      }
      good = t;
      if (t >= d) return d;
    }
  }

  /** How far out along the camera's line (at most `t`) it stays on the head's side of the walls, a little short. */
  private edge(t: number, inside: boolean): number {
    let [good, bad] = [0, t];
    for (let i = 0; i < 10; i++) {
      const m = (good + bad) / 2;
      if (this.sameSpace(m, inside)) good = m;
      else bad = m;
    }
    return Math.max(0, good - 0.005);
  }

  /** Whether the point `t` metres out from the head along the camera's line is indoors exactly when the head is. */
  private sameSpace(t: number, inside: boolean): boolean {
    const h = this.head;
    const v = this.dir;
    return (this.indoors!(h.x + v.x * t, h.z + v.z * t) !== null) === inside;
  }
}
