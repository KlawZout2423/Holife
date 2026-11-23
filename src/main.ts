import * as THREE from 'three';
import { buildWorld } from './world.ts';
import { addDaylight } from './scene/sky.ts';
import { DayClock, formatTime, parseTime } from './scene/dayclock.ts';
import { createPlayer, PlayerController, PLAYER_RADIUS, type WalkDirection } from './player.ts';
import type { MoveIntent } from './locomotion.ts';
import { overlapsAny } from './collision.ts';
import { steer } from './autopilot.ts';
import { FollowCamera, type IndoorsAt } from './camera.ts';
import { CharacterBody, loadCharacter, CHARACTER_URL } from './character.ts';
import { endFrame, initMouse, isDown, onCapture, takeLook, takeZoom, walkToggled } from './input.ts';
import type { DriveControls, Person } from './driving.ts';
import { logDeviceInfo, updateHud } from './hud.ts';
import { GrassField } from './scene/grass.ts';
import { windTime } from './scene/nature.ts';
import { Crowd, crowdWorld } from './crowd.ts';
import { CrowdView, CROWD_MODELS } from './crowdView.ts';
import { allRoads } from './scene/grounds.ts';
import { NetworkClient } from './network/client.ts';
import type { GaitType } from './network/protocol.ts';
import { getProfile, setupProfileUI, AVATAR_OPTIONS } from './network/identity.ts';
import { createLoadingScreen } from './ui/loading.ts';
import { initTouch } from './ui/touch.ts';
import { createChatUI } from './ui/chat.ts';
import { createMinimap } from './ui/minimap.ts';
import { SocialHub } from './socialHub.ts';
import { campusMapData } from './ui/mapData.ts';
import { createSoundEngine } from './audio.ts';
import { createFares } from './faresGame.ts';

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
// /?view=hills, adaklu, street, park  the real land round Ho (scene/terrain.ts): Ho hills, Mount Adaklu, from the ground.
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
  // The real land round Ho (scene/terrain.ts): the Ho hills to the north-west, Mount Adaklu to the south-south-east.
  hills: { pos: [0, 40, 100], look: [1000, 40, 222], fov: 55 },
  adaklu: { pos: [0, 40, 100], look: [-800, 40, -500], fov: 55 },
  street: { pos: [1, 1.7, 142], look: [400, 14, 190], fov: 60 }, // on Poly Road at eye height, looking north-west
  sun: { pos: [0, 2, 60], look: [-67, 76.2, 57], fov: 60 }, // straight at the sun (sky.ts SUN): its disc should be dead centre
  park: { pos: [250, 1.7, -440], look: [1250, 40, -320], fov: 60 }, // in Ho Poly Park at eye height, looking north-west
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
const EXPOSURE = 1.05;
renderer.toneMappingExposure = EXPOSURE;
document.body.appendChild(renderer.domElement);
logDeviceInfo(renderer);
// The FPS/draw-call readout: with ?debug, ?hud or ?perf, and on the fixed views (benchmarks); hidden otherwise.
// When playing it sits below the minimap, which has the top-left corner.
const hudEl = document.getElementById('hud');
if (hudEl) {
  hudEl.style.display = VIEW || params.has('debug') || params.has('hud') || params.has('perf') ? 'block' : 'none';
  if (!VIEW) hudEl.style.top = '160px';
}

// Loading screen — shown immediately, dismissed once scene + avatar are ready.
const loading = !VIEW ? createLoadingScreen() : null;
loading?.setStatus('Building campus…');
loading?.setProgress(0.1);

const scene = new THREE.Scene();
// The real sky photo and the real sun over Ho at one moment (scene/sky.ts); world.ts adds the haze and the land.
const daylight = addDaylight(scene);

const world = buildWorld(scene, daylight); // the land round Ho, Nogora road, the HTU gate, the campus, the town
// The day goes on from the sky's morning (dayclock.ts): dusk, night, and morning again. /?time=18:00 starts it then,
// /?timerate=0 stops it. The fixed views stay at the morning they were set up for.
const clock = new DayClock(scene, daylight, parseTime(params.get('time')), params.has('timerate') ? Number(params.get('timerate')) || 0 : undefined);
const clockEl = document.getElementById('clock') as HTMLDivElement | null;
if (clockEl && VIEW) clockEl.style.display = 'none';
let shownTime = '';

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

// No name tag over your own head: over the shoulder it sits across the middle of the view (a third of a phone's
// width for a long name), and your name is on the badge at the top right. Other players keep theirs.

let avatarLoad = 0; // counts loads, so a slow one finishing after a newer pick doesn't win
function loadPlayerModel(idx: number): void {
  const opt = AVATAR_OPTIONS[idx] ?? AVATAR_OPTIONS[0];
  const id = ++avatarLoad;
  loading?.setStatus(`Loading avatar…`);
  loading?.setProgress(0.75);
  loadCharacter(opt.url, Math.min(4, renderer.capabilities.getMaxAnisotropy()), opt.stride)
    .then((asset) => {
      if (id !== avatarLoad) return;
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
} else {
  loading?.dismiss(); // nothing more to wait for
}
const controller = new PlayerController(player, body, world);

// Townspeople walking the roads and paths round the player and sitting outside (crowd.ts draws on crowdView.ts).
// /?nocrowd leaves them out, to measure what they cost; /?seed=N gives the same crowd every time.
const crowdSeed = Number(params.get('seed')) || (Date.now() % 1e9);
const crowdView = VIEW || params.has('nocrowd') ? null : new CrowdView(scene, Math.min(4, renderer.capabilities.getMaxAnisotropy()), crowdSeed);
if (crowdView) crowdView.ground = world.ground; // townspeople stand on the tarmac, paving or lawn drawn under them
const crowd = crowdView ? new Crowd(crowdWorld(world, allRoads()), { seed: crowdSeed, models: CROWD_MODELS.length, hips: (m) => crowdView.hips(m) }) : null;

let chatUI: ReturnType<typeof createChatUI> | null = null;

// Online multiplayer synchronization: broadcasts local movement and draws remote players. The server is the dev
// server's /ws (vite.config.ts) unless ?server=ws://host:port names a standalone one (npm run server); ?offline: none.
const network = VIEW || params.has('offline') ? null : new NetworkClient({
  scene,
  profile,
  url: params.get('server') || undefined,
  anisotropy: Math.min(4, renderer.capabilities.getMaxAnisotropy()),
  onChat: (id, name, text) => {
    chatUI?.receive(name, text, id === network?.myId);
    social?.chat(id, text);
  },
});

chatUI = !VIEW && network ? createChatUI((text) => network.sendChat(text), { blocked: () => profileUI?.isOpen() ?? false }) : null;

// Mobile virtual joystick & camera look drag
const touchControls = !VIEW ? initTouch(renderer.domElement) : null;

// Waves and emotes, chat lines as speech bubbles, proximity voice and the people panel (socialHub.ts).
const social = !VIEW ? new SocialHub(network, matchMedia('(pointer: coarse)').matches) : null;

// Campus minimap & radar overlay ([M] or tap to toggle)
const minimap = !VIEW ? createMinimap(campusMapData()) : null;

// Keke fares (holife-78: faresGame.ts): townspeople waiting by the road to be picked up in the keke you drive.
const fares = !VIEW ? createFares({ scene, world, crowd, minimap, seed: crowdSeed }) : null;

// Non-blocking in-game profile customizer (badge or 'N' key). Never blocks startup during development.
const profileUI = !VIEW ? setupProfileUI((newProfile, changedAvatar) => {
  if (changedAvatar && !params.has('capsule')) loadPlayerModel(newProfile.avatarIndex);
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

// Far enough for Mount Adaklu and the land 24 km out (terrain.ts). Depth precision hangs on the near plane, not this.
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 32000);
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
const driveEl = document.getElementById('drive') as HTMLDivElement | null;
const helpEl = document.getElementById('help') as HTMLDivElement | null;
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
  const walking = walkToggled() && !controller.isSeated;
  if (walking !== shownWalk) {
    shownWalk = walking;
    gaitEl.style.display = walking ? '' : 'none';
  }
  showDriving();
}

// --- driving a keke (driving.ts, keke.ts) ------------------------------------------------------------------------
const kekes = world.kekes;
// The driven keke stops for anybody on foot: the townspeople, other players, and you when you're out of it.
controller.carrierSpeed = (c) => {
  const i = kekes ? kekes.indexOf(c) : -1;
  return i >= 0 ? kekes!.motions[i].speed : 0;
};
/** The pedal, the handlebar and the parking brake, from W / S, A / D and Space, or the stick on a phone. */
function driveControls(): DriveControls {
  if (controller.stopping) return { pedal: -1, steer: 0, handbrake: true }; // F on the move: stop, then get out
  if (chatUI?.isOpen) return { pedal: 0, steer: 0, handbrake: false };
  let pedal = 0;
  let steer = 0;
  if (isDown('KeyW', 'ArrowUp')) pedal += 1;
  if (isDown('KeyS', 'ArrowDown')) pedal -= 1;
  if (isDown('KeyA', 'ArrowLeft')) steer += 1; // the keke's left is +; A turns left
  if (isDown('KeyD', 'ArrowRight')) steer -= 1;
  if (touchControls?.active && Math.hypot(touchControls.move.x, touchControls.move.z) > 0.08) {
    pedal = -touchControls.move.z; // the stick pushed up is forward
    steer = -touchControls.move.x;
  }
  return { pedal, steer, handbrake: isDown('Space') };
}
/** Everybody on foot near the road, for the driven keke to stop for. */
function onFoot(): Person[] {
  const out: Person[] = [];
  // (not townspeople sitting, nor those being moved into or out of a seat: a keke's own passengers among them)
  if (crowd) for (const a of crowd.agents) if (!a.seated && !a.scripted) out.push(a);
  if (network) for (const rp of network.remotePlayers.values()) out.push({ x: rp.group.position.x, z: rp.group.position.z });
  if (!controller.isSeated) out.push({ x: player.position.x, z: player.position.z });
  return out;
}
const chase = { idle: 0, distance: 0, was: false };
/**
 * Moves the kekes: the one the player sits in the driver's seat of goes as the controls say; the rest settle where
 * they're parked. While driving, the camera pulls back a little and swings round behind the keke as it goes, unless
 * the mouse has just turned it; the engine is heard.
 */
function driveKekes(dt: number, looked: boolean): void {
  if (!kekes) return;
  const i = kekes.indexOf(controller.driving);
  kekes.drive(i);
  kekes.update(dt, i >= 0 ? driveControls() : null, world, onFoot());
  const m = i >= 0 ? kekes.motions[i] : null;
  if (m && m.hit > 1) audio?.thud(Math.min(1, m.hit / 7));
  // the engine of the one being driven, or of the last one, running down
  const heard = i >= 0 ? kekes.motions[i] : kekes.motions.find((x) => x.rpm > 0);
  audio?.engine(heard?.rpm ?? 0, heard?.load ?? 0);
  if (i >= 0 && !chase.was) {
    chase.distance = follow.distance;
    follow.distance = Math.max(follow.distance, 5.2);
  } else if (i < 0 && chase.was) {
    follow.distance = chase.distance;
  }
  chase.was = i >= 0;
  if (!m || cameraLocked) return;
  chase.idle = looked ? 0 : chase.idle + dt;
  if (chase.idle < 1.2 || Math.abs(m.speed) < 0.8) return;
  // behind it: the camera's yaw points from the target back to the camera, so the keke's yaw + PI
  const behind = kekes.spots[i].yaw + Math.PI;
  const d = Math.atan2(Math.sin(behind - follow.yaw), Math.cos(behind - follow.yaw));
  follow.yaw += d * Math.min(1, (0.6 + Math.abs(m.speed) * 0.12) * dt);
}
let shownDrive = '';
/** The speedometer and the gear while driving, and the keys. */
function showDriving(): void {
  if (!driveEl) return;
  const i = kekes ? kekes.indexOf(controller.driving) : -1;
  let html = '';
  if (i >= 0) {
    const m = kekes!.motions[i];
    const kmh = Math.round(Math.abs(m.speed) * 3.6);
    const gear = m.gear < 0 ? 'R' : String(m.gear);
    const coarse = matchMedia('(pointer: coarse)').matches;
    const keys = coarse
      ? 'Stick: go / brake / steer'
      : '<kbd>W</kbd>go <kbd>S</kbd>brake / reverse <kbd>A</kbd><kbd>D</kbd>steer <kbd>Space</kbd>handbrake';
    const out = controller.stopping ? ' · stopping to get out' : Math.abs(m.speed) > 0.3 ? ' · stop to get out' : '';
    html = `<b>${kmh}</b> km/h · gear ${gear}${out}<br><span class="keys">${keys}</span>`;
  }
  if (html === shownDrive) return;
  shownDrive = html;
  driveEl.style.display = html ? '' : 'none';
  driveEl.innerHTML = html;
  if (helpEl) helpEl.style.visibility = html ? 'hidden' : '';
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
    } else if (network.offline) {
      profileUI.setOnlineStatus('⚪ offline', '#9ca3af');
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
    kekes,
    world,
    clock,
    network,
    social,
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
    clock.update(dt);
    if (world.kekes) world.kekes.darkness = clock.darkness;
    const time = formatTime(clock.hours);
    if (clockEl && time !== shownTime) clockEl.textContent = shownTime = time;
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
    // the kekes first, so whoever's in one rides with it this frame
    driveKekes(dt, look.dx !== 0 || look.dy !== 0 || tLook.dx !== 0 || tLook.dy !== 0);
    fares?.update(dt, player.position);
    const blocked = controller.update(dt, follow.yaw, steering, touchIntent);
    body.update(dt);
    if (AUTOWALK && !controller.isSeated) selfCheck(blocked, dt);
    if (!cameraLocked) follow.update(player.position, dt);
    // After dark: the town's lamps (nightLights.ts), the moon in its place in the sky, and the eye opening up to the
    // dark (half as much light again lets through at night).
    world.lights.update(dt, clock.darkness, player.position);
    clock.follow(camera);
    renderer.toneMappingExposure = EXPOSURE * (1 + 0.5 * clock.darkness);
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
    social?.update(camera, { x: player.position.x, y: player.position.y, z: player.position.z, yaw: player.rotation.y });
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
