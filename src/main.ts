import * as THREE from 'three';
import { buildWorld } from './world.ts';
import { createPlayer, PlayerController, PLAYER_RADIUS, type WalkDirection } from './player.ts';
import type { MoveIntent } from './locomotion.ts';
import { overlapsAny } from './collision.ts';
import { steer } from './autopilot.ts';
import { FollowCamera, type IndoorsAt } from './camera.ts';
import { CharacterBody, loadCharacter, CHARACTER_URL } from './character.ts';
import { endFrame, initMouse, onCapture, takeLook, takeZoom, walkToggled } from './input.ts';
import { logDeviceInfo, updateHud } from './hud.ts';
import { GrassField } from './scene/grass.ts';
import { windTime } from './scene/nature.ts';
import { Crowd, crowdWorld } from './crowd.ts';
import { CrowdView, CROWD_MODELS } from './crowdView.ts';
import { allRoads } from './scene/grounds.ts';
import { NetworkClient } from './network/client.ts';
import { makeNameSprite } from './network/remotePlayer.ts';
import type { GaitType } from './network/protocol.ts';
import { getProfile, setupProfileUI, AVATAR_OPTIONS } from './network/identity.ts';
import { createLoadingScreen } from './ui/loading.ts';
import { initTouch } from './ui/touch.ts';
import { createChatUI } from './ui/chat.ts';
import { createMinimap } from './ui/minimap.ts';
import { createSoundEngine } from './audio.ts';

const params = new URLSearchParams(window.location.search);
// /?autowalk   the character walks a fixed route by itself: from Nogora road through the gate, round the
//              campus and back. Same every time, so FPS can be compared between laptops, and it checks
//              every frame that the player never ends up inside anything.
// /?view=photo  a fixed camera at roughly the spot the reference photo of the gate was taken from.
// /?view=aerial a fixed camera high over the approach, looking down the boulevard like the aerial photo.
// /?view=inside a fixed camera high up inside the campus, looking back down the boulevard at the gate (drone shot).
// /?view=approach high over Poly Road outside the gate, looking in over the gate and the campus.
// /?view=junction standing just past Nogora Junction, looking down Poly Road to the gate.
// /?view=campus  high over the academic blocks past the roundabout, looking further in.
// /?view=octagon over the roundabout, looking at the octagon (IT Department).
// /?view=pitch   high over the Afese Block side, looking across Ho Poly Park to the halls.
const AUTOWALK = params.has('autowalk');
const VIEWS: Record<string, { pos: [number, number, number]; look: [number, number, number]; fov: number }> = {
  photo: { pos: [-2.5, 1.6, 21.5], look: [0, 4.2, 0], fov: 50 }, // on the carriageway, beside the island
  aerial: { pos: [0, 42, 34], look: [0, 0, -34], fov: 55 },
  inside: { pos: [-6, 18, -78], look: [0, 3, 0], fov: 55 },
  approach: { pos: [0, 50, 100], look: [0, 0, -20], fov: 55 },
  junction: { pos: [3, 7, 172], look: [0, 3, 40], fov: 55 },
  campus: { pos: [-20, 45, -150], look: [70, 0, -280], fov: 55 },
  octagon: { pos: [-35, 22, -185], look: [-91, 3, -163], fov: 55 },
  pitch: { pos: [170, 35, -300], look: [250, 0, -440], fov: 55 },
};
const VIEW = VIEWS[params.get('view') ?? ''] ?? null;
// /?at=x,z      start walking at scene position (x, z) instead of on Poly Road, e.g. ?at=125,-186 in the academic core.
const AT = (params.get('at') ?? '').split(',').map(Number);

// Renderer: tuned for an integrated GPU. No shadows. It draws at the screen's real resolution (on a laptop set to
// 125% that is 1.25 pixels per CSS pixel); drawing fewer pixels and letting the browser stretch them is what made
// everything soft. If that is too slow, the resolution steps down by itself (governResolution below).
// /?dpr=1   fix the pixel ratio (e.g. 1 for the old, cheaper look).  /?aa  turn on antialiasing (costs GPU time).
const FIXED_DPR = Number(params.get('dpr')) || 0;
const renderer = new THREE.WebGLRenderer({ antialias: params.has('aa'), powerPreference: 'high-performance' });
renderer.setPixelRatio(FIXED_DPR || Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);
logDeviceInfo(renderer);
const hudEl = document.getElementById('hud');
if (hudEl && (params.has('debug') || params.has('hud') || params.has('perf'))) {
  hudEl.style.display = 'block';
}

// Loading screen — shown immediately, dismissed once scene + avatar are ready.
const loading = !VIEW ? createLoadingScreen() : null;
loading?.setStatus('Building campus…');
loading?.setProgress(0.1);

const scene = new THREE.Scene();
// Sky/ground bounce plus a warm tropical sun with ACES filmic response.
// The sun is in the south-west so it lights the gate's road-facing side with warm golden Ghanaian sunlight.
scene.add(new THREE.HemisphereLight(0xbad7f5, 0x824b2b, 1.8));
const sun = new THREE.DirectionalLight(0xfffaed, 2.2);
sun.position.set(-30, 50, 40);
scene.add(sun);

const world = buildWorld(scene); // sky, haze, hills, Nogora road, the HTU gate, a bit of campus

const player = createPlayer();
player.position.set(world.spawn.x, 0, world.spawn.z);
if (AT.length === 2 && AT.every(Number.isFinite)) {
  const [x, z] = AT;
  const b = world.bounds;
  if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && !overlapsAny(x, z, PLAYER_RADIUS, world.colliders) && !world.walls.overlaps(x, z, PLAYER_RADIUS)) {
    player.position.set(x, 0, z);
  } else {
    console.warn(`[HoLife] ?at=${x},${z} is outside the world or inside something; starting at the usual spot`);
  }
}
scene.add(player);
// The Rocketbox character replaces the capsule once its model has loaded (the capsule stays if it can't).
// /?capsule keeps the old capsule placeholder instead, for FPS comparisons.
const profile = getProfile();
const body = new CharacterBody(player);
const audio = !VIEW && !params.has('noaudio') ? createSoundEngine() : null;
body.onFootstep = (speed) => {
  audio?.footstep('concrete', speed);
};

let localNameSprite: THREE.Sprite | null = !VIEW ? makeNameSprite(profile.name, true) : null;
if (localNameSprite) player.add(localNameSprite);

function updateLocalName(name: string): void {
  if (localNameSprite) {
    player.remove(localNameSprite);
    localNameSprite.material.dispose();
  }
  localNameSprite = makeNameSprite(name, true);
  player.add(localNameSprite);
}

function loadPlayerModel(idx: number): void {
  const opt = AVATAR_OPTIONS[idx] ?? AVATAR_OPTIONS[0];
  loading?.setStatus(`Loading avatar…`);
  loading?.setProgress(0.75);
  loadCharacter(opt.url, Math.min(4, renderer.capabilities.getMaxAnisotropy()), opt.stride)
    .then((asset) => {
      body.attach(asset);
      console.log(`[HoLife] local avatar loaded (${opt.name}): ${opt.url}`);
      loading?.setProgress(1);
      loading?.dismiss();
    })
    .catch((err) => {
      console.warn('[HoLife] character model failed to load; keeping placeholder', err);
      loading?.dismiss();
    });
}

if (!params.has('capsule')) {
  loadPlayerModel(profile.avatarIndex);
}
const controller = new PlayerController(player, body, world);

// Townspeople walking the roads and paths round the player and sitting outside (crowd.ts draws on crowdView.ts).
// /?nocrowd leaves them out, to measure what they cost; /?seed=N gives the same crowd every time.
const crowdSeed = Number(params.get('seed')) || (Date.now() % 1e9);
const crowdView = VIEW || params.has('nocrowd') ? null : new CrowdView(scene, Math.min(4, renderer.capabilities.getMaxAnisotropy()), crowdSeed);
const crowd = crowdView ? new Crowd(crowdWorld(world, allRoads()), { seed: crowdSeed, models: CROWD_MODELS.length, hips: (m) => crowdView.hips(m) }) : null;

let chatUI: ReturnType<typeof createChatUI> | null = null;

// Online multiplayer synchronization: broadcasts local movement and draws remote players
const network = VIEW || params.has('offline') ? null : new NetworkClient({
  scene,
  profile,
  anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()),
  onChat: (id, name, text) => {
    chatUI?.receive(name, text, id === network?.myId);
  },
});

chatUI = !VIEW && network ? createChatUI((text) => network.sendChat(text)) : null;

// Mobile virtual joystick & camera look drag
const touchControls = !VIEW ? initTouch(renderer.domElement) : null;

// Campus minimap & radar overlay ([M] or tap to toggle)
const minimap = !VIEW ? createMinimap() : null;

// Non-blocking in-game profile customizer (badge or 'N' key). Never blocks startup during development.
const profileUI = !VIEW ? setupProfileUI((newProfile) => {
  updateLocalName(newProfile.name);
  loadPlayerModel(newProfile.avatarIndex);
  if (network) network.setProfile(newProfile);
}) : null;

controller.people = () => {
  const crowdPeople = crowd ? crowd.agents : [];
  if (!network || network.remotePlayers.size === 0) return crowdPeople;
  const remotes: { x: number; z: number }[] = [];
  for (const rp of network.remotePlayers.values()) {
    remotes.push({ x: rp.group.position.x, z: rp.group.position.z });
  }
  return [...crowdPeople, ...remotes];
};

// Grass tufts round the player (or round what a fixed view looks at), laid out before the materials compile.
const grass = new GrassField(scene, world.grass);
grass.update(VIEW ? VIEW.look[0] : player.position.x, VIEW ? VIEW.look[2] : player.position.z);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 1500);
// world.indoors (enterable buildings) is being added in world.ts; until it lands every point counts as outdoors.
const indoorsAt = (world as unknown as { indoors?: IndoorsAt }).indoors;
const follow = new FollowCamera(camera, world.occluders, indoorsAt ? (x, z) => indoorsAt(x, z) : null);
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

// Mouse look and the on-screen prompts. Fixed views don't take input.
const promptEl = document.getElementById('prompt') as HTMLDivElement;
const hintEl = document.getElementById('hint') as HTMLDivElement;
const gaitEl = document.getElementById('gait') as HTMLDivElement;
if (!VIEW) {
  initMouse(renderer.domElement);
  onCapture((on) => (hintEl.style.display = on ? 'none' : ''));
  if (promptEl) {
    promptEl.style.pointerEvents = 'auto';
    promptEl.style.cursor = 'pointer';
    promptEl.addEventListener('click', () => controller.triggerInteract());
  }
} else {
  hintEl.style.display = 'none';
}
let shownPrompt: string | null = null;
let shownWalk = false;
function showPrompts(): void {
  const text = controller.prompt;
  if (text !== shownPrompt) {
    shownPrompt = text;
    promptEl.style.display = text ? '' : 'none';
    promptEl.innerHTML = text ? `<kbd>F</kbd> ${text}` : '';
  }
  const walking = walkToggled();
  if (walking !== shownWalk) {
    shownWalk = walking;
    gaitEl.style.display = walking ? '' : 'none';
  }
}

/**
 * Steps the pixel ratio down (never back up, so it can't flicker) when two 2 s spells in a row averaged under
 * 40 FPS. Skips the first 8 s, while shaders compile and the model loads, and any spell with a pause in it.
 * So a slow spot drops to a lower resolution about 12 s after loading.
 */
const res = { ratio: renderer.getPixelRatio(), time: 0, frames: 0, warmup: 8, slow: 0 };
function governResolution(realDt: number): void {
  if (FIXED_DPR || res.ratio <= 1) return;
  if (res.warmup > 0) {
    res.warmup -= realDt;
    return;
  }
  if (realDt > 0.25) {
    res.time = 0;
    res.frames = 0;
    res.slow = 0;
    return;
  }
  res.time += realDt;
  res.frames++;
  if (res.time < 2) return;
  const fps = res.frames / res.time;
  res.time = 0;
  res.frames = 0;
  res.slow = fps < 40 ? res.slow + 1 : 0;
  if (res.slow < 2) return;
  res.slow = 0;
  res.ratio = Math.max(1, res.ratio - 0.25);
  renderer.setPixelRatio(res.ratio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  console.log(`[HoLife] ${fps.toFixed(0)} FPS: drawing at ${res.ratio}x instead (add ?dpr=${window.devicePixelRatio} to keep full resolution)`);
}

const auto = { waypoint: 0, laps: 0 };
const check = { frames: 0, blocked: 0, violations: 0, timer: 0 };
if (AUTOWALK) console.log(`[HoLife] autowalk on: ${world.route.length} waypoints, Poly Road -> gate -> campus -> back`);

let last = performance.now();
let gameTime = 0;
let paused = false; // ?debug only
let cameraLocked = false; // ?debug only: ignore the mouse, so a scripted camera stays put
renderer.setAnimationLoop((now: number) => {
  // realDt is the true time since the last frame, for the FPS counter. The game step is capped so a
  // pause never teleports the player. The first frame's timestamp can be a little early, hence max(0).
  const realDt = Math.max(0, (now - last) / 1000);
  last = now;
  if (paused) return;
  tick(Math.min(realDt, 0.1));
  const netInfo = network
    ? {
        connected: network.connected,
        pingMs: network.pingMs,
        playerCount: network.remotePlayers.size + 1,
      }
    : undefined;
  updateHud(realDt, renderer, netInfo);
  governResolution(realDt);
  if (network && profileUI) {
    if (network.connected) {
      const count = network.remotePlayers.size + 1;
      profileUI.setOnlineStatus(`🟢 ${count} online`, '#4ade80');
    } else {
      profileUI.setOnlineStatus('⚪ connecting...', '#facc15');
    }
  }
});

// /?debug  window.holife.step(seconds) runs the game that long at 60 steps a second and draws the result, whatever
//          the browser's frame rate (Chrome drops a covered window to 1 FPS). Hold keys with KeyboardEvents first.
//          holife.pause(true) stops the normal loop, so the last stepped frame stays on screen.
if (params.has('debug')) {
  (window as unknown as Record<string, unknown>).holife = {
    player,
    body,
    controller,
    follow,
    scene,
    camera,
    renderer,
    crowd,
    crowdView,
    network,
    step(seconds: number) {
      for (let t = 0; t < seconds - 1e-9; t += 1 / 60) tick(1 / 60);
    },
    pause(on = true) {
      paused = on;
    },
    lockCamera(on = true) {
      cameraLocked = on;
    },
  };
}

/** One step of the game, then draw it. */
function tick(dt: number): void {
  gameTime += dt;
  windTime.value = gameTime;
  if (!VIEW) {
    const look = takeLook();
    const tLook = touchControls ? touchControls.takeLook() : { dx: 0, dy: 0 };
    const zoom = takeZoom();
    if (!cameraLocked) follow.steer(look.dx + tLook.dx, look.dy + tLook.dy, zoom); // before moving, so the keys go where you're now looking

    let touchIntent: MoveIntent | null = null;
    if (chatUI && chatUI.isOpen) {
      // Suppress movement while typing in chat
      touchIntent = { x: 0, z: 0, gait: 'jog' };
    } else if (touchControls && touchControls.active) {
      const s = Math.sin(follow.yaw);
      const c = Math.cos(follow.yaw);
      const ix = touchControls.move.x;
      const iz = touchControls.move.z;
      const dist = Math.hypot(ix, iz);
      if (dist > 0.08) {
        const normX = ix / dist;
        const normZ = iz / dist;
        const gait = touchControls.move.sprint ? 'sprint' : dist < 0.45 ? 'walk' : 'jog';
        touchIntent = { x: s * normZ + c * normX, z: c * normZ - s * normX, gait };
      }
    }

    const steering = AUTOWALK ? autopilot(dt) : null;
    crowd?.update(dt, player.position);
    const blocked = controller.update(dt, follow.yaw, steering, touchIntent);
    body.update(dt);
    if (AUTOWALK && !controller.isSeated) selfCheck(blocked, dt);
    if (!cameraLocked) follow.update(player.position, dt);
    if (crowd && crowdView) crowdView.update(dt, crowd.agents, camera);
    if (network) {
      const speed = controller.loco.speed;
      const gait: GaitType = speed < 0.1 ? 'idle' : speed <= 1.8 ? 'walk' : speed <= 4.2 ? 'jog' : 'sprint';
      network.sendState(
        player.position.x,
        player.position.y,
        player.position.z,
        player.rotation.y,
        speed,
        gait,
        controller.isSeated,
      );
      network.update(dt);
    }
    grass.update(player.position.x, player.position.z);
    minimap?.update(player.position.x, player.position.z, player.rotation.y, network?.remotePlayers);
    showPrompts();
  }
  endFrame();
  renderer.render(scene, camera);
}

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
  if (outside || overlapsAny(p.x, p.z, PLAYER_RADIUS, world.colliders) || world.walls.overlaps(p.x, p.z, PLAYER_RADIUS)) {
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
