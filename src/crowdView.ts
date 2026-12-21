// Draws the townspeople (crowd.ts): one Rocketbox body per person, put on when they arrive and handed back to a
// pool when they leave, animated from how they move exactly as the player is (CharacterBody). Only people in view
// and within ANIMATE_FAR are animated; past DRAW_FAR nobody is drawn at all.
import * as THREE from 'three';
import { CharacterBody, GESTURE_FADE, loadAllGestures, loadCharacter, MOVES, STRIDE, type CharacterAsset, type Gesture, type Move } from './character.ts';
import { rng, type Agent } from './crowd.ts';
import type { Role } from './routine.ts';
import { dress, pickLook, restyle } from './outfits.ts';
import { boardingOf, onCarrier3, type Boarding } from './seating.ts';
import { rise } from './scene/hills.ts';

/** Metres per cycle of the women's clips (build report); the men's are character.ts STRIDE. */
const WOMEN = { Walk: 1.457, Run: 2.12, Sprint: 3.765 };

/** Acts can be either a baked gesture (Taunt, SitPose…) or one of the model's own moves (Talk, Wave…). */
const isMove = (name: string): name is Move => (MOVES as readonly string[]).includes(name);

function playAct(body: CharacterBody, name: string): boolean {
  return isMove(name) ? body.playMove(name, { loop: true, fade: GESTURE_FADE }) : body.playGesture(name as Gesture);
}

export interface CrowdModel {
  readonly url: string;
  /** Who they look like (faresGame.ts and life.ts tell women by "woman" here, or by `female`). */
  readonly who: string;
  readonly female?: boolean;
  /** Made with light skin: outfits.ts brings their skin to a Ghanaian tone and darkens their hair. */
  readonly tone?: boolean;
  readonly stride?: { Walk: number; Run: number; Sprint: number };
  /**
   * The day/night role(s) this body may be worn by (crowd.ts allowedModels). One body can serve two roles — the
   * bomber-jacket student also drives a keke, the cap-and-denim man is office/estates staff or a guard in navy —
   * but the agent's `role`, not its looks, decides where and when it is spawned.
   */
  readonly role?: Role | readonly Role[];
}

/**
 * The townspeople's bodies: Microsoft Rocketbox avatars (MIT, public/models/LICENSE-Microsoft-Rocketbox.txt), built
 * by HoLife-rocketbox-spike/tools/build_glb.py with the men's or women's Idle/Walk/Run/Sprint/Sit clips. HTU is a
 * campus, so most are students in casual clothes (most listed twice, to come up twice as often); a few are staff and
 * builders. Each person also wears their own colours (outfits.ts).
 */
export const CROWD_MODELS: readonly CrowdModel[] = [
  // students (2026-11-23: Rocketbox Male_Adult_04, _17, Female_Adult_08, _12, Female_Party_02, all made light-skinned)
  { url: 'models/male_adult_18.glb', who: 'student in a hoodie and jeans', role: 'student' },
  { url: 'models/male_adult_04.glb', who: 'student in a black bomber jacket and trainers', tone: true, role: ['student', 'keke-rider'] },
  { url: 'models/male_adult_04.glb', who: 'student in a black bomber jacket and trainers', tone: true, role: 'student' },
  { url: 'models/male_adult_17.glb', who: 'student in a track jacket and jeans', tone: true, role: 'student' },
  { url: 'models/male_adult_17.glb', who: 'student in a track jacket and jeans', tone: true, role: 'student' },
  { url: 'models/female_adult_08.glb', who: 'young woman in a T-shirt and jeans', female: true, tone: true, stride: WOMEN, role: 'student' },
  { url: 'models/female_adult_08.glb', who: 'young woman in a T-shirt and jeans', female: true, tone: true, stride: WOMEN, role: 'student' },
  { url: 'models/female_adult_12.glb', who: 'young woman in a zip hoodie and shorts', female: true, tone: true, stride: WOMEN, role: 'student' },
  { url: 'models/female_adult_12.glb', who: 'young woman in a zip hoodie and shorts', female: true, tone: true, stride: WOMEN, role: 'student' },
  { url: 'models/female_party_02.glb', who: 'young woman with curly hair, in a top and shorts', female: true, tone: true, stride: WOMEN, role: 'student' },
  { url: 'models/female_party_02.glb', who: 'young woman with curly hair, in a top and shorts', female: true, tone: true, stride: WOMEN, role: 'student' },
  { url: 'models/sports_male_03.glb', who: 'student footballer in kit', role: 'footballer' },
  // staff, traders and builders
  { url: 'models/business_female_01.glb', who: 'woman in a skirt suit', female: true, tone: true, stride: WOMEN, role: 'staff' },
  { url: 'models/construction_male_03.glb', who: 'builder in overalls and a hard hat', role: 'staff' },
  { url: 'models/wood_male_01.glb', who: 'man in a cap and denim shirt', tone: true, role: ['staff', 'guard'] },
  // Mixamo downloads, converted by tools/mixamo/build_avatar.py: their own skin/clothes and the same five core
  // Rocketbox clips on Bip01 bones. Appended, never substituted for the Rocketbox bodies above. Those clips have the
  // Rocketbox bake's drift (STRIDE), even on the two women's rigs; decimated to ~8k tris / 512px maps for the gate.
  { url: 'models/mixamo_ch01.glb', who: 'student in casual clothes', stride: STRIDE, role: 'student' },
  { url: 'models/mixamo_ch08.glb', who: 'student in a grey hoodie, with a beard', stride: STRIDE, role: 'student' },
  { url: 'models/mixamo_ch26.glb', who: 'young woman in casual clothes', female: true, stride: STRIDE, role: 'student' },
  { url: 'models/mixamo_ch41.glb', who: 'young woman in a plain top and trousers', female: true, stride: STRIDE, role: 'student' },
  // 27–28 November downloads, baked by tools/build_27_28_avatars.py onto the same Bip01 rig and five clips.
  { url: 'models/mixamo_samanta.glb', who: 'shop attendant in her work clothes', female: true, stride: STRIDE, role: 'staff' },
  { url: 'models/mixamo_indian_suit.glb', who: 'office worker in a suit', stride: STRIDE, role: 'staff' },
];

export const DRAW_FAR = 75; // m: nobody further than this is drawn
// Everyone drawn animates every frame: past this the old every-other-frame update read as pose stepping.
export const ANIMATE_FAR = DRAW_FAR;
const DEFAULT_HIPS = new THREE.Vector3(0, 0.55, 0.1);

// Footballer gear: just a ball at the foot, shared by every body and hidden on anyone not on a footballer routine.
// One plain mesh, no rig: the walk/jog clips animate the body as usual.
const BALL_GEO = new THREE.SphereGeometry(0.11, 8, 6);
const BALL_MAT = new THREE.MeshLambertMaterial({ color: 0xf7f3e6 });

/**
 * The vehicle somebody is getting into, riding in or getting out of (crowd.ts: walking to its door, stepping in,
 * sitting down, seated, getting up, stepping out: all the while they hold one of its seats), or null.
 */
function aboard(a: Agent): Boarding | null {
  return a.seat ? boardingOf(a.seat) : null;
}

/**
 * The point used to decide whether a body is near enough and in frame. While somebody is getting into or riding in
 * a keke, that is the keke: a seat moves with it, so culling the rider on their own stale world point made them
 * vanish from inside a visible vehicle.
 */
export function cullTarget(a: Agent): { x: number; y: number; z: number } {
  const b = aboard(a);
  return b
    ? { x: b.carrier.x, y: (b.carrier.y ?? 0) + 0.9, z: b.carrier.z }
    : { x: a.x, y: a.y + 0.9, z: a.z };
}

/** (x, z) in a vehicle's own frame (as player.ts toCarrier), or null more than 2.5 m from its middle. */
function local(b: Boarding, x: number, z: number): { x: number; z: number } | null {
  const c = b.carrier;
  const dx = x - c.x;
  const dz = z - c.z;
  if (dx * dx + dz * dz > 6.25) return null;
  const cos = Math.cos(c.yaw);
  const sin = Math.sin(c.yaw);
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
}

/** The underside of the vehicle's roof over (x, z), or null: the body ducks under it (character.ts). */
function roofOver(b: Boarding | null, x: number, z: number): number | null {
  if (!b?.roof) return null;
  const l = local(b, x, z);
  const r = l && b.roof(l.x, l.z);
  return r == null ? null : (b.carrier.y ?? 0) + r;
}

/** The cab's floor under (x, z) (the same open floor as player.ts floorAt), or null outside it. */
function floorUnder(b: Boarding, x: number, z: number): number | null {
  const l = local(b, x, z);
  return l && Math.abs(l.x) < 0.62 && l.z > -0.3 && l.z < 0.66 ? (b.carrier.y ?? 0) + b.floor : null;
}

interface Slot {
  /** The vehicle they're getting into or riding in: its roof and floor shape the body. */
  aboard: Boarding | null;
  /** The ground or cab floor under a foot, while aboard (made once per body, not each frame). */
  groundAt: (x: number, z: number) => number;
  /** Where the hands close on the bars, in the world, while driving (made once per body, moved each frame). */
  grips: { left: THREE.Vector3; right: THREE.Vector3 };
  group: THREE.Group;
  body: CharacterBody;
  /** Game time not yet shown to the body (while hidden or skipped), handed over on its next update. */
  pending: number;
  /** How far it is lifted onto the surface drawn under it (the crowd walks at y = 0; tarmac is 6 cm up). */
  lift: number;
  /** The wearer's Agent.acts already played: a different count is a new clip to act out. */
  acts: number;
  /** A replacement clip waiting for the old one to fade out; no hard pose cut. */
  pendingGesture: Gesture | null;
  /** Seconds left before that replacement can start. */
  gestureWait: number;
  /** A model's own move (e.g. Talk) currently playing for an act, stopped when the line is done. */
  actingMove: Move | null;
  /** The ball, shown only while this body is worn by a footballer. */
  props: THREE.Group;
}

/** How fast people step up onto, or down off, a raised surface (m/s): a kerb's height in about a third of a second. */
const STEP_RATE = 0.5;

/**
 * How far to lift somebody so their feet are on the ground drawn under them. Walkers are kept at y = 0, but a shopkeeper at
 * their shop's floor: what they stand at already is taken off, or the floor counts twice and they float. People sitting
 * down, seated or getting up keep their own height.
 */
export function liftOf(a: Pick<Agent, 'x' | 'y' | 'z' | 'seated' | 'scripted'>, ground: ((x: number, z: number) => number) | null): number {
  return ground && !a.seated && !a.scripted ? ground(a.x, a.z) - a.y : 0;
}

export class CrowdView {
  private readonly scene: THREE.Scene;
  private readonly assets: (CharacterAsset | null)[] = CROWD_MODELS.map(() => null);
  private readonly slots = new Map<number, Slot>();
  private readonly pool = new Map<number, Slot[]>();
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 1.2);
  private readonly rand: () => number;
  private frame = 0;
  /** The baked Mixamo clips (bodyEmotes.ts), once loaded: every body gets them, and plays those its rig fits. */
  private gestures: ReadonlyMap<Gesture, THREE.AnimationClip> | null = null;

  constructor(scene: THREE.Scene, anisotropy = 1, seed = 1) {
    this.scene = scene;
    let s = seed;
    this.rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    CROWD_MODELS.forEach((m, i) => {
      loadCharacter(m.url, anisotropy, m.stride)
        .then((asset) => (this.assets[i] = asset))
        .catch((err) => console.warn(`[HoLife] townsperson model ${m.url} failed to load; they stay away`, err));
    });
    loadAllGestures() // the emotes, the vehicle clips and the life bundle (the moves Rocketbox bodies borrow)
      .then((clips) => {
        this.gestures = clips;
        for (const s of this.slots.values()) s.body.setGestures(clips);
        for (const free of this.pool.values()) for (const s of free) s.body.setGestures(clips);
      })
      .catch((err) => console.warn('[HoLife] gesture bundle failed to load; the townspeople only walk and sit', err));
  }

  /** Where a model's hips are when seated (for crowd.ts to put people on seats), or a stand-in before it loads. */
  hips(model: number): THREE.Vector3 {
    return this.assets[model]?.sitHips ?? DEFAULT_HIPS;
  }

  /** How many townspeople are drawn this frame (for the HUD and tests). */
  drawn = 0;

  /**
   * The height of the walkable surface at (x, z) (WorldInfo.ground). Walkers stand on it; people sitting down,
   * seated or getting up keep the crowd's own height (their seat's), eased in and out so nobody pops.
   */
  ground: ((x: number, z: number) => number) | null = null;

  /** Puts everyone where the crowd says they are and animates those in view. Call after the camera has moved. */
  update(dt: number, agents: readonly Agent[], camera: THREE.Camera): void {
    this.frame++;
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const here = new Set<number>();
    for (const a of agents) here.add(a.id);
    for (const [id, slot] of this.slots) {
      if (here.has(id)) continue;
      this.slots.delete(id);
      slot.group.visible = false;
      const model = slot.group.userData.model as number;
      const free = this.pool.get(model) ?? [];
      free.push(slot);
      this.pool.set(model, free);
    }
    const cam = camera.position;
    const eyeRise = rise(cam.x, cam.z);
    this.drawn = 0;
    for (const a of agents) {
      let slot = this.slots.get(a.id);
      const fresh = !slot;
      if (!slot) {
        slot = this.take(a.model, a.look) ?? undefined;
        if (!slot) continue; // its model hasn't loaded yet: not shown
        this.slots.set(a.id, slot);
      }
      const g = slot.group;
      const lift = liftOf(a, this.ground);
      slot.lift = fresh ? lift : slot.lift + Math.max(-STEP_RATE * dt, Math.min(STEP_RATE * dt, lift - slot.lift));
      g.position.set(a.x, a.y + slot.lift, a.z);
      g.rotation.y = a.yaw;
      slot.body.seated = a.seated;
      slot.body.scripted = a.scripted;
      // Getting into a keke they duck under its roof and step up onto its floor, and ride with their feet on it, as
      // the player does (player.ts): without this they walked in upright with their heads through the roof.
      const b = aboard(a);
      slot.aboard = b;
      slot.body.floorY = b ? (b.carrier.y ?? 0) + b.floor : null;
      slot.body.groundAt = b ? slot.groundAt : null;
      // In the driver's seat the hands go onto the handlebar's grips (which turn as it steers and move as it rides), as
      // the player's do: without this the drivers sat with their hands in their laps while the bars turned.
      if (b?.grips) {
        const l = onCarrier3(b.carrier, b.grips.left.x, b.grips.left.y, b.grips.left.z);
        const r = onCarrier3(b.carrier, b.grips.right.x, b.grips.right.y, b.grips.right.z);
        slot.grips.left.set(l.x, l.y, l.z);
        slot.grips.right.set(r.x, r.y, r.z);
        slot.body.grips = slot.grips;
      } else slot.body.grips = null;
      if (fresh) {
        slot.body.settleNow();
        slot.pending = 0;
        slot.acts = a.acts; // somebody new to this body: only clips they act out from now on
      }
      const c = cullTarget(a);
      const d = Math.hypot(c.x - cam.x, c.z - cam.z);
      this.sphere.center.set(c.x, c.y + rise(c.x, c.z) - eyeRise, c.z); // as they are drawn, on the hills
      const show = d < DRAW_FAR && this.frustum.intersectsSphere(this.sphere);
      g.visible = show;
      slot.props.visible = a.role === 'footballer' && a.kit !== false;
      slot.pending += dt;
      if (!show) continue;
      this.drawn++;
      if (d > ANIMATE_FAR && (this.frame + a.id) % 2 !== 0) continue;
      // Back in view after a while: resync the bookkeeping, but keep the pose they were already pulling. A full
      // settleNow() here cut a walker to idle, dropped its gesture and unplanted its feet on every frustum edge.
      if (slot.pending > 0.5) slot.body.resync();
      // A clip to act out (crowd.ts perform). Try it first; if another clip still owns the pose, fade that one out
      // and retry after the fade instead of stopping it at weight 1 and cutting to the new pose.
      if (slot.acts !== a.acts) {
        // A new cue replaces any move still playing, as a new gesture replaces the old one below.
        if (slot.actingMove) {
          slot.body.stopMove(GESTURE_FADE);
          slot.actingMove = null;
        }
        slot.acts = a.acts;
        if (a.act && a.still > 0) {
          const name = a.act;
          if (isMove(name)) {
            slot.pendingGesture = null;
            slot.gestureWait = 0;
            slot.actingMove = playAct(slot.body, name) ? name : null;
          } else if (slot.gestureWait > 0) slot.pendingGesture = name as Gesture;
          else if (!playAct(slot.body, name)) {
            slot.body.stopGesture(GESTURE_FADE);
            slot.pendingGesture = name as Gesture;
            slot.gestureWait = GESTURE_FADE;
          }
        }
      }
      if (slot.actingMove && a.still <= 0) {
        slot.body.stopMove(GESTURE_FADE);
        slot.actingMove = null;
      }
      if (slot.gestureWait > 0) {
        slot.gestureWait = Math.max(0, slot.gestureWait - dt);
        if (slot.gestureWait === 0 && slot.pendingGesture) {
          const name = slot.pendingGesture;
          slot.pendingGesture = null;
          if (slot.actingMove) {
            slot.body.stopMove(GESTURE_FADE);
            slot.actingMove = null;
          }
          slot.body.playGesture(name);
        }
      }
      slot.body.update(Math.min(slot.pending, 0.1));
      slot.pending = 0;
    }
  }

  /**
   * A body wearing `model`, from the pool or newly made in its own clothes (outfits.ts): those `look` gives (a seed:
   * somebody in particular, cast.ts, wears the same each time), else any. Null until the model loads.
   */
  private take(model: number, look: number | null = null): Slot | null {
    const clothes = pickLook(look === null ? this.rand : rng(look));
    const free = this.pool.get(model);
    if (free?.length) {
      const s = free.pop()!;
      s.group.visible = true;
      s.props.visible = false; // the next wearer may not be a footballer
      s.pendingGesture = null; // a new wearer does not inherit the last one's held clip
      s.gestureWait = 0;
      if (s.actingMove) {
        s.body.stopMove(0);
        s.actingMove = null;
      }
      restyle(s.group, clothes); // someone new: their own clothes
      return s;
    }
    const asset = this.assets[model];
    if (!asset) return null;
    const group = new THREE.Group();
    group.userData.model = model;
    const body = new CharacterBody(group);
    if (this.gestures) body.setGestures(this.gestures);
    body.attach(asset);
    dress(group, asset.template, clothes, !!CROWD_MODELS[model].tone); // their own clothes (and skin)
    const props = new THREE.Group();
    const ball = new THREE.Mesh(BALL_GEO, BALL_MAT);
    ball.position.set(0.3, 0.11, -0.04);
    props.add(ball);
    props.visible = false;
    group.add(props);
    const k = 0.96 + this.rand() * 0.08; // heights vary by a few centimetres either way
    group.scale.setScalar(k);
    this.scene.add(group);
    const slot: Slot = { group, body, pending: 0, lift: 0, aboard: null, groundAt: (x, z) => 0, grips: { left: new THREE.Vector3(), right: new THREE.Vector3() }, acts: 0, pendingGesture: null, gestureWait: 0, actingMove: null, props };
    body.ceilingAt = (x, z) => roofOver(slot.aboard, x, z);
    slot.groundAt = (x, z) => (slot.aboard && floorUnder(slot.aboard, x, z)) ?? (this.ground ? this.ground(x, z) : 0);
    return slot;
  }
}
