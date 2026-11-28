// Staff lunch cars (src/scene/staffCars.ts): two saloons on the road graph, out to lunch and back on the clock,
// never player-drivable and never a new obstacle. Run with: node --test tests/staffCars.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { allRoads } from '../src/scene/grounds.ts';
import { buildWalkGraph } from '../src/crowd.ts';
import { carParts, PARTS } from '../src/scene/cars.ts';
import { StaffCars, STAFF_CARS, STAFF_CAR_TIMES } from '../src/scene/staffCars.ts';

const graph = buildWalkGraph(allRoads(), () => true, () => true);
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

function drive(cars: StaffCars, from: number, to: number, hours: number): void {
  cars.update(0, from);
  const length = cars.motions.reduce((n, m) => n + m.route.reduce((s, p, i) => s + (i ? dist(p, m.route[i - 1]) : 0), 0), 0);
  cars.update(length / STAFF_CAR_TIMES.speed + 2, hours);
}

test('two saloons have distinct office and lunch stops, named from places on the map', () => {
  assert.equal(STAFF_CARS.length, 2);
  assert.notEqual(STAFF_CARS[0].office.name, STAFF_CARS[1].office.name);
  assert.notEqual(STAFF_CARS[0].lunch.name, STAFF_CARS[1].lunch.name);
  for (const plan of STAFF_CARS) assert.ok(dist(plan.office, plan.lunch) > 50, `${plan.name}'s lunch stop is too near its office`);
});

test('each car follows road nodes rather than cutting across the campus', () => {
  const cars = new StaffCars(graph);
  for (const m of cars.motions) {
    assert.ok(m.route.length > 3, `${m.plan.name} drives a straight line`);
    const nodes = graph.nodes;
    for (const p of m.route) assert.ok(nodes.some((n) => dist(n, p) < 0.01), `${m.plan.name} left the road graph at ${p.x}, ${p.z}`);
    let roadLength = 0;
    for (let i = 1; i < m.route.length; i++) roadLength += dist(m.route[i], m.route[i - 1]);
    assert.ok(roadLength > dist(m.plan.office, m.plan.lunch) * 1.05, `${m.plan.name} takes the direct route`);
  }
});

test('before the office run the cars are parked and add no traffic', () => {
  const cars = new StaffCars(graph);
  const before = cars.motions.map((m) => ({ x: m.x, z: m.z }));
  cars.update(120, 7);
  assert.deepEqual(cars.motions.map((m) => m.state), ['at-office', 'at-office']);
  cars.motions.forEach((m, i) => {
    assert.equal(m.x, before[i].x);
    assert.equal(m.z, before[i].z);
    assert.equal(m.speed, 0);
  });
  assert.deepEqual(cars.movers(), []);
});

test('at lunch they wait, then drive back to the office when the return window opens', () => {
  const cars = new StaffCars(graph);
  drive(cars, 0, STAFF_CAR_TIMES.depart, STAFF_CAR_TIMES.depart);
  assert.deepEqual(cars.motions.map((m) => m.state), ['at-lunch', 'at-lunch']);
  const atLunch = cars.motions.map((m) => ({ x: m.x, z: m.z }));
  cars.update(100, STAFF_CAR_TIMES.return - 0.1);
  cars.motions.forEach((m, i) => {
    assert.equal(m.x, atLunch[i].x);
    assert.equal(m.z, atLunch[i].z);
    assert.equal(m.speed, 0);
  });

  cars.update(0, STAFF_CAR_TIMES.return);
  assert.deepEqual(cars.motions.map((m) => m.state), ['to-office', 'to-office']);
  drive(cars, STAFF_CAR_TIMES.return, STAFF_CAR_TIMES.return, STAFF_CAR_TIMES.return);
  assert.deepEqual(cars.motions.map((m) => m.state), ['at-office', 'at-office']);
  assert.deepEqual(cars.movers(), []);
});

test('moving cars give the crowd a stable Mover with a finite yaw and speed', () => {
  const cars = new StaffCars(graph);
  cars.update(1, STAFF_CAR_TIMES.depart);
  const movers = cars.movers();
  assert.equal(movers.length, 2);
  for (const m of movers) {
    assert.deepEqual(Object.keys(m).sort(), ['speed', 'x', 'yaw', 'z']);
    assert.ok(Number.isFinite(m.x) && Number.isFinite(m.z) && Number.isFinite(m.yaw));
    assert.equal(m.speed, STAFF_CAR_TIMES.speed);
    assert.ok(Math.abs(m.yaw) <= Math.PI + 1e-9, `yaw ${m.yaw} is not a heading`);
  }
});

test('each car is its own group with the saloon parts merged into one cheap mesh, and no new collision rings', () => {
  const cars = new StaffCars(graph);
  const parts = carParts('saloon');
  const triangles = PARTS.reduce((n, p) => n + parts[p].getAttribute('position').count / 3, 0);
  assert.equal(cars.group.name, 'staff cars');
  assert.equal(cars.group.children.length, 2);
  assert.equal(cars.group.userData.solidRings, undefined);
  for (const car of cars.group.children) {
    assert.equal(car.children.length, 1);
    const mesh = car.children[0] as THREE.Mesh;
    assert.ok(mesh.isMesh);
    assert.equal(mesh.geometry.getAttribute('position').count / 3, triangles);
    assert.ok(mesh.geometry.getAttribute('color'), 'the merged car has no paint colours');
  }
  cars.update(1, STAFF_CAR_TIMES.depart);
  cars.group.children.forEach((car, i) => {
    assert.equal(car.position.x, cars.motions[i].x);
    assert.equal(car.position.z, cars.motions[i].z);
    assert.equal(car.rotation.y, cars.motions[i].yaw);
  });
});
