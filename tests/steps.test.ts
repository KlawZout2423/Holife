// Stepping into and out of a vehicle one foot at a time (src/steps.ts): over a sill, never through it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planSteps, sampleSteps, ANKLE_HEIGHT, type RootPose, type StepPlan, type Vec3 } from '../src/steps.ts';
import { fromLocal } from '../src/seating.ts';

// A cab like a keke's: its floor 0.28 m up wherever x < 0.62, the road (0.06) outside.
const FLOOR = 0.28;
const ROAD = 0.06;
const SILL = 0.62;
const groundAt = (x: number) => (x < SILL ? FLOOR : ROAD);
// ankles standing still, as Rocketbox's Idle has them (front -Z, right +X)
const stance: [Vec3, Vec3] = [
  { x: -0.11, y: ANKLE_HEIGHT, z: 0.02 },
  { x: 0.1, y: ANKLE_HEIGHT, z: -0.03 },
];
const feetAt = (x: number, z: number, yaw: number, y: number): [Vec3, Vec3] =>
  stance.map((s) => {
    const p = fromLocal(x, z, yaw, s.x, s.z);
    return { x: p.x, y: y + ANKLE_HEIGHT, z: p.z };
  }) as [Vec3, Vec3];

const TOWARD_MINUS_X = Math.PI / 2; // a character facing -X
const FACING_PLUS_Z = Math.PI; // ... and +Z (a keke's front, as seated passengers face it)

/** Runs a plan every 10 ms, calling `check` with the feet and root. */
function run(plan: StepPlan, check: (feet: [Vec3, Vec3], root: RootPose, t: number) => void): void {
  const feet: [Vec3, Vec3] = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 0 },
  ];
  const root: RootPose = { x: 0, y: 0, z: 0, yaw: 0 };
  for (let t = 0; t <= plan.duration + 1e-9; t += 0.01) {
    sampleSteps(plan, t, feet, root);
    check(feet, root, t);
  }
  sampleSteps(plan, plan.duration, feet, root);
  check(feet, root, plan.duration);
}

const boarding = () =>
  planSteps({
    feet: feetAt(1.02, -0.06, TOWARD_MINUS_X, ROAD),
    start: { x: 1.02, y: ROAD, z: -0.06, yaw: TOWARD_MINUS_X },
    end: { x: 0.46, z: -0.14, yaw: FACING_PLUS_Z },
    stance,
    groundAt: (x) => groundAt(x),
    first: 'back',
  });

test('getting in: one foot at a time, each up over the sill and down on the floor, ending stood as at rest', () => {
  const plan = boarding();
  assert.ok(plan.steps.length >= 2, 'both feet step in');
  for (let i = 1; i < plan.steps.length; i++) assert.ok(plan.steps[i].t0 >= plan.steps[i - 1].t1 - 1e-9, 'one foot in the air at a time');
  assert.notEqual(plan.steps[0].foot, plan.steps[1].foot, 'the feet take turns');
  // The steps on the way in are never put down on the sill's edge. (The last shuffle puts the feet where they stand
  // in front of the seat, which the seat decides: the outer place on the bench has its outer foot 5 cm in from it.)
  for (const s of plan.steps.filter((s) => s.t0 < plan.turnFrom - 1e-9)) {
    assert.ok(Math.abs(s.to.x - SILL) >= 0.1 - 1e-9, `no foot is put down on the sill's edge (x ${s.to.x.toFixed(3)})`);
  }
  run(plan, (feet, root, t) => {
    for (const f of feet) {
      const g = groundAt(f.x);
      assert.ok(f.y >= g + ANKLE_HEIGHT - 1e-6, `t ${t.toFixed(2)}: a foot in the ${g === FLOOR ? 'floor' : 'road'} (${f.y.toFixed(3)})`);
      // within a sole's length of the edge, it's above the floor: over the sill, not through it
      if (Math.abs(f.x - SILL) < 0.12) assert.ok(f.y - ANKLE_HEIGHT >= FLOOR - 0.03, `t ${t.toFixed(2)}: a foot through the sill`);
    }
    // the body stands on the lower foot's ground, never higher (the other knee bends up)
    const lower = Math.min(groundAt(feet[0].x), groundAt(feet[1].x));
    assert.ok(root.y <= Math.max(lower, Math.min(feet[0].y, feet[1].y) - ANKLE_HEIGHT) + 1e-6, `t ${t.toFixed(2)}: hips up before the feet`);
  });
  const feet: [Vec3, Vec3] = [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }];
  const root: RootPose = { x: 0, y: 0, z: 0, yaw: 0 };
  sampleSteps(plan, plan.duration, feet, root);
  assert.ok(Math.hypot(root.x - 0.46, root.z + 0.14) < 1e-6 && Math.abs(root.y - FLOOR) < 1e-9, 'ends where it was sent, on the floor');
  assert.ok(Math.abs(Math.atan2(Math.sin(root.yaw - FACING_PLUS_Z), Math.cos(root.yaw - FACING_PLUS_Z))) < 1e-6, 'facing the front');
  const rest = feetAt(0.46, -0.14, FACING_PLUS_Z, FLOOR);
  feet.forEach((f, i) => assert.ok(Math.hypot(f.x - rest[i].x, f.y - rest[i].y, f.z - rest[i].z) < 1e-6, `foot ${i} as at rest`));
});

test('getting out: the front foot steps down first, clearing the sill before it drops, the other follows', () => {
  const plan = planSteps({
    feet: feetAt(0.46, -0.14, FACING_PLUS_Z, FLOOR),
    start: { x: 0.46, y: FLOOR, z: -0.14, yaw: FACING_PLUS_Z },
    end: { x: 1.02, z: -0.06, yaw: -TOWARD_MINUS_X },
    stance,
    groundAt: (x) => groundAt(x),
    first: 'front',
  });
  assert.ok(plan.steps.length >= 2);
  run(plan, (feet, _root, t) => {
    for (const f of feet) {
      assert.ok(f.y >= groundAt(f.x) + ANKLE_HEIGHT - 1e-6, `t ${t.toFixed(2)}: a foot in the ground`);
      if (Math.abs(f.x - SILL) < 0.12) assert.ok(f.y - ANKLE_HEIGHT >= FLOOR - 0.03, `t ${t.toFixed(2)}: a foot through the sill`);
    }
  });
  const end: RootPose = { x: 0, y: 0, z: 0, yaw: 0 };
  sampleSteps(plan, plan.duration, [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }], end);
  assert.ok(Math.abs(end.y - ROAD) < 1e-9, 'out on the road');
});

test('arriving mid-stride, the foot in the air carries on and steps first', () => {
  const feet = feetAt(1.02, -0.06, TOWARD_MINUS_X, ROAD);
  feet[1].y += 0.12; // the right foot is swinging
  const plan = planSteps({
    feet,
    start: { x: 1.02, y: ROAD, z: -0.06, yaw: TOWARD_MINUS_X },
    end: { x: 0.46, z: -0.14, yaw: FACING_PLUS_Z },
    stance,
    groundAt: (x) => groundAt(x),
    first: 'back',
  });
  assert.equal(plan.steps[0].foot, 1);
  const root: RootPose = { x: 0, y: 0, z: 0, yaw: 0 };
  sampleSteps(plan, 0, [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }], root);
  assert.ok(Math.abs(root.y - ROAD) < 1e-9, "the body isn't lifted by the foot in the air");
});
