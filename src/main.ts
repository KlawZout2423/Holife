import * as THREE from 'three';
import { buildWorld } from './world.ts';
import { addDaylight } from './scene/sky.ts';
import { DayClock, dayNightToggle, formatTime, parseTime } from './scene/dayclock.ts';
import { createPlayer, PlayerController, PLAYER_RADIUS, type WalkDirection } from './player.ts';
import type { MoveIntent } from './locomotion.ts';
import { overlapsAny } from './collision.ts';
import { steer } from './autopilot.ts';
import { FollowCamera, type IndoorsAt } from './camera.ts';
import { CharacterBody, loadCharacter, CHARACTER_URL, loadGestures, GESTURE_ORDER } from './character.ts';
import { endFrame, initMouse, isDown, onCapture, takeLook, takeZoom, walkToggled, wasPressed } from './input.ts';
import { toast } from './ui/toast.ts';
import { cedis } from './wallet.ts';
import { DAMAGE, RE, repairCost, type DriveControls, type DriveWorld, type Motion, type Person } from './driving.ts';
import { driverEye as kekeDriverEye } from './scene/keke.ts';
import { driverEye as vehicleDriverEye, type DoorPoint, type VehicleFleet } from './scene/vehicleFleets.ts';
import { CAR_SPECS } from './scene/vehicleSpecs.ts';
import { boardingOf, type Carrier } from './seating.ts';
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
import { SELF } from './ui/social.ts';
import { performEmote } from './bodyEmotes.ts';
import { campusMapData } from './ui/mapData.ts';
import { createSoundEngine, type HornKind } from './audio.ts';
import { Horns } from './horns.ts';
import { Dust, type DustSource } from './dust.ts';
import { createDustView } from './scene/dustView.ts';
import { followRides, myRide } from './network/rides.ts';
import { createFares } from './faresGame.ts';
import { createCast } from './castGame.ts';
import { createLife } from './lifeGame.ts';
import { createBusLine } from './busLineGame.ts';
import { createRobbery } from './robberyGame.ts';
import { createTrade } from './tradeGame.ts';
import { createRoutineGame, type RoutinePlan } from './routineGame.ts';
import { StaffCars } from './scene/staffCars.ts';
import { createOnboarding, type Onboarding } from './onboardingGame.ts';
import { getSettings, qualityProfile } from './settings.ts';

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
const TOUCH = !VIEW && typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
// /?at=x,z      start walking at scene position (x, z) instead of on Poly Road, e.g. ?at=125,-186 in the academic core.
const AT = (params.get('at') ?? '').split(',').map(Number);

// The graphics quality (settings.ts: a laptop starts on high, a phone on medium, a weak phone on low) decides the
// resolution, the grass and how many lamps are real lights after dark. Read once, at start-up: the number of real
// lights is in every material's shader, so changing it later would recompile the whole town.
const QUALITY = qualityProfile(getSettings().quality, window.devicePixelRatio);
// Renderer: tuned for an integrated GPU. No shadows. On high it draws at the screen's real resolution (on a laptop
// set to 125% that is 1.25 pixels per CSS pixel); drawing fewer pixels and letting the browser stretch them is what
// made everything soft. Medium draws at most 1.25x (a phone's screen is 2-3x), low 0.8x. If that is too slow, the
// resolution steps down by itself (governResolution below).
// /?dpr=1   fix the pixel ratio (e.g. 1 for the old, cheaper look).  /?aa  turn on antialiasing (costs GPU time).
const FIXED_DPR = Number(params.get('dpr')) || 0;
const renderer = new THREE.WebGLRenderer({ antialias: params.has('aa'), powerPreference: 'high-performance' });
renderer.setPixelRatio(FIXED_DPR || QUALITY.pixelRatio);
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
  if (!VIEW) hudEl.classList.add('ho-hud-game');
}

// Loading screen — shown immediately, cleared on the first rendered frame (or by the watchdog below).
// The avatar keeps loading in the background: the capsule is playable until it swaps in.
const loading = !VIEW ? createLoadingScreen() : null;
const loadStart = performance.now();
let firstFrame = false;
let loadingDone = false;
function dismissLoading(): void {
  if (!loading || loadingDone) return;
  loadingDone = true;
  loading.dismiss();
}
function readyToDismiss(): void {
  if (!firstFrame || performance.now() - loadStart < 400) return;
  dismissLoading();
}
if (loading) setTimeout(dismissLoading, 8000); // a hung model request must never trap the player here
loading?.setStatus('Building campus…');
loading?.setProgress(0.1);

const scene = new THREE.Scene();
// The real sky photo and the real sun over Ho at one moment (scene/sky.ts); world.ts adds the haze and the land.
const daylight = addDaylight(scene);

// the land round Ho, Nogora road, the HTU gate, the campus, the town
const world = buildWorld(scene, daylight, { realLights: QUALITY.realLights });
loading?.setStatus('Lighting Ho…');
loading?.setProgress(0.45);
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
// The baked Mixamo clips (bodyEmotes.ts): the body emotes, keys 7-0 (dance, taunt, shadowbox, play dead), seen by the
// others too. Debug-only: /?gestures=1 also cycles every clip on Z. Fixed views stay screenshot-only.
const GESTURES = params.get('gestures') === '1' && !VIEW;
let gestureIndex = -1;
if (!VIEW) {
  loadGestures()
    .then((clips) => {
      body.setGestures(clips);
      if (GESTURES) console.log(`[HoLife] loaded ${clips.size} Mixamo gestures`);
    })
    .catch((err) => console.warn('[HoLife] gesture bundle failed to load; keeping the usual animations', err));
}
const audio = !VIEW && !params.has('noaudio') ? createSoundEngine() : null;
const horns = new Horns(audio);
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
      onboarding?.dress(asset); // their chosen skin tone and clothes (onboardingGame.ts)
      console.log(`[HoLife] local avatar loaded (${opt.name}): ${opt.url}`);
      loading?.setProgress(1);
      readyToDismiss();
    })
    .catch((err) => {
      console.warn('[HoLife] character model failed to load; keeping placeholder', err);
      dismissLoading();
    });
}

if (!params.has('capsule')) {
  loadPlayerModel(profile.avatarIndex);
} else {
  loading?.setProgress(1); // nothing to wait for; the first frame clears it
}
const controller = new PlayerController(player, body, world);

// Townspeople walking the roads and paths round the player and sitting outside (crowd.ts draws on crowdView.ts).
// /?nocrowd leaves them out, to measure what they cost; /?seed=N gives the same crowd every time.
const crowdSeed = Number(params.get('seed')) || (Date.now() % 1e9);
const crowdView = VIEW || params.has('nocrowd') ? null : new CrowdView(scene, Math.min(4, renderer.capabilities.getMaxAnisotropy()), crowdSeed);
if (crowdView) crowdView.ground = world.ground; // townspeople stand on the tarmac, paving or lawn drawn under them
const walkWorld = crowdView ? crowdWorld(world, allRoads()) : null;
const crowd = walkWorld ? new Crowd(walkWorld, { seed: crowdSeed, models: CROWD_MODELS.length, hips: (m) => crowdView!.hips(m) }) : null;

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
const social = !VIEW ? new SocialHub(network, TOUCH, {
  onInteract: () => controller.triggerInteract(),
  onPhone: () => life?.togglePhone(),
  // Acted out on the body (bodyEmotes.ts: only the bubble sitting or riding); townspeople near whoever did it may
  // answer it (crowd.ts react: dance with them, taunt back, step back from somebody playing dead).
  onAct: (who, e) => {
    if (who === SELF) {
      if (performEmote(body, e)) crowd?.react(player.position.x, player.position.z, e);
      return;
    }
    const rp = network?.remotePlayers.get(who);
    if (rp?.perform(e)) crowd?.react(rp.group.position.x, rp.group.position.z, e);
  },
}) : null;

// Campus minimap & radar overlay ([M] or tap to toggle)
const minimap = !VIEW ? createMinimap(campusMapData()) : null;

// Keke fares (holife-78: faresGame.ts): townspeople waiting by the road to be picked up in the keke you drive.
const fares = !VIEW ? createFares({ scene, world, crowd, minimap, seed: crowdSeed }) : null;

// Student life (lifeGame.ts): the phone (P) buzzes with lectures, friends wanting to meet and ride requests; accept
// (Y) and it becomes a mission. Onboarding can hold the offers back with `ready` and hand off with firstMission().
// The people with lives of their own (castGame.ts, cast.ts): Kofi, Abena, Selorm, Bright, Esi, Nii and Mawuli go
// about their days and stories whether you're there or not; walk up and press T to talk. Run with the phone.
const cast = !VIEW
  ? createCast({ scene, world, crowd, fares, seed: crowdSeed, blocked: () => !!(chatUI?.isOpen || onboarding?.blocking || !(onboarding?.done ?? true)) })
  : null;
// The Kwasahey boy at night, and the guards at the gate (robbery.ts, robberyGame.ts).
const robbery = !VIEW && crowd && fares ? createRobbery({ crowd, wallet: fares.wallet, ready: () => onboarding?.done ?? true, seed: crowdSeed }) : null;
// Buying from the vendors' stalls (trade.ts, tradeGame.ts).
const trade = !VIEW && fares ? createTrade({ stalls: world.stalls, wallet: fares.wallet, seed: crowdSeed }) : null;
// The HTU bus line (busLineGame.ts): three buses at the bus park by Defiat Hostel run students to the gate, Mirage and
// UHAS and back; the phone offers you runs, or sit in a parked bus's driver's seat. Paid by the run, if you drive safely.
const busLine = !VIEW ? createBusLine({ scene, world, crowd, fares, minimap }) : null;
const life = !VIEW ? createLife({ scene, world, crowd, minimap, fares, cast, bus: busLine, seed: crowdSeed, ready: () => onboarding?.done ?? true }) : null;

// Non-blocking in-game profile customizer (badge or 'N' key). Never blocks startup during development.
const profileUI = !VIEW ? setupProfileUI((newProfile, changedAvatar) => {
  if (changedAvatar && !params.has('capsule')) loadPlayerModel(newProfile.avatarIndex);
  if (network) network.setProfile(newProfile);
}) : null;
loading?.setStatus('Waking up Ho…');
loading?.setProgress(0.6);

controller.people = () => {
  const crowdPeople = crowd ? crowd.agents : [];
  if (!network || network.remotePlayers.size === 0) return crowdPeople;
  const remotes: { x: number; z: number }[] = [];
  for (const rp of network.remotePlayers.values()) {
    remotes.push({ x: rp.group.position.x, z: rp.group.position.z });
  }
  return [...crowdPeople, ...remotes];
};

// Grass tufts round the player (or round what a fixed view looks at), laid out before the materials compile. None on
// low quality.
const grass = QUALITY.grass ? new GrassField(scene, world.grass) : null;
grass?.update(VIEW ? VIEW.look[0] : player.position.x, VIEW ? VIEW.look[2] : player.position.z);

// Far enough for Mount Adaklu and the land 24 km out (terrain.ts). Depth precision hangs on the near plane, not this.
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 32000);
// world.indoors (enterable buildings) is being added in world.ts; until it lands every point counts as outdoors.
const indoorsAt = (world as unknown as { indoors?: IndoorsAt }).indoors;
const follow = new FollowCamera(camera, world.occluders, indoorsAt ? (x, z) => indoorsAt(x, z) : null);
follow.snapTo(player.position);
// A new player's first minutes (onboardingGame.ts): the title over the campus, the character creator, the welcome and
// the controls tutorial, then the first lecture on the phone; Continue puts you back where you were. ?debug and
// ?autowalk go straight in (?debug&intro shows it all the same).
const onboarding: Onboarding | null = !VIEW
  ? createOnboarding({
      player,
      controller,
      follow,
      world,
      profile,
      touch: matchMedia('(pointer: coarse)').matches,
      skip: AUTOWALK || (params.has('debug') && !params.has('intro')),
      keepPlace: AT.length === 2 && AT.every(Number.isFinite),
      onProfile: (p, changedAvatar) => {
        profileUI?.set(p);
        if (changedAvatar && !params.has('capsule')) loadPlayerModel(p.avatarIndex);
        network?.setProfile(p);
      },
      life: () => life,
    })
  : null;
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
  if (!TOUCH && promptEl) {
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

// --- driving the vehicles (driving.ts, keke.ts, vehicleFleets.ts) -------------------------------------------------
const kekes = world.kekes;
const vehicles = world.vehicles;
/** What both fleets share, so controls, camera, engine sound and repairs work whichever vehicle you are in. */
interface DriveFleet {
  readonly spots: readonly Carrier[];
  readonly motions: readonly Motion[];
  readonly driven: number;
  darkness: number;
  indexOf(c: Carrier | null | undefined): number;
  drive(i: number): void;
  update(dt: number, controls: DriveControls | null, world: DriveWorld, people: readonly Person[]): void;
  updateAll(dt: number, plan: { controls: readonly (DriveControls | null)[]; engine: readonly boolean[] }, world: DriveWorld, people: readonly Person[]): void;
}
// The two staff saloons and the owner of the anonymous roles (design §3). No crowd, no routine: fixed views and
// /?nocrowd stay exactly as they were. The cars share the crowd's road graph, so people give way to them as to kekes.
const staffCars = walkWorld && crowd ? new StaffCars(walkWorld.graph) : null;
if (staffCars) scene.add(staffCars.group);
const routine = crowd && staffCars ? createRoutineGame({ crowd, world, fares, kekes, vehicles, staffCars, seed: crowdSeed }) : null;
/** This frame's AI vehicle controls, staff traffic and NPC fares; recomputed before the crowd steps. */
let routinePlan: RoutinePlan | null = null;
// The driven vehicle stops for anybody on foot: the townspeople, other players, and you when you're out of it.
controller.carrierSpeed = (c) => {
  for (const fleet of [kekes, vehicles]) {
    const i = fleet?.indexOf(c) ?? -1;
    if (i >= 0) return fleet!.motions[i].speed;
  }
  return 0;
};
/** The pedal, the handlebar and the parking brake, from W / S, A / D and Space, or the stick on a phone. */
function driveControls(): DriveControls {
  if (controller.stopping) return { pedal: -1, steer: 0, handbrake: true }; // F on the move: stop, then get out
  if (busLine?.holding) return { pedal: 0, steer: 0, handbrake: true }; // the bus is on the road through town (a card)
  if (chatUI?.isOpen || onboarding?.blocking) return { pedal: 0, steer: 0, handbrake: false };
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
  return { pedal, steer, handbrake: isDown('Space') || touchBrake };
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
/** On a phone while driving: a button for the driver's view and one held for the handbrake (Space on a keyboard). */
let touchBrake = false;
let firstPerson = false;
function roundButton(text: string, bottom: number): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = text;
  b.style.cssText = `position:fixed;right:16px;bottom:${bottom}px;width:56px;height:56px;border-radius:50%;border:0;background:rgba(0,0,0,.45);color:#fff;font-size:22px;z-index:20;display:none;touch-action:none`;
  document.body.appendChild(b);
  return b;
}
const camBtn = TOUCH ? roundButton('🎥', 330) : null;
const brakeBtn = TOUCH ? roundButton('P', 260) : null;
const hornBtn = TOUCH ? roundButton('📯', 400) : null;
let touchHorn = false;
hornBtn?.addEventListener('pointerdown', () => (touchHorn = true));
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) hornBtn?.addEventListener(ev, () => (touchHorn = false));
camBtn?.addEventListener('click', () => (firstPerson = !firstPerson));
brakeBtn?.addEventListener('pointerdown', () => (touchBrake = true));
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) brakeBtn?.addEventListener(ev, () => (touchBrake = false));
/** The day / night button on the right (L on a keyboard): on to this evening's 9 pm, or the next morning's 8 am. */
const dayNightBtn = VIEW ? null : roundButton('🌙', 200);
function toggleDayNight(): void {
  clock.hours = dayNightToggle(clock.hours);
  clock.apply();
}
if (dayNightBtn) {
  dayNightBtn.style.display = '';
  dayNightBtn.title = 'Day / night (L)';
  dayNightBtn.addEventListener('click', toggleDayNight);
}
/** Which car in this fleet the player is driving, or -1. */
function drivingIn(fleet: DriveFleet | null): number {
  return fleet?.indexOf(controller.driving) ?? -1;
}

/**
 * The first-person view's body: the head bone (and the hair and hat skinned to it) shrinks to nothing so the eyes
 * can sit where it was; everything else stays drawn. Looked up every frame, as an outfit change swaps the model.
 */
function foldHead(fold: boolean): void {
  let head: THREE.Object3D | null = null;
  player.traverse((o) => {
    if (!head && (o as THREE.Bone).isBone && /head$/i.test(o.name)) head = o;
  });
  if (head) (head as THREE.Object3D).scale.setScalar(fold ? 0.001 : 1);
}

/** The name on the damage and speed readouts, whichever fleet it came from. */
function fleetName(fleet: DriveFleet, i: number): string {
  return fleet === kekes ? 'keke' : CAR_SPECS[(fleet as VehicleFleet).spots[i].key].name;
}

/**
 * C (or the camera button) while driving: the view from the driver's own eyes, looking where the mouse turns it,
 * out of the front when it starts; C again, back behind the vehicle. Your own head is folded away meanwhile (the
 * eyes are where it was), but the body stays, so you see your hands on the wheel or the handlebars.
 */
let wasFirstPerson = false;
function firstPersonView(): void {
  const ki = drivingIn(kekes);
  const vi = drivingIn(vehicles);
  const i = Math.max(ki, vi);
  if (i >= 0 && wasPressed('KeyC')) firstPerson = !firstPerson;
  const show = i >= 0 ? '' : 'none';
  if (camBtn && camBtn.style.display !== show) camBtn.style.display = brakeBtn!.style.display = hornBtn!.style.display = show;
  const on = firstPerson && i >= 0;
  const carrier = ki >= 0 ? kekes!.spots[ki] : vi >= 0 ? vehicles!.spots[vi] : null;
  if (on && !wasFirstPerson && carrier) follow.yaw = carrier.yaw + Math.PI; // look out of the front
  wasFirstPerson = on;
  foldHead(on);
  if (!on) return;
  const eye = ki >= 0 ? kekeDriverEye(kekes!.spots[ki]) : vehicleDriverEye(vehicles!.spots[vi]);
  const look = follow.yaw + Math.PI; // the follow camera's yaw points back from what it looks at
  camera.position.set(eye.x, eye.y, eye.z);
  camera.lookAt(eye.x + Math.sin(look), eye.y - Math.sin(follow.pitch) * 0.6, eye.z + Math.cos(look));
}

/**
 * Moves one fleet: the car the player sits in goes as the controls say; with a crowd the others run the routine's
 * plans, otherwise they settle where they're parked. Damage, mending and the engine sound work the same in all cars.
 */
function driveFleet(fleet: DriveFleet, dt: number): void {
  const i = drivingIn(fleet);
  if (i < 0 && fleet.driven >= 0) fleet.drive(-1);
  fleet.drive(i);
  const mine = i >= 0 ? driveControls() : null;
  const plan = fleet === vehicles ? routinePlan?.vehicles : routinePlan;
  if (plan) {
    // The player's car stays authoritative; the plan only supplies the other drivers' controls and engines.
    const controls = fleet.spots.map((_, k) => (k === i ? mine : plan.controls[k] ?? null));
    const engine = fleet.spots.map((_, k) => (k === i ? mine !== null : plan.engine[k] ?? false));
    fleet.updateAll(dt, { controls, engine }, world, onFoot());
  } else {
    fleet.update(dt, mine, world, onFoot());
  }
  const m = i >= 0 ? fleet.motions[i] : null;
  if (m && m.hit > 1) audio?.thud(Math.min(1, m.hit / 7));
  // Downloaded cars only: keke damage and wallet behaviour stay exactly as they were before this integration.
  if (m && fleet === vehicles) {
    if (m.hit > DAMAGE.from) toast(`💥 Crash! The ${fleetName(fleet, i)} is at ${Math.round(m.condition * 100)}%. Stop and press R to mend it.`);
    // R at a stop in the driver's seat: a roadside fitter mends it, if you can pay (driving.ts repairCost).
    if (fares && Math.abs(m.speed) < 0.3 && wasPressed('KeyR')) {
      const name = fleetName(fleet, i);
      const cost = repairCost(m.condition);
      if (!cost) toast(`The ${name} is in good shape.`);
      else if (fares.wallet.spend(cost)) {
        m.condition = 1;
        toast(`🔧 Mended for ${cedis(cost)}.`, 'money');
      } else toast(`Mending it costs ${cedis(cost)}. Earn some cedis first.`);
    }
  }
}

/** What horn a car of the fleet has: the coach's air horn, or a car's. */
const carHorn = (i: number): HornKind => (vehicles?.spots[i].key === 'bus' ? 'bus' : 'car');

/** H held (or the horn button), not while typing a chat line. */
const honking = (): boolean => !chatUI?.isOpen && (isDown('KeyH') || touchHorn);

/** H (or the horn button) in the driver's seat sounds the horn; AI drivers toot at people standing in the road. */
// Dust off the laterite and smoke off sliding tyres, behind every keke and car moving near the camera (dust.ts).
const dust = new Dust();
const dustView = createDustView(scene);
const dustSources: DustSource[] = [];
function raiseDust(dt: number): void {
  dustSources.length = 0;
  const near = (x: number, z: number) => Math.hypot(x - camera.position.x, z - camera.position.z) < 160;
  const add = (c: DustSource['c'], m: Motion, spec: DustSource['spec']) => {
    if ((Math.abs(m.speed) > 0.3 || m.load > 0.5) && near(c.x, c.z)) dustSources.push({ c, m, spec });
  };
  kekes?.spots.forEach((c, i) => add(c, kekes.motions[i], RE));
  vehicles?.spots.forEach((c, i) => add(c, vehicles.motions[i], CAR_SPECS[c.key]));
  dust.emit(dustSources, world.surface, dt);
  dust.step(dt);
  dustView.update(dust, camera, renderer.domElement.height, clock.darkness);
}

function soundHorns(dt: number): void {
  const ki = drivingIn(kekes);
  const vi = drivingIn(vehicles);
  const kind: HornKind | null = ki >= 0 ? 'keke' : vi >= 0 ? carHorn(vi) : null;
  horns.mine(kind, honking());
  const ear = { x: camera.position.x, z: camera.position.z };
  if (network) {
    horns.theirs(
      [...network.remotePlayers].flatMap(([id, rp]) =>
        rp.ride
          ? [{ id, kind: rp.ride.fleet === 'keke' ? 'keke' : carHorn(rp.ride.index), pressed: rp.ride.horn, distance: Math.hypot(rp.ride.x - ear.x, rp.ride.z - ear.z) }]
          : [],
      ),
    );
  }
  if (kekes) horns.ai('keke', kekes, () => 'keke', ear, dt);
  if (vehicles) horns.ai('car', vehicles, carHorn, ear, dt);
}

/** The engine of whichever vehicle the player is in, or of the last one still running, running down. */
function heardEngine(): void {
  const running = [kekes, vehicles].flatMap((fleet) => {
    if (!fleet) return [] as Motion[];
    const i = drivingIn(fleet);
    return i >= 0 ? [fleet.motions[i]] : fleet.motions.filter((m) => m.rpm > 0);
  });
  const heard = running.sort((a, b) => b.rpm - a.rpm)[0];
  audio?.engine(heard?.rpm ?? 0, heard?.load ?? 0);
}

/** While driving, the camera pulls back a little and swings round behind the vehicle unless the mouse just turned it. */
function chaseCamera(dt: number, looked: boolean): void {
  const fleet = kekes && drivingIn(kekes) >= 0 ? kekes : vehicles && drivingIn(vehicles) >= 0 ? vehicles : null;
  const i = fleet ? drivingIn(fleet) : -1;
  const m = i >= 0 ? fleet!.motions[i] : null;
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
  // behind it: the camera's yaw points from the target back to the camera, so the vehicle's yaw + PI
  const behind = fleet!.spots[i].yaw + Math.PI;
  const d = Math.atan2(Math.sin(behind - follow.yaw), Math.cos(behind - follow.yaw));
  follow.yaw += d * Math.min(1, (0.6 + Math.abs(m.speed) * 0.12) * dt);
}
let shownDrive = '';
/** The speedometer and the gear while driving, and the keys. */
function showDriving(): void {
  if (!driveEl) return;
  const ki = drivingIn(kekes);
  const vi = drivingIn(vehicles);
  let html = '';
  if (ki >= 0 || vi >= 0) {
    const fleet = ki >= 0 ? kekes! : vehicles!;
    const i = ki >= 0 ? ki : vi;
    const m = fleet.motions[i];
    const kmh = Math.round(Math.abs(m.speed) * 3.6);
    const gear = m.gear < 0 ? 'R' : String(m.gear);
    const coarse = matchMedia('(pointer: coarse)').matches;
    const keys = coarse
      ? 'Stick: go / brake / steer'
      : '<kbd>W</kbd>go <kbd>S</kbd>brake / reverse <kbd>A</kbd><kbd>D</kbd>steer <kbd>Space</kbd>handbrake <kbd>H</kbd>horn <kbd>C</kbd>view';
    const out = controller.stopping ? ' · stopping to get out' : Math.abs(m.speed) > 0.3 ? ' · stop to get out' : '';
    const body = m.condition < 1 ? ` · ${fleetName(fleet, i)} ${Math.round(m.condition * 100)}%${coarse ? '' : ' <kbd>R</kbd>mend'}` : '';
    html = `<b>${kmh}</b> km/h · gear ${gear}${out}${body}<br><span class="keys">${keys}</span>`;
  }
  if (html === shownDrive) return;
  shownDrive = html;
  driveEl.style.display = html ? '' : 'none';
  driveEl.innerHTML = html;
  if (helpEl) helpEl.style.visibility = html ? 'hidden' : '';
}

/**
 * Steps the pixel ratio down (never back up, so it can't flicker) when two slow spells in a row averaged under
 * 40 FPS. Desktop skips the first 8 s and samples 2 s spells; a phone skips 3 s and samples 1.5 s, so it settles
 * in about 6 s. Any spell with a pause in it is discarded. A laptop stops at 1x (any lower looked soft); a phone may
 * go on down to 0.75x of its CSS pixels, which on its dense screen is still finer than a laptop's.
 */
const GOVERN_SPAN = TOUCH ? 1.5 : 2; // seconds per FPS sample; phones settle sooner
const GOVERN_FLOOR = TOUCH ? 0.75 : 1;
const res = { ratio: renderer.getPixelRatio(), time: 0, frames: 0, warmup: TOUCH ? 3 : 8, slow: 0 };
function governResolution(realDt: number): void {
  if (FIXED_DPR || res.ratio <= GOVERN_FLOOR) return;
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
  if (res.time < GOVERN_SPAN) return;
  const fps = res.frames / res.time;
  res.time = 0;
  res.frames = 0;
  res.slow = fps < 40 ? res.slow + 1 : 0;
  if (res.slow < 2) return;
  res.slow = 0;
  const drop = TOUCH && fps < 25 ? 0.5 : 0.25; // very slow phones step straight down to 0.75
  res.ratio = Math.max(GOVERN_FLOOR, res.ratio - drop);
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
  tick(Math.min(realDt, 0.1)); // tick() renders the scene
  if (!firstFrame) {
    firstFrame = true;
    readyToDismiss();
  }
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
    vehicles,
    staffCars,
    routine,
    plan: () => routinePlan,
    world,
    clock,
    network,
    social,
    fares,
    life,
    cast,
    robbery,
    trade,
    busLine,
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
    if (wasPressed('KeyL')) toggleDayNight();
    const sky = clock.darkness > 0.5 ? '☀️' : '🌙'; // what the button switches to
    if (dayNightBtn && dayNightBtn.textContent !== sky) dayNightBtn.textContent = sky;
    if (world.kekes) world.kekes.darkness = clock.darkness;
    if (world.vehicles) world.vehicles.darkness = clock.darkness;
    const time = formatTime(clock.hours);
    if (clockEl && time !== shownTime) clockEl.textContent = shownTime = time;
    const look = takeLook();
    const tLook = touchControls ? touchControls.takeLook() : { dx: 0, dy: 0 };
    const zoom = takeZoom();
    if (!cameraLocked) follow.steer(look.dx + tLook.dx, look.dy + tLook.dy, zoom); // before moving, so the keys go where you're now looking

    let touchIntent: MoveIntent | null = null;
    if ((chatUI && chatUI.isOpen) || onboarding?.blocking) {
      // Suppress movement while typing in chat, or on the title and the character creator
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
    // Plan first, so the crowd knows which kekes and staff cars are moving this frame and who is on duty.
    routinePlan = routine?.plan(clock.hours, player.position, dt) ?? null;
    const kekeMovers = kekes ? kekes.spots.map((s, i) => ({ x: s.x, z: s.z, yaw: s.yaw, speed: kekes.motions[i].speed })) : [];
    const vehicleMovers = vehicles ? vehicles.spots.map((s, i) => ({ x: s.x, z: s.z, yaw: s.yaw, speed: vehicles.motions[i].speed })) : [];
    crowd?.update(dt, player.position, [...kekeMovers, ...vehicleMovers, ...(routinePlan?.traffic ?? [])], clock.hours);
    // the line's AI buses drive over the routine's plan (which leaves buses parked)
    if (routinePlan && busLine) routinePlan.vehicles = busLine.steer(routinePlan.vehicles, [...kekeMovers, ...vehicleMovers, ...routinePlan.traffic]);
    // the vehicles first, so whoever's in one rides with it this frame
    if (kekes) driveFleet(kekes, dt);
    if (vehicles) driveFleet(vehicles, dt);
    // the bus line's runs, stops and passengers, now the buses have moved (not the cars other players drive)
    const remoteCars = new Set<number>(network ? [...network.remotePlayers.values()].flatMap((rp) => (rp.ride?.fleet === 'car' ? [rp.ride.index] : [])) : []);
    busLine?.update(dt, clock.hours, player.position, remoteCars);
    // the doors of whoever is getting into or out of a car swing open (the player, and townspeople being seated)
    if (vehicles) {
      const getting: DoorPoint[] = [];
      const me = controller.atDoor;
      const seat = controller.currentSeat;
      const mine = seat ? boardingOf(seat)?.carrier : undefined;
      if (me && mine && vehicles.indexOf(mine) >= 0) getting.push({ ...me, carrier: mine });
      if (crowd) for (const a of crowd.agents) {
        const carrier = a.seat && boardingOf(a.seat)?.carrier;
        if (a.scripted && carrier && vehicles.indexOf(carrier) >= 0) getting.push({ x: a.x, z: a.z, carrier });
      }
      if (busLine) getting.push(...busLine.doorPoints());
      vehicles.doors(getting, dt);
    }
    // the vehicles other players are driving go where they are on their screens (network/rides.ts)
    if (network) {
      const rides = [...network.remotePlayers.values()].flatMap((rp) => (rp.ride ? [rp.ride] : []));
      followRides(rides, { keke: kekes, car: vehicles }, (f, i) => (f === 'keke' ? RE.tyre : CAR_SPECS[vehicles!.spots[i].key].tyre), dt);
    }
    heardEngine();
    soundHorns(dt);
    raiseDust(dt);
    chaseCamera(dt, look.dx !== 0 || look.dy !== 0 || tLook.dx !== 0 || tLook.dy !== 0);
    staffCars?.update(dt, clock.hours);
    fares?.update(dt, player.position);
    life?.update(dt, clock.hours, player.position, controller.isSeated);
    trade?.update(clock.hours, player.position, controller.isSeated);
    robbery?.update(dt, clock.hours, { x: player.position.x, z: player.position.z, yaw: player.rotation.y }, controller.isSeated);
    const blocked = controller.update(dt, follow.yaw, steering, touchIntent);
    // Talking with one of the cast (T), a body that can talk does, with its hands; it stops when the talk does.
    if (cast?.talking && !body.moveName && !controller.isSeated && !controller.inAir) body.playMove('Talk', { loop: true, fade: 0.3 });
    else if (!cast?.talking && body.moveName === 'Talk') body.stopMove(0.3);
    if (GESTURES && wasPressed('KeyZ')) {
      gestureIndex = (gestureIndex + 1) % GESTURE_ORDER.length;
      const name = GESTURE_ORDER[gestureIndex];
      if (body.playGesture(name)) toast(`Gesture: ${name}`);
    }
    body.update(dt);
    if (AUTOWALK && !controller.isSeated) selfCheck(blocked, dt);
    onboarding?.update(dt);
    if (!cameraLocked) follow.update(player.position, dt);
    firstPersonView();
    // After dark: the town's lamps (nightLights.ts), the moon in its place in the sky, and the eye opening up to the
    // dark (half as much light again lets through at night).
    world.lights.update(dt, clock.darkness, player.position);
    clock.follow(camera);
    renderer.toneMappingExposure = EXPOSURE * (1 + 0.5 * clock.darkness);
    // Put the anonymous people on their posts after the cars and fares have run, then draw them.
    routine?.update(dt, clock.hours, player.position);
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
        // the vehicle I'm driving, so everybody else sees it move with me (and hears its horn)
        drivingIn(kekes) >= 0 ? myRide('keke', kekes, drivingIn(kekes), honking()) : myRide('car', vehicles, drivingIn(vehicles), honking()),
      );
      network.update(dt);
    }
    social?.update(camera, { x: player.position.x, y: player.position.y, z: player.position.z, yaw: player.rotation.y });
    grass?.update(player.position.x, player.position.z);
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
