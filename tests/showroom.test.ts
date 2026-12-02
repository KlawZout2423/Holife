import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { moveWithCollision, overlapsAny } from '../src/collision.ts';
import { INSIDE } from '../src/scene/interiors.ts';
import { roadCentreX } from '../src/scene/approach.ts';
import { SHOWROOM } from '../src/scene/showroom.ts';
import { buildWorld } from '../src/world.ts';

const world = buildWorld(new THREE.Scene());

test('Ho Living showroom builds with agency seat and lounge/loft seats', () => {
  assert.ok(world.showroom, 'world.showroom is present');
  assert.ok(
    Math.abs(world.showroom.agencySeat.y - (INSIDE.floor + 0.5)) < 0.05,
    `agencySeat.y=${world.showroom.agencySeat.y} should be near INSIDE.floor + 0.5`,
  );
  assert.equal(world.showroom.loungeSeats.length, 2);
  assert.ok(world.showroom.loftSeat.y > SHOWROOM.loftY);
});

test('Ho Living showroom keeps Poly Road clear and lets the player walk inside', () => {
  const rx = roadCentreX(SHOWROOM.cz);
  assert.equal(overlapsAny(rx, SHOWROOM.cz, 0.35, world.colliders), false, 'Poly Road at z=420 is clear');
  const pos = { x: 22, z: SHOWROOM.cz };
  for (let i = 0; i < 40; i++) {
    moveWithCollision(pos, 0.15, 0, 0.35, world.colliders, world.bounds, world.walls);
  }
  assert.ok(pos.x > 27, `player walked through the glass entrance to x=${pos.x.toFixed(2)}`);
});

test('Ho Living showroom registers double-height indoor space', () => {
  const ind = world.indoors(SHOWROOM.cx, SHOWROOM.cz);
  assert.ok(ind, 'world.indoors(SHOWROOM.cx, SHOWROOM.cz) is non-null');
  assert.ok(Math.abs(ind.floor - INSIDE.floor) < 0.05);
  assert.ok(ind.ceiling > 5.4 && ind.ceiling < 5.8);
});
