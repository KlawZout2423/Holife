import * as THREE from 'three';
import { buildWorld } from './world.ts';
import { createPlayer, updatePlayer, PLAYER_RADIUS, type WalkDirection } from './player.ts';
import { overlapsAny } from './collision.ts';
import { steer } from './autopilot.ts';
import { FollowCamera } from './camera.ts';
import { logDeviceInfo, updateHud } from './hud.ts';

const params = new URLSearchParams(window.location.search);
// /?autowalk   the character walks a fixed route by itself: from Nogora road through the gate, round the
//              campus and back. Same every time, so FPS can be compared between laptops, and it checks
//              every frame that the player never ends up inside anything.
// /?view=photo  a fixed camera at roughly the spot the reference photo of the gate was taken from.
// /?view=aerial a fixed camera high over the approach, looking down the boulevard like the aerial photo.
// /?view=inside a fixed camera high up inside the campus, looking back down the boulevard at the gate (drone shot).
// /?view=approach high over Poly Road outside the gate, looking in over the gate and the campus.
// /?view=junction standing just past Nogora Junction, looking down Poly Road to the gate.
const AUTOWALK = params.has('autowalk');
const VIEWS: Record<string, { pos: [number, number, number]; look: [number, number, number]; fov: number }> = {
  photo: { pos: [-2.5, 1.6, 21.5], look: [0, 4.2, 0], fov: 50 }, // on the carriageway, beside the island
  aerial: { pos: [0, 42, 34], look: [0, 0, -34], fov: 55 },
  inside: { pos: [-6, 18, -78], look: [0, 3, 0], fov: 55 },
  approach: { pos: [0, 50, 100], look: [0, 0, -20], fov: 55 },
  junction: { pos: [3, 7, 172], look: [0, 3, 40], fov: 55 },
};
const VIEW = VIEWS[params.get('view') ?? ''] ?? null;

// Renderer: tuned for an integrated GPU. No antialiasing, no shadows, 1x pixel ratio.
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false;
document.body.appendChild(renderer.domElement);
logDeviceInfo(renderer);

const scene = new THREE.Scene();
// Two cheap lights: sky/ground bounce plus a warm sun. No shadow maps. three.js lights use physical
// units, so these values are what makes white walls look white. The sun is in the south-west so it
// lights the gate's road-facing side (a choice for the look, not the real compass direction).
scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x7a4a2a, 2.0));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
sun.position.set(-30, 50, 40);
scene.add(sun);

const world = buildWorld(scene); // sky, haze, hills, Nogora road, the HTU gate, a bit of campus

const player = createPlayer();
player.position.set(world.spawn.x, 0, world.spawn.z);
scene.add(player);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 600);
const follow = new FollowCamera(camera);
follow.snapTo(player.position);
// Compile every material now, including those of buildings out of view, so walking up to the far end
// of the campus doesn't stall the first time they appear.
renderer.compile(scene, camera);

if (VIEW) {
  player.visible = false;
  camera.fov = VIEW.fov;
  camera.updateProjectionMatrix();
  camera.position.set(...VIEW.pos);
  camera.lookAt(...VIEW.look);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const auto = { waypoint: 0, laps: 0 };
const check = { frames: 0, blocked: 0, violations: 0, timer: 0 };
if (AUTOWALK) console.log(`[HoLife] autowalk on: ${world.route.length} waypoints, Poly Road -> gate -> campus -> back`);

let last = performance.now();
renderer.setAnimationLoop((now: number) => {
  // realDt is the true time since the last frame, for the FPS counter. The game step is capped so a
  // pause never teleports the player. The first frame's timestamp can be a little early, hence max(0).
  const realDt = Math.max(0, (now - last) / 1000);
  const dt = Math.min(realDt, 0.1);
  last = now;

  if (!VIEW) {
    const steering = AUTOWALK ? autopilot(dt) : null;
    const blocked = updatePlayer(player, dt, follow.yaw, world, steering);
    if (AUTOWALK) selfCheck(blocked, dt);
    follow.update(player.position, dt);
  }
  renderer.render(scene, camera);
  updateHud(realDt, renderer);
});

/** ?autowalk: head for the next waypoint, and swing the camera round behind the walker. */
function autopilot(dt: number): WalkDirection {
  const s = steer(player.position, world.route, auto.waypoint, 0.4);
  if (s.index !== auto.waypoint) {
    if (s.index === 0) {
      auto.laps++;
      console.log(`[HoLife route] lap ${auto.laps} complete`);
    }
    auto.waypoint = s.index;
  }
  if (s.dirX !== 0 || s.dirZ !== 0) {
    const behind = Math.atan2(-s.dirX, -s.dirZ);
    let d = behind - follow.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    follow.yaw += d * Math.min(1, 2.5 * dt);
  }
  return s;
}

/** ?autowalk: confirm every frame that the player is never inside anything solid or outside the world. */
function selfCheck(blocked: boolean, dt: number): void {
  const p = player.position;
  const b = world.bounds;
  const outside = p.x < b.minX || p.x > b.maxX || p.z < b.minZ || p.z > b.maxZ;
  if (outside || overlapsAny(p.x, p.z, PLAYER_RADIUS, world.colliders)) {
    if (check.violations++ === 0) console.error(`[HoLife collide] VIOLATION at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
  }
  check.frames++;
  if (blocked) check.blocked++;
  check.timer += dt;
  if (check.timer >= 5) {
    console.log(
      `[HoLife collide] frames ${check.frames} | blocked ${check.blocked} | violations ${check.violations} | ` +
        `waypoint ${auto.waypoint}/${world.route.length} | laps ${auto.laps} | pos ${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)}`,
    );
    check.timer = 0;
  }
}
