import * as THREE from 'three';
import { isDown } from './input.ts';
import { moveWithCollision } from './collision.ts';
import type { WorldInfo } from './world.ts';

/** Half-size of the player's collision square (body capsule radius is 0.32, so this leaves a small margin). */
export const PLAYER_RADIUS = 0.35;

const WALK_SPEED = 4; // m/s
const RUN_SPEED = 8;
const TURN_RATE = 12; // how fast the character turns to face its movement

/** A placeholder person: capsule body, sphere head, small nose to show the facing direction. */
export function createPlayer(): THREE.Group {
  const group = new THREE.Group();
  const shirt = new THREE.MeshLambertMaterial({ color: 0x2f6fb3 });
  const skin = new THREE.MeshLambertMaterial({ color: 0x5a3a1e });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.8, 2, 8), shirt);
  body.position.y = 0.95;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), skin);
  head.position.y = 1.72;

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.12), skin);
  nose.position.set(0, 1.7, -0.26); // local -Z is the front

  group.add(body, head, nose);
  return group;
}

const move = new THREE.Vector3();

/** A direction to walk in, in world space. Used by ?autowalk instead of the keyboard. */
export interface WalkDirection {
  dirX: number;
  dirZ: number;
}

/**
 * Moves the player — from the keyboard, relative to the camera's yaw, or along `auto` when given —
 * stopping at anything solid and at the world edge. Returns true if the move was blocked this frame.
 */
export function updatePlayer(player: THREE.Group, dt: number, cameraYaw: number, world: WorldInfo, auto: WalkDirection | null = null): boolean {
  let speed = WALK_SPEED;
  if (auto) {
    if (auto.dirX === 0 && auto.dirZ === 0) return false;
    move.set(auto.dirX, 0, auto.dirZ);
  } else {
    let ix = 0;
    let iz = 0;
    if (isDown('KeyW', 'ArrowUp')) iz -= 1;
    if (isDown('KeyS', 'ArrowDown')) iz += 1;
    if (isDown('KeyA', 'ArrowLeft')) ix -= 1;
    if (isDown('KeyD', 'ArrowRight')) ix += 1;
    if (ix === 0 && iz === 0) return false;

    const len = Math.hypot(ix, iz);
    ix /= len;
    iz /= len;

    // Camera forward is (-sin yaw, 0, -cos yaw); camera right is (cos yaw, 0, -sin yaw).
    const s = Math.sin(cameraYaw);
    const c = Math.cos(cameraYaw);
    move.set(s * iz + c * ix, 0, c * iz - s * ix);
    if (isDown('ShiftLeft', 'ShiftRight')) speed = RUN_SPEED;
  }

  const step = speed * dt;
  const blocked = moveWithCollision(player.position, move.x * step, move.z * step, PLAYER_RADIUS, world.colliders, world.bounds);

  // Turn smoothly to face the direction of travel (shortest way round).
  const target = Math.atan2(-move.x, -move.z);
  let delta = target - player.rotation.y;
  delta = Math.atan2(Math.sin(delta), Math.cos(delta));
  player.rotation.y += delta * Math.min(1, TURN_RATE * dt);
  return blocked;
}
