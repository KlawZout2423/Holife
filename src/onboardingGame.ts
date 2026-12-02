// A new player's first minutes, in the game: the title over the live campus (the camera circling you), the
// character creator with your own body as the preview, the welcome, then the controls card while you play. Continue
// puts you back where you were. When it's over the phone may start buzzing (lifeGame.ts `ready`), and a new player
// is handed their first lecture.
//
// onboarding.ts has the rules (pure); ui/onboarding.ts draws the screens; this joins them to the player, the camera,
// the save (save.ts) and the profile (network/identity.ts). Browser only.
import * as THREE from 'three';
import { Tutorial, tutorialSteps, titleChoices, readOnboard, writeOnboard, stagesFor, nearestSeat, arrowTo, CREATOR_AVATARS, type Stage, type OnboardState } from './onboarding.ts';
import { OnboardingView, type CreatorDraft, type TitleChoice } from './ui/onboarding.ts';
import { toast } from './ui/toast.ts';
import { getGameSave, formatPlayed } from './save.ts';
import { browserStorage } from './settings.ts';
import { AVATAR_OPTIONS, type PlayerProfile } from './network/identity.ts';
import { cleanName, MAX_NAME } from './network/protocol.ts';
import { dress, restyle, lookOf, encodeLook, decodeLook, randomPlayerLook, SKINS, TOPS, BOTTOMS, type PlayerLook } from './outfits.ts';
import { overlapsAny } from './collision.ts';
import { PLAYER_RADIUS, type PlayerController } from './player.ts';
import type { FollowCamera } from './camera.ts';
import type { WorldInfo } from './world.ts';
import type { CharacterAsset } from './character.ts';
import type { FirstDayGame } from './firstDayGame.ts';
import type { LifeGame } from './lifeGame.ts';

export interface Onboarding {
  /** Onboarding is over: the phone may offer things. */
  readonly done: boolean;
  /** A screen is up (title, creator, welcome): the player stays put. */
  readonly blocking: boolean;
  /** Each frame, after the player has moved and before the camera follows. */
  update(dt: number): void;
  /** The player's body has just been put on (main.ts loadPlayerModel): dresses it in their look. */
  dress(asset: CharacterAsset): void;
}

/** Short names for the creator's bodies. */
const LABELS: Record<string, string> = {
  casual: 'Denim jacket',
  hoodie: 'Hoodie',
  sports: 'Football kit',
  bomber: 'Bomber jacket',
  track: 'Track top',
  tee: 'Tee & jeans',
  zip: 'Zip hoodie',
  curls: 'Curls & shorts',
  fly: 'Kente tee & high-tops',
};

export function createOnboarding(o: {
  player: THREE.Object3D;
  controller: PlayerController;
  follow: FollowCamera;
  world: WorldInfo;
  profile: PlayerProfile;
  touch: boolean;
  /** ?debug, ?autowalk: no screens, the phone is free at once, nothing saved. */
  skip: boolean;
  /** ?at= put the player somewhere on purpose: Continue doesn't move them. */
  keepPlace: boolean;
  /** The name or body changed (main.ts: load the body, tell the other players, update the badge). */
  onProfile: (p: PlayerProfile, changedAvatar: boolean) => void;
  life: () => LifeGame | null;
  firstDay?: () => FirstDayGame | null;
}): Onboarding {
  const { player, controller, follow, world } = o;
  // the look they chose (kept with the profile, identity.ts), or any look until they choose one
  let look: PlayerLook = decodeLook(o.profile.look) ?? randomPlayerLook();
  let template: THREE.Object3D | null = null;
  let dressed = false;
  /** The player's body in their look: its own materials the first time, then just new colours. */
  const wear = () => {
    if (!template) return;
    if (dressed) restyle(player, lookOf(look));
    else dress(player, template, lookOf(look), true);
    dressed = true;
  };

  const onboarding: Onboarding = {
    done: true,
    blocking: false,
    update: () => {},
    dress(asset) {
      template = asset.template;
      dressed = false; // a new body, with the shared materials
      wear();
    },
  };
  if (o.skip) return onboarding;

  const storage = browserStorage();
  const state: OnboardState = readOnboard(storage);
  const save = getGameSave();
  const view = new OnboardingView();
  const mutable = onboarding as { done: boolean; blocking: boolean };
  mutable.done = false;
  mutable.blocking = true;
  view.busy(true);
  let profile = { ...o.profile };
  /** The body the player has on now (the creator swaps it as you choose). */
  let shownAvatar = o.profile.avatarIndex;
  let stages: Stage[] = [];
  let fresh = false; // a new character this time: hand them their first lecture at the end
  let tutorial: Tutorial | null = null;
  let tutorialIndex = -1;
  /** What the camera was before the title took it, given back when play starts. */
  const camera = { distance: follow.distance, pitch: follow.pitch };
  let shot: 'orbit' | 'front' | null = 'orbit';
  /** The screen size the creator's framing was set for. */
  let framed = '';
  /**
   * In the creator the body is shown in the part of the screen the panel leaves: to the left of it on a wide screen,
   * above the sheet on a phone. The camera's picture is shifted rather than the camera moved.
   */
  const frame = (on: boolean) => {
    const cam = follow.cam;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const key = on ? `${w}x${h}` : '';
    if (key === framed) return;
    framed = key;
    if (!on) {
      cam.clearViewOffset();
      return;
    }
    // The camera looks past the player's shoulder (camera.ts SHOULDER, 0.4 m at the default zoom), which puts the body
    // off to one side; the shift takes that out too.
    const side = 0.4 * THREE.MathUtils.clamp((7 - follow.distance) / (7 - 3.6), 0, 1.2);
    const half = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * (w / h); // tan of half the horizontal view
    const dx = (side / (follow.distance * half)) * (w / 2);
    const phone = (w <= 720 || matchMedia('(pointer: coarse)').matches) && h > 460;
    if (phone) cam.setViewOffset(w, h, -dx, h * 0.3, w, h);
    else cam.setViewOffset(w, h, (w > 720 ? Math.min(400, w * 0.5) / 2 : 0) - dx, 0, w, h);
  };
  follow.distance = 5.5;
  follow.pitch = 0.1;

  const remember = () => writeOnboard(storage, state);

  const next = () => {
    const stage = stages.shift();
    if (stage === 'create') create();
    else if (stage === 'welcome') welcome();
    else if (stage === 'tutorial') startTutorial();
    else finish();
  };

  const title = () => {
    const choices = titleChoices(save.previous, state);
    const played = save.previous && save.previous.played > 0 ? formatPlayed(save.previous.played) : null;
    view.title(choices, played, (c: TitleChoice) => {
      view.clear();
      stages = stagesFor(c, state);
      fresh = c !== 'continue';
      if (c === 'continue') {
        const s = save.previous;
        const at = s && !o.keepPlace ? freeSpot(world, s.x, s.z) : null;
        if (s && at) {
          player.position.set(at.x, world.ground(at.x, at.z), at.z); // on the floor (indoors it's raised, entrances.ts)
          player.rotation.y = s.yaw;
          controller.loco.heading = s.yaw; // (the controller turns the body to its heading each frame)
          follow.yaw = s.yaw;
          follow.snapTo(player.position);
        }
        save.begin(false);
      } else {
        save.begin(true);
        // A life starts again: lectures, friends, everybody's stories, and GH₵ 150 from home.
        o.life()?.reset();
        o.firstDay?.()?.reset();
      }
      next();
    });
  };

  const create = () => {
    shot = 'front';
    follow.distance = 3.3;
    follow.pitch = 0.08;
    const first = profile.name.startsWith('Guest ') ? '' : profile.name;
    // a returning student keeps their body; a new one starts as any of the students
    const avatar = state.created && CREATOR_AVATARS.includes(profile.avatarIndex) ? profile.avatarIndex : CREATOR_AVATARS[Math.floor(Math.random() * CREATOR_AVATARS.length)];
    if (avatar !== shownAvatar) setBody(avatar);
    const draft: CreatorDraft = { name: first, avatar, ...look };
    view.creator(
      draft,
      {
        avatars: CREATOR_AVATARS.map((index) => ({ index, label: LABELS[AVATAR_OPTIONS[index].id] ?? AVATAR_OPTIONS[index].name })),
        skins: SKINS,
        tops: TOPS,
        bottoms: BOTTOMS,
        maxName: MAX_NAME,
        validName: (n) => !!cleanName(n) && !/^guest\b/i.test(n.trim()),
      },
      (d) => {
        if (d.avatar !== shownAvatar) setBody(d.avatar);
        look = { skin: d.skin, top: d.top, bottom: d.bottom, dye: d.dye };
        wear();
      },
      (d) => {
        look = { skin: d.skin, top: d.top, bottom: d.bottom, dye: d.dye };
        wear();
        const name = cleanName(d.name) ?? profile.name;
        const changed = d.avatar !== shownAvatar;
        shownAvatar = d.avatar;
        profile = { name, avatarIndex: d.avatar, look: encodeLook(look) }; // saved, and sent to the other players
        o.onProfile(profile, changed);
        state.created = true;
        remember();
        view.clear();
        next();
      },
      () => {
        const l = randomPlayerLook();
        const a = CREATOR_AVATARS[Math.floor(Math.random() * CREATOR_AVATARS.length)];
        return { name: '', avatar: a, ...l };
      },
    );
  };

  /** Changes the body during the creator (the preview), without saving the profile yet. */
  const setBody = (index: number) => {
    shownAvatar = index;
    profile = { ...profile, avatarIndex: index };
    o.onProfile({ ...profile }, true);
  };

  const welcome = () => {
    shot = 'orbit';
    frame(false);
    follow.distance = 4;
    follow.pitch = 0.12;
    const hasTutorial = stages.includes('tutorial');
    view.welcome(
      profile.name,
      hasTutorial,
      () => {
        view.clear();
        next();
      },
      () => {
        state.tutorial = 'skipped';
        remember();
        stages = stages.filter((s) => s !== 'tutorial');
        view.clear();
        next();
      },
    );
  };

  const play = () => {
    // the camera back where it was, behind the player
    shot = null;
    frame(false);
    mutable.blocking = false;
    view.busy(false);
    follow.distance = camera.distance;
    follow.pitch = camera.pitch;
    follow.yaw = player.rotation.y;
  };

  const startTutorial = () => {
    play();
    tutorial = new Tutorial(tutorialSteps(o.touch));
    tutorialIndex = 0;
    view.tutorial(() => {
      tutorial?.skip();
      state.tutorial = 'skipped';
      remember();
      view.endTutorial();
      tutorial = null;
      next();
    });
  };

  const finish = () => {
    if (mutable.blocking) play(); // (after the tutorial they're already playing: leave the camera be)
    if (mutable.done) return;
    mutable.done = true;
    view.clear();
    if (!fresh) return;
    const fd = o.firstDay?.();
    if (fd) {
      fd.start();
    } else {
      setTimeout(() => {
        toast('Your phone will buzz with lectures, friends and keke rides. Press P to check it.', 'class');
        o.life()?.firstMission();
      }, 1200);
    }
  };

  // What the tutorial can't see from the player: the map opened, a wave or an emote.
  const typing = () => {
    const a = document.activeElement as HTMLElement | null;
    return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable);
  };
  window.addEventListener('keydown', (e) => {
    if (!tutorial || e.ctrlKey || e.metaKey || e.altKey || typing()) return;
    if (e.code === 'KeyM') tutorial.press('map');
    else if (e.code === 'KeyG' || /^(?:Digit|Numpad)[0-9]$/.test(e.code)) tutorial.press('wave'); // any emote key
  });
  document.addEventListener(
    'click',
    (e) => {
      const t = e.target as HTMLElement | null;
      if (!tutorial || !t?.closest) return;
      if (t.closest('#ho-minimap-container')) tutorial.press('map');
      else if (t.closest('.ho-tray-btn')) tutorial.press('wave');
    },
    true,
  );
  // Saving: every few seconds while playing (save.ts), and as the page goes.
  window.addEventListener('pagehide', () => save.flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') save.flush();
  });

  onboarding.update = (dt: number) => {
    if (shot === 'orbit') follow.yaw += dt * 0.12;
    if (shot === 'front') frame(true);
    if (shot === 'front') follow.yaw += Math.atan2(Math.sin(player.rotation.y + Math.PI - follow.yaw), Math.cos(player.rotation.y + Math.PI - follow.yaw)) * Math.min(1, dt * 4);
    if (save.running && !mutable.blocking) save.track(player.position.x, player.position.z, player.rotation.y, dt);
    if (!tutorial) return;
    const speed = controller.loco.speed;
    const ticked = tutorial.update({ yaw: follow.yaw, x: player.position.x, z: player.position.z, speed, seated: controller.isSeated }, dt);
    if (ticked) {
      const steps = tutorial.steps;
      toast(`✓ ${steps.find((s) => s.id === ticked)?.title ?? ''}`, 'achieve');
      tutorialIndex++;
    }
    if (tutorial.done) {
      state.tutorial = 'done';
      remember();
      view.endTutorial();
      tutorial = null;
      toast("You've got the basics. Ho is yours.", 'big');
      next();
      return;
    }
    let extra = '';
    if (tutorial.current?.id === 'sit') {
      const s = nearestSeat(world.seats, player.position.x, player.position.z);
      if (s && s.distance > 2) extra = `Nearest seat ${arrowTo(s.seat.x - player.position.x, s.seat.z - player.position.z, follow.yaw)} ${Math.round(s.distance)} m`;
    }
    view.step(tutorial.steps, tutorialIndex, tutorial.progress, extra, !!ticked);
  };

  title();
  return onboarding;
}

/**
 * The nearest spot to (x, z) the player can stand on, within a few metres (saved sat in a keke, the spot is in the
 * keke), or null.
 */
function freeSpot(world: WorldInfo, x: number, z: number): { x: number; z: number } | null {
  if (placeable(world, x, z)) return { x, z };
  for (let r = 0.6; r <= 4; r += 0.4) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (placeable(world, px, pz)) return { x: px, z: pz };
    }
  }
  return null;
}

/** Somewhere the player can stand: in the world and not inside anything. */
function placeable(world: WorldInfo, x: number, z: number): boolean {
  const b = world.bounds;
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && !overlapsAny(x, z, PLAYER_RADIUS, world.colliders) && !world.walls.overlaps(x, z, PLAYER_RADIUS);
}
