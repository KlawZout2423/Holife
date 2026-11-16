import * as THREE from 'three';
import { isDown } from './input';
import { WORLD_HALF } from './world';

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

/** Reads the keyboard and moves the player relative to the camera's yaw. */
export function updatePlayer(player: THREE.Group, dt: number, cameraYaw: number): void {
  let ix = 0;
  let iz = 0;
  if (isDown('KeyW', 'ArrowUp')) iz -= 1;
  if (isDown('KeyS', 'ArrowDown')) iz += 1;
  if (isDown('KeyA', 'ArrowLeft')) ix -= 1;
  if (isDown('KeyD', 'ArrowRight')) ix += 1;
  if (ix === 0 && iz === 0) return;

  const len = Math.hypot(ix, iz);
  ix /= len;
  iz /= len;

  // Camera forward is (-sin yaw, 0, -cos yaw); camera right is (cos yaw, 0, -sin yaw).
  const s = Math.sin(cameraYaw);
  const c = Math.cos(cameraYaw);
  move.set(s * iz + c * ix, 0, c * iz - s * ix);

  const speed = isDown('ShiftLeft', 'ShiftRight') ? RUN_SPEED : WALK_SPEED;
  player.position.addScaledVector(move, speed * dt);
  player.position.x = THREE.MathUtils.clamp(player.position.x, -WORLD_HALF, WORLD_HALF);
  player.position.z = THREE.MathUtils.clamp(player.position.z, -WORLD_HALF, WORLD_HALF);

  // Turn smoothly to face the direction of travel (shortest way round).
  const target = Math.atan2(-move.x, -move.z);
  let delta = target - player.rotation.y;
  delta = Math.atan2(Math.sin(delta), Math.cos(delta));
  player.rotation.y += delta * Math.min(1, TURN_RATE * dt);
}
