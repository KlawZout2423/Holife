import * as THREE from 'three';
import { buildWorld } from './world.ts';
import { addDaylight } from './scene/sky.ts';
import { Exposure, setLook } from './scene/look.ts';
import { PeopleShadows, SunShadows } from './scene/sunShadows.ts';
import { loadHills, rise, setHills } from './scene/hills.ts';
import { fitToHills } from './scene/hillFit.ts';
import { raiseGround } from './scene/hillShader.ts';
import { DayClock, dayNightToggle, formatTime, parseTime } from './scene/dayclock.ts';
import { createPlayer, PlayerController, PLAYER_RADIUS, showPlayerPlaceholder, type WalkDirection } from './player.ts';
import type { MoveIntent } from './locomotion.ts';
import { overlapsAny } from './collision.ts';
import { steer } from './autopilot.ts';
import { FollowCamera, type IndoorsAt } from './camera.ts';
import { CharacterBody, loadCharacter, CHARACTER_URL, loadAllGestures, GESTURE_ORDER } from './character.ts';
import { endFrame, initMouse, isDown, onCapture, takeLook, takeZoom, walkToggled, wasPressed } from './input.ts';
import { setUiSound, toast } from './ui/toast.ts';
import { setUiActivityState } from './ui/uiState.ts';
import { cedis } from './wallet.ts';
import { DAMAGE, RE, repairCost, type DriveControls, type DriveWorld, type Motion, type Person } from './driving.ts';
import { driverEye as kekeDriverEye } from './scene/keke.ts';
import { driverEye as vehicleDriverEye, type DoorPoint, type VehicleFleet } from './scene/vehicleFleets.ts';
import { driverEye as bikeDriverEye } from './scene/bikeFleet.ts';
import { BIKE } from './scene/bikeSpec.ts';
import { CAR_SPECS } from './scene/vehicleSpecs.ts';
import { boardingOf, vehicleExitRoom, vehicleRoom, type Carrier } from './seating.ts';
import { logDeviceInfo, updateHud } from './hud.ts';
import { GrassField } from './scene/grass.ts';
import { GroundClutterField } from './scene/groundClutter.ts';
import { windTime } from './scene/nature.ts';
import { Crowd, crowdWorld } from './crowd.ts';
import { CrowdView, CROWD_MODELS } from './crowdView.ts';
import { Animals, animalWorld } from './animals.ts';
import { AnimalsView } from './animalsView.ts';
import { allRoads } from './scene/grounds.ts';
import { NetworkClient } from './network/client.ts';
import { remoteFeet } from './network/remotePlayer.ts';
import type { GaitType } from './network/protocol.ts';
import { getProfile, setupProfileUI, AVATAR_OPTIONS, isTyping } from './network/identity.ts';
import { createLoadingScreen } from './ui/loading.ts';
import { warmShaders } from './scene/shaderWarmup.ts';
import { startPhoneLayout } from './ui/phoneLayout.ts';
import { initTouch } from './ui/touch.ts';
import { createChatUI } from './ui/chat.ts';
import { createMinimap } from './ui/minimap.ts';
import { SocialHub } from './socialHub.ts';
import { SELF } from './ui/social.ts';
import { performEmote } from './bodyEmotes.ts';
import { campusMapData } from './ui/mapData.ts';
import { createSoundEngine, type HornKind, type VehicleKind } from './audio.ts';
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
import { GhanaLife, lampPowerAt } from './ghanaLife.ts';
import { PassengerRide } from './passengerRide.ts';
import { RidePickerView } from './ui/ridePicker.ts';
import { createNpcLifeGame } from './npcLifeGame.ts';
import { createInteriorUseGame } from './interiorUseGame.ts';
import { createRoutineGame, type RoutinePlan } from './routineGame.ts';
import { StaffCars } from './scene/staffCars.ts';
import { createOnboarding, type Onboarding } from './onboardingGame.ts';
import { createFirstDay, type FirstDayGame } from './firstDayGame.ts';
import { createHousingGame, type HousingGame } from './housingGame.ts';
import { currentLifestyle } from './lifestyle.ts';
import { hoZoneName } from './ui/phone.ts';
import { browserStorage, getSettings, onSettings, qualityProfile } from './settings.ts';
import { configureRendererForLoaders } from './assets/gltfLoader.ts';

const params = new URLSearchParams(window.location.search);
// The real hills under the town (scene/hills.ts), on their way while everything else gets ready. /?flat leaves them out,
// to see or measure the level town.
const hillsComing = params.has('flat') ? null : loadHills();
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
// Add a body class early so CSS can hide desktop-only chrome before any elements appear.
if (TOUCH) document.body.classList.add('ho-touch');
// Phones: keeps the top column, the prompts and the cards out of each other's way, and the lines taking turns.
if (!VIEW) startPhoneLayout();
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
// /?dpr=1   fix the pixel ratio (e.g. 1 for the old, cheaper look).  /?aa  or /?noaa  override antialiasing.
const FIXED_DPR = Number(params.get('dpr')) || 0;
const AA = params.has('aa') || (!params.has('noaa') && QUALITY.antialias);
const renderer = new THREE.WebGLRenderer({ antialias: AA, powerPreference: 'high-performance' });
configureRendererForLoaders(renderer);
renderer.setPixelRatio(FIXED_DPR || QUALITY.pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
setLook(renderer); // how bright, how much colour (scene/look.ts)
const exposure = new Exposure();
document.body.appendChild(renderer.domElement);
logDeviceInfo(renderer);
// The FPS/draw-call readout: with ?debug, ?hud or ?perf, and on the fixed views (benchmarks); hidden otherwise.
// When playing it sits below the minimap, which has the top-left corner.
const hudEl = document.getElementById('hud');
if (hudEl) {
  hudEl.style.display = VIEW || params.has('debug') || params.has('hud') || params.has('perf') ? 'block' : 'none';
  if (!VIEW) hudEl.classList.add('ho-hud-game');
}

// The loading screen (ui/loading.ts; its markup is in index.html, so it was up before any of this arrived). It goes
// once the first frame is drawn and your character is in (or has failed, and the capsule stands in), so the title
// and the character setup never appear over a capsule dummy. The fixed views are screenshots: no screen for them.
const loading = !VIEW ? createLoadingScreen() : null;
if (VIEW) document.getElementById('ho-loading')?.remove();
// The files the loaders have finished, of those asked for so far: the bar's last stretch, and the line over it.
if (loading) THREE.DefaultLoadingManager.onProgress = (_url, loaded, total) => loading.files(loaded, total);
const loadStart = performance.now();
let firstFrame = false;
let avatarReady = params.has('capsule'); // ?capsule: no character to wait for
let loadingDone = false;
function dismissLoading(): void {
  if (!loading || loadingDone) return;
  loadingDone = true;
  loading.dismiss();
}
function readyToDismiss(): void {
  if (!firstFrame || !avatarReady || performance.now() - loadStart < 400) return;
  dismissLoading();
}
loading?.stage('ground'); // the hills' heights, on their way since the top of this file

const scene = new THREE.Scene();
// The real sky photo and the real sun over Ho at one moment (scene/sky.ts); world.ts adds the haze and the land.
const daylight = addDaylight(scene);
// The sun's shadows (scene/sunShadows.ts): on high quality. /?noshadows leaves them out, to compare.
const sunShadows = QUALITY.shadows && !params.has('noshadows') ? new SunShadows(renderer, scene, daylight.sun) : null;
const peopleShadows = VIEW ? null : new PeopleShadows(scene);

// the land round Ho, Nogora road, the HTU gate, the campus, the town
// The game is level; the hills are added as it is drawn. Set before the land is built (terrain.ts meets their edge).
const hills = await hillsComing;
setHills(hills);
// Each long step of start-up gets its stretch of the loading screen's bar, drawn before the step begins.
loading?.stage('town');
await loading?.paint();
const world = buildWorld(scene, daylight, { realLights: QUALITY.realLights });
if (hills) {
  loading?.stage('hills');
  await loading?.paint();
  const fit = fitToHills(scene, hills);
  raiseGround(scene, hills); // before anything is compiled or drawn
  console.log(`[HoLife] hills: ${fit.ground} triangles of ground; ${fit.meshes} things cut to lie on them, ${fit.before} triangles into ${fit.after}`);
}
loading?.stage('life');
await loading?.paint();
// The day goes on from the sky's morning (dayclock.ts): dusk, night, and morning again. /?time=18:00 starts it then,
// /?timerate=0 stops it. The fixed views stay at the morning they were set up for.
const clock = new DayClock(scene, daylight, parseTime(params.get('time')), params.has('timerate') ? Number(params.get('timerate')) || 0 : undefined);
const clockEl = document.getElementById('clock') as HTMLDivElement | null;
if (clockEl && VIEW) clockEl.style.display = 'none';
let shownTime = '';
// The downloaded ambience beds follow the clock and the named area; the procedural engine stays the fallback.
let ambienceKey = '';

const player = createPlayer(params.has('capsule')); // no capsule dummy while the real avatar loads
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
// The Rocketbox character is loaded before the title/setup page is revealed; if it can't be, the capsule is the
// fallback. /?capsule keeps the old capsule placeholder instead, for FPS comparisons.
const profile = getProfile();
const body = new CharacterBody(player);
// The baked Mixamo clips (bodyEmotes.ts): the body emotes, keys 7-0 (dance, taunt, shadowbox, play dead), seen by the
// others too. Debug-only: /?gestures=1 also cycles every clip on Z. Fixed views stay screenshot-only.
const GESTURES = params.get('gestures') === '1' && !VIEW;
let gestureIndex = -1;
if (!VIEW) {
  loadAllGestures()
    .then((clips) => {
      body.setGestures(clips);
      if (GESTURES) console.log(`[HoLife] loaded ${clips.size} Mixamo gestures`);
    })
    .catch((err) => console.warn('[HoLife] gesture bundle failed to load; keeping the usual animations', err));
}
const audio = !VIEW && !params.has('noaudio') ? createSoundEngine() : null;
setUiSound(audio);
if (audio) {
  audio.setVolume(getSettings().volume);
  onSettings((s) => audio.setVolume(s.volume));
  window.addEventListener('pagehide', () => audio.destroy(), { once: true });
}
const horns = new Horns(audio);
body.onFootstep = (speed) => {
  audio?.footstep(world.surface(player.position.x, player.position.z), speed);
};

// No name tag over your own head: over the shoulder it sits across the middle of the view (a third of a phone's
// width for a long name), and your name is on the badge at the top right. Other players keep theirs.

let avatarLoad = 0; // counts loads, so a slow one finishing after a newer pick doesn't win
function loadPlayerModel(idx: number, attempt = 0): void {
  const opt = AVATAR_OPTIONS[idx] ?? AVATAR_OPTIONS[0];
  const id = ++avatarLoad;
  loadCharacter(opt.url, Math.min(4, renderer.capabilities.getMaxAnisotropy()), opt.stride)
    .then((asset) => {
      if (id !== avatarLoad) return;
      body.attach(asset);
      onboarding?.dress(asset); // their chosen skin tone and clothes (onboardingGame.ts)
      console.log(`[HoLife] local avatar loaded (${opt.name}): ${opt.url}`);
      avatarReady = true;
      readyToDismiss();
    })
    .catch((err) => {
      if (id !== avatarLoad) return;
      console.warn(`[HoLife] character model failed to load (${opt.url}, attempt ${attempt + 1}):`, err);
      if (attempt < 2) {
        setTimeout(() => {
          if (id === avatarLoad) loadPlayerModel(idx, attempt + 1);
        }, 1000 * (attempt + 1));
        return;
      }
      if (idx !== 0) {
        console.warn('[HoLife] falling back to default character model');
        loadPlayerModel(0, 0);
        return;
      }
      toast('Character model failed to load — check your connection and refresh.', undefined, { priority: 1 });
      dismissLoading();
    });
}

if (!params.has('capsule')) loadPlayerModel(profile.avatarIndex);
const controller = new PlayerController(player, body, world);

// Townspeople walking the roads and paths round the player and sitting outside (crowd.ts draws on crowdView.ts).
// /?nocrowd leaves them out, to measure what they cost; /?seed=N gives the same crowd every time.
const crowdSeed = Number(params.get('seed')) || (Date.now() % 1e9);
const crowdView = VIEW || params.has('nocrowd') ? null : new CrowdView(scene, Math.min(4, renderer.capabilities.getMaxAnisotropy()), crowdSeed);
if (crowdView) crowdView.ground = world.ground; // townspeople stand on the tarmac, paving or lawn drawn under them
const walkWorld = crowdView ? crowdWorld(world, allRoads()) : null;
const crowd = walkWorld ? new Crowd(walkWorld, { seed: crowdSeed, models: CROWD_MODELS.length, hips: (m) => crowdView!.hips(m) }) : null;

// Goats and hens about the compounds, dogs in the streets (animals.ts). /?noanimals leaves them out.
const animalsView = VIEW || params.has('noanimals') ? null : new AnimalsView(scene, undefined, Math.min(4, renderer.capabilities.getMaxAnisotropy()));
if (animalsView) animalsView.ground = world.ground;
const animals = animalsView ? new Animals(animalWorld(world)) : null;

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
  onInteract: () => {
    audio?.ui('accept');
    controller.triggerInteract();
  },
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

// The opening chain owns the bus run and borrows the furnished housing-agency desk for the admissions beat.
let firstDay: FirstDayGame | null = null;
let housingGame: HousingGame | null = null;

const ghana = !VIEW ? new GhanaLife(browserStorage()) : null;
controller.canSprint = () => !(ghana?.fatigued ?? false);
if (ghana && typeof window !== 'undefined') window.addEventListener('pagehide', () => ghana.save(), { once: true });

const passengerRide = !VIEW ? new PassengerRide() : null;
const ridePicker = !VIEW ? new RidePickerView() : null;
if (passengerRide && ridePicker && fares && ghana) {
  ridePicker.onPick = (index, method) => {
    const res = passengerRide.choose(index, method, fares.wallet, ghana);
    fares.showMoney();
    toast(res.message, res.ok ? 'money' : undefined);
    if (res.ok) ridePicker.hide();
  };
  ridePicker.onCancel = () => {
    ridePicker.hide();
    controller.stepOut();
  };
}

// Buying from the vendors' stalls (trade.ts, tradeGame.ts).
const npcLife = !VIEW
  ? createNpcLifeGame({
      scene,
      world,
      crowd,
      fares,
      ghana,
      fleets: [world.kekes, world.vehicles, world.bikes],
      blocked: () =>
        !!(chatUI?.isOpen || onboarding?.blocking || cast?.talking || firstDay?.talking || housingGame?.talking || ridePicker?.isOpen),
    })
  : null;

const interiorUse = !VIEW
  ? createInteriorUseGame({
      fares,
      ghana,
      onRest: () => {
        clock.hours = (clock.hours + 1) % 24;
        clock.apply();
      },
      blocked: () =>
        !!(chatUI?.isOpen || onboarding?.blocking || cast?.talking || npcLife?.talking || firstDay?.talking || housingGame?.talking || ridePicker?.isOpen),
    })
  : null;

const trade = !VIEW && fares
  ? createTrade({
      stalls: world.stalls,
      wallet: fares.wallet,
      storage: browserStorage(),
      seed: crowdSeed,
      onMomoDeposit: () => {
        const res = ghana!.depositMomo(fares.wallet);
        fares.showMoney();
        return res;
      },
      onMomoWithdraw: () => {
        const res = ghana!.withdrawMomo(fares.wallet);
        fares.showMoney();
        return res;
      },
    })
  : null;

// Student life (lifeGame.ts): the phone (P) buzzes with lectures, friends wanting to meet and ride requests; accept
// (Y) and it becomes a mission. Onboarding can hold the offers back with `ready` and hand off with firstMission().
// The people with lives of their own (castGame.ts, cast.ts): Kofi, Abena, Selorm, Bright, Esi, Nii and Mawuli go
// about their days and stories whether you're there or not; walk up and press T to talk. Run with the phone.
const cast = !VIEW
  ? createCast({
      scene,
      world,
      crowd,
      fares,
      seed: crowdSeed,
      blocked: () => !!(chatUI?.isOpen || onboarding?.blocking || !(onboarding?.done ?? true) || firstDay?.talking || housingGame?.talking || ridePicker?.isOpen),
      aiContext: () => ghana?.npcContext(clock.hours, player.position.x, player.position.z, trade?.summary()) ?? '',
      giftOffer: () => trade?.pickGift() ?? null,
      onGiftGiven: (id) => trade?.takeOne(id) ?? false,
    })
  : null;
// The Kwasahey boy at night, and the guards at the gate (robbery.ts, robberyGame.ts).
const robbery = !VIEW && crowd && fares ? createRobbery({ crowd, wallet: fares.wallet, ready: () => onboarding?.done ?? true, seed: crowdSeed }) : null;
// The HTU bus line (busLineGame.ts): three buses at the bus park by Defiat Hostel run students to the gate, Mirage and
// UHAS and back; the phone offers you runs, or sit in a parked bus's driver's seat. Paid by the run, if you drive safely.
// Chapter 01 listens here so its first job ends only when the bus is safely back at the park.
const busLine = !VIEW
  ? createBusLine({
    scene, world, crowd, fares, minimap,
    onRunResult: (result, stars) => firstDay?.onBusRunResult(result, stars),
  })
  : null;
// The furnished Ho Living office is built once; its desk officer is lent to the opening story at the office beat.
housingGame = !VIEW ? createHousingGame({ scene, world, crowd, minimap }) : null;
// Chapter 01 · Fresh Start ("First Day in Ho"): opening story for new arrivals before random phone offers begin.
firstDay = !VIEW
  ? createFirstDay({
    scene, world, crowd, minimap,
    playerName: () => profile.name,
    bus: busLine,
    housing: housingGame,
    wallet: fares?.wallet ?? null,
    onComplete: () => life?.firstMission(),
  })
  : null;
if (firstDay && (AUTOWALK || (params.has('debug') && !params.has('intro')))) firstDay.skip();
const life = !VIEW ? createLife({
  scene, world, crowd, minimap, fares, cast, bus: busLine, firstDay, ghana, trade,
  extraMission: () => {
    if (!passengerRide || passengerRide.phase !== 'riding' || !passengerRide.destination) return null;
    const d = Math.hypot(passengerRide.destination.x - player.position.x, passengerRide.destination.z - player.position.z);
    return {
      row: {
        color: '#22c55e',
        title: `Riding keke to ${passengerRide.destination.name}`,
        sub: `${Math.round(d)} m remaining · press F to stop & exit`,
      },
      mark: { x: passengerRide.destination.x, z: passengerRide.destination.z, color: '#22c55e', label: passengerRide.destination.name },
    };
  },
  seed: crowdSeed,
  ready: () => (onboarding?.done ?? true) && (firstDay?.readyForLife ?? true),
}) : null;

// Non-blocking in-game profile customizer (badge or 'N' key). Never blocks startup during development.
const profileUI = !VIEW ? setupProfileUI((newProfile, changedAvatar) => {
  if (changedAvatar && !params.has('capsule')) loadPlayerModel(newProfile.avatarIndex);
  if (network) network.setProfile(newProfile);
}) : null;

controller.people = () => {
  const crowdPeople = crowd ? crowd.agents : [];
  if (!network || network.remotePlayers.size === 0) return crowdPeople;
  return [...crowdPeople, ...remoteFeet(network.remotePlayers.values())];
};

// Grass tufts round the player (or round what a fixed view looks at), laid out before the materials compile. None on
// low quality.
const grass = QUALITY.grass ? new GrassField(scene, world.grass) : null;
grass?.update(VIEW ? VIEW.look[0] : player.position.x, VIEW ? VIEW.look[2] : player.position.z);
const groundClutter = QUALITY.grass ? new GroundClutterField(scene, world) : null;
groundClutter?.update(VIEW ? VIEW.look[0] : player.position.x, VIEW ? VIEW.look[2] : player.position.z);

// Far enough for Mount Adaklu and the land 24 km out (terrain.ts). Depth precision hangs on the near plane, not this.
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 32000);
// Buildings are rooms to the follow camera; so is the inside of a vehicle while you are a passenger. Drivers keep
// the old chase view behind the vehicle, so the boom is not pulled into the cab they are driving.
const buildingsIndoors = (world as unknown as { indoors?: IndoorsAt }).indoors;
const indoorsAt: IndoorsAt | null = (x, z) => {
  const room = buildingsIndoors?.(x, z);
  if (room) return room;
  // Getting out: a passenger's camera keeps a room round the vehicle and eases its roof up, instead of jumping over it.
  // A driver's seat is never a room, so it keeps the chase view on the way in and out too (vehicleRoom checks that).
  const leaving = controller.exitingVehicle;
  if (leaving) return vehicleExitRoom(leaving.seat, x, z, leaving.progress);
  const seat = controller.currentSeat;
  return seat ? vehicleRoom(seat, x, z) : null;
};
const follow = new FollowCamera(camera, world.occluders, indoorsAt);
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
    firstDay: () => firstDay,
  })
  : null;
// Every material is compiled just before the first frame, when all of the game is in the scene (warmShaders, by the
// draw loop below).

if (VIEW) {
  player.visible = false;
  camera.fov = VIEW.fov;
  camera.updateProjectionMatrix();
  camera.position.set(...VIEW.pos);
  // what it looks at near the ground goes up with the ground there
  const [lx, ly, lz] = VIEW.look;
  camera.lookAt(lx, ly <= 10 ? ly + rise(lx, lz) - rise(camera.position.x, camera.position.z) : ly, lz);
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
const controlsModalEl = document.getElementById('ho-controls-modal') as HTMLDivElement | null;
const helpOpenBtn = document.getElementById('ho-help-open') as HTMLButtonElement | null;
const helpCloseBtn = document.getElementById('ho-help-close') as HTMLButtonElement | null;
let hintDismissed = false;
try { hintDismissed = localStorage.getItem('holife.hint.seen') === '1'; } catch {}
const dismissHint = () => {
  hintDismissed = true;
  hintEl.style.display = 'none';
  try { localStorage.setItem('holife.hint.seen', '1'); } catch {}
};
const toggleControlsModal = (open?: boolean) => {
  if (!controlsModalEl) return;
  const next = open ?? !controlsModalEl.classList.contains('open');
  controlsModalEl.classList.toggle('open', next);
};
helpOpenBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleControlsModal(true);
});
helpCloseBtn?.addEventListener('click', () => toggleControlsModal(false));
controlsModalEl?.addEventListener('click', (e) => {
  if (e.target === controlsModalEl) toggleControlsModal(false);
});
if (!VIEW) {
  initMouse(renderer.domElement);
  if (hintDismissed) hintEl.style.display = 'none';
  hintEl.addEventListener('click', (e) => {
    e.stopPropagation();
    dismissHint();
  });
  onCapture((on) => {
    if (on) dismissHint();
    else if (!hintDismissed) hintEl.style.display = '';
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === '?' || e.code === 'F1') {
      if (chatUI?.isOpen || onboarding?.blocking) return;
      e.preventDefault();
      toggleControlsModal();
    } else if (e.code === 'Escape' && controlsModalEl?.classList.contains('open')) {
      toggleControlsModal(false);
    }
  });
  if (promptEl) {
    // Make the prompt tappable on touch and clickable on desktop — same interaction, single handler.
    // Uses pointerup (not click) so touch doesn't double-fire with any canvas event.
    // A 300 ms debounce prevents accidental rapid repeats.
    promptEl.style.pointerEvents = 'auto';
    promptEl.style.cursor = 'pointer';
    let lastInteract = 0;
    promptEl.addEventListener('pointerup', (e) => {
      const now = performance.now();
      if (now - lastInteract < 300) return;
      lastInteract = now;
      e.stopPropagation();
      audio?.ui('accept');
      controller.triggerInteract();
    });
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
    promptEl.innerHTML = text
      ? (TOUCH ? `<span class="ho-tap-label">👆 ${text}</span>` : `<kbd>F</kbd> ${text}`)
      : '';
  }
  const walking = walkToggled() && !controller.isSeated;
  if (walking !== shownWalk) {
    shownWalk = walking;
    gaitEl.style.display = walking ? '' : 'none';
  }
  showDriving();
}

// --- driving the vehicles (driving.ts, keke.ts, vehicleFleets.ts, bikeFleet.ts) ----------------------------------
const kekes = world.kekes;
const vehicles = world.vehicles;
const bikes = world.bikes;
// Only a car gets the car clips; a motorbike's or keke's own driving pose and grips stay as they were.
controller.vehicleKind = (c) => (bikes?.indexOf(c) ?? -1) >= 0 ? 'bike' : (kekes?.indexOf(c) ?? -1) >= 0 ? 'keke' : 'car';
/** What the three fleets share, so controls, camera, engine sound and repairs work whichever vehicle you are in. */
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
  for (const fleet of [kekes, vehicles, bikes]) {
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
    const mz = touchControls.move.z;
    // Boost stick throttle so steering hard while pushing forward/down still gives full pull on dirt and hills.
    pedal = Math.abs(mz) > 0.12 ? Math.sign(-mz) * Math.min(1, Math.abs(mz) * 1.6) : 0; // the stick pushed up is forward
    steer = -touchControls.move.x;
  }
  if (touchGas) pedal = Math.max(pedal, 1);
  if (touchReverse) pedal = Math.min(pedal, -1);
  return { pedal, steer, handbrake: isDown('Space') || touchBrake };
}
/** Everybody on foot near the road, for the driven keke to stop for. */
function onFoot(): Person[] {
  const out: Person[] = [];
  // (not townspeople sitting, nor those being moved into or out of a seat: a keke's own passengers among them)
  if (crowd) for (const a of crowd.agents) if (!a.seated && !a.scripted) out.push(a);
  // Seated remote players are passengers or drivers, not pedestrians in the road. The local seated player is left
  // out for the same reason (and townspeople being moved into a seat are handled above).
  if (network) out.push(...remoteFeet(network.remotePlayers.values()));
  if (!controller.isSeated) out.push({ x: player.position.x, z: player.position.z });
  return out;
}
const chase = { idle: 0, distance: 0, was: false };
/** On a phone while driving: a button for the driver's view and one held for the handbrake (Space on a keyboard). */
let touchBrake = false;
let touchGas = false;
let touchReverse = false;
let firstPerson = false;

// SVG icons for round utility buttons (inline, 28×28, currentColor)
const SVG_CAM = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>`;
const SVG_BRAKE = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 12h8M12 8v8"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/></svg>`;
const SVG_HORN = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const SVG_MOON = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
const SVG_SUN = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`;
const SVG_GAS = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>`;
const SVG_REV = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`;

function roundButton(svgHtml: string, bottom: number): HTMLButtonElement {
  const b = document.createElement('button');
  b.innerHTML = svgHtml;
  // On touch, place utility buttons in a second column to the left of the social stack and above #drive,
  // respecting safe-area insets so they never overlap the social buttons or go off-screen on small phones.
  const pos = TOUCH
    ? `right:calc(max(12px, env(safe-area-inset-right)) + 70px);bottom:calc(max(14px, env(safe-area-inset-bottom)) + ${bottom}px)`
    : `right:16px;bottom:${bottom}px`;
  b.style.cssText = `position:fixed;${pos};width:56px;height:56px;border-radius:50%;border:0;background:rgba(0,0,0,.45);color:#fff;display:flex;align-items:center;justify-content:center;z-index:20;display:none;touch-action:none`;
  // A short landscape phone has no height for the column: index.html lines them up along the bottom instead, by slot
  // (0 is the lowest in the column).
  b.className = 'ho-round';
  b.style.setProperty('--slot', String(Math.max(0, Math.round((bottom - 68) / 66))));
  document.body.appendChild(b);
  return b;
}
const camBtn = TOUCH ? roundButton(SVG_CAM, 200) : null;
const brakeBtn = TOUCH ? roundButton(SVG_BRAKE, 134) : null;
const hornBtn = TOUCH ? roundButton(SVG_HORN, 266) : null;
// Touch-only gas and reverse buttons, shown only while driving (bottom-center area, separate from utility column)
const gasBtn = TOUCH ? (() => {
  const b = document.createElement('button');
  b.innerHTML = SVG_GAS;
  b.style.cssText = `position:fixed;left:50%;bottom:calc(max(14px,env(safe-area-inset-bottom))+68px);transform:translateX(calc(-50% + 70px));width:60px;height:60px;border-radius:50%;border:0;background:rgba(34,197,94,.35);color:#fff;display:none;flex;align-items:center;justify-content:center;z-index:20;touch-action:none;box-shadow:0 2px 8px rgba(0,0,0,.35)`;
  b.className = 'ho-drive-btn';
  b.title = 'Accelerate';
  document.body.appendChild(b);
  return b;
})() : null;
const revBtn = TOUCH ? (() => {
  const b = document.createElement('button');
  b.innerHTML = SVG_REV;
  b.style.cssText = `position:fixed;left:50%;bottom:calc(max(14px,env(safe-area-inset-bottom))+68px);transform:translateX(calc(-50% - 70px));width:60px;height:60px;border-radius:50%;border:0;background:rgba(239,68,68,.3);color:#fff;display:none;flex;align-items:center;justify-content:center;z-index:20;touch-action:none;box-shadow:0 2px 8px rgba(0,0,0,.35)`;
  b.className = 'ho-drive-btn';
  b.title = 'Brake / Reverse';
  document.body.appendChild(b);
  return b;
})() : null;

let touchHorn = false;
function holdButton(btn: HTMLButtonElement | null, onChange: (down: boolean) => void): void {
  if (!btn) return;
  let activeId: number | null = null;
  btn.addEventListener('pointerdown', (e) => {
    activeId = e.pointerId;
    btn.setPointerCapture?.(e.pointerId);
    onChange(true);
  });
  const release = (e: PointerEvent) => {
    if (activeId !== null && e.pointerId !== activeId) return;
    activeId = null;
    onChange(false);
  };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) btn.addEventListener(ev, release);
}
holdButton(hornBtn, (v) => (touchHorn = v));
camBtn?.addEventListener('click', () => (firstPerson = !firstPerson));
holdButton(brakeBtn, (v) => (touchBrake = v));
holdButton(gasBtn, (v) => (touchGas = v));
holdButton(revBtn, (v) => (touchReverse = v));

/** The day / night button on the right (L on a keyboard): on to this evening's 9 pm, or the next morning's 8 am. */
const dayNightBtn = VIEW ? null : roundButton(SVG_MOON, TOUCH ? 68 : 200);
function toggleDayNight(): void {
  clock.hours = dayNightToggle(clock.hours);
  clock.apply();
}
if (dayNightBtn) {
  dayNightBtn.style.display = 'flex';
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
  if (fleet === bikes) return BIKE.name;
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
  const bi = drivingIn(bikes);
  const i = Math.max(ki, vi, bi);
  if (i >= 0 && wasPressed('KeyC')) firstPerson = !firstPerson;
  const show = i >= 0 ? '' : 'none';
  if (camBtn && camBtn.style.display !== show) camBtn.style.display = brakeBtn!.style.display = hornBtn!.style.display = show;
  if (gasBtn && gasBtn.style.display !== show) gasBtn.style.display = revBtn!.style.display = show;
  const on = firstPerson && i >= 0;
  const carrier = ki >= 0 ? kekes!.spots[ki] : vi >= 0 ? vehicles!.spots[vi] : bi >= 0 ? bikes!.spots[bi] : null;
  if (on && !wasFirstPerson && carrier) follow.yaw = carrier.yaw + Math.PI; // look out of the front
  wasFirstPerson = on;
  foldHead(on);
  if (!on) return;
  const eye = ki >= 0 ? kekeDriverEye(kekes!.spots[ki]) : vi >= 0 ? vehicleDriverEye(vehicles!.spots[vi]) : bikeDriverEye(bikes!.spots[bi]);
  const look = follow.yaw + Math.PI; // the follow camera's yaw points back from what it looks at
  camera.position.set(eye.x, eye.y, eye.z);
  const along = (rise(eye.x + 4 * Math.sin(look), eye.z + 4 * Math.cos(look)) - rise(eye.x, eye.z)) / 4; // the road's own slope
  camera.lookAt(eye.x + Math.sin(look), eye.y - Math.sin(follow.pitch) * 0.6 + along, eye.z + Math.cos(look));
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
  // The bike has no AI route: it is parked until the player rides it, so it never takes a routine plan.
  const plan = fleet === vehicles ? routinePlan?.vehicles : fleet === bikes ? null : routinePlan;
  if (plan) {
    // The player's car stays authoritative; the plan only supplies the other drivers' controls and engines.
    const controls = fleet.spots.map((_, k) => (k === i ? mine : plan.controls[k] ?? null));
    const engine = fleet.spots.map((_, k) => (k === i ? mine !== null : plan.engine[k] ?? false));
    fleet.updateAll(dt, { controls, engine }, world, onFoot());
  } else {
    fleet.update(dt, mine, world, onFoot());
  }
  const m = i >= 0 ? fleet.motions[i] : null;
  if (m && m.hit > 0.6) audio?.thud(Math.min(1, (m.hit - 0.3) / 5));
  // Downloaded cars only: keke damage and wallet behaviour stay exactly as they were before this integration.
  if (m && fleet === vehicles) {
    if (m.hit > DAMAGE.from) toast(`💥 Crash! The ${fleetName(fleet, i)} is at ${Math.round(m.condition * 100)}%. Stop and press R to mend it.`, undefined, { priority: 1 });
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

const hailPrompt = !VIEW ? document.createElement('button') : null;
if (hailPrompt) {
  hailPrompt.style.cssText =
    'position:fixed;z-index:90;left:50%;bottom:164px;transform:translateX(-50%);display:none;pointer-events:auto;cursor:pointer;border:1px solid rgba(250,204,21,.45);border-radius:999px;padding:7px 15px;background:rgba(14,18,28,.9);color:#fff;font:600 13px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.45)';
  hailPrompt.innerHTML = '<kbd style="font:bold 11px system-ui,sans-serif;background:rgba(255,255,255,.18);border-radius:4px;padding:1px 6px;margin-right:6px">H</kbd>Stop Keke';
  hailPrompt.addEventListener('click', () => {
    if (routine?.hailKeke(player.position.x, player.position.z)) {
      audio?.honk('keke', 0.45, 0.12);
      toast('🚕 Keke stopped! Walk up and press F to board.', 'friend');
    }
  });
  document.body.appendChild(hailPrompt);
}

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
  if (bikes) bikes.spots.forEach((c, i) => add(c, bikes.motions[i], BIKE));
  dust.emit(dustSources, world.surface, dt);
  dust.step(dt);
  dustView.update(dust, camera, renderer.domElement.height, clock.darkness);
}

function soundHorns(dt: number): void {
  const ki = drivingIn(kekes);
  const vi = drivingIn(vehicles);
  const bi = drivingIn(bikes);
  // The bike reuses the keke's buzzy disc horn until it has a sound of its own (design §Multiplayer).
  const kind: HornKind | null = ki >= 0 || bi >= 0 ? 'keke' : vi >= 0 ? carHorn(vi) : null;
  horns.mine(kind, honking());
  // A hand to the horn only in a car: the clip is checked by playGesture against this body's rig, and cannot restart
  // while it is still playing. No clip for a motorbike or keke, whose hands are on bars rather than a wheel.
  const driven = controller.driving;
  if (honking() && driven && controller.vehicleKind(driven) === 'car') body.playGesture('Honking Horn');
  const ear = { x: camera.position.x, z: camera.position.z };
  if (network) {
    horns.theirs(
      [...network.remotePlayers].flatMap(([id, rp]) =>
        rp.ride
          ? [{ id, kind: rp.ride.fleet === 'car' ? carHorn(rp.ride.index) : 'keke', pressed: rp.ride.horn, distance: Math.hypot(rp.ride.x - ear.x, rp.ride.z - ear.z) }]
          : [],
      ),
    );
  }
  if (kekes) horns.ai('keke', kekes, () => 'keke', ear, dt);
  if (vehicles) horns.ai('car', vehicles, carHorn, ear, dt);
}

/** The engine of whichever vehicle the player is in, or of the last one still running, running down. */
function heardEngine(): void {
  const ki = drivingIn(kekes);
  const vi = drivingIn(vehicles);
  const bi = drivingIn(bikes);
  if (ki >= 0 && kekes) {
    const m = kekes.motions[ki];
    audio?.engine(m.rpm, m.load, 'keke', 1);
    audio?.brake(!!m.braking, m.speed, 'keke', m.slip);
    return;
  }
  if (vi >= 0 && vehicles) {
    const m = vehicles.motions[vi];
    const kind: VehicleKind = vehicles.spots[vi].key === 'bus' ? 'bus' : 'car';
    audio?.engine(m.rpm, m.load, kind, 1);
    audio?.brake(!!m.braking, m.speed, kind, m.slip);
    return;
  }
  if (bi >= 0 && bikes) {
    const m = bikes.motions[bi];
    audio?.engine(m.rpm, m.load, 'bike', 1);
    audio?.brake(!!m.braking, m.speed, 'bike', m.slip);
    return;
  }
  audio?.brake(false, 0);
  // On foot: hear the nearest running vehicle attenuated by distance.
  let best: { rpm: number; load: number; kind: VehicleKind; gain: number } | null = null;
  const check = (spots: readonly { x: number; z: number }[], motions: readonly Motion[], kindAt: (i: number) => VehicleKind) => {
    for (let i = 0; i < spots.length; i++) {
      const m = motions[i];
      if (m.rpm <= 0) continue;
      const d = Math.hypot(spots[i].x - camera.position.x, spots[i].z - camera.position.z);
      if (d > 45) continue;
      const gain = 1 / (1 + (d / 10) ** 2);
      if (!best || gain > best.gain) best = { rpm: m.rpm, load: m.load, kind: kindAt(i), gain };
    }
  };
  if (kekes) check(kekes.spots, kekes.motions, () => 'keke');
  if (vehicles) check(vehicles.spots, vehicles.motions, (i) => (vehicles.spots[i].key === 'bus' ? 'bus' : 'car'));
  if (bikes) check(bikes.spots, bikes.motions, () => 'bike');
  const b = best as { rpm: number; load: number; kind: VehicleKind; gain: number } | null;
  audio?.engine(b?.rpm ?? 0, b?.load ?? 0, b?.kind ?? 'keke', b?.gain ?? 0);
}

/** While driving, the camera pulls back a little and swings round behind the vehicle unless the mouse just turned it. */
function chaseCamera(dt: number, looked: boolean): void {
  const fleet = kekes && drivingIn(kekes) >= 0 ? kekes
    : vehicles && drivingIn(vehicles) >= 0 ? vehicles
      : bikes && drivingIn(bikes) >= 0 ? bikes
        : null;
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
  const bi = drivingIn(bikes);
  let html = '';
  if (ki >= 0 || vi >= 0 || bi >= 0) {
    const fleet = ki >= 0 ? kekes! : vi >= 0 ? vehicles! : bikes!;
    const i = ki >= 0 ? ki : vi >= 0 ? vi : bi;
    const m = fleet.motions[i];
    const kmh = Math.round(Math.abs(m.speed) * 3.6);
    const gear = m.gear < 0 ? 'R' : String(m.gear);
    const coarse = matchMedia('(pointer: coarse)').matches;
    const out = controller.stopping ? ' · stopping' : Math.abs(m.speed) > 0.3 ? ' · stop to exit' : '';
    const condPct = Math.round(m.condition * 100);
    const condBar = m.condition < 1
      ? `<span class="ho-cond" style="--pct:${condPct}%">` +
      `<span class="ho-cond-fill" style="width:${condPct}%"></span>` +
      `${condPct}%${out}</span>`
      : `<span class="ho-cond-ok">${out || '&#8203;'}</span>`;
    const keys = coarse
      ? ''
      : `<div class="ho-drive-keys"><kbd>W</kbd>go <kbd>S</kbd>brake <kbd>A</kbd><kbd>D</kbd>steer <kbd>Space</kbd>handbrake <kbd>H</kbd>horn <kbd>C</kbd>view</div>`;
    const name = fleet === bikes ? `<span class="ho-drive-name">${fleetName(fleet, i)}</span>` : '';
    html = name +
      `<div class="ho-speedo"><span class="ho-kmh">${kmh}</span><span class="ho-unit">km/h</span></div>` +
      `<div class="ho-gear">D${gear === 'R' ? '<span class="ho-gear-r">R</span>' : gear}</div>` +
      condBar + keys;
  }
  const drivingNow = html !== '';
  if (helpEl) helpEl.style.display = drivingNow || onboarding?.blocking ? 'none' : '';
  const alertOpen = document.getElementById('ho-alert')?.style.display === 'block';
  if (!VIEW && !hintDismissed) hintEl.style.display = alertOpen || onboarding?.blocking ? 'none' : '';
  if (html === shownDrive) return;
  shownDrive = html;
  driveEl.style.display = html ? '' : 'none';
  driveEl.innerHTML = html;
}

/**
 * Adaptive resolution governor: steps pixel ratio down when sustained FPS drops below threshold
 * (40 FPS desktop, 32 FPS touch so phones keep sharpness through normal 33-39 FPS play), and
 * gently recovers up toward QUALITY.pixelRatio after sustained 52+ FPS headroom (with cooldown
 * so temporary spikes don't leave the screen permanently blurry and it cannot oscillate).
 */
const GOVERN_SPAN = TOUCH ? 1.5 : 2; // seconds per FPS sample; phones settle sooner
const GOVERN_FLOOR = Math.min(1, QUALITY.pixelRatio);
const GOVERN_MIN_FPS = TOUCH ? 32 : 40;
const res = {
  ratio: renderer.getPixelRatio(),
  ceiling: QUALITY.pixelRatio,
  time: 0,
  frames: 0,
  warmup: TOUCH ? 5 : 8,
  slow: 0,
  fast: 0,
  cooldown: 0,
};
function governResolution(realDt: number): void {
  if (FIXED_DPR) return;
  if (res.cooldown > 0) res.cooldown = Math.max(0, res.cooldown - realDt);
  if (res.warmup > 0) {
    res.warmup -= realDt;
    return;
  }
  if (realDt > 0.25) {
    res.time = 0;
    res.frames = 0;
    res.slow = 0;
    res.fast = 0;
    return;
  }
  res.time += realDt;
  res.frames++;
  if (res.time < GOVERN_SPAN) return;
  const fps = res.frames / res.time;
  res.time = 0;
  res.frames = 0;
  if (fps < GOVERN_MIN_FPS && res.ratio > GOVERN_FLOOR) {
    res.slow++;
    res.fast = 0;
    if (res.slow < 2) return;
    res.slow = 0;
    const drop = TOUCH && fps < 20 ? 0.4 : 0.25;
    res.ratio = Math.max(GOVERN_FLOOR, Number((res.ratio - drop).toFixed(2)));
    res.cooldown = 15;
    renderer.setPixelRatio(res.ratio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    console.log(`[HoLife] ${fps.toFixed(0)} FPS: drawing at ${res.ratio}x instead (add ?dpr=${window.devicePixelRatio} to keep full resolution)`);
  } else if (fps >= 52 && res.ratio < res.ceiling && res.cooldown <= 0) {
    res.fast++;
    res.slow = 0;
    if (res.fast < 4) return;
    res.fast = 0;
    res.ratio = Math.min(res.ceiling, Number((res.ratio + 0.2).toFixed(2)));
    res.cooldown = 15;
    renderer.setPixelRatio(res.ratio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    console.log(`[HoLife] ${fps.toFixed(0)} FPS: stepping resolution back up to ${res.ratio}x`);
  } else {
    res.slow = 0;
    if (fps < 52) res.fast = 0;
  }
}

const auto = { waypoint: 0, laps: 0 };
const check = { frames: 0, blocked: 0, violations: 0, timer: 0 };
if (AUTOWALK) console.log(`[HoLife] autowalk on: ${world.route.length} waypoints, Poly Road -> gate -> campus -> back`);

let last = performance.now();
let gameTime = 0;
let paused = false; // ?debug only
let cameraLocked = false; // ?debug only: ignore the mouse, so a scripted camera stays put
// Every material compiled before the first frame, buildings out of view too, so walking up to the far end of the
// campus doesn't stall the first time they appear (scene/shaderWarmup.ts). Where the browser can, it compiles them in
// the background, and the loading screen keeps moving, its bar following the batches. This is the only wait after
// the avatar starts loading: its callback needs `onboarding`, set above, and everything below runs straight on.
loading?.stage('lights');
await loading?.paint();
const warm = await warmShaders(renderer, scene, camera, {
  onProgress: (f) => loading?.stage('lights', f),
  yieldFrame: loading ? () => loading.paint() : undefined,
});
console.log(`[HoLife] shaders: ${warm.meshes} things in ${warm.batches} batches, ${(warm.ms / 1000).toFixed(1)} s${warm.timedOut ? ' (stopped waiting: the first frame finishes them)' : ''}`);
loading?.stage('people');
last = performance.now();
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
    // A request that never ends must not keep the player behind the screen: half a minute on, it goes anyway.
    if (loading) setTimeout(dismissLoading, 30000);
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
    animals,
    animalsView,
    kekes,
    vehicles,
    bikes,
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
    /** A line at the top, as the game says them (to check how they take turns on a phone). */
    toast,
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

const shadowLook = new THREE.Vector3();
/** Everybody on their feet, where they touch the ground: for the shadows under them. */
function* standing(): Generator<{ x: number; y: number; z: number }> {
  const on = (p: { x: number; z: number }) => ({ x: p.x, y: world.ground(p.x, p.z), z: p.z });
  if (!controller.isSeated) yield on(player.position);
  if (crowdView) for (const a of crowd?.agents ?? []) if (!a.seated && !a.scripted) yield on(a);
  if (network) for (const p of remoteFeet(network.remotePlayers.values())) yield on(p);
}

/** One step of the game, then draw it. */
function tick(dt: number): void {
  gameTime += dt;
  windTime.value = gameTime;
  if (!VIEW) {
    clock.update(dt);
    if (wasPressed('KeyL')) toggleDayNight();
    const sky = clock.darkness > 0.5 ? SVG_SUN : SVG_MOON; // what the button switches to
    if (dayNightBtn && dayNightBtn.innerHTML !== sky) dayNightBtn.innerHTML = sky;
    if (world.kekes) world.kekes.darkness = clock.darkness;
    if (world.vehicles) world.vehicles.darkness = clock.darkness;
    if (world.bikes) world.bikes.darkness = clock.darkness;
    const time = formatTime(clock.hours);
    const zone = hoZoneName(player.position.x, player.position.z);
    if (audio) {
      // Only four downloaded beds, chosen by the same clock and area as the HUD; change at step boundaries.
      const key = `${zone}|${Math.round(clock.darkness * 4)}`;
      if (key !== ambienceKey) {
        ambienceKey = key;
        const dark = clock.darkness;
        const bright = Math.max(0, 1 - dark * 2);
        const leafy = zone === 'UHAS' || zone === 'HTU Campus' || zone === 'Maryland';
        const open = leafy || zone === 'Mirage';
        const town = zone === 'Ho Town' || zone === 'Poly Road' || zone === 'Gbalave St'
          || zone === 'Nogora Junction' || zone === 'HTU Main Gate';
        audio.ambience('birds', leafy ? bright * 0.8 : town ? bright * 0.12 : bright * 0.25);
        audio.ambience('wind', open ? 0.2 : 0.08 + dark * 0.06);
        audio.ambience('crickets', dark * (leafy || town ? 0.65 : 0.35));
        audio.ambience('chatter', town ? bright * 0.32 + dark * 0.1 : 0);
      }
    }
    const clockKey = `${time}|${zone}`;
    if (clockEl && clockKey !== shownTime) {
      shownTime = clockKey;
      clockEl.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg><span>${time}</span><span style="opacity:.4">·</span><span class="ho-zone">${zone}</span>`;
    }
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
    // Paying Passenger Ride state: track boarding/arrival/exit on AI kekes before routine.plan steers them.
    const seatKeke = routine && controller.isSeated ? routine.kekeIndexOfSeat(controller.currentSeat) : null;
    if (passengerRide && fares && ghana && ridePicker && routine) {
      if (seatKeke !== null && passengerRide.phase === 'idle' && controller.seatedNow) {
        passengerRide.board(seatKeke, player.position, fares.stops);
        if (passengerRide.options.length > 0) {
          if (typeof document !== 'undefined' && document.pointerLockElement) document.exitPointerLock();
          ridePicker.show(passengerRide.options, fares.wallet.pesewas, ghana.momoPesewas);
        } else {
          passengerRide.reset();
        }
      }
      if (passengerRide.phase === 'choosing') {
        ridePicker.show(passengerRide.options, fares.wallet.pesewas, ghana.momoPesewas);
      } else {
        ridePicker.hide();
      }
      const kIdx = passengerRide.kekeIndex;
      const kPos = kIdx !== null && kekes ? kekes.spots[kIdx] : null;
      const kSpd = kIdx !== null && kekes ? kekes.motions[kIdx].speed : 0;
      const ev = passengerRide.step(kPos, kSpd, seatKeke !== null && seatKeke === kIdx);
      if (ev === 'arrived' && passengerRide.destination) {
        audio?.honk('keke', 0.35, 0.12);
        toast(`✅ Arrived at ${passengerRide.destination.name}! Press F to step out.`, 'friend');
      }
    }
    const passengerReq =
      passengerRide && passengerRide.kekeIndex !== null
        ? {
            kekeIndex: passengerRide.kekeIndex,
            target: passengerRide.phase === 'riding' ? passengerRide.destination : null,
            braking: controller.wantsExit,
          }
        : null;
    // Plan first, so the crowd knows which kekes and staff cars are moving this frame and who is on duty.
    routinePlan = routine?.plan(clock.hours, player.position, dt, passengerReq) ?? null;
    const kekeMovers = kekes ? kekes.spots.map((s, i) => ({ x: s.x, z: s.z, yaw: s.yaw, speed: kekes.motions[i].speed })) : [];
    const vehicleMovers = vehicles ? vehicles.spots.map((s, i) => ({ x: s.x, z: s.z, yaw: s.yaw, speed: vehicles.motions[i].speed })) : [];
    const bikeMovers = bikes ? bikes.spots.map((s, i) => ({ x: s.x, z: s.z, yaw: s.yaw, speed: bikes.motions[i].speed })) : [];
    const traffic = [...kekeMovers, ...vehicleMovers, ...bikeMovers, ...(routinePlan?.traffic ?? [])];
    crowd?.update(dt, player.position, traffic, clock.hours);
    animals?.update(dt, player.position, traffic, clock.hours);
    // the line's AI buses drive over the routine's plan (which leaves buses parked)
    if (routinePlan && busLine) routinePlan.vehicles = busLine.steer(routinePlan.vehicles, [...kekeMovers, ...vehicleMovers, ...routinePlan.traffic]);
    // the vehicles first, so whoever's in one rides with it this frame
    if (kekes) driveFleet(kekes, dt);
    if (vehicles) driveFleet(vehicles, dt);
    if (bikes) driveFleet(bikes, dt);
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
      vehicles.doors(getting, dt, (ev, bus, spot) => {
        const d = Math.hypot(spot.x - camera.position.x, spot.z - camera.position.z);
        if (d < 35) audio?.door(ev, bus, 1 / (1 + (d / 8) ** 2));
      });
    }
    // the vehicles other players are driving go where they are on their screens (network/rides.ts)
    if (network) {
      const rides = [...network.remotePlayers.values()].flatMap((rp) => (rp.ride ? [rp.ride] : []));
      followRides(rides, { keke: kekes, car: vehicles, bike: bikes }, (f, i) => {
        if (f === 'keke') return RE.tyre;
        if (f === 'bike') return BIKE.tyre;
        return CAR_SPECS[vehicles!.spots[i].key].tyre;
      }, dt);
    }
    heardEngine();
    soundHorns(dt);
    if (hailPrompt && routine) {
      const canHail = !controller.isSeated && !chatUI?.isOpen && !firstDay?.talking && !housingGame?.talking &&
        routine.nearestHailableKeke(player.position.x, player.position.z) !== null;
      hailPrompt.style.display = canHail ? 'block' : 'none';
      if (canHail && wasPressed('KeyH') && routine.hailKeke(player.position.x, player.position.z)) {
        audio?.honk('keke', 0.45, 0.12);
        toast('🚕 Keke stopped! Walk up and press F to board.', 'friend');
      }
    }
    raiseDust(dt);
    chaseCamera(dt, look.dx !== 0 || look.dy !== 0 || tLook.dx !== 0 || tLook.dy !== 0);
    staffCars?.update(dt, clock.hours);
    fares?.update(dt, player.position);
    firstDay?.update(dt, player.position);
    housingGame?.update(dt, player.position);
    npcLife?.update(dt, clock.hours, player.position, controller.isSeated);
    interiorUse?.update(clock.hours, player.position, controller.isSeated);
    life?.update(dt, clock.hours, player.position, controller.isSeated);
    trade?.update(clock.hours, player.position, controller.isSeated);
    const isDrivingNow = drivingIn(kekes) >= 0 || drivingIn(vehicles) >= 0 || drivingIn(bikes) >= 0;
    if (ghana) {
      const speed = controller.loco.speed;
      const gAlert = ghana.step(dt, clock.hours, {
        moving: speed > 0.2 && !controller.isSeated,
        sprinting: speed > 4.2 && !controller.isSeated,
        seated: controller.isSeated,
        driving: isDrivingNow,
        indoors: world.indoors(player.position.x, player.position.z) !== null,
        x: player.position.x,
        z: player.position.z,
        phoneOpen: life?.phoneOpen ?? false,
      });
      if (gAlert.gridAlert) toast(gAlert.gridAlert, 'friend');
      if (gAlert.vitalAlert) toast(gAlert.vitalAlert);
      if (trade && !isTyping() && !cast?.talking && !firstDay?.talking && wasPressed('KeyU')) {
        const item = trade.pickUse(ghana.phoneBattery < 35);
        if (item && trade.takeOne(item.id)) {
          const r = ghana.consume(item.id);
          toast(r.message, r.ok ? 'money' : undefined);
        }
      }
    }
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
    world.lights.update(
      dt,
      clock.darkness,
      player.position,
      ghana ? (x, z, kind) => lampPowerAt(clock.hours, x, z, kind, ghana.dayOffset) : undefined,
    );
    clock.follow(camera);
    renderer.toneMappingExposure = exposure.update(dt, clock.darkness, indoorsAt?.(player.position.x, player.position.z) != null);
    // Put the anonymous people on their posts after the cars and fares have run, then draw them.
    routine?.update(dt, clock.hours, player.position);
    if (crowd && crowdView) crowdView.update(dt, crowd.agents, camera);
    if (animals && animalsView) animalsView.update(dt, animals.list, camera, daylight.sun.position, clock.darkness);
    peopleShadows?.update(standing(), daylight.sun.position, clock.darkness, camera.position);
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
        drivingIn(bikes) >= 0 ? myRide('bike', bikes, drivingIn(bikes), honking())
          : drivingIn(kekes) >= 0 ? myRide('keke', kekes, drivingIn(kekes), honking())
            : myRide('car', vehicles, drivingIn(vehicles), honking()),
        currentLifestyle(), // the room grade's status, visible on other players' name tags
      );
      network.update(dt);
    }
    social?.update(camera, { x: player.position.x, y: player.position.y, z: player.position.z, yaw: player.rotation.y });
    grass?.update(player.position.x, player.position.z);
    groundClutter?.update(player.position.x, player.position.z);
    minimap?.update(player.position.x, player.position.z, player.rotation.y, network?.remotePlayers);
    const isDriving = drivingIn(kekes) >= 0 || drivingIn(vehicles) >= 0 || drivingIn(bikes) >= 0;
    document.body.classList.toggle('ho-driving', isDriving);
    setUiActivityState({ driving: isDriving, talking: !!(cast?.talking || npcLife?.talking) });
    showPrompts();
  }
  if (sunShadows) {
    const [from, look] = [VIEW ? camera.position : player.position, camera.getWorldDirection(shadowLook)];
    sunShadows.update(dt, from.x, from.z, Math.atan2(look.x, look.z), rise);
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
