import * as THREE from 'three';
import { isDown } from './input.ts';

const DISTANCE = 9;
const HEIGHT = 4.5;
const TURN_SPEED = 1.8; // radians per second for Q / E
const SMOOTHING = 6; // higher = snappier follow

/** Third-person camera that follows the player from behind and above. */
export class FollowCamera {
  yaw = 0;
  private readonly goal = new THREE.Vector3();
  private readonly look = new THREE.Vector3();

  constructor(readonly cam: THREE.PerspectiveCamera) {}

  /** Jump straight to the follow position (used once at start). */
  snapTo(target: THREE.Vector3): void {
    this.computeGoal(target);
    this.cam.position.copy(this.goal);
    this.aim(target);
  }

  update(target: THREE.Vector3, dt: number): void {
    if (isDown('KeyQ')) this.yaw += TURN_SPEED * dt;
    if (isDown('KeyE')) this.yaw -= TURN_SPEED * dt;
    this.computeGoal(target);
    // Frame-rate independent smoothing.
    this.cam.position.lerp(this.goal, 1 - Math.exp(-SMOOTHING * dt));
    this.aim(target);
  }

  private computeGoal(t: THREE.Vector3): void {
    this.goal.set(t.x + Math.sin(this.yaw) * DISTANCE, t.y + HEIGHT, t.z + Math.cos(this.yaw) * DISTANCE);
  }

  private aim(t: THREE.Vector3): void {
    this.look.set(t.x, t.y + 1.2, t.z);
    this.cam.lookAt(this.look);
  }
}
