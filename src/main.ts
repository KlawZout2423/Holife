import * as THREE from 'three';
import { buildWorld } from './world';
import { createPlayer, updatePlayer, PLAYER_RADIUS } from './player';
import { overlapsAny } from './collision';
import { FollowCamera } from './camera';
import { logDeviceInfo, updateHud } from './hud';
import { setVirtualKeys } from './input';

// Open the page as /?autowalk and the character walks a fixed route by itself.
// Same route every time, so FPS numbers can be compared between laptops.
const AUTOWALK = new URLSearchParams(window.location.search).has('autowalk');
const ROUTE: readonly (readonly string[])[] = [
  ['KeyW'],
  ['KeyW', 'KeyD'],
  ['KeyD', 'KeyQ'],
  ['KeyS', 'ShiftLeft'],
  ['KeyA', 'KeyE'],
  ['KeyW', 'ShiftLeft', 'KeyQ'],
];
const ROUTE_STEP_SECONDS = 2.5;
let routeTime = 0;

// Autowalk self-check: every frame, confirm the player is not inside a building or outside the world.
const check = { frames: 0, blocked: 0, violations: 0, timer: 0 };

// Renderer: tuned for an integrated GPU. No antialiasing, no shadows, 1x pixel ratio.
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false;
document.body.appendChild(renderer.domElement);
logDeviceInfo(renderer);
if (AUTOWALK) console.log('[HoLife] autowalk on: character drives itself along a fixed route');

// Scene: hazy afternoon sky; fog hides the edge of the world and keeps the view short.
const scene = new THREE.Scene();
const skyColour = 0xcfdfea;
scene.background = new THREE.Color(skyColour);
scene.fog = new THREE.Fog(skyColour, 45, 130);

// Two cheap lights: sky/ground bounce plus a warm sun. No shadow maps.
scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x7a4a2a, 0.9));
const sun = new THREE.DirectionalLight(0xfff1d6, 1.4);
sun.position.set(30, 50, 20);
scene.add(sun);

const world = buildWorld(scene);

const player = createPlayer();
scene.add(player);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 150);
const follow = new FollowCamera(camera);
follow.snapTo(player.position);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let last = performance.now();
renderer.setAnimationLoop((now: number) => {
  // Clamp to [0, 0.1]: the first rAF timestamp can be earlier than performance.now() taken at
  // start-up (negative dt), and a long stall must not teleport the player.
  const dt = THREE.MathUtils.clamp((now - last) / 1000, 0, 0.1);
  last = now;

  if (AUTOWALK) {
    routeTime += dt;
    setVirtualKeys(ROUTE[Math.floor(routeTime / ROUTE_STEP_SECONDS) % ROUTE.length]);
  }
  const blocked = updatePlayer(player, dt, follow.yaw, world);
  if (AUTOWALK) {
    const p = player.position;
    const outside = p.x < world.bounds.minX || p.x > world.bounds.maxX || p.z < world.bounds.minZ || p.z > world.bounds.maxZ;
    if (outside || overlapsAny(p.x, p.z, PLAYER_RADIUS, world.colliders)) {
      if (check.violations++ === 0) console.error(`[HoLife collide] VIOLATION at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
    }
    check.frames++;
    if (blocked) check.blocked++;
    check.timer += dt;
    if (check.timer >= 5) {
      console.log(
        `[HoLife collide] frames ${check.frames} | blocked ${check.blocked} | violations ${check.violations} | ` +
          `pos ${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)}`,
      );
      check.timer = 0;
    }
  }
  follow.update(player.position, dt);
  renderer.render(scene, camera);
  updateHud(dt, renderer);
});
