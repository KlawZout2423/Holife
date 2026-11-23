// Getting into or out of a vehicle on foot, one deliberate step at a time: a foot lifts over the sill and comes down
// on the floor, the weight goes onto it, the other foot follows, and the feet shuffle round to face the way you'll
// sit. The walk clips can't do this (they're for walking on the flat at a steady pace: slowed down and lifted they
// skate, then a stretched leg snaps), so the feet are placed here and the body's legs reach them by IK
// (CharacterBody.feetAt), the root following the feet. Pure numbers, no three.js.
import { fromLocal, yawToward } from './seating.ts';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Where the root (the point between the feet, on the ground) is, and which way the body faces (front -Z). */
export interface RootPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Height of the ankle joint over the sole (Rocketbox's foot bone stands 0.104 m up on flat ground). */
export const ANKLE_HEIGHT = 0.105;
/** [guess] Longest careful step, ducked under a roof (m); a normal stride's step is about 0.6. */
export const STEP_MAX = 0.32;
/** [guess] Seconds one step takes: lift, carry, put down. */
export const STEP_TIME = 0.42;
/** Half the width between the feet (m). */
const SIDE = 0.1;
/** A foot isn't put down this close (m) to an edge (a sill): it goes on past it. */
const EDGE_CLEAR = 0.1;

export interface FootStep {
  foot: 0 | 1; // left, right
  from: Vec3; // ankle positions
  to: Vec3;
  t0: number; // seconds
  t1: number;
}

export interface StepPlan {
  readonly steps: readonly FootStep[];
  readonly duration: number;
  readonly start: RootPose;
  readonly end: RootPose;
  /** Which way the body faces while it goes (the way it walks), before turning to `end.yaw`. */
  readonly travelYaw: number;
  /** When it starts turning to `end.yaw` (s). */
  readonly turnFrom: number;
  /** Where the feet start, to measure how far the body has come. */
  readonly feet0: readonly [Vec3, Vec3];
  readonly feetEnd: readonly [Vec3, Vec3];
  readonly groundAt: (x: number, z: number) => number;
}

export interface StepPlanInput {
  /** The ankles now: left, right. */
  feet: readonly [Vec3, Vec3];
  /** The root now. */
  start: RootPose;
  /** Where the root ends up and which way it faces then. Its height is taken from the ground there. */
  end: { x: number; z: number; yaw: number };
  /** The ankles standing still, in the body's own frame (front -Z, right +X): left, right. */
  stance: readonly [Vec3, Vec3];
  /** The ground (or a floor) under a point. */
  groundAt: (x: number, z: number) => number;
  /** Which foot steps first: the one further back (getting in, stepping up), or further forward (getting out). */
  first: 'back' | 'front';
}

/** Where a foot ends up when the body stands at (x, z) facing `yaw`. */
function stanceFoot(stance: Vec3, x: number, z: number, yaw: number, groundAt: (x: number, z: number) => number): Vec3 {
  const p = fromLocal(x, z, yaw, stance.x, stance.z);
  return { x: p.x, y: groundAt(p.x, p.z) + ANKLE_HEIGHT, z: p.z };
}

/** Plans the steps from where the body is to `end`, foot by foot. */
export function planSteps(input: StepPlanInput): StepPlan {
  const { feet, start, end, stance, groundAt } = input;
  const dx = end.x - start.x;
  const dz = end.z - start.z;
  const len = Math.hypot(dx, dz);
  const ux = len > 1e-6 ? dx / len : 0;
  const uz = len > 1e-6 ? dz / len : 0;
  const travelYaw = len > 0.05 ? yawToward(dx, dz) : end.yaw;
  // the left of the way it walks: forward (ux, uz) turned a quarter to the left
  const lx = uz;
  const lz = -ux;
  const along = (p: { x: number; z: number }) => (p.x - start.x) * ux + (p.z - start.z) * uz;
  const at = (a: number, foot: 0 | 1): Vec3 => {
    const s = foot === 0 ? SIDE : -SIDE;
    const x = start.x + ux * a + lx * s;
    const z = start.z + uz * a + lz * s;
    return { x, y: groundAt(x, z) + ANKLE_HEIGHT, z };
  };
  // nobody stands on the edge of a step: a foot that would land within EDGE_CLEAR of one goes on past it
  const offEdge = (a: number, foot: 0 | 1): number => {
    for (let k = 0; k < 6; k++) {
      const here = at(a, foot).y;
      const back = at(a - EDGE_CLEAR, foot).y;
      const ahead = at(a + EDGE_CLEAR, foot).y;
      if (Math.abs(back - here) < 0.02 && Math.abs(ahead - here) < 0.02) return a;
      a = Math.min(len, a + EDGE_CLEAR);
    }
    return a;
  };

  const now: [Vec3, Vec3] = [{ ...feet[0] }, { ...feet[1] }];
  const steps: FootStep[] = [];
  let t = 0;
  const step = (foot: 0 | 1, to: Vec3) => {
    steps.push({ foot, from: { ...now[foot] }, to, t0: t, t1: t + STEP_TIME });
    now[foot] = { ...to };
    t += STEP_TIME;
  };

  const a0 = along(feet[0]);
  const a1 = along(feet[1]);
  let foot: 0 | 1 = input.first === 'back' ? (a0 <= a1 ? 0 : 1) : a0 >= a1 ? 0 : 1;
  // arriving mid-stride, the foot in the air carries on and steps first
  const up = (f: 0 | 1) => feet[f].y - (groundAt(feet[f].x, feet[f].z) + ANKLE_HEIGHT);
  if (Math.max(up(0), up(1)) > 0.03) foot = up(0) > up(1) ? 0 : 1;
  let reached = Math.max(a0, a1);
  // careful steps along the way, one foot then the other, until the last stretch
  while (len - reached > STEP_MAX * 0.7) {
    const a = offEdge(Math.min(reached + STEP_MAX, len), foot);
    step(foot, at(a, foot));
    reached = a;
    foot = foot === 0 ? 1 : 0;
  }
  // then each foot to where it stands at the end, facing the end's way: the shuffle round
  const turnFrom = t;
  const feetEnd: [Vec3, Vec3] = [stanceFoot(stance[0], end.x, end.z, end.yaw, groundAt), stanceFoot(stance[1], end.x, end.z, end.yaw, groundAt)];
  for (const f of [foot, foot === 0 ? 1 : 0] as const) {
    if (Math.hypot(feetEnd[f].x - now[f].x, feetEnd[f].z - now[f].z) > 0.04 || Math.abs(feetEnd[f].y - now[f].y) > 0.02) step(f, feetEnd[f]);
  }
  return {
    steps,
    duration: Math.max(t, 0.2),
    start: { ...start },
    end: { x: end.x, y: groundAt(end.x, end.z), z: end.z, yaw: end.yaw },
    travelYaw,
    turnFrom,
    feet0: [{ ...feet[0] }, { ...feet[1] }],
    feetEnd,
    groundAt,
  };
}

const ease = (p: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, p)));
const smooth = (a: number, b: number, x: number) => {
  const p = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return p * p * (3 - 2 * p);
};
/** The shortest turn from angle a to b. */
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/**
 * The plan at time `t` (s): each ankle into `feet`, the root into `root`. A foot in the air rises off the ground,
 * clears the higher of where it was and where it's going, and comes down; the root follows the feet, standing on
 * the lower of the two (so the knee of the foot up on a step bends), and turns to face the end in the last steps.
 */
export function sampleSteps(plan: StepPlan, t: number, feet: [Vec3, Vec3], root: RootPose): void {
  const ground = [0, 0];
  for (const f of [0, 1] as const) {
    // where this foot is: its last step done, or the one it's on now
    let pos: Vec3 = plan.feet0[f];
    let g = plan.groundAt(pos.x, pos.z); // (not from its height: it may be in the air, mid-stride)
    for (const s of plan.steps) {
      if (s.foot !== f || t < s.t0) continue;
      const p = (t - s.t0) / (s.t1 - s.t0);
      if (p >= 1) {
        pos = s.to;
        g = s.to.y - ANKLE_HEIGHT;
        continue;
      }
      const e = ease(p);
      const rise = Math.abs(s.to.y - s.from.y);
      const lift = (0.07 + 0.4 * rise) * Math.sin(Math.PI * p);
      // Up a step the foot rises first, then goes across; down one it goes across first, then down: either way it
      // clears the sill's edge before it moves over it.
      const down = s.to.y < s.from.y - 0.02;
      const y = s.from.y + (s.to.y - s.from.y) * (down ? smooth(0.4, 0.95, p) : smooth(0.05, 0.6, p)) + lift;
      pos = { x: s.from.x + (s.to.x - s.from.x) * e, y, z: s.from.z + (s.to.z - s.from.z) * e };
      // the weight goes over from where this foot was to where it's going as it travels: up a step, the body rises
      // as the back foot comes up; down one, it sinks on the other leg as this foot reaches down
      g = s.from.y + (s.to.y - s.from.y) * e - ANKLE_HEIGHT;
      break;
    }
    feet[f].x = pos.x;
    feet[f].y = pos.y;
    feet[f].z = pos.z;
    ground[f] = g;
  }
  // The root: as far along as the feet are, on average, plus a share of what's left so it ends exactly at `end`.
  const k = smooth(0, plan.duration, t);
  const mx = (feet[0].x + feet[1].x) / 2 - (plan.feet0[0].x + plan.feet0[1].x) / 2;
  const mz = (feet[0].z + feet[1].z) / 2 - (plan.feet0[0].z + plan.feet0[1].z) / 2;
  const ex = (plan.feetEnd[0].x + plan.feetEnd[1].x) / 2 - (plan.feet0[0].x + plan.feet0[1].x) / 2;
  const ez = (plan.feetEnd[0].z + plan.feetEnd[1].z) / 2 - (plan.feet0[0].z + plan.feet0[1].z) / 2;
  root.x = plan.start.x + mx + (plan.end.x - plan.start.x - ex) * k;
  root.z = plan.start.z + mz + (plan.end.z - plan.start.z - ez) * k;
  // standing on the lower foot (the other knee bends up onto its step)
  root.y = t >= plan.duration ? plan.end.y : Math.min(ground[0], ground[1]);
  // face the way you walk, then turn to the end's way over the last steps
  const toTravel = turn(plan.start.yaw, plan.travelYaw) * smooth(0, Math.min(STEP_TIME, plan.duration), t);
  const yaw = plan.start.yaw + toTravel;
  root.yaw = yaw + turn(yaw, plan.end.yaw) * smooth(plan.turnFrom - STEP_TIME * 0.5, plan.duration, t);
}
