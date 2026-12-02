/**
 * A tiny velocity-level follower: the useful part of Rapier's PID controller, with no physics world.
 *
 * A proportional term pulls the value towards its target and a derivative term damps the velocity; there is no
 * integral term, so a stalled target cannot wind up and overshoot on release. The critically damped spring is
 * solved exactly for each step, so it behaves the same at 30, 60 or 144 fps and cannot explode on a long frame.
 * Used for the camera boom and for remote players, where snapshots arrive at uneven intervals.
 */
export class DampedFollow {
  private value: number;
  private velocity = 0;
  private readonly omega: number;

  constructor(value = 0, omega = 12) {
    this.value = value;
    this.omega = omega;
  }

  get current(): number {
    return this.value;
  }

  get speed(): number {
    return this.velocity;
  }

  /** Jump to a value with no carry-over velocity (first sight, teleport, camera snap). */
  reset(value: number): void {
    this.value = value;
    this.velocity = 0;
  }

  /** Advance towards `target` by `dt` seconds and return the new value. */
  step(target: number, dt: number): number {
    if (!(dt > 0)) return this.value;
    const error = this.value - target;
    const k = this.omega;
    const h = dt;
    // Exact solution of x'' + 2k x' + k² x = 0 for a constant target over this step.
    const tmp = (this.velocity + k * error) * h;
    const decay = Math.exp(-k * h);
    this.value = target + (error + tmp) * decay;
    this.velocity = (this.velocity - k * tmp) * decay;
    return this.value;
  }
}
