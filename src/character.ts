import * as THREE from 'three';
import { createGLTFLoader } from './assets/gltfLoader.ts';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { CLIMB_UP } from './jump.ts';
import { GAIT_SPEED, angleTo } from './locomotion.ts';
import { registerStage1Material } from './scene/stage1Materials.ts';

/**
 * The player's body: Microsoft Rocketbox "Male_Adult_12" (MIT, see public/models/LICENSE-Microsoft-Rocketbox.txt),
 * 6.7k triangles, with five Rocketbox clips baked in place: Idle, Walk, Run (a jog), Sprint and Sit (seated on a
 * chair). Built outside this repo by HoLife-rocketbox-spike/tools/build_glb.py.
 */
export const CHARACTER_URL = 'models/male_adult_12.glb';
/** [guess] How much of the sky photo's light (scene/stage1Materials.ts) falls on people: enough to see a face in shade. */
const SKY_FILL = 1;

export type Clip = 'Idle' | 'Walk' | 'Run' | 'Sprint' | 'Sit';
type Moving = 'Walk' | 'Run' | 'Sprint';
const MOVING: readonly Moving[] = ['Walk', 'Run', 'Sprint'];
const CLIPS: readonly Clip[] = ['Idle', 'Walk', 'Run', 'Sprint', 'Sit'];

/** Animation-only GLB baked from the downloaded Mixamo FBXs by tools/mixamo/bake_anims.py. */
export const GESTURE_URL = 'models/anim/mixamo-extra.glb';
/** The 27–28 November vehicle/sleep clips, baked onto the same Rocketbox rig by tools/mixamo/bake_vehicle_anims.py. */
export const VEHICLE_GESTURE_URL = 'models/anim/mixamo-drive.glb';
/** The emotes cycled by /?gestures=1 (keys 7–0 use a smaller list in bodyEmotes.ts). */
export const GESTURE_ORDER = ['Sit2', 'BackStep', 'PickFruit', 'JumpDown', 'SitPose', 'Bboy', 'Boxing', 'Dying',
  'StandPose', 'Uppercut', 'Taunt'] as const;
/**
 * Game-state clips, not debug emotes: entering/exiting a car, its driver's held pose and horn, and two sleep poses.
 * The sleep clips wait for a real lying-down state (there isn't one yet), so nothing plays them automatically.
 */
export const VEHICLE_GESTURE_ORDER = ['Entering Car', 'Exiting Car', 'Driving', 'Honking Horn',
  'Sleeping Idle', 'Laying Sleeping'] as const;
/** The 29 November downloads, baked onto the same rig by tools/mixamo/bake_anims.py (set `life`). */
export const LIFE_GESTURE_URL = 'models/anim/mixamo-life.glb';
/**
 * Moves for every body (BORROWED_MOVES: talk, wave, the running jump, the climb), conversation gestures, sitting,
 * being hit, and dances. In the bundle's order.
 */
export const LIFE_GESTURE_ORDER = ['Jumping', 'JumpDown2', 'ClimbUp', 'Talking', 'Waving', 'Acknowledging', 'HeadGesture',
  'HappyHand', 'Dismissing', 'Pointing', 'Counting', 'FistPump', 'Terrified', 'SeatedIdle', 'SeatedDodge', 'HitLight',
  'HitHead', 'FallFlat', 'Punching', 'MmaKick', 'RunToStop', 'TurnRight90', 'Flair', 'BreakReady', 'BreakFreeze',
  'BreakEnd'] as const;
export type EmoteGesture = typeof GESTURE_ORDER[number];
export type LifeGesture = typeof LIFE_GESTURE_ORDER[number];
export type Gesture = EmoteGesture | typeof VEHICLE_GESTURE_ORDER[number] | LifeGesture;
const ALL_GESTURES: readonly string[] = [...GESTURE_ORDER, ...VEHICLE_GESTURE_ORDER, ...LIFE_GESTURE_ORDER];
/** Seconds to crossfade a one-shot gesture in and out. */
export const GESTURE_FADE = 0.15;
/** A clip shorter than this (the two 2-frame poses) is held long enough to be seen at 30 FPS. */
export const MIN_GESTURE_TIME = 0.1;
/** A gesture (a held pose too) gives way, fading out, once the body walks off: `after` s in, faster than `speed` m/s. */
export const GESTURE_YIELD = { speed: 0.5, after: 0.3 };
/** Fastest root motion still taken for walking. A one-frame jump past this is a collision push-out, not a step. */
const MAX_ANIMATED_ROOT_SPEED = GAIT_SPEED.sprint * 2;
/** Bones whose offsets tell the skeleton the gestures were baked on (Rocketbox's biped: bones along +x) from others. */
const RIG_PROBES = ['Bip01_Spine', 'Bip01_L_Calf', 'Bip01_L_UpperArm'];

/**
 * Moves a model can carry in its own GLB beside the core clips, on its own rig: the 'fly' student
 * (models/fly_male_01.glb, built by HoLife-rocketbox-spike/tools/fly_c_anims.py) has them all. A body whose model
 * lacks one just doesn't play it.
 */
export const MOVES = ['Wave', 'Talk', 'Handshake', 'Dance', 'JumpUp', 'Fall', 'Land', 'Climb'] as const;
export type Move = typeof MOVES[number];

/**
 * The moves a body without its own borrows from the life bundle (only the custom 'fly' student has its own): the clip,
 * and the part of it (s) when only some is wanted. [bake] The jump is Mixamo "Jumping Down (2)", cut into the rise out
 * of its crouch (JumpUp), the upright stretch in the air (Fall) and the landing on bent knees (Land; the clip goes on
 * down to one knee, too much for a hop), as the fly student's are. Not its "Jumping", whatever the name: that is a vault over one hand, the body on its side in mid-air
 * (tests/borrowedMoves.test.ts measures it). The climb is cut where it stands
 * still (jump.ts CLIMB_UP). Handshake and Dance have no clip to borrow yet: the dances are body emotes (bodyEmotes.ts).
 */
export const BORROWED_MOVES: Partial<Record<Move, { readonly clip: LifeGesture; readonly from?: number; readonly to?: number }>> = {
  Talk: { clip: 'Talking' },
  Wave: { clip: 'Waving' },
  JumpUp: { clip: 'JumpDown2', from: 0.63, to: 0.8 },
  Fall: { clip: 'JumpDown2', from: 0.8, to: 1.3 },
  Land: { clip: 'JumpDown2', from: 1.3, to: 1.48 },
  Climb: { clip: 'ClimbUp', from: 0, to: CLIMB_UP.duration },
};

/** Cut clips, shared by every body that borrows them: by source clip, then by the cut's name. */
const cuts = new WeakMap<THREE.AnimationClip, Map<string, THREE.AnimationClip>>();

/**
 * The part of `clip` from `from` to `to` seconds, as a clip of its own starting at 0: every track sampled exactly at
 * both ends (so the cut is as long as asked) with its keys in between. The source's userData (its rig) is kept.
 */
export function cutClip(clip: THREE.AnimationClip, from: number, to: number, name: string): THREE.AnimationClip {
  let byName = cuts.get(clip);
  if (!byName) cuts.set(clip, (byName = new Map()));
  const key = `${name}:${from}:${to}`;
  const have = byName.get(key);
  if (have) return have;
  const tracks = clip.tracks.map((t) => {
    const size = t.getValueSize();
    // (three sets createInterpolant on every track at runtime; its types leave it out)
    const it = (t as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant();
    const times = [from, ...Array.from(t.times).filter((x) => x > from + 1e-6 && x < to - 1e-6), to];
    const values = new Float32Array(times.length * size);
    times.forEach((x, i) => values.set(it.evaluate(x) as ArrayLike<number>, i * size));
    const Track = t.constructor as new (name: string, times: number[], values: Float32Array) => THREE.KeyframeTrack;
    return new Track(t.name, times.map((x) => x - from), values);
  });
  const cut = new THREE.AnimationClip(name, to - from, tracks);
  cut.userData = { ...clip.userData };
  byName.set(key, cut);
  return cut;
}
/** Seconds a move eases in over what was playing (and out again), unless it is played with its own. */
export const MOVE_FADE = 0.2;

/** How to play a move: looped (Talk, Dance) or once; how fast; from where (0..1 of the clip); how soon it's in. */
export interface MoveOptions {
  loop?: boolean;
  speed?: number;
  from?: number;
  fade?: number;
  /** Played out, keep its last frame until the next move (JumpUp until take-off, Fall until the ground). */
  hold?: boolean;
}

/** The tee's hem bones on the fly model: front, left, back, right panels below the waist. */
const HEM_BONES = ['hem_f', 'hem_l', 'hem_b', 'hem_r'];
/** A hem panel swings like a 15 cm pendulum, √(g / 0.15) ≈ 8 rad/s; cloth damps it fast. */
const HEM_OMEGA = 8;
const HEM_ZETA = 0.35;
/** How far a panel swings out at most (radians), and how far it floats up in free fall. */
const HEM_MAX = 0.9;
const HEM_FLOAT = 0.35;

/** One step of a damped spring (a hem panel swinging out by x radians, toward `target`), steady at any frame time. */
export function springStep(s: { x: number; v: number }, target: number, dt: number, omega = HEM_OMEGA, zeta = HEM_ZETA): void {
  let left = Math.min(dt, 0.1); // a hitch is not a shove
  while (left > 1e-6) {
    const h = Math.min(left, 1 / 120);
    s.v += (omega * omega * (target - s.x) - 2 * zeta * omega * s.v) * h;
    s.x += s.v * h;
    left -= h;
  }
}

/** Weight of a one-shot gesture at `time`: fade in, hold, fade out. Short poses shrink the fade to fit. */
export function gestureBlend(time: number, duration: number, fade = GESTURE_FADE): number {
  if (duration <= 0) return 0;
  const f = Math.min(fade, duration / 2);
  if (f <= 0) return 0;
  const t = THREE.MathUtils.clamp(time, 0, duration);
  return THREE.MathUtils.clamp(Math.min(t, duration - t) / f, 0, 1);
}

/** Has a one-shot clip reached its end? A gesture cannot be replayed until this is true. */
export function oneShotDone(time: number, duration: number): boolean {
  return time >= duration;
}

/**
 * Keeps what a baked gesture can play on any Rocketbox body: every rotation and the pelvis's travel. The other
 * translations are the bundle avatar's own bone lengths (a woman playing them would get a man's arms and legs) and
 * the scales are all 1, so they go: two thirds of the tracks. The probe bones' offsets are kept in `userData.rig`, the
 * skeleton the clip was baked on, for gestureRigFits.
 */
export function trimGestureTracks(clip: THREE.AnimationClip): THREE.AnimationClip {
  const rig: Record<string, number[]> = {};
  clip.tracks = clip.tracks.filter((t) => {
    const dot = t.name.lastIndexOf('.');
    const node = t.name.slice(0, dot);
    const prop = t.name.slice(dot + 1);
    if (prop === 'position' && RIG_PROBES.includes(node)) rig[node] = Array.from(t.values.slice(0, 3));
    return prop === 'quaternion' || (prop === 'position' && node === 'Bip01_Pelvis');
  });
  if (Object.keys(rig).length) clip.userData.rig = rig;
  return clip;
}

/**
 * Is `model`'s skeleton the kind a gesture was baked on (`rig`, trimGestureTracks)? The same bones, each pointing the
 * same way from its parent: every Rocketbox body, a man's or a woman's, but not a Mixamo body with Bip01 names on
 * Mixamo bones, nor the custom player's rig. A clip that names no rig fits anything.
 */
export function gestureRigFits(rig: Readonly<Record<string, readonly number[]>> | undefined, model: THREE.Object3D): boolean {
  if (!rig) return true;
  const want = new THREE.Vector3();
  const have = new THREE.Vector3();
  for (const [name, off] of Object.entries(rig)) {
    const b = bone(model, name);
    if (!b) return false;
    want.fromArray(off as number[]);
    have.copy(b.position);
    if (want.lengthSq() < 1e-12 || have.lengthSq() < 1e-12) return want.lengthSq() < 1e-12 && have.lengthSq() < 1e-12;
    if (want.normalize().dot(have.normalize()) < 0.9) return false;
  }
  return true;
}

/** Metres the hips travel in one cycle of each clip, measured when the clips were baked (build_glb.py's drift). */
export const STRIDE: Record<Moving, number> = { Walk: 1.214, Run: 2.112, Sprint: 3.504 };

/** The speed at which each clip plays on its own: the gait speeds, so a walk shows the walk and a jog the jog. */
const NODE: Record<Moving, number> = { Walk: GAIT_SPEED.walk, Run: GAIT_SPEED.jog, Sprint: GAIT_SPEED.sprint };

export type Weights = Record<'Idle' | Moving, number>;

/** How much of each clip to show at a ground speed: neighbouring clips cross over between their speeds. Sums to 1. */
export function locomotionWeights(speed: number): Weights {
  const w: Weights = { Idle: 0, Walk: 0, Run: 0, Sprint: 0 };
  const between = (a: keyof Weights, b: keyof Weights, lo: number, hi: number) => {
    const t = (speed - lo) / (hi - lo);
    w[a] = 1 - t;
    w[b] = t;
  };
  if (speed <= 0) w.Idle = 1;
  else if (speed < NODE.Walk) between('Idle', 'Walk', 0, NODE.Walk);
  else if (speed < NODE.Run) between('Walk', 'Run', NODE.Walk, NODE.Run);
  else if (speed < NODE.Sprint) between('Run', 'Sprint', NODE.Run, NODE.Sprint);
  else w.Sprint = 1;
  return w;
}

/**
 * Cycles per second that keep the feet planted at `speed`: each moving clip's stride, blended by its weight.
 * The walk, jog and sprint all run on this one clock, so they stay in step while they cross over. `strides` are
 * the model's own (the women's clips cover more ground per cycle than the men's).
 */
export function cycleRate(speed: number, w: Weights, strides: Readonly<Record<Moving, number>> = STRIDE): number {
  let moving = 0;
  let stride = 0;
  for (const c of MOVING) {
    moving += w[c];
    stride += w[c] * strides[c];
  }
  return moving > 0 ? (speed * moving) / stride : 0;
}

/**
 * Did a foot strike the ground as the cycle went from `prev` to `next` (both 0..1)? The clips are lined up so the
 * left foot is furthest forward, i.e. landing, at phase 0 (see `footfall`), and the right half a cycle later.
 */
export function footstrike(prev: number, next: number): boolean {
  return next < prev || (prev < 0.5 && next >= 0.5);
}

/** Everything one loaded character model needs, shared by every character that wears it. */
export interface CharacterAsset {
  readonly template: THREE.Object3D;
  readonly clips: ReadonlyMap<Clip, THREE.AnimationClip>;
  /** The model's own moves (MOVES), if it has any. */
  readonly moves?: ReadonlyMap<Move, THREE.AnimationClip>;
  /** Where in each moving clip's cycle (0..1) the left foot is furthest forward, so the clips can be lined up. */
  readonly footfall: Readonly<Record<Moving, number>>;
  /** The hips while seated, in the character's own frame (front -Z, feet on y 0). */
  readonly sitHips: THREE.Vector3;
  /** Metres per cycle of its walk, jog and sprint clips (build_glb.py's pelvis drift). */
  readonly stride: Readonly<Record<Moving, number>>;
  /** For ducking under a low roof; without it the body never ducks. */
  readonly duck?: DuckFit;
  /** The ankles standing still (left, right), in the character's frame (front -Z, right +X, feet on y 0). */
  readonly stance?: readonly [THREE.Vector3, THREE.Vector3];
}

const assets = new Map<string, Promise<CharacterAsset>>();
const gestureAssets = new Map<string, Promise<ReadonlyMap<Gesture, THREE.AnimationClip>>>();

/**
 * Loads the baked Mixamo clips once, however many characters use them. The bundle has no mesh: only its named
 * AnimationClips are kept, and they drive the bones of whichever character plays them.
 */
export function loadGestures(url = GESTURE_URL): Promise<ReadonlyMap<Gesture, THREE.AnimationClip>> {
  let p = gestureAssets.get(url);
  if (!p) {
    p = createGLTFLoader().loadAsync(url).then((gltf) => {
      const clips = new Map<Gesture, THREE.AnimationClip>();
      const shifted = new Set<ArrayLike<number>>();
      for (const clip of gltf.animations) {
        if (!ALL_GESTURES.includes(clip.name)) continue;
        clips.set(clip.name as Gesture, trimGestureTracks(startAtZero(clip, shifted)));
      }
      return clips;
    });
    gestureAssets.set(url, p);
  }
  return p;
}

/**
 * The emote bundle, the vehicle/sleep bundle and the life bundle, in one map (a clip with the same name would win from
 * the later one). One that fails to load leaves the others: a body without the life bundle just borrows nothing.
 */
export async function loadAllGestures(): Promise<ReadonlyMap<Gesture, THREE.AnimationClip>> {
  const all = await Promise.allSettled([loadGestures(), loadGestures(VEHICLE_GESTURE_URL), loadGestures(LIFE_GESTURE_URL)]);
  const ok = all.flatMap((r) => (r.status === 'fulfilled' ? [...r.value] : []));
  if (!ok.length && all[0].status === 'rejected') throw all[0].reason;
  return new Map(ok);
}

/**
 * Loads a character model once, however many characters wear it. Rejects if the file can't be loaded. `stride` is
 * how far its clips travel per cycle, from the build report; the men's clips (STRIDE) unless given.
 */
export function loadCharacter(url = CHARACTER_URL, anisotropy = 1, stride: Readonly<Record<Moving, number>> = STRIDE): Promise<CharacterAsset> {
  let p = assets.get(url);
  if (!p) {
    p = createGLTFLoader()
      .loadAsync(url)
      .then((gltf) => prepare(gltf.scene, gltf.animations, anisotropy, stride))
      .catch((err) => {
        assets.delete(url);
        throw err;
      });
    assets.set(url, p);
  }
  return p;
}

function prepare(scene: THREE.Object3D, animations: THREE.AnimationClip[], anisotropy: number, stride: Readonly<Record<Moving, number>>): CharacterAsset {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Skinned meshes keep their bind-pose bounds, which don't follow the animation; never cull a character.
    mesh.frustumCulled = false;
    for (const m of [mesh.material].flat() as THREE.MeshStandardMaterial[]) {
      for (const t of [m.map, m.normalMap]) if (t) t.anisotropy = anisotropy; // sharper at a glancing angle
      // Lit by the sky all round, not just the sun and the hemisphere light, so faces read from every side.
      if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
        m.envMapIntensity = SKY_FILL;
        m.roughness = Math.max(m.roughness, 0.6); // skin and cloth: no mirror shine from the sky
        registerStage1Material(m);
      }
    }
  });
  const clips = new Map<Clip, THREE.AnimationClip>();
  const moves = new Map<Move, THREE.AnimationClip>();
  const shifted = new Set<ArrayLike<number>>();
  for (const clip of animations) {
    if ((CLIPS as readonly string[]).includes(clip.name)) clips.set(clip.name as Clip, startAtZero(clip, shifted));
    else if ((MOVES as readonly string[]).includes(clip.name)) moves.set(clip.name as Move, startAtZero(clip, shifted));
  }
  return { template: scene, clips, moves, stride, ...measure(scene, clips) };
}

/**
 * The exporter starts every clip at frame 1 (1/30 s), so three.js would hold the first pose for a frame on every
 * loop: a small hitch in each step. Move every key 1/30 s earlier. GLTFLoader gives every track that shares a
 * sampler input the SAME times array, so each array is moved once (KeyframeTrack.shift would move a shared one
 * once per track); `shifted` remembers which have been done, across clips.
 */
export function startAtZero(clip: THREE.AnimationClip, shifted = new Set<ArrayLike<number>>()): THREE.AnimationClip {
  let t0 = Infinity;
  for (const track of clip.tracks) if (!shifted.has(track.times)) t0 = Math.min(t0, track.times[0]);
  if (t0 > 0 && Number.isFinite(t0)) {
    for (const track of clip.tracks) {
      if (shifted.has(track.times)) continue;
      shifted.add(track.times);
      for (let i = 0; i < track.times.length; i++) track.times[i] -= t0;
    }
  }
  clip.resetDuration();
  return clip;
}

const boneName = (name: string) => [name, name.replace(/ /g, '_')];
function bone(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  for (const n of boneName(name)) {
    const b = root.getObjectByName(n);
    if (b) return b;
  }
  return undefined;
}

/** Plays each clip on a copy of the model to find where the feet fall and where the hips sit. */
function measure(scene: THREE.Object3D, clips: ReadonlyMap<Clip, THREE.AnimationClip>): Pick<CharacterAsset, 'footfall' | 'sitHips' | 'duck' | 'stance'> {
  const footfall: Record<Moving, number> = { Walk: 0, Run: 0, Sprint: 0 };
  const sitHips = new THREE.Vector3(0, 0.55, 0.05);
  const frame = new THREE.Group();
  const probe = cloneSkinned(scene);
  probe.rotation.y = Math.PI; // as worn: the model faces +Z, a character's front is -Z
  frame.add(probe);
  // Support both Rocketbox ('Bip01 L Foot') and MPFB game_engine rig ('foot_l') naming
  const foot = bone(probe, 'Bip01 L Foot') ?? bone(probe, 'foot_l');
  const hips = bone(probe, 'Bip01 Pelvis') ?? bone(probe, 'pelvis');
  const mixer = new THREE.AnimationMixer(probe);
  const v = new THREE.Vector3();
  const pose = (clip: THREE.AnimationClip, t: number) => {
    const a = mixer.clipAction(clip);
    a.play();
    a.time = t;
    mixer.update(0);
    frame.updateMatrixWorld(true);
    return a;
  };
  for (const c of MOVING) {
    const clip = clips.get(c);
    if (!clip || !foot) continue;
    let best = Infinity;
    const N = 60;
    for (let i = 0; i < N; i++) {
      pose(clip, (i / N) * clip.duration);
      foot.getWorldPosition(v);
      if (v.z < best) {
        best = v.z; // furthest forward is the most negative z
        footfall[c] = i / N;
      }
    }
    mixer.clipAction(clip).stop();
  }
  const sit = clips.get('Sit');
  if (sit && hips) {
    pose(sit, 0);
    hips.getWorldPosition(sitHips);
    mixer.clipAction(sit).stop();
  }
  const idle = clips.get('Idle');
  const rFoot = bone(probe, 'Bip01 R Foot') ?? bone(probe, 'foot_r');
  let stance: [THREE.Vector3, THREE.Vector3] | undefined;
  if (idle && foot && rFoot) {
    pose(idle, 0);
    stance = [foot.getWorldPosition(new THREE.Vector3()), rFoot.getWorldPosition(new THREE.Vector3())];
  }
  return { footfall, sitHips, stance, duck: measureDuck(probe, frame, idle, pose) };
}

/** Standing still: where the top of the head is (the skin's highest point), and how far full duck brings it down. */
function measureDuck(
  probe: THREE.Object3D,
  frame: THREE.Object3D,
  idle: THREE.AnimationClip | undefined,
  pose: (clip: THREE.AnimationClip, t: number) => THREE.AnimationAction,
): DuckFit | undefined {
  const rig = duckRig(probe);
  if (!rig || !idle) return undefined;
  pose(idle, 0);
  let top = -Infinity;
  const box = new THREE.Box3();
  probe.traverse((o) => {
    const skinned = o as THREE.SkinnedMesh;
    if (!skinned.isSkinnedMesh) return;
    skinned.computeBoundingBox(); // with the bones as posed
    top = Math.max(top, box.copy(skinned.boundingBox!).applyMatrix4(skinned.matrixWorld).max.y);
  });
  if (!Number.isFinite(top)) return undefined;
  const at = rig.head.getWorldPosition(new THREE.Vector3());
  const crown = rig.head.worldToLocal(new THREE.Vector3(at.x, top, at.z));
  const before = headTop(rig, crown, new THREE.Vector3()).y;
  reshape(rig, frame, 1, 1, -DUCK_DROP, [0, 0]);
  const depth = before - headTop(rig, crown, new THREE.Vector3()).y;
  frame.position.y = 0;
  return depth > 0.1 ? { crown, depth } : undefined;
}

const SIT_FADE = 0.5; // seconds to settle into the seat or get up out of it
const MAX_LEAN = 0.2; // radians (about 11°) leaning into a turn
/** Height of the ankle joint over the sole: Rocketbox's foot bone stands 0.104 m up on flat ground. */
const ANKLE = 0.1;
/** [guess] Ankles standing still, before a model has measured its own (character frame: front -Z, right +X). */
const DEFAULT_STANCE: readonly [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(-0.1, 0.105, 0), new THREE.Vector3(0.1, 0.105, 0)];

interface LegBones {
  readonly thigh: THREE.Object3D;
  readonly calf: THREE.Object3D;
  readonly foot: THREE.Object3D;
}

interface FootPlant {
  planted: boolean;
  readonly worldPos: THREE.Vector3;
  weight: number;
}

// Reusable scratch objects for Two-Bone IK to prevent GC allocations during animation
const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _pC = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _targetDirNorm = new THREE.Vector3();
const _effectiveTarget = new THREE.Vector3();
const _curAB = new THREE.Vector3();
const _curPole = new THREE.Vector3();
const _planeNormal = new THREE.Vector3();
const _bendDir = new THREE.Vector3();
const _desiredKnee = new THREE.Vector3();
const _desiredAB = new THREE.Vector3();
const _desiredBC = new THREE.Vector3();
const _curBC_new = new THREE.Vector3();
const _q0World = new THREE.Quaternion();
const _pQ0 = new THREE.Quaternion();
const _q1World = new THREE.Quaternion();
const _pQ1 = new THREE.Quaternion();
const _q0Orig = new THREE.Quaternion();
const _q1Orig = new THREE.Quaternion();
const _targetQ0 = new THREE.Quaternion();
const _targetQ1 = new THREE.Quaternion();
const _footTarget = new THREE.Vector3();

/**
 * Analytical Two-Bone IK solver for leg bones (Thigh -> Calf -> Foot).
 * Keeps the planted foot stationary in world space during stance phase.
 */
function solveTwoBoneIK(
  bone0: THREE.Object3D,
  bone1: THREE.Object3D,
  bone2: THREE.Object3D,
  targetWorld: THREE.Vector3,
  weight: number,
  rootFrame: THREE.Object3D,
  /** Which way the middle joint should bend (a knee: forward), or undefined for the way it's bent now. */
  pole?: THREE.Vector3,
): void {
  if (weight <= 0) return;
  _q0Orig.copy(bone0.quaternion);
  _q1Orig.copy(bone1.quaternion);

  bone0.getWorldPosition(_pA);
  bone1.getWorldPosition(_pB);
  bone2.getWorldPosition(_pC);

  const len0 = _pA.distanceTo(_pB);
  const len1 = _pB.distanceTo(_pC);
  const maxReach = (len0 + len1) * 0.9995;
  const minReach = Math.abs(len0 - len1) * 1.0005;

  _toTarget.subVectors(targetWorld, _pA);
  let dist = _toTarget.length();
  dist = THREE.MathUtils.clamp(dist, minReach, maxReach);
  _targetDirNorm.copy(_toTarget).normalize();
  _effectiveTarget.copy(_pA).addScaledVector(_targetDirNorm, dist);

  _curAB.subVectors(_pB, _pA).normalize();
  // the bend's way: as asked, or as the joint is bent now (unstable when the limb is nearly straight)
  if (pole) _curPole.copy(pole);
  else _curPole.subVectors(_pB, _pA);
  _planeNormal.crossVectors(_targetDirNorm, _curPole);
  if (_planeNormal.lengthSq() < 1e-6) _planeNormal.set(1, 0, 0);
  else _planeNormal.normalize();

  _bendDir.crossVectors(_planeNormal, _targetDirNorm).normalize();
  if (_bendDir.dot(_curPole) < 0) _bendDir.negate();

  const cosAlpha = THREE.MathUtils.clamp((len0 * len0 + dist * dist - len1 * len1) / (2 * len0 * dist), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  _desiredKnee.copy(_pA).addScaledVector(_targetDirNorm, len0 * cosAlpha).addScaledVector(_bendDir, len0 * sinAlpha);
  _desiredAB.subVectors(_desiredKnee, _pA).normalize();
  _desiredBC.subVectors(_effectiveTarget, _desiredKnee).normalize();

  // Rotate thigh
  _q0World.setFromUnitVectors(_curAB, _desiredAB);
  bone0.parent?.getWorldQuaternion(_pQ0);
  bone0.quaternion.premultiply(_pQ0.clone().invert().multiply(_q0World).multiply(_pQ0));
  rootFrame.updateMatrixWorld(true);

  // Rotate calf
  bone1.getWorldPosition(_pB);
  bone2.getWorldPosition(_pC);
  _curBC_new.subVectors(_pC, _pB).normalize();

  _q1World.setFromUnitVectors(_curBC_new, _desiredBC);
  bone1.parent?.getWorldQuaternion(_pQ1);
  bone1.quaternion.premultiply(_pQ1.clone().invert().multiply(_q1World).multiply(_pQ1));

  if (weight < 1.0) {
    _targetQ0.copy(bone0.quaternion);
    _targetQ1.copy(bone1.quaternion);
    bone0.quaternion.copy(_q0Orig).slerp(_targetQ0, weight);
    bone1.quaternion.copy(_q1Orig).slerp(_targetQ1, weight);
  }
  rootFrame.updateMatrixWorld(true);
}

// --- holding on: a hand closed round a handlebar --------------------------------------------------------------------
// The clips have no grip: seated, the hands lie open, so on a keke's bars they hovered flat. Each finger is bent on
// the way it already curls in the pose it's in (any rig: Rocketbox's Bip01 and MPFB's index_01_l bend on different
// local axes), a little each joint, after the arm has reached the bar.

/**
 * [guess] How far each finger joint closes round a keke's grip (about 35 mm of rubber) beyond the clip's pose, rad:
 * knuckle, middle, tip; the thumb's (its base is left as the clip has it); and how much of the wrist-to-knuckles
 * length the wrist is drawn back off the grip, so the bar lies in the closed fingers, not in the wrist; and the way
 * the fingers point from the wrist, as much forward and down (onTheGrip).
 */
export const GRIP = { finger: [0.85, 1.1, 0.7], thumb: [0, 0.45, 0.5], palm: 1, reach: [0.85, 0.5] };

/** One finger joint closing: the axis (its own frame) it bends on and how far, and its rotation before and after. */
interface GripJoint {
  bone: THREE.Object3D;
  axis: THREE.Vector3;
  angle: number;
  base: THREE.Quaternion;
  written: THREE.Quaternion;
}

/** A hand's fingers (each a chain from the knuckle out), its thumb, and the joints that close, once worked out. */
interface Hand {
  fingers: THREE.Object3D[][];
  thumb: THREE.Object3D[];
  /** The middle finger's knuckle: where the bar goes. */
  knuckle: THREE.Object3D;
  joints: GripJoint[] | null;
  holding: boolean;
}

function handOf(model: THREE.Object3D, side: 'L' | 'R', s: 'l' | 'r'): Hand | null {
  const chain = (names: string[]) => names.map((n) => bone(model, n)).filter((b): b is THREE.Object3D => !!b);
  const bip = (i: number) => chain([`Bip01 ${side} Finger${i}`, `Bip01 ${side} Finger${i}1`, `Bip01 ${side} Finger${i}2`]);
  const mpfb = (n: string) => chain([`${n}_01_${s}`, `${n}_02_${s}`, `${n}_03_${s}`]);
  let thumb = bip(0);
  let fingers = [1, 2, 3, 4].map(bip);
  if (fingers.every((f) => f.length < 2)) {
    thumb = mpfb('thumb');
    fingers = ['index', 'middle', 'ring', 'pinky'].map(mpfb);
  }
  fingers = fingers.filter((f) => f.length >= 2);
  if (!fingers.length) return null;
  return { fingers, thumb, knuckle: fingers[Math.min(1, fingers.length - 1)][0], joints: null, holding: false };
}

/** The way a chain of joints curls now (in the world), summed over its bends; near zero if it's held straight. */
function bendOf(chain: readonly THREE.Object3D[]): THREE.Vector3 {
  const pts = chain.map((b) => b.getWorldPosition(new THREE.Vector3()));
  const tip = chain[chain.length - 1].children.find((c) => c.position.lengthSq() > 1e-8);
  if (tip) pts.push(tip.getWorldPosition(new THREE.Vector3()));
  const out = new THREE.Vector3();
  for (let k = 0; k + 2 < pts.length; k++) {
    const d1 = pts[k + 1].clone().sub(pts[k]).normalize();
    const d2 = pts[k + 2].clone().sub(pts[k + 1]).normalize();
    out.add(d1.cross(d2));
  }
  return out;
}

/** Which joints close and on what axis: the four fingers together, the way they curl now, and the thumb its way. */
function gripJoints(hand: Hand): GripJoint[] {
  const joints: GripJoint[] = [];
  const add = (chain: readonly THREE.Object3D[], world: THREE.Vector3, angles: readonly number[]) =>
    chain.forEach((b, k) => {
      if (!angles[k]) return;
      const into = b.getWorldQuaternion(new THREE.Quaternion()).invert();
      joints.push({ bone: b, axis: world.clone().applyQuaternion(into).normalize(), angle: angles[k], base: new THREE.Quaternion(), written: new THREE.Quaternion(2, 2, 2, 2) });
    });
  const fingers = new THREE.Vector3();
  for (const f of hand.fingers) fingers.add(bendOf(f));
  if (fingers.length() > 0.05) for (const f of hand.fingers) add(f, fingers.normalize(), GRIP.finger);
  const thumb = hand.thumb.length >= 2 ? bendOf(hand.thumb) : new THREE.Vector3();
  if (thumb.length() > 0.05) add(hand.thumb, thumb.normalize(), GRIP.thumb);
  return joints;
}

const _gripQ = new THREE.Quaternion();

/** Closes a hand `w` of the way round what it holds (from whatever pose the clip gave its fingers this frame). */
function closeHand(hand: Hand, w: number): void {
  hand.joints ??= gripJoints(hand);
  for (const j of hand.joints) {
    // left as written last frame (no clip set it since): from where it was before, not closing on top of itself
    if (j.bone.quaternion.equals(j.written)) j.bone.quaternion.copy(j.base);
    else j.base.copy(j.bone.quaternion);
    j.bone.quaternion.multiply(_gripQ.setFromAxisAngle(j.axis, j.angle * w));
    j.written.copy(j.bone.quaternion);
  }
  hand.holding = true;
}

/** Lets go: the fingers back as they were, unless a clip has set them since. */
function openHand(hand: Hand | null): void {
  if (!hand?.holding || !hand.joints) return;
  for (const j of hand.joints) if (j.bone.quaternion.equals(j.written)) j.bone.quaternion.copy(j.base);
  hand.holding = false;
}

/**
 * Turns the hand at `wrist` (`w` of the way) so it sits on a handlebar grip as a rider's does: the knuckles in a line
 * along the grip, index finger in by the stem and little finger out at the end (`out`, unit), the back of the hand up
 * and the fingers over the front of the bar (`fwd`: the vehicle's forward, unit), whatever way the clip left it.
 */
function onTheGrip(hand: Hand, wrist: THREE.Object3D, out: THREE.Vector3, fwd: THREE.Vector3, w: number): void {
  const f = hand.fingers;
  if (f.length < 2 || !wrist.parent) return;
  f[0][0].getWorldPosition(_ga);
  f[f.length - 1][0].getWorldPosition(_gb);
  _gu.subVectors(_gb, _ga).normalize(); // across the knuckles, index to little finger
  wrist.getWorldPosition(_ga);
  hand.knuckle.getWorldPosition(_gb);
  _gv.subVectors(_gb, _ga);
  _gv.addScaledVector(_gu, -_gv.dot(_gu)).normalize(); // wrist to knuckles, square to that
  _gU.copy(out);
  _gV.copy(fwd).multiplyScalar(GRIP.reach[0]).addScaledVector(THREE.Object3D.DEFAULT_UP, -GRIP.reach[1]);
  _gV.addScaledVector(_gU, -_gV.dot(_gU)).normalize();
  if (_gu.lengthSq() < 1e-6 || _gv.lengthSq() < 1e-6 || _gV.lengthSq() < 1e-6) return;
  _gm1.makeBasis(_gu, _gv, _gw.crossVectors(_gu, _gv));
  _gm2.makeBasis(_gU, _gV, _gW.crossVectors(_gU, _gV));
  _gDelta.setFromRotationMatrix(_gm2.multiply(_gm1.transpose())); // the hand's frame onto the one wanted
  if (w < 1) _gDelta.slerpQuaternions(_gNone, _gDelta, w);
  wrist.getWorldQuaternion(_gHand);
  wrist.parent.getWorldQuaternion(_gParent);
  wrist.quaternion.copy(_gParent.invert().multiply(_gDelta.multiply(_gHand)));
  wrist.updateMatrixWorld(true);
}

const _ga = new THREE.Vector3();
const _gb = new THREE.Vector3();
const _gu = new THREE.Vector3();
const _gv = new THREE.Vector3();
const _gw = new THREE.Vector3();
const _gU = new THREE.Vector3();
const _gV = new THREE.Vector3();
const _gW = new THREE.Vector3();
const _gm1 = new THREE.Matrix4();
const _gm2 = new THREE.Matrix4();
const _gDelta = new THREE.Quaternion();
const _gNone = new THREE.Quaternion();
const _gHand = new THREE.Quaternion();
const _gParent = new THREE.Quaternion();
const _gOut = new THREE.Vector3();
const _gFwd = new THREE.Vector3();

/** [guess] Astride: how far behind the footpeg the ankle stands (m), and how far the knees point out for each metre forward. */
const ASTRIDE = { heel: 0.08, knees: 1 };
const _astrideFwd = new THREE.Vector3();
const _astrideOut = new THREE.Vector3();
const _astrideKnee = new THREE.Vector3();

const _wrist = new THREE.Vector3();
const _knuckle = new THREE.Vector3();
const _gripAt = new THREE.Vector3();
const _upperWas = new THREE.Quaternion();
const _foreWas = new THREE.Quaternion();
const _upperIK = new THREE.Quaternion();
const _foreIK = new THREE.Quaternion();
const _handWas = new THREE.Quaternion();
const _handIK = new THREE.Quaternion();

// --- ducking under a low roof -------------------------------------------------------------------------------------
// Getting into a keke, a grown man folds himself in two: its cab is about 1.3 m high inside. The clips have no such
// move, so it's bent on top of whatever is playing: the hips come down (the knees bend) and the back bends forward,
// most of it at the hips (Rocketbox's thighs hang from Bip01 Spine, so bending that bone with the feet held where
// they were by leg IK is a hip hinge), the rest up the spine and neck. Only as deep as the roof needs.

/** [guess] At full duck: how far the hips come down, and how far the back bends forward (radians, about 66°). */
const DUCK_DROP = 0.2;
const DUCK_BEND = 1.15;
/** How the bend is shared up the back. The first bone carries the thighs: bending it is bending at the hips. */
const DUCK_SHARE: readonly [string, number][] = [
  ['Bip01 Spine', 0.55],
  ['Bip01 Spine1', 0.2],
  ['Bip01 Spine2', 0.15],
  ['Bip01 Neck', 0.1],
];
/** [guess] The hips' part of how far a full duck brings the head down: more than their share, the longest lever. */
const HIP_DEPTH = 0.7;
/** Bent over, the arms hang down rather than following the back: this much of the bend is taken off them. */
const ARM_HANG = 0.8;
/** Seated and hunched under a roof, the head comes back up to look ahead: this much of the back's bend. */
const HEAD_LEVEL = 0.8;
/** How fast (m/s) a foot rises onto a step or reaches down off one, as it crosses the edge. */
const FOOT_RATE = 1.6;
/** Room kept between the top of the head and a roof (m). */
const HEAD_CLEAR = 0.04;
/** The top of the head is a ball this big (m) round the skull's centre: bent over, its highest point is the back. */
const SKULL = 0.1;
/** Look this far ahead (m, plus DUCK_LEAD per m/s) for a roof, so the head goes down before the roof's edge. */
const DUCK_LOOK = 0.35;
const DUCK_LEAD = 0.3;
/** How fast (full ducks per second) the body bends down, and straightens up again. */
const DUCK_DOWN_RATE = 3.5;
const DUCK_UP_RATE = 2;

/** What one model needs to duck: where the top of its head is, and how far down full duck brings it. */
export interface DuckFit {
  /** The top of the head standing, in the head bone's own frame. */
  readonly crown: THREE.Vector3;
  /** How far (m) the top of the head comes down at full duck, standing. */
  readonly depth: number;
}

interface DuckRig {
  readonly spine: readonly { readonly bone: THREE.Object3D; readonly share: number; readonly hip: boolean }[];
  readonly head: THREE.Object3D;
  readonly legs: readonly LegBones[];
  readonly upperArms: readonly THREE.Object3D[];
  /** Every bone reshape turns, so a pose can be put back and tried again. */
  readonly touched: readonly THREE.Object3D[];
}

function duckRig(model: THREE.Object3D): DuckRig | null {
  const head = bone(model, 'Bip01 Head');
  const spine: { bone: THREE.Object3D; share: number; hip: boolean }[] = [];
  for (const [name, share] of DUCK_SHARE) {
    const b = bone(model, name);
    if (b) spine.push({ bone: b, share, hip: name === DUCK_SHARE[0][0] });
  }
  const legs: LegBones[] = [];
  for (const s of ['L', 'R']) {
    const thigh = bone(model, `Bip01 ${s} Thigh`);
    const calf = bone(model, `Bip01 ${s} Calf`);
    const foot = bone(model, `Bip01 ${s} Foot`);
    if (thigh && calf && foot) legs.push({ thigh, calf, foot });
  }
  const upperArms = ['L', 'R'].map((s) => bone(model, `Bip01 ${s} UpperArm`)).filter((b): b is THREE.Object3D => !!b);
  if (!head || !spine.length || legs.length !== 2) return null;
  const touched = [...spine.map((s) => s.bone), head, ...upperArms, ...legs.flatMap((l) => [l.thigh, l.calf, l.foot])];
  return { spine, head, legs, upperArms, touched };
}

/** Turns a bone by `angle` about a world axis, on top of its pose, and brings its world matrix up to date. */
function turnInWorld(b: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
  _duckQ.setFromAxisAngle(axis, angle);
  b.parent!.getWorldQuaternion(_duckP);
  _duckPi.copy(_duckP).invert();
  b.quaternion.premultiply(_duckPi.multiply(_duckQ).multiply(_duckP)); // the world turn, in the parent's frame
  b.updateMatrixWorld(true);
}

const _duckAxis = new THREE.Vector3();
const _duckQ = new THREE.Quaternion();
const _duckP = new THREE.Quaternion();
const _duckPi = new THREE.Quaternion();
const _duckFeet = [new THREE.Vector3(), new THREE.Vector3()];
const _footTurn = [new THREE.Quaternion(), new THREE.Quaternion()];
const _kneeWay = new THREE.Vector3();
const _kneeQ = new THREE.Quaternion();

/** Knees bend forward: the body's front (its -Z), in the world, into _kneeWay. */
function kneesForward(frame: THREE.Object3D): THREE.Vector3 {
  frame.getWorldQuaternion(_kneeQ);
  return _kneeWay.set(0, 0, -1).applyQuaternion(_kneeQ);
}
const _headAt = new THREE.Vector3();
const _crownDir = new THREE.Vector3();
const _top = new THREE.Vector3();

/**
 * Reshapes the posed body: moves it down (or up) by `shift` (m); bends the back forward by `d` (0..1 of
 * DUCK_BEND), `hip` (0..1) of the hips' share of it (seated, the thighs stay on the seat); and puts each foot back
 * where the clip had it, raised by `lifts[i]` (m: onto a step, or down off one). `frame` is the group the model
 * hangs in, upright, its -Z the body's front: it is what's moved.
 */
function reshape(
  rig: DuckRig,
  frame: THREE.Object3D,
  d: number,
  hip: number,
  shift: number,
  lifts: readonly number[],
  feetAt: readonly THREE.Vector3[] | null = null,
  feetWeight = 0,
): void {
  rig.legs.forEach((leg, i) => {
    leg.foot.getWorldPosition(_duckFeet[i]);
    _duckFeet[i].y += lifts[i];
    if (feetAt) _duckFeet[i].lerp(feetAt[i], feetWeight);
    leg.foot.getWorldQuaternion(_footTurn[i]); // the foot's lie as the clip has it, flat on the ground
  });
  frame.position.y = shift;
  frame.updateMatrixWorld(true);
  if (d > 0) {
    frame.getWorldQuaternion(_duckP);
    _duckAxis.set(1, 0, 0).applyQuaternion(_duckP); // the body's right: turning about it by -angle tips the head forward
    let bent = 0; // the back's whole bend, which the shoulders and head have been turned by
    let upper = 0; // the part above the hips
    for (const s of rig.spine) {
      const a = DUCK_BEND * d * s.share * (s.hip ? hip : 1);
      turnInWorld(s.bone, _duckAxis, -a);
      bent += a;
      if (!s.hip) upper += a;
    }
    // the arms hang down from the bent shoulders; seated, the head comes up to look ahead (only once well down
    // onto the seat: halfway, it would lift the head into the roof)
    for (const arm of rig.upperArms) turnInWorld(arm, _duckAxis, bent * ARM_HANG);
    if (hip < 1) turnInWorld(rig.head, _duckAxis, upper * HEAD_LEVEL * (1 - hip) ** 2);
  }
  // the legs only need solving if the hips moved or a foot did
  if (shift !== 0 || hip * d > 0 || lifts[0] !== 0 || lifts[1] !== 0 || (feetAt && feetWeight > 0)) {
    kneesForward(frame);
    rig.legs.forEach((leg, i) => {
      solveTwoBoneIK(leg.thigh, leg.calf, leg.foot, _duckFeet[i], 1, frame, _kneeWay);
      // keep the foot lying as it did, not tipped by the knee bending more
      leg.foot.parent!.getWorldQuaternion(_duckP);
      leg.foot.quaternion.copy(_duckP.invert().multiply(_footTurn[i]));
      leg.foot.updateMatrixWorld(true);
    });
  }
}

/** The highest point of the head now, in the world, into `out`. */
function headTop(rig: DuckRig, crown: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  rig.head.getWorldPosition(_headAt);
  rig.head.localToWorld(out.copy(crown));
  // the skull's centre is SKULL back from the crown towards the neck; its top is SKULL above that
  _crownDir.subVectors(out, _headAt).normalize();
  out.addScaledVector(_crownDir, -SKULL);
  out.y += SKULL;
  return out;
}

/**
 * How much to duck (0..1) to bring the top of the head down by `need` (m), given that full duck brings it down
 * `depth`, `drop` of that by the knees (straight in d) and the rest by the bend (1 - cos: little at first).
 */
export function duckFor(need: number, depth: number, drop: number): number {
  if (need <= 0) return 0;
  if (need >= depth) return 1;
  const bendPart = Math.max(0, depth - drop);
  const f = (d: number) => drop * d + (bendPart * (1 - Math.cos(DUCK_BEND * d))) / (1 - Math.cos(DUCK_BEND));
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < need) lo = mid;
    else hi = mid;
  }
  return hi;
}

// --- the tee's hem, on springs ------------------------------------------------------------------------------------
// The fly model's long tee hangs below the waist on four hem bones (front, left, back, right). The clips leave them at
// rest; here each panel swings out as the waist is pulled away from it (it lags, like cloth), floats up in a fall and
// settles back, on a damped spring per panel.

interface Hem {
  readonly bone: THREE.Object3D;
  /** The bone's own rest turn, which the swing goes on top of. */
  readonly rest: THREE.Quaternion;
  /** The swing's axis in the pelvis's frame: turning about it takes the panel up and outward. */
  readonly axis: THREE.Vector3;
  /** Which way the panel faces out, in the pelvis's frame. */
  readonly out: THREE.Vector3;
  readonly s: { x: number; v: number };
}

/** The model's hem panels, measured as it stands in its bind pose (just cloned, nothing played yet). */
function hemsOf(model: THREE.Object3D): Hem[] {
  model.updateMatrixWorld(true);
  const hems: Hem[] = [];
  for (const name of HEM_BONES) {
    const bone = model.getObjectByName(name);
    const pelvis = bone?.parent;
    if (!bone || !pelvis) continue;
    // out: from the pelvis to the panel's top, level (they hang round it); the swing takes "down" toward that
    const out = bone.getWorldPosition(new THREE.Vector3()).sub(pelvis.getWorldPosition(new THREE.Vector3()));
    out.y = 0;
    if (out.lengthSq() < 1e-8) continue;
    out.normalize();
    const axis = new THREE.Vector3(0, -1, 0).cross(out);
    const toPelvis = pelvis.getWorldQuaternion(new THREE.Quaternion()).invert();
    hems.push({ bone, rest: bone.quaternion.clone(), axis: axis.applyQuaternion(toPelvis).normalize(), out: out.applyQuaternion(toPelvis), s: { x: 0, v: 0 } });
  }
  return hems;
}

const _hemAt = new THREE.Vector3();
const _hemV = new THREE.Vector3();
const _hemA = new THREE.Vector3();
const _hemOut = new THREE.Vector3();
const _hemQ = new THREE.Quaternion();
const _hemTurn = new THREE.Quaternion();

/**
 * Animates one character from how its root moves: the walk, jog and sprint blend by speed on one clock tied to the
 * ground covered, so the feet don't slide; it leans into turns; it settles into a seated pose. It reads only the
 * root's position and rotation, so the same body works for the player, townspeople and other players online.
 * Until a model is attached, whatever is already in `root` (the capsule placeholder) stays visible.
 */
export class CharacterBody {
  readonly root: THREE.Object3D;
  /** Leans the model into turns, about the character's forward axis. */
  private readonly tilt = new THREE.Group();
  private asset: CharacterAsset | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<Clip, THREE.AnimationAction>();
  /** The baked Mixamo clips, installed as actions when a model is attached. */
  private gestureClips: ReadonlyMap<Gesture, THREE.AnimationClip> | null = null;
  private readonly gestures = new Map<Gesture, THREE.AnimationAction>();
  private active: {
    readonly name: Gesture;
    readonly action: THREE.AnimationAction;
    time: number;
    readonly duration: number;
    /** Stays in its last pose after the end (playing dead), till the body moves or another gesture takes over. */
    readonly hold: boolean;
    /** Going out: from what weight, how far in, over how long. */
    out: { from: number; t: number; len: number } | null;
    /** Weight this clip started at: 0 normally, the fading pose's weight when it took over mid-fade. */
    readonly from: number;
  } | null = null;
  /** Do the gestures fit this body's skeleton (gestureRigFits)? Checked when the model or the gestures change. */
  private gestureFit = true;
  /** How far the hands are handed over to `grips`, 0..1: eased in when a held pose takes over from a clip that had them. */
  private reach = 0;
  /** The model's own moves (MOVES) as actions, and how much of the pose each has now. */
  private readonly moveActions = new Map<Move, THREE.AnimationAction>();
  private readonly moveWeights = new Map<Move, number>();
  /** Moves the model hasn't got, borrowed from the life bundle (BORROWED_MOVES); an action is made on first play. */
  private readonly borrowable = new Map<Move, THREE.AnimationClip>();
  /** The move playing (the others are easing out), or null. */
  private move: { readonly name: Move; readonly action: THREE.AnimationAction; readonly loop: boolean; readonly hold: boolean } | null = null;
  /** Seconds the crossfade in hand takes: into a move, from one move to the next, or back out of them. */
  private moveFade = MOVE_FADE;
  /** Off the ground (jumping, falling): the feet are left to the clips, not stood on whatever is below. */
  airborne = false;
  private hems: Hem[] = [];
  /** The waist (the hems' pelvis) as it moved: where it was, how fast it went and how hard it was pulled (smoothed). */
  private readonly waist = { at: new THREE.Vector3(), v: new THREE.Vector3(), a: new THREE.Vector3(), fresh: true };
  private readonly last = new THREE.Vector3();
  private lastHeading: number;
  private speed = 0;
  /** How fast the root is going over the ground, however it's moved (speed is only walking). */
  private rootSpeed = 0;
  private turnRate = 0;
  private lean = 0;
  private phase = 0;
  private sit = 0;
  /** Seated (or sitting down): plays Sit instead of moving. */
  seated = false;
  /** The root is being moved by a script (sitting down, getting up), not walking: don't animate that movement. */
  scripted = false;
  /** Callback fired at each footstrike (left and right) for audio effects. */
  onFootstep?: (speed: number) => void;

  /**
   * While seated, the floor the feet rest on (a vehicle's raised floor), or null to leave the legs as the clip has
   * them (a chair on the ground). The Sit clip was made on a chair 0.49 m high; a keke's bench is 0.36 m over its
   * floor, so the feet are lifted onto it by IK and the knees come up, as they do in a keke.
   */
  floorY: number | null = null;
  /**
   * While seated, where the hands hold on (a handlebar's grips), in world space, or null. Two-bone IK reaches the
   * arms there; the elbows bend the way the clip already bends them (the pole is the elbow's own position).
   */
  grips: { readonly left: THREE.Vector3; readonly right: THREE.Vector3 } | null = null;
  /**
   * While riding astride (a motorbike), where the soles rest, in world space, or null: the feet go onto these instead
   * of the floor, flat, with the knees out round the tank.
   */
  pegs: { readonly left: THREE.Vector3; readonly right: THREE.Vector3 } | null = null;
  /** Astride, how far (radians) the body leans forward from the hips to the bars; the head stays up, looking ahead. */
  leanOn = 0;
  /**
   * The height of whatever is overhead at a point on the ground (a keke's roof), or null in the open. The body
   * ducks under it, just as far as it must, and straightens up again once out.
   */
  ceilingAt: ((x: number, z: number) => number | null) | null = null;
  /**
   * The height of the ground (or a floor) under a point, or null to take it as flat at the root's height. Each foot
   * then stands on what's under it: stepping up into a keke, the leading foot goes up onto its floor first.
   */
  groundAt: ((x: number, z: number) => number) | null = null;
  /**
   * Where the ankles go (left, right), in world space, while stepping into or out of a vehicle (steps.ts), or null
   * to leave the feet to the clips. Eased out as the body sits down and in as it stands up.
   */
  feetAt: readonly [THREE.Vector3, THREE.Vector3] | null = null;

  private rig: DuckRig | null = null;
  /** How far ducked now, 0..1. */
  private duck = 0;
  /** How far (m) each foot (left, right) stands above the root's ground, eased as it crosses an edge. */
  private readonly footLift = [0, 0];
  /** The same, as applied this frame (none when seated). */
  private readonly lifts = [0, 0];
  /** The rig's bones as played, while a reshaped pose is checked against a roof. */
  private readonly saved = Array.from({ length: 16 }, () => new THREE.Quaternion());
  private leftLeg: LegBones | null = null;
  private rightLeg: LegBones | null = null;
  private leftArm: LegBones | null = null;
  private rightArm: LegBones | null = null;
  private leftHand: Hand | null = null;
  private rightHand: Hand | null = null;
  /** The bones an astride rider leans with (low back, head): how the clip left them, and as last written. */
  private leanBones: { bone: THREE.Object3D; base: THREE.Quaternion; written: THREE.Quaternion; share: number }[] = [];
  private readonly leftPlant: FootPlant = { planted: false, worldPos: new THREE.Vector3(), weight: 0 };
  private readonly rightPlant: FootPlant = { planted: false, worldPos: new THREE.Vector3(), weight: 0 };

  constructor(root: THREE.Object3D) {
    this.root = root; // (no parameter properties: the Node test runner only strips types)
    root.add(this.tilt);
    this.last.copy(root.position);
    this.lastHeading = root.rotation.y;
  }

  /** Where the hips are while seated, in the character's frame, or null before a model is attached. */
  get sitHips(): THREE.Vector3 | null {
    return this.asset?.sitHips ?? null;
  }

  /**
   * Refreshes the last-known root bookkeeping after a body was hidden while its agent kept moving. Unlike
   * settleNow(), this keeps the pose, gesture, speed and foot plants: the next update continues the walk rather
   * than reading the hidden distance as one dash or cutting to idle.
   */
  resync(): void {
    this.waist.fresh = true;
    this.last.copy(this.root.position);
    this.lastHeading = this.root.rotation.y;
  }

  /**
   * Jumps straight to the pose for where the root is now: seated or not, and no speed carried over. For a body
   * put on somebody who is already sitting, or moved somewhere new, so it doesn't sit down or run there.
   */
  settleNow(): void {
    this.stopGesture();
    this.stopMove(0);
    this.waist.fresh = true;
    this.sit = this.seated ? 1 : 0;
    this.speed = 0;
    this.rootSpeed = 0;
    this.turnRate = 0;
    this.last.copy(this.root.position);
    this.lastHeading = this.root.rotation.y;
    this.leftPlant.planted = false;
    this.leftPlant.weight = 0;
    this.rightPlant.planted = false;
    this.rightPlant.weight = 0;
  }

  /** Puts a loaded model on this character (replacing any it had) and hides the placeholder. */
  attach(asset: CharacterAsset): void {
    // The capsule, head and nose: meshes only, so a name tag (a sprite) on the root stays visible.
    for (const child of this.root.children) if (child !== this.tilt && (child as THREE.Mesh).isMesh) child.visible = false;
    this.mixer?.stopAllAction();
    this.stopGesture();
    this.actions.clear();
    this.gestures.clear();
    this.tilt.clear();
    this.leftPlant.planted = this.rightPlant.planted = false;
    this.leftPlant.weight = this.rightPlant.weight = 0;
    const model = cloneSkinned(asset.template);
    model.rotation.y = Math.PI; // the model faces +Z; the character's front is -Z
    this.tilt.add(model);
    this.asset = asset;
    this.mixer = new THREE.AnimationMixer(model);
    for (const [name, clip] of asset.clips) {
      const a = this.mixer.clipAction(clip);
      a.play();
      a.weight = 0;
      if (MOVING.includes(name as Moving)) a.timeScale = 0; // driven by this.phase, not the mixer's clock
      this.actions.set(name, a);
    }
    this.moveActions.clear();
    this.moveWeights.clear();
    this.borrowable.clear(); // lent again below if the bundle fits this model
    this.move = null;
    for (const [name, clip] of asset.moves ?? new Map<Move, THREE.AnimationClip>()) {
      const a = this.mixer.clipAction(clip);
      a.weight = 0;
      this.moveActions.set(name, a);
      this.moveWeights.set(name, 0);
    }
    this.hems = hemsOf(model);
    this.waist.fresh = true;
    if (this.gestureClips) this.installGestures();

    // Support both Rocketbox ('Bip01 L/R Thigh/Calf/Foot') and MPFB game_engine rig ('thigh_l', 'calf_l', 'foot_l')
    const lThigh = bone(model, 'Bip01 L Thigh') ?? bone(model, 'thigh_l');
    const lCalf = bone(model, 'Bip01 L Calf') ?? bone(model, 'calf_l');
    const lFoot = bone(model, 'Bip01 L Foot') ?? bone(model, 'foot_l');
    this.leftLeg = (lThigh && lCalf && lFoot) ? { thigh: lThigh, calf: lCalf, foot: lFoot } : null;

    const rThigh = bone(model, 'Bip01 R Thigh') ?? bone(model, 'thigh_r');
    const rCalf = bone(model, 'Bip01 R Calf') ?? bone(model, 'calf_r');
    const rFoot = bone(model, 'Bip01 R Foot') ?? bone(model, 'foot_r');
    this.rightLeg = (rThigh && rCalf && rFoot) ? { thigh: rThigh, calf: rCalf, foot: rFoot } : null;

    // Arms as the same three-joint chain: upper arm, forearm, hand.
    const arm = (side: 'L' | 'R', s: 'l' | 'r'): LegBones | null => {
      const upper = bone(model, `Bip01 ${side} UpperArm`) ?? bone(model, `upperarm_${s}`);
      const fore = bone(model, `Bip01 ${side} Forearm`) ?? bone(model, `lowerarm_${s}`);
      const hand = bone(model, `Bip01 ${side} Hand`) ?? bone(model, `hand_${s}`);
      return upper && fore && hand ? { thigh: upper, calf: fore, foot: hand } : null;
    };
    this.leftArm = arm('L', 'l');
    this.rightArm = arm('R', 'r');
    this.leftHand = handOf(model, 'L', 'l');
    this.rightHand = handOf(model, 'R', 'r');
    this.leanBones = ([['Bip01 Spine', 'spine_01', 1], ['Bip01 Head', 'head', -HEAD_LEVEL]] as const).flatMap(([bip, mpfb, share]) => {
      const b = bone(model, bip) ?? bone(model, mpfb);
      return b ? [{ bone: b, base: new THREE.Quaternion(), written: new THREE.Quaternion(NaN), share }] : [];
    });
    this.rig = duckRig(model);
    this.duck = 0;
    this.footLift.fill(0);
    this.lifts.fill(0);
  }

  /**
   * Makes the baked Mixamo clips available to this body. Safe to call before a model is attached. Replaces any
   * previous set. A clip's action is only made when it first plays, so a crowd of bodies costs nothing till then.
   */
  setGestures(clips: ReadonlyMap<Gesture, THREE.AnimationClip>): void {
    this.gestureClips = clips;
    this.stopGesture();
    if (this.mixer) this.installGestures();
  }

  private installGestures(): void {
    const mixer = this.mixer;
    if (!mixer) return;
    this.stopGesture();
    for (const a of this.gestures.values()) a.stop();
    this.gestures.clear();
    const first = this.gestureClips?.values().next().value;
    this.gestureFit = gestureRigFits(first?.userData.rig as Record<string, number[]> | undefined, mixer.getRoot() as THREE.Object3D);
    // The moves this body borrows: drop the last set's (their actions too), then lend what the bundle has.
    for (const name of this.borrowable.keys()) {
      if (this.move?.name === name) this.move = null;
      this.moveActions.get(name)?.stop();
      this.moveActions.delete(name);
      this.moveWeights.delete(name);
    }
    this.borrowable.clear();
    if (!this.gestureFit || !this.gestureClips) return;
    for (const [name, b] of Object.entries(BORROWED_MOVES) as [Move, NonNullable<(typeof BORROWED_MOVES)[Move]>][]) {
      if (this.moveActions.has(name)) continue; // its own
      const src = this.gestureClips.get(b.clip);
      if (!src) continue;
      const whole = b.from === undefined && b.to === undefined;
      this.borrowable.set(name, whole ? src : cutClip(src, b.from ?? 0, Math.min(b.to ?? src.duration, src.duration), name));
    }
  }

  /**
   * Plays one baked clip once, taking the whole pose until it finishes (`hold`: and after, till the body moves).
   * Returns false if no clip of that name has been loaded, it doesn't fit this body's skeleton, or another gesture is
   * still running; the game never restarts a gesture mid-clip. A held pose past its end gives way to a new one.
   */
  playGesture(name: Gesture, opts: { hold?: boolean } = {}): boolean {
    const clip = this.gestureClips?.get(name);
    if (!clip || !this.mixer || !this.gestureFit) return false;
    let carried = 0; // from nothing it fades in
    if (this.active) {
      const a = this.active;
      // A fade-out is already giving the body back: it must not block the next pose (getting out of a car asks for
      // Exiting Car in the same frame the held Driving pose starts fading). Carry its weight across so the body
      // doesn't snap to zero for one frame before the new clip fades in. A clip still playing blocks a new one.
      if (a.out) {
        carried = a.action.weight;
        this.stopGesture();
      } else {
        if (!a.hold || a.time < Math.max(a.duration, MIN_GESTURE_TIME)) return false;
        this.stopGesture();
      }
    }
    let action = this.gestures.get(name);
    if (!action) {
      action = this.mixer.clipAction(clip);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      this.gestures.set(name, action);
    }
    action.reset();
    action.play();
    action.weight = carried;
    // The clip now places the feet; a plant captured before it would yank them back when IK resumes.
    this.leftPlant.planted = this.rightPlant.planted = false;
    this.leftPlant.weight = this.rightPlant.weight = 0;
    this.active = { name, action, time: 0, duration: clip.duration, hold: !!opts.hold, out: null, from: carried };
    return true;
  }

  /** Ends a gesture and gives the body back to locomotion/sitting: at once, or fading out over `fade` s. */
  stopGesture(fade = 0): void {
    if (!this.active) return;
    if (fade > 0) {
      this.active.out ??= { from: this.active.action.weight, t: 0, len: fade };
      return;
    }
    this.active.action.stop();
    this.active = null;
    this.leftPlant.planted = this.rightPlant.planted = false;
    this.leftPlant.weight = this.rightPlant.weight = 0;
  }

  /** Can this body play the move: its model's own, or borrowed from the life bundle? */
  hasMove(name: Move): boolean {
    return this.moveActions.has(name) || this.borrowable.has(name);
  }

  /** Is the move borrowed (BORROWED_MOVES), not the model's own? The borrowed climb has a path of its own (jump.ts). */
  borrowed(name: Move): boolean {
    return this.borrowable.has(name);
  }

  /** How long the move's clip is (s), or null if this body can't play it. */
  moveDuration(name: Move): number | null {
    return (this.borrowable.get(name) ?? this.moveActions.get(name)?.getClip())?.duration ?? null;
  }

  /** The move playing now (not one easing out after it), or null. */
  get moveName(): Move | null {
    return this.move?.name ?? null;
  }

  /** How far through the move playing (0..1; 1 once a one-shot is at its end), or 0 with none. */
  get moveProgress(): number {
    if (!this.move) return 0;
    const a = this.move.action;
    const d = a.getClip().duration;
    if (d <= 0) return 1;
    return this.move.loop ? (a.time % d) / d : Math.min(1, a.time / d);
  }

  /**
   * Plays one of the model's own moves over whatever the body was doing. It eases in over `fade` s (a move before it
   * easing out as it does, so together they always hold the whole pose), plays at `speed` from `from` (0..1 of the
   * clip), loops or plays once, and played out either holds its last frame (`hold`) or hands the body back.
   * False if the model has no such move. A gesture playing is cut short.
   */
  playMove(name: Move, o: MoveOptions = {}): boolean {
    let action = this.moveActions.get(name);
    const lend = this.borrowable.get(name);
    if (!action && lend && this.mixer) {
      action = this.mixer.clipAction(lend);
      action.weight = 0;
      this.moveActions.set(name, action);
      this.moveWeights.set(name, 0);
    }
    if (!action) return false;
    this.stopGesture();
    action.reset();
    action.setLoop(o.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    action.clampWhenFinished = true;
    action.timeScale = o.speed ?? 1;
    action.time = (o.from ?? 0) * action.getClip().duration;
    action.play();
    this.move = { name, action, loop: !!o.loop, hold: !!o.hold };
    this.moveFade = o.fade ?? MOVE_FADE;
    // the clip places the feet now; a plant from before it would pull them back when IK resumes
    this.leftPlant.planted = this.rightPlant.planted = false;
    this.leftPlant.weight = this.rightPlant.weight = 0;
    return true;
  }

  /** Lets the move go: it eases out over `fade` s and the body walks, stands or sits again. */
  stopMove(fade = MOVE_FADE): void {
    if (!this.move) return;
    this.move = null;
    this.moveFade = fade;
  }

  /** How far ducked under a roof now: 0 upright, 1 bent right over. */
  get ducking(): number {
    return this.duck;
  }

  /** The ankles standing still (left, right) in the character's frame: the model's own, or a man's guessed. */
  get stance(): readonly [THREE.Vector3, THREE.Vector3] {
    return this.asset?.stance ?? DEFAULT_STANCE;
  }

  /** Where an ankle (0 left, 1 right) is now, in world space; under the root if there's no model yet. */
  footAt(i: 0 | 1, out: THREE.Vector3): THREE.Vector3 {
    const leg = this.rig?.legs[i];
    if (leg) return leg.foot.getWorldPosition(out);
    const s = DEFAULT_STANCE[i];
    return this.root.localToWorld(out.copy(s));
  }

  /**
   * Fits the pose as played to what's round the body. Each foot stands on the ground under it (`groundAt`), the
   * body on the lower of the two, the other knee bending up onto its step. Under a roof (there, or a little ahead)
   * the body ducks just enough to clear it, easing down and back up. Seated (`s`, 0..1) the thighs stay on the
   * seat: only the back bends, if the head would touch, and the feet are left to seatedReach.
   */
  private shapeLegs(dt: number, s: number): void {
    if (this.tilt.position.y !== 0) {
      this.tilt.position.y = 0;
      this.tilt.updateMatrixWorld(true);
    }
    const rig = this.rig;
    if (!rig) return;
    const standing = 1 - s;

    const fit = this.asset?.duck;
    // seated the hips don't bend, so a full duck brings the head down less
    const drop = DUCK_DROP * standing;
    const depth = fit ? drop + (fit.depth - DUCK_DROP) * (1 - HIP_DEPTH * s) : 0;
    let want = 0;
    if (fit && this.ceilingAt) {
      const top = headTop(rig, fit.crown, _top);
      const ahead = DUCK_LOOK + DUCK_LEAD * this.rootSpeed;
      const yaw = this.root.rotation.y; // the front is -Z: forward is (-sin, -cos)
      const here = this.ceilingAt(top.x, top.z);
      const next = this.ceilingAt(top.x - Math.sin(yaw) * ahead, top.z - Math.cos(yaw) * ahead);
      const roof = here === null ? next : next === null ? here : Math.min(here, next);
      if (roof !== null) want = duckFor(top.y - (roof - HEAD_CLEAR), depth, drop);
    }
    const rate = want > this.duck ? DUCK_DOWN_RATE : DUCK_UP_RATE;
    this.duck += THREE.MathUtils.clamp(want - this.duck, -rate * dt, rate * dt);
    if (this.duck < 0.001) this.duck = 0;

    if (this.feetAt) {
      // the feet are placed (stepping in or out): the root already stands where they put it
      this.footLift.fill(0);
      this.lifts.fill(0);
    } else {
      for (let i = 0; i < 2; i++) {
        let to = 0;
        if (this.groundAt && standing > 0) {
          rig.legs[i].foot.getWorldPosition(_pC);
          to = this.groundAt(_pC.x, _pC.z) - this.root.position.y;
        }
        this.footLift[i] += THREE.MathUtils.clamp(to - this.footLift[i], -FOOT_RATE * dt, FOOT_RATE * dt);
        this.lifts[i] = Math.abs(this.footLift[i]) < 1e-4 ? 0 : this.footLift[i] * standing;
      }
    }
    const pose = () => {
      const shift = (this.feetAt ? 0 : Math.min(this.lifts[0], this.lifts[1])) - DUCK_DROP * this.duck * standing;
      if (!this.feetAt && this.duck === 0 && shift === 0 && this.lifts[0] === 0 && this.lifts[1] === 0) return;
      reshape(rig, this.tilt, this.duck, standing, shift, this.lifts, this.feetAt, standing);
    };
    if (!fit || !this.ceilingAt) {
      pose();
      return;
    }
    // Never into the roof: if the head still touches it as posed (the duck is easing down, or its depth was misjudged
    // halfway onto a seat), bend further at once.
    rig.touched.forEach((b, i) => this.saved[i].copy(b.quaternion));
    pose();
    for (let k = 0; k < 3 && this.duck < 1; k++) {
      const top = headTop(rig, fit.crown, _top);
      const roof = this.ceilingAt(top.x, top.z);
      const over = roof === null ? 0 : top.y - (roof - HEAD_CLEAR / 2);
      if (over <= 0.002) break;
      rig.touched.forEach((b, i) => b.quaternion.copy(this.saved[i]));
      this.tilt.position.y = 0;
      this.tilt.updateMatrixWorld(true);
      this.duck = Math.min(1, this.duck + Math.max(0.03, (2 * over) / Math.max(0.1, depth)));
      pose();
    }
  }

  /**
   * Seated in a vehicle: the feet onto its floor and the hands onto its grips, as far as the seated pose has blended
   * in (`w`), so they ease on as you sit and off as you get up.
   */
  private seatedReach(w: number): void {
    if (w <= 0.001 || !this.grips) this.letGo();
    if (w <= 0.001) return;
    if (this.pegs) this.astride(this.pegs, w);
    else if (this.floorY !== null) {
      kneesForward(this.tilt);
      for (const leg of [this.leftLeg, this.rightLeg]) {
        if (!leg) continue;
        leg.foot.getWorldPosition(_pC);
        const lift = this.floorY + ANKLE - _pC.y;
        if (lift <= 0) continue; // already on or over the floor
        _footTarget.set(_pC.x, _pC.y + lift, _pC.z);
        solveTwoBoneIK(leg.thigh, leg.calf, leg.foot, _footTarget, w, this.tilt, _kneeWay);
      }
    }
    if (this.grips) {
      // the bars' way out to the left grip, and the vehicle's forward (its left crossed with up)
      _gOut.subVectors(this.grips.left, this.grips.right).normalize();
      _gFwd.crossVectors(_gOut, THREE.Object3D.DEFAULT_UP).normalize();
      this.hold(this.leftArm, this.leftHand, this.grips.left, _gOut, w);
      _gOut.negate();
      this.hold(this.rightArm, this.rightHand, this.grips.right, _gOut, w);
    }
  }

  /** Riding astride, `w` of the way: leant forward from the hips, the feet flat on the pegs, the knees round the tank. */
  private astride(pegs: { readonly left: THREE.Vector3; readonly right: THREE.Vector3 }, w: number): void {
    const legs = [this.leftLeg, this.rightLeg];
    legs.forEach((leg, i) => leg?.foot.getWorldQuaternion(_footTurn[i])); // as the clip has it, flat on the ground
    kneesForward(this.tilt);
    _astrideFwd.copy(_kneeWay);
    _astrideOut.subVectors(pegs.left, pegs.right).normalize();
    for (const l of this.leanBones) {
      // a clip that holds this bone still never writes it again: start from what it wrote, not from the last lean
      if (l.bone.quaternion.equals(l.written)) l.bone.quaternion.copy(l.base);
      l.base.copy(l.bone.quaternion);
      turnInWorld(l.bone, _astrideOut, this.leanOn * l.share * w);
      l.written.copy(l.bone.quaternion);
    }
    legs.forEach((leg, i) => {
      if (!leg) return;
      const peg = i === 0 ? pegs.left : pegs.right;
      // the peg is under the arch: the ankle over it, a little behind
      _footTarget.copy(peg).addScaledVector(_astrideFwd, -ASTRIDE.heel);
      _footTarget.y += ANKLE;
      _astrideKnee.copy(_astrideFwd).addScaledVector(_astrideOut, i === 0 ? ASTRIDE.knees : -ASTRIDE.knees);
      solveTwoBoneIK(leg.thigh, leg.calf, leg.foot, _footTarget, w, this.tilt, _astrideKnee);
      leg.foot.parent!.getWorldQuaternion(_duckP);
      leg.foot.quaternion.copy(_duckP.invert().multiply(_footTurn[i]));
      leg.foot.updateMatrixWorld(true);
    });
  }

  /**
   * One hand onto a grip, `w` of the way: the arm reaches so the knuckles (not the wrist) come to the bar, then the
   * fingers close round it.
   */
  private hold(arm: LegBones | null, hand: Hand | null, grip: THREE.Vector3, out: THREE.Vector3, w: number): void {
    if (!arm) return;
    if (!hand) {
      solveTwoBoneIK(arm.thigh, arm.calf, arm.foot, grip, w, this.tilt);
      return;
    }
    _upperWas.copy(arm.thigh.quaternion);
    _foreWas.copy(arm.calf.quaternion);
    _handWas.copy(arm.foot.quaternion);
    // reach the bar, turn the hand onto it, then draw the wrist back so the knuckles (not the wrist) are on it
    solveTwoBoneIK(arm.thigh, arm.calf, arm.foot, grip, 1, this.tilt);
    onTheGrip(hand, arm.foot, out, _gFwd, 1);
    arm.foot.getWorldPosition(_wrist);
    hand.knuckle.getWorldPosition(_knuckle);
    _gripAt.copy(grip).addScaledVector(_knuckle.sub(_wrist), -GRIP.palm);
    solveTwoBoneIK(arm.thigh, arm.calf, arm.foot, _gripAt, 1, this.tilt);
    onTheGrip(hand, arm.foot, out, _gFwd, 1);
    if (w < 1) {
      _upperIK.copy(arm.thigh.quaternion);
      _foreIK.copy(arm.calf.quaternion);
      _handIK.copy(arm.foot.quaternion);
      arm.thigh.quaternion.copy(_upperWas).slerp(_upperIK, w);
      arm.calf.quaternion.copy(_foreWas).slerp(_foreIK, w);
      arm.foot.quaternion.copy(_handWas).slerp(_handIK, w);
      this.tilt.updateMatrixWorld(true);
    }
    closeHand(hand, w);
  }

  /** Both hands off whatever they held. */
  private letGo(): void {
    openHand(this.leftHand);
    openHand(this.rightHand);
  }

  /** `lift`: how far this foot's ground is above the root's (shapeLegs). */
  private groundLeg(leg: LegBones, plant: FootPlant, dt: number, lift: number): void {
    if (this.speed <= 0.1) {
      plant.planted = false;
      plant.weight = Math.max(0, plant.weight - 20 * dt);
      return;
    }
    leg.foot.getWorldPosition(_pC);
    leg.thigh.getWorldPosition(_pA);

    const ground = this.root.position.y + lift;
    const footRelY = _pC.y - ground;
    const isContact = footRelY <= 0.140;

    if (isContact) {
      if (!plant.planted) {
        plant.planted = true;
        plant.worldPos.copy(_pC);
        plant.worldPos.y = ground + 0.105;
      }
      if (_pA.distanceTo(plant.worldPos) > 0.785) {
        plant.planted = false;
      }
    } else {
      plant.planted = false;
    }

    const targetWeight = plant.planted ? 1 : 0;
    plant.weight += (targetWeight - plant.weight) * Math.min(1, 25 * dt);

    if (plant.weight > 0.01) {
      solveTwoBoneIK(leg.thigh, leg.calf, leg.foot, plant.worldPos, plant.weight, this.tilt);
    }
  }

  /** Call once per frame after the root has moved. */
  update(dt: number): void {
    if (dt <= 0) return;
    const p = this.root.position;
    const still = this.seated || this.scripted;
    let travel = Math.hypot(p.x - this.last.x, p.z - this.last.z) / dt;
    if (travel > MAX_ANIMATED_ROOT_SPEED) {
      // Collision pushed the root out of a wall or past another body: that is not a step. Refresh the bookkeeping
      // as on re-entry, and let the pose carry on from where it was instead of reading the jump as a dash.
      this.resync();
      travel = 0;
    }
    this.rootSpeed += (travel - this.rootSpeed) * Math.min(1, 10 * dt); // stepping in or out too, for ducking ahead
    const moved = still ? 0 : travel;
    const turned = still ? 0 : angleTo(this.lastHeading, this.root.rotation.y) / dt;
    this.last.copy(p);
    this.lastHeading = this.root.rotation.y;
    // Smoothed, so one blocked frame doesn't flicker the legs.
    this.speed += (moved - this.speed) * Math.min(1, 10 * dt);
    this.turnRate += (turned - this.turnRate) * Math.min(1, 8 * dt);

    // Lean into turns: tan(lean) = v·ω/g for a runner; a third of that looks right without looking drunk.
    const lean = THREE.MathUtils.clamp((0.33 * this.speed * this.turnRate) / 9.8, -MAX_LEAN, MAX_LEAN);
    this.lean += (lean - this.lean) * Math.min(1, 6 * dt);
    this.tilt.rotation.z = this.lean;

    this.sit = THREE.MathUtils.clamp(this.sit + (this.seated ? dt : -dt) / SIT_FADE, 0, 1);
    if (!this.mixer || !this.asset) return;

    // A gesture owns the whole pose: its crossfade takes every other clip down with it, and the leg IK pauses.
    // The seated/scripted flags are not touched, so the body returns to exactly the state it had before.
    let g = 0;
    let finished = false;
    if (this.active) {
      const a = this.active;
      a.time += dt;
      // A 2-frame clip lasts one frame at 30 FPS; hold its envelope for at least MIN_GESTURE_TIME so it is seen.
      // The action itself still clamps at its own end, so no bones move during the extra frames.
      const shown = Math.max(a.duration, MIN_GESTURE_TIME);
      // Walking off ends it, a held pose too: a fade back into the walk, not a snap.
      if (!a.out && a.time > GESTURE_YIELD.after && this.speed > GESTURE_YIELD.speed) this.stopGesture(GESTURE_FADE);
      if (a.out) {
        a.out.t += dt;
        g = a.out.from * Math.max(0, 1 - a.out.t / a.out.len);
        finished = a.out.t >= a.out.len;
      } else if (a.hold) {
        const ease = THREE.MathUtils.clamp(a.time / Math.min(GESTURE_FADE, shown / 2), 0, 1); // in, then stays
        g = a.from + (1 - a.from) * ease;
      } else {
        g = a.from + (1 - a.from) * gestureBlend(a.time, shown);
        finished = oneShotDone(a.time, shown);
      }
      a.action.weight = g;
    }
    const gesturing = this.active !== null;
    const layer = this.fadeMoves(dt);

    const w = locomotionWeights(this.speed);
    const prevPhase = this.phase;
    this.phase = (this.phase + cycleRate(this.speed, w, this.asset.stride) * dt) % 1;
    if (this.onFootstep && this.speed > 0.35 && !this.seated && !this.scripted && !gesturing && layer < 0.5 && !this.airborne && footstrike(prevPhase, this.phase)) {
      this.onFootstep(this.speed);
    }
    const s = this.sit * this.sit * (3 - 2 * this.sit); // ease in and out of the seat
    for (const [name, a] of this.actions) {
      if (name === 'Sit') {
        a.weight = s * (1 - g) * (1 - layer);
      } else {
        a.weight = w[name] * (1 - s) * (1 - g) * (1 - layer);
        if (name !== 'Idle') a.time = ((this.phase + this.asset.footfall[name]) % 1) * a.getClip().duration;
      }
    }
    this.mixer.update(dt);
    this.root.updateMatrixWorld(true);
    this.swingHems(dt);
    if (gesturing || layer > 0.001 || this.airborne) {
      // The baked clip decides where the feet and hands are; IK would pin them and spoil it. But a pose held at a wheel
      // is one clip for every vehicle, and each has its wheel at its own height: there the hands go onto the real one.
      this.tilt.position.y = 0;
      if (this.active?.hold && this.seated && this.grips && layer <= 0.001 && !this.airborne) {
        this.reach = Math.min(1, this.reach + dt / GESTURE_FADE);
        this.seatedReach(s * this.reach);
      } else {
        this.reach = 0;
        this.letGo();
      }
    } else {
      this.reach = 1;
      this.shapeLegs(dt, s);
      this.seatedReach(s);
      if (this.leftLeg && this.rightLeg && !this.seated && !this.scripted) {
        this.groundLeg(this.leftLeg, this.leftPlant, dt, this.lifts[0]);
        this.groundLeg(this.rightLeg, this.rightPlant, dt, this.lifts[1]);
      }
    }
    // Stop after the mixer has applied this frame's pose, so a finished one-shot never vanishes mid-blend.
    if (finished) this.stopGesture();
    // A move played out hands the body back (easing out from its last frame), unless it loops or is held.
    if (this.move && !this.move.loop && !this.move.hold && this.move.action.time >= this.move.action.getClip().duration - 1e-6) {
      this.stopMove(this.moveFade);
    }
  }

  /**
   * Eases the move playing in and the others out, all at one rate, so a crossfade from one move to the next always
   * holds the whole pose. Returns how much of the pose the moves have (0..1); the core clips get the rest.
   */
  private fadeMoves(dt: number): number {
    const step = this.moveFade > 0 ? dt / this.moveFade : 1;
    let layer = 0;
    for (const [name, a] of this.moveActions) {
      const was = this.moveWeights.get(name)!;
      const on = this.move?.name === name;
      const w = on ? Math.min(1, was + step) : Math.max(0, was - step);
      this.moveWeights.set(name, w);
      a.weight = w;
      if (!on && w === 0 && was > 0) a.stop();
      layer += w;
    }
    return Math.min(1, layer);
  }

  /** Swings the tee's hem panels on their springs as the waist is pulled about (see hemsOf). */
  private swingHems(dt: number): void {
    if (!this.hems.length) return;
    const pelvis = this.hems[0].bone.parent!;
    pelvis.getWorldPosition(_hemAt);
    const w = this.waist;
    if (w.fresh) {
      w.at.copy(_hemAt);
      w.v.set(0, 0, 0);
      w.a.set(0, 0, 0);
      w.fresh = false;
    } else {
      _hemV.subVectors(_hemAt, w.at).divideScalar(dt);
      if (_hemV.lengthSq() > 400) _hemV.copy(w.v); // over 20 m/s: put somewhere, not moved there
      _hemA.subVectors(_hemV, w.v).divideScalar(dt);
      w.a.lerp(_hemA, Math.min(1, 12 * dt)); // smoothed: an uneven frame is not a shove
      w.v.copy(_hemV);
      w.at.copy(_hemAt);
    }
    pelvis.getWorldQuaternion(_hemQ);
    const g = 9.81;
    for (const h of this.hems) {
      _hemOut.copy(h.out).applyQuaternion(_hemQ);
      // the waist pulled away from a panel leaves it behind, swung out; pulled into it, the legs hold it
      let target = Math.atan2(-w.a.dot(_hemOut), Math.max(2, g + w.a.y));
      target += HEM_FLOAT * THREE.MathUtils.clamp(-w.a.y / g, 0, 1); // falling, the hem floats up
      springStep(h.s, THREE.MathUtils.clamp(target, 0, HEM_MAX), dt);
      const angle = THREE.MathUtils.clamp(h.s.x, 0, HEM_MAX);
      h.bone.quaternion.copy(h.rest);
      if (angle > 1e-4) h.bone.quaternion.premultiply(_hemTurn.setFromAxisAngle(h.axis, angle));
    }
  }
}
