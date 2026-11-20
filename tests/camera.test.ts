// The follow camera never ends up behind or inside a building, so walls (drawn one-sided) never turn see-through.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FollowCamera, type IndoorsAt } from '../src/camera.ts';
import { Occluders } from '../src/occluders.ts';
import { buildWorld } from '../src/world.ts';
import { moveWithCollision } from '../src/collision.ts';

const R = 0.35;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

test('a building between the head and the camera blocks the view; one lower than the line of sight does not', () => {
  const tall = { ring: [-2, 4, 2, 4, 2, 8, -2, 8], top: 7 };
  const low = { ring: [-2, 4, 2, 4, 2, 8, -2, 8], top: 0.9 };
  const head = v(0, 1.6, 0);
  const cam = v(0, 4.5, 9);
  const hit = new Occluders([tall]).firstHit(head, cam);
  assert.ok(Math.abs(hit - 4 / 9) < 1e-9, `hit at ${hit}`);
  assert.equal(new Occluders([low]).firstHit(head, cam), 1);
  assert.equal(new Occluders([tall]).firstHit(head, v(9, 4.5, 0)), 1, 'looking the other way');
});

test('the camera stops in front of a wall behind the player, and rises over the head when backed right up to it', () => {
  const occ = new Occluders([{ ring: [-20, 3, 20, 3, 20, 30, -20, 30], top: 8 }]);
  const cam = new THREE.PerspectiveCamera();
  const follow = new FollowCamera(cam, occ);
  const player = v(0, 0, 0); // camera wants to be about 3.5 m behind, inside the building
  follow.snapTo(player);
  assert.ok(cam.position.z < 3, `camera at z ${cam.position.z.toFixed(2)}`);
  assert.equal(occ.firstHit(v(0, 1.6, 0), cam.position), 1);

  player.set(0, 0, 2.6); // back to the wall
  follow.snapTo(player);
  assert.ok(cam.position.z < 3 && cam.position.y > 2.6, `camera at ${cam.position.toArray().map((n) => n.toFixed(2))}`);
  assert.equal(occ.firstHit(v(0, 1.6, 2.6), cam.position), 1);
});

test('close behind the right shoulder: the player fills a good part of the screen, not a dot', () => {
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 1500);
  const follow = new FollowCamera(cam);
  follow.snapTo(v(0, 0, 0)); // yaw 0: the player faces -Z, the camera is behind at +Z
  assert.ok(cam.position.z > 2.5 && cam.position.z < 4.5, `behind, at z ${cam.position.z.toFixed(2)}`);
  assert.ok(cam.position.x > 0.2, 'over the right shoulder');
  cam.updateMatrixWorld();
  const feet = v(0, 0, 0).project(cam);
  const top = v(0, 1.8, 0).project(cam);
  const share = (top.y - feet.y) / 2; // of the screen height
  assert.ok(share > 0.35 && share < 0.65, `player is ${(share * 100).toFixed(0)}% of the screen height`);
  assert.ok(Math.abs(top.x) < 0.5 && top.x < 0, 'a little left of centre, on screen');
});

test('the mouse turns the camera and tilts it within limits; the wheel zooms within limits', () => {
  const follow = new FollowCamera(new THREE.PerspectiveCamera());
  follow.steer(100, 0, 0);
  assert.ok(follow.yaw < 0, 'moving the mouse right turns the view right');
  follow.steer(0, 1e6, 0);
  assert.ok(follow.pitch <= 1.25 + 1e-9, 'never past looking almost straight down');
  follow.steer(0, -1e6, 0);
  assert.ok(follow.pitch >= -0.45 - 1e-9, 'never past looking a little up');
  follow.steer(0, 0, 100);
  assert.equal(follow.distance, 12);
  follow.steer(0, 0, -100);
  assert.equal(follow.distance, 1.6);
});

test('after passing a wall the camera eases back out instead of jumping', () => {
  const occ = new Occluders([{ ring: [-20, 2, 20, 2, 20, 30, -20, 30], top: 8 }]);
  const cam = new THREE.PerspectiveCamera();
  const follow = new FollowCamera(cam, occ);
  const player = v(0, 0, 0);
  follow.snapTo(player); // pulled in by the wall at z = 2
  const tight = cam.position.distanceTo(v(0, 1.6, 0));
  player.set(0, 0, -6); // walked away from the wall: room again
  follow.update(player, 1 / 60);
  const next = cam.position.distanceTo(v(0, 1.6, -6));
  assert.ok(next < tight + 0.2, `one frame later it is still close (${next.toFixed(2)} m)`);
  for (let i = 0; i < 180; i++) follow.update(player, 1 / 60);
  assert.ok(cam.position.distanceTo(v(0, 1.6, -6)) > 3.3, 'and after 3 s it is back out');
});

test('all over the campus, whichever way the camera faces, it never sees the player through a building', () => {
  const world = buildWorld(new THREE.Scene());
  const cam = new THREE.PerspectiveCamera();
  // Enterable buildings (world.indoors) put spots inside rooms too: there the camera must stay inside as well.
  const indoors = (world as unknown as { indoors?: IndoorsAt }).indoors ?? null;
  const follow = new FollowCamera(cam, world.occluders, indoors);
  let seed = 99;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const b = world.bounds;
  let checked = 0;
  while (checked < 3000) {
    const p = v(b.minX + rand() * (b.maxX - b.minX), 0, b.minZ + rand() * (b.maxZ - b.minZ));
    if (world.walls.overlaps(p.x, p.z, R) || world.colliders.some((c) => p.x + R > c.minX && p.x - R < c.maxX && p.z + R > c.minZ && p.z - R < c.maxZ)) continue;
    follow.yaw = rand() * Math.PI * 2;
    follow.snapTo(p);
    for (let k = 0; k < 10; k++) {
      // walk a little and let the camera follow, as in the game
      moveWithCollision(p, Math.sin(follow.yaw) * 0.2, Math.cos(follow.yaw) * 0.2, R, world.colliders, world.bounds, world.walls);
      follow.update(p, 1 / 48);
    }
    const head = v(p.x, 1.6, p.z);
    assert.equal(world.occluders.firstHit(head, cam.position), 1, `view blocked from ${p.x.toFixed(1)}, ${p.z.toFixed(1)} to camera ${cam.position.toArray().map((n) => n.toFixed(1))}`);
    if (indoors) {
      const room = indoors(p.x, p.z);
      assert.equal(indoors(cam.position.x, cam.position.z) !== null, room !== null, `camera and player on different sides of a wall at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
      if (room) assert.ok(cam.position.y <= room.ceiling - 0.3, `camera through the ceiling at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
    }
    checked++;
  }
});

// A 6 x 6 m building round the origin: 0.2 m walls, a 2 m door in the south wall (+Z), roof top 3.5 m, ceiling 3.0.
const ROOM_WALLS = [
  [-3, -3, 3, -3, 3, -2.8, -3, -2.8], // north
  [-3, -3, -2.8, -3, -2.8, 3, -3, 3], // west
  [2.8, -3, 3, -3, 3, 3, 2.8, 3], // east
  [-3, 2.8, -1, 2.8, -1, 3, -3, 3], // south, west of the door
  [1, 2.8, 3, 2.8, 3, 3, 1, 3], // south, east of the door
].map((ring) => ({ ring, top: 3.5 }));
const roomAt: IndoorsAt = (x, z) => (Math.abs(x) <= 3 && Math.abs(z) <= 3 ? { floor: 0.05, ceiling: 3.0 } : null);

test('indoors the camera stays inside the room and under the ceiling, whichever way you turn, tilt or zoom', () => {
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 1500);
  const occ = new Occluders(ROOM_WALLS);
  const follow = new FollowCamera(cam, occ, roomAt);
  for (const spot of [v(0, 0, 0), v(-2, 0, -2), v(2.2, 0, 2.2), v(0, 0, 2.4)]) {
    for (let i = 0; i < 16; i++) {
      for (const pitch of [-0.45, 0.18, 1.25]) {
        for (const distance of [1.6, 3.6, 12]) {
          follow.yaw = (i * Math.PI) / 8;
          follow.pitch = pitch;
          follow.distance = distance;
          follow.snapTo(spot);
          for (let k = 0; k < 20; k++) follow.update(spot, 1 / 48);
          const c = cam.position;
          const where = `at ${spot.x}, ${spot.z}, yaw ${i}/16, pitch ${pitch}, zoom ${distance}: camera ${c.toArray().map((n) => n.toFixed(2))}`;
          assert.ok(roomAt(c.x, c.z), `outside the building ${where}`);
          assert.ok(c.y <= 3.0 - 0.3 && c.y >= 0.05 + 0.3, `through the ceiling or floor ${where}`);
          assert.equal(occ.firstHit(v(spot.x, 1.6, spot.z), c), 1, `behind a wall ${where}`);
        }
      }
    }
  }
});

test('standing outside the door, the camera never ends up inside the building behind it', () => {
  const cam = new THREE.PerspectiveCamera();
  const follow = new FollowCamera(cam, new Occluders(ROOM_WALLS), roomAt);
  follow.yaw = Math.PI; // camera wants to be north of the player: in through the door
  const p = v(0, 0, 4.5);
  follow.snapTo(p);
  for (let k = 0; k < 20; k++) follow.update(p, 1 / 48);
  assert.equal(roomAt(cam.position.x, cam.position.z), null, `camera at ${cam.position.toArray().map((n) => n.toFixed(2))}`);
});

test('standing in the doorway facing in, the camera stays just inside, over your head, not out above the lintel', () => {
  const cam = new THREE.PerspectiveCamera();
  const follow = new FollowCamera(cam, new Occluders(ROOM_WALLS), roomAt);
  const p = v(0, 0, 2.9); // in the door's depth; the camera wants to be behind, outside (+Z)
  follow.snapTo(p);
  for (let k = 0; k < 20; k++) follow.update(p, 1 / 48);
  const c = cam.position;
  assert.ok(roomAt(c.x, c.z), `camera at ${c.toArray().map((n) => n.toFixed(2))}`);
  assert.ok(c.y > 1.6 && c.y <= 2.7, 'over the head, under the ceiling');
});

test('the view widens indoors and narrows again outside; looking up outdoors never puts the camera underground', () => {
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 1500);
  const follow = new FollowCamera(cam, new Occluders(ROOM_WALLS), roomAt);
  const p = v(0, 0, 0);
  follow.snapTo(p);
  for (let k = 0; k < 120; k++) follow.update(p, 1 / 48);
  assert.ok(Math.abs(cam.fov - 70) < 0.5, `indoors fov ${cam.fov.toFixed(1)}`);
  p.set(0, 0, 8);
  follow.pitch = -0.45;
  follow.distance = 12;
  for (let k = 0; k < 120; k++) follow.update(p, 1 / 48);
  assert.ok(Math.abs(cam.fov - 60) < 0.5, `outdoors fov ${cam.fov.toFixed(1)}`);
  assert.ok(cam.position.y >= 0.3, `camera at height ${cam.position.y.toFixed(2)}`);
});
