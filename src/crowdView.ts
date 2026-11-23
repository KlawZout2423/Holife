// Draws the townspeople (crowd.ts): one Rocketbox body per person, put on when they arrive and handed back to a
// pool when they leave, animated from how they move exactly as the player is (CharacterBody). Only people in view
// and within ANIMATE_FAR are animated; past DRAW_FAR nobody is drawn at all.
import * as THREE from 'three';
import { CharacterBody, loadCharacter, type CharacterAsset } from './character.ts';
import type { Agent } from './crowd.ts';
import { dress, pickLook, restyle } from './outfits.ts';

/** Metres per cycle of the women's clips (build report); the men's are character.ts STRIDE. */
const WOMEN = { Walk: 1.457, Run: 2.12, Sprint: 3.765 };

export interface CrowdModel {
  readonly url: string;
  /** Who they look like (faresGame.ts and life.ts tell women by "woman" here, or by `female`). */
  readonly who: string;
  readonly female?: boolean;
  /** Made with light skin: outfits.ts brings their skin to a Ghanaian tone and darkens their hair. */
  readonly tone?: boolean;
  readonly stride?: { Walk: number; Run: number; Sprint: number };
}

/**
 * The townspeople's bodies: Microsoft Rocketbox avatars (MIT, public/models/LICENSE-Microsoft-Rocketbox.txt), built
 * by HoLife-rocketbox-spike/tools/build_glb.py with the men's or women's Idle/Walk/Run/Sprint/Sit clips. HTU is a
 * campus, so most are students in casual clothes, listed twice to come up twice as often; a few are staff and
 * builders. Each person also wears their own colours (outfits.ts).
 */
export const CROWD_MODELS: readonly CrowdModel[] = [
  { url: 'models/male_adult_18.glb', who: 'student in a hoodie and jeans' },
  { url: 'models/male_adult_18.glb', who: 'student in a hoodie and jeans' },
  { url: 'models/business_female_01.glb', who: 'woman in a skirt suit', female: true, tone: true, stride: WOMEN },
  { url: 'models/construction_male_03.glb', who: 'builder in overalls and a hard hat' },
  { url: 'models/wood_male_01.glb', who: 'man in a cap and denim shirt', tone: true },
  { url: 'models/sports_male_03.glb', who: 'student footballer in kit' },
];

const DRAW_FAR = 75; // m: nobody further than this is drawn
const ANIMATE_FAR = 35; // m: further than this, animate every other frame
const DEFAULT_HIPS = new THREE.Vector3(0, 0.55, 0.1);

interface Slot {
  group: THREE.Group;
  body: CharacterBody;
  /** Game time not yet shown to the body (while hidden or skipped), handed over on its next update. */
  pending: number;
  /** How far it is lifted onto the surface drawn under it (the crowd walks at y = 0; tarmac is 6 cm up). */
  lift: number;
}

/** How fast people step up onto, or down off, a raised surface (m/s): a kerb's height in about a third of a second. */
const STEP_RATE = 0.5;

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

  constructor(scene: THREE.Scene, anisotropy = 1, seed = 1) {
    this.scene = scene;
    let s = seed;
    this.rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    CROWD_MODELS.forEach((m, i) => {
      loadCharacter(m.url, anisotropy, m.stride)
        .then((asset) => (this.assets[i] = asset))
        .catch((err) => console.warn(`[HoLife] townsperson model ${m.url} failed to load; they stay away`, err));
    });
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
    this.drawn = 0;
    for (const a of agents) {
      let slot = this.slots.get(a.id);
      const fresh = !slot;
      if (!slot) {
        slot = this.take(a.model) ?? undefined;
        if (!slot) continue; // its model hasn't loaded yet: not shown
        this.slots.set(a.id, slot);
      }
      const g = slot.group;
      const lift = this.ground && !a.seated && !a.scripted ? this.ground(a.x, a.z) : 0;
      slot.lift = fresh ? lift : slot.lift + Math.max(-STEP_RATE * dt, Math.min(STEP_RATE * dt, lift - slot.lift));
      g.position.set(a.x, a.y + slot.lift, a.z);
      g.rotation.y = a.yaw;
      slot.body.seated = a.seated;
      slot.body.scripted = a.scripted;
      if (fresh) {
        slot.body.settleNow();
        slot.pending = 0;
      }
      const d = Math.hypot(a.x - cam.x, a.z - cam.z);
      this.sphere.center.set(a.x, a.y + 0.9, a.z);
      const show = d < DRAW_FAR && this.frustum.intersectsSphere(this.sphere);
      g.visible = show;
      slot.pending += dt;
      if (!show) continue;
      this.drawn++;
      if (d > ANIMATE_FAR && (this.frame + a.id) % 2 !== 0) continue;
      // Back in view after a while: start from the pose for now, rather than read all that ground as one dash.
      if (slot.pending > 0.5) slot.body.settleNow();
      slot.body.update(Math.min(slot.pending, 0.1));
      slot.pending = 0;
    }
  }

  /** A body wearing `model`, from the pool or newly made in its own clothes (outfits.ts). Null until the model loads. */
  private take(model: number): Slot | null {
    const free = this.pool.get(model);
    if (free?.length) {
      const s = free.pop()!;
      s.group.visible = true;
      restyle(s.group, pickLook(this.rand)); // someone new: their own clothes
      return s;
    }
    const asset = this.assets[model];
    if (!asset) return null;
    const group = new THREE.Group();
    group.userData.model = model;
    const body = new CharacterBody(group);
    body.attach(asset);
    dress(group, asset.template, pickLook(this.rand), !!CROWD_MODELS[model].tone); // their own clothes (and skin)
    const k = 0.96 + this.rand() * 0.08; // heights vary by a few centimetres either way
    group.scale.setScalar(k);
    this.scene.add(group);
    return { group, body, pending: 0, lift: 0 };
  }
}
