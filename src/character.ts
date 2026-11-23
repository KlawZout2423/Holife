import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { GAIT_SPEED, angleTo } from './locomotion.ts';

/**
 * The player's body: Microsoft Rocketbox "Male_Adult_12" (MIT, see public/models/LICENSE-Microsoft-Rocketbox.txt),
 * 6.7k triangles, with five Rocketbox clips baked in place: Idle, Walk, Run (a jog), Sprint and Sit (seated on a
 * chair). Built outside this repo by HoLife-rocketbox-spike/tools/build_glb.py.
 */
export const CHARACTER_URL = 'models/male_adult_12.glb';

export type Clip = 'Idle' | 'Walk' | 'Run' | 'Sprint' | 'Sit';
type Moving = 'Walk' | 'Run' | 'Sprint';
const MOVING: readonly Moving[] = ['Walk', 'Run', 'Sprint'];
const CLIPS: readonly Clip[] = ['Idle', 'Walk', 'Run', 'Sprint', 'Sit'];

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

/**
 * Loads a character model once, however many characters wear it. Rejects if the file can't be loaded. `stride` is
 * how far its clips travel per cycle, from the build report; the men's clips (STRIDE) unless given.
 */
export function loadCharacter(url = CHARACTER_URL, anisotropy = 1, stride: Readonly<Record<Moving, number>> = STRIDE): Promise<CharacterAsset> {
  let p = assets.get(url);
  if (!p) {
    p = new GLTFLoader().loadAsync(url).then((gltf) => prepare(gltf.scene, gltf.animations, anisotropy, stride));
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
    }
  });
  const clips = new Map<Clip, THREE.AnimationClip>();
  const shifted = new Set<ArrayLike<number>>();
  for (const clip of animations) {
    if ((CLIPS as readonly string[]).includes(clip.name)) clips.set(clip.name as Clip, startAtZero(clip, shifted));
  }
  return { template: scene, clips, stride, ...measure(scene, clips) };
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
   * Jumps straight to the pose for where the root is now: seated or not, and no speed carried over. For a body
   * put on somebody who is already sitting, or moved somewhere new, so it doesn't sit down or run there.
   */
  settleNow(): void {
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
    this.actions.clear();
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
    this.rig = duckRig(model);
    this.duck = 0;
    this.footLift.fill(0);
    this.lifts.fill(0);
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
    if (w <= 0.001) return;
    if (this.floorY !== null) {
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
      if (this.leftArm) solveTwoBoneIK(this.leftArm.thigh, this.leftArm.calf, this.leftArm.foot, this.grips.left, w, this.tilt);
      if (this.rightArm) solveTwoBoneIK(this.rightArm.thigh, this.rightArm.calf, this.rightArm.foot, this.grips.right, w, this.tilt);
    }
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
    const travel = Math.hypot(p.x - this.last.x, p.z - this.last.z) / dt;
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

    const w = locomotionWeights(this.speed);
    const prevPhase = this.phase;
    this.phase = (this.phase + cycleRate(this.speed, w, this.asset.stride) * dt) % 1;
    if (this.onFootstep && this.speed > 0.35 && !this.seated && !this.scripted && footstrike(prevPhase, this.phase)) {
      this.onFootstep(this.speed);
    }
    const s = this.sit * this.sit * (3 - 2 * this.sit); // ease in and out of the seat
    for (const [name, a] of this.actions) {
      if (name === 'Sit') {
        a.weight = s;
      } else {
        a.weight = w[name] * (1 - s);
        if (name !== 'Idle') a.time = ((this.phase + this.asset.footfall[name]) % 1) * a.getClip().duration;
      }
    }
    this.mixer.update(dt);
    this.root.updateMatrixWorld(true);
    this.shapeLegs(dt, s);
    this.seatedReach(s);

    if (this.leftLeg && this.rightLeg && !this.seated && !this.scripted) {
      this.groundLeg(this.leftLeg, this.leftPlant, dt, this.lifts[0]);
      this.groundLeg(this.rightLeg, this.rightPlant, dt, this.lifts[1]);
    }
  }
}
