// How a person on foot moves: speeds up and slows down instead of starting and stopping dead, turns to face
// where they're going, and moves where they face, so a change of direction is an arc, and a turn right round
// slows them down first. Pure maths on a small state, with no three.js and no keyboard, so the same step can drive
// the player, townspeople later, and other players' characters when the game goes online.

export type Gait = 'walk' | 'jog' | 'sprint';

/**
 * Top speed of each gait (m/s). Walking is a steady campus pace; jogging is the default, like most open-world games;
 * sprinting is a hard run. The animation blends between clips by these speeds (character.ts).
 */
export const GAIT_SPEED: Record<Gait, number> = { walk: 1.25, jog: 3.2, sprint: 6.0 };

const ACCEL = 7; // m/s² when speeding up: still to a jog in about half a second
const BRAKE = 11; // m/s² when slowing down: a sprint stops in about 1.6 m
const TURN_STILL = 13; // rad/s: turning on the spot or at walking pace
const TURN_SPRINT = 5.5; // rad/s at a sprint: a turning circle of about a metre

/** What the person wants to do: a direction on the ground (unit length, or zero to stop) and how fast to go. */
export interface MoveIntent {
  x: number;
  z: number;
  gait: Gait;
}

/**
 * The moving state. `heading` is the player group's rotation.y: the group's front is local -Z, so it faces
 * (-sin heading, -cos heading).
 */
export interface Locomotion {
  speed: number;
  heading: number;
}

/** Shortest signed angle from a to b, in (-PI, PI]. */
export function angleTo(a: number, b: number): number {
  const d = b - a;
  return Math.atan2(Math.sin(d), Math.cos(d));
}

/**
 * How a slope changes the speed of somebody on foot: `climb` is the rise per metre the way they go. [tobler] his hiking
 * function, exp(-3.5 |climb + 0.05|) over its value on the level: a 10% climb takes 30% off a walk, and a gentle
 * downhill quickens it a little. Halved here, so a hill is felt without being a chore.
 */
export function hillPace(climb: number): number {
  const real = Math.exp(-3.5 * (Math.abs(climb + 0.05) - 0.05));
  return Math.min(1.06, Math.max(0.65, 1 + (real - 1) / 2));
}

/**
 * Advances `s` by dt and returns the ground move it wants (before collision). Turns towards the intent at a rate
 * that falls with speed, speeds up or slows down towards the gait's speed, and slows right down for a turn of
 * more than about 90°, so turning back on yourself is a pivot rather than a skid. `pace`: hillPace for the slope.
 */
export function stepLocomotion(s: Locomotion, intent: MoveIntent | null, dt: number, pace = 1): { dx: number; dz: number } {
  let target = 0;
  if (intent && (intent.x !== 0 || intent.z !== 0)) {
    const want = Math.atan2(-intent.x, -intent.z);
    const off = angleTo(s.heading, want);
    const t = Math.min(1, s.speed / GAIT_SPEED.sprint);
    const rate = TURN_STILL + (TURN_SPRINT - TURN_STILL) * t;
    const turn = Math.sign(off) * Math.min(Math.abs(off), rate * dt);
    s.heading = angleTo(0, s.heading + turn);
    // Full speed while roughly facing the way you want to go; brake for a sharp turn.
    const facing = Math.min(1, Math.max(0.2, ((Math.cos(off - turn) + 1) / 2) * 1.4));
    target = GAIT_SPEED[intent.gait] * facing * pace;
  }
  const rate = target > s.speed ? ACCEL : BRAKE;
  s.speed = target > s.speed ? Math.min(target, s.speed + rate * dt) : Math.max(target, s.speed - rate * dt);
  const step = s.speed * dt;
  return { dx: -Math.sin(s.heading) * step, dz: -Math.cos(s.heading) * step };
}
