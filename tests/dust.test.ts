// Dust and tyre smoke behind the wheels (dust.ts): red laterite dust off the untarred roads, a little off grass, none
// off tarmac driven straight, white smoke from tyres sliding on tarmac, and every puff growing, rising and fading.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Dust, DUST, type DustSource } from '../src/dust.ts';
import { newMotion, RE } from '../src/driving.ts';
import { CAR_SPECS } from '../src/scene/vehicleSpecs.ts';
import type { GroundKind } from '../src/ground.ts';

const DT = 1 / 60;

/** A vehicle going straight up +z at `v` m/s. */
function car(v: number, spec = CAR_SPECS.r8): DustSource {
  const m = newMotion();
  m.engine = true;
  m.speed = v;
  return { c: { x: 0, z: 0, yaw: 0, y: 0 }, m, spec };
}

/** Drives `s` for `seconds` over ground of one kind, moving it on as it goes; the dust it left. */
function run(s: DustSource, kind: GroundKind, seconds: number, each?: (d: Dust) => void): Dust {
  const dust = new Dust(3);
  for (let t = 0; t < seconds - 1e-9; t += DT) {
    s.c.z += Math.cos(s.c.yaw) * s.m.speed * DT;
    s.c.x += Math.sin(s.c.yaw) * s.m.speed * DT;
    dust.emit([s], () => kind, DT);
    dust.step(DT);
    each?.(dust);
  }
  return dust;
}

test('a car on laterite raises a trail of dust behind its back wheels; on tarmac, going straight, none', () => {
  const s = car(15);
  let behind = true;
  const earth = run(s, 'earth', 2, (d) => {
    for (const p of d.puffs) if (p.age < DT * 1.5 && p.z > s.c.z + 0.2) behind = false;
  });
  assert.ok(earth.puffs.length > 40, `only ${earth.puffs.length} puffs of dust after 2 s at 54 km/h`);
  assert.ok(behind, 'new dust starts at the back wheels, not in front');
  assert.ok(earth.puffs.every((p) => p.kind === 'dust'));
  assert.equal(run(car(15), 'asphalt', 2).puffs.length, 0, 'tarmac driven straight raises nothing');
  const grass = run(car(15), 'grass', 2).puffs.length;
  assert.ok(grass > 0 && grass < earth.puffs.length / 2, `grass ${grass} puffs against laterite ${earth.puffs.length}`);
});

test('faster raises more dust; at walking pace hardly any', () => {
  const slow = run(car(1.5), 'earth', 2).puffs.length;
  const mid = run(car(8), 'earth', 2).puffs.length;
  const fast = run(car(20), 'earth', 2).puffs.length;
  assert.ok(slow <= 2 && mid > slow && fast > mid, `1.5 m/s: ${slow}, 8 m/s: ${mid}, 20 m/s: ${fast}`);
});

test('tyres sliding on tarmac smoke; a keke pulling away hard on laterite throws up a cloud', () => {
  const sliding = car(12);
  sliding.m.slip = -4;
  const smoke = run(sliding, 'asphalt', 1);
  assert.ok(smoke.puffs.length > 15 && smoke.puffs.every((p) => p.kind === 'smoke'), `${smoke.puffs.length} puffs of tyre smoke`);
  const off = car(1, RE);
  off.m.load = 1;
  const pulling = run(off, 'earth', 1).puffs.length;
  const rolling = run(car(1, RE), 'earth', 1).puffs.length;
  assert.ok(pulling > 10 && pulling > rolling * 4, `pulling away flat out: ${pulling} puffs, rolling at the same speed: ${rolling}`);
});

test('a puff grows, drifts up and fades out, then is gone; never more than DUST.max at once', () => {
  const s = car(20);
  let most = 0;
  const dust = run(s, 'earth', 1.5, (d) => (most = Math.max(most, d.puffs.length)));
  const p = dust.puffs[0];
  const [size, y] = [p.size, p.y];
  s.m.speed = 0;
  let peak = 0;
  for (let t = 0; t < 1; t += DT) {
    dust.step(DT);
    peak = Math.max(peak, p.alpha);
  }
  assert.ok(p.size > size && p.y > y, `grows (${size.toFixed(2)} -> ${p.size.toFixed(2)} m) and rises (${y.toFixed(2)} -> ${p.y.toFixed(2)} m)`);
  for (let t = 0; t < DUST.life[1] + 1; t += DT) dust.step(DT);
  assert.equal(dust.puffs.length, 0, 'all gone once their time is up');
  assert.ok(peak <= DUST.alpha.dust + 1e-9, `never thicker than DUST.alpha: ${peak.toFixed(2)}`);
  // many cars on laterite at once: the cloud is capped
  const crowd = new Dust(5);
  const cars = Array.from({ length: 40 }, () => car(20));
  for (let t = 0; t < 3; t += DT) {
    crowd.emit(cars, () => 'earth', DT);
    crowd.step(DT);
    assert.ok(crowd.puffs.length <= DUST.max, `${crowd.puffs.length} puffs`);
  }
});
