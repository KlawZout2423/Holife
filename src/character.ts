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
function measure(scene: THREE.Object3D, clips: ReadonlyMap<Clip, THREE.AnimationClip>): Pick<CharacterAsset, 'footfall' | 'sitHips'> {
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
  return { footfall, sitHips };
}

const SIT_FADE = 0.5; // seconds to settle into the seat or get up out of it
const MAX_LEAN = 0.2; // radians (about 11°) leaning into a turn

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
  rootFrame: THREE.Object3D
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
  _curPole.subVectors(_pB, _pA);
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

  private leftLeg: LegBones | null = null;
  private rightLeg: LegBones | null = null;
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
    this.turnRate = 0;
    this.last.copy(this.root.position);
    this.lastHeading = this.root.rotation.y;
    this.leftPlant.planted = false;
    this.leftPlant.weight = 0;
    this.rightPlant.planted = false;
    this.rightPlant.weight = 0;
  }

  /** Puts a loaded model on this character and hides the placeholder. */
  attach(asset: CharacterAsset): void {
    for (const child of this.root.children) if (child !== this.tilt) child.visible = false; // the capsule, head and nose
    this.tilt.clear();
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
  }

  private groundLeg(leg: LegBones, plant: FootPlant, dt: number): void {
    if (this.speed <= 0.1) {
      plant.planted = false;
      plant.weight = Math.max(0, plant.weight - 20 * dt);
      return;
    }
    leg.foot.getWorldPosition(_pC);
    leg.thigh.getWorldPosition(_pA);

    const footRelY = _pC.y - this.root.position.y;
    const isContact = footRelY <= 0.140;

    if (isContact) {
      if (!plant.planted) {
        plant.planted = true;
        plant.worldPos.copy(_pC);
        plant.worldPos.y = this.root.position.y + 0.105;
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
    const moved = still ? 0 : Math.hypot(p.x - this.last.x, p.z - this.last.z) / dt;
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
    if (this.onFootstep && this.speed > 0.35 && !this.seated && !this.scripted) {
      if ((prevPhase < 0.25 && this.phase >= 0.25) || (prevPhase < 0.75 && this.phase >= 0.75) || this.phase < prevPhase) {
        this.onFootstep(this.speed);
      }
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

    if (this.leftLeg && this.rightLeg && !this.seated && !this.scripted) {
      this.groundLeg(this.leftLeg, this.leftPlant, dt);
      this.groundLeg(this.rightLeg, this.rightPlant, dt);
    }
  }
}
