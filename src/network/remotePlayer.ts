import * as THREE from 'three';
import { CharacterBody, loadAllGestures, loadCharacter, type CharacterAsset } from '../character.ts';
import { performEmote } from '../bodyEmotes.ts';
import type { EmoteId } from './socialProtocol.ts';
import { angleTo } from '../locomotion.ts';
import { AVATAR_OPTIONS } from './identity.ts';
import { decodeLook, dress, lookOf, restyle } from '../outfits.ts';
import { lifestyleLabel, type Lifestyle } from '../lifestyle.ts';
import { DampedFollow } from '../smoothing.ts';
import type { PlayerSnapshot, RideState } from './protocol.ts';

// Shared asset cache so we don't reload GLBs across remote players
const assetCache = new Map<string, Promise<CharacterAsset>>();

function getOrLoadAsset(url: string, anisotropy = 1, stride?: { Walk: number; Run: number; Sprint: number }): Promise<CharacterAsset> {
  let p = assetCache.get(url);
  if (!p) {
    p = loadCharacter(url, anisotropy, stride);
    assetCache.set(url, p);
  }
  return p;
}

/**
 * The remote avatars who are actually on foot. Somebody sitting in a car is part of it, not somebody in the road for
 * it to stop for: their root is at the seat, inside the vehicle's own footprint.
 */
export function remoteFeet(
  remotes: Iterable<{ seated: boolean; group: { position: { x: number; z: number } } }>,
): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (const rp of remotes) {
    if (!rp.seated) out.push({ x: rp.group.position.x, z: rp.group.position.z });
  }
  return out;
}

export function makeNameSprite(name: string, isSelf = false, lifestyle?: Lifestyle): THREE.Sprite {
  if (typeof document === 'undefined') {
    return new THREE.Sprite();
  }
  const status = lifestyle ? lifestyleLabel(lifestyle) : '';
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = status ? 80 : 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isSelf ? 'rgba(15, 30, 55, 0.75)' : 'rgba(0, 0, 0, 0.55)';
    const h = status ? 64 : 48;
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(8, 8, 240, h, 8);
      ctx.fill();
      if (isSelf) {
        ctx.strokeStyle = 'rgba(92, 156, 230, 0.6)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    } else {
      ctx.fillRect(8, 8, 240, h);
    }
    // Shrink the type until the name fits the tag (names are up to 20 characters).
    let size = 24;
    do ctx.font = `bold ${size}px system-ui, -apple-system, sans-serif`;
    while (ctx.measureText(name).width > 224 && --size > 12);
    ctx.fillStyle = isSelf ? '#aadcff' : '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 128, status ? 29 : 32);
    if (status) {
      ctx.font = '600 14px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = lifestyle === 'luxury' ? '#fde68a' : lifestyle === 'comfortable' ? '#bfdbfe' : '#cbd5e1';
      ctx.fillText(`◆ ${status}`, 128, 53);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.position.y = 2.15;
  sprite.scale.set(1.3, status ? 0.4 : 0.325, 1);
  return sprite;
}

/**
 * Represents another player connected over the network.
 * Handles spatial positioning, nametag, smooth dead-reckoning interpolation, and avatar animation.
 */
export class RemotePlayer {
  readonly id: string;
  name: string;
  modelIndex: number;
  /** Their skin tone and clothes (outfits.ts encodeLook), or undefined: the avatar as it comes. */
  look: string | undefined;
  /** The body they have on, once loaded (its materials are the template's until dressed). */
  private asset: CharacterAsset | null = null;
  private dressed = false;
  /** Has joined voice chat. */
  voice = false;
  /** Room-grade status, shown under the name for other players. */
  private lifestyle: Lifestyle | undefined;
  readonly group: THREE.Group;
  readonly body: CharacterBody;

  private readonly anisotropy: number;
  private nameSprite: THREE.Sprite | null = null;
  private targetPos = new THREE.Vector3();
  private targetYaw = 0;
  /** Unwrapped yaw, so a snapshot crossing ±π does not make the avatar spin the long way round. */
  private yawUnwrapped = 0;
  /** Velocity-level followers for the snapshot position and facing (the useful part of a PID controller). */
  private readonly followX = new DampedFollow(0, FOLLOW);
  private readonly followY = new DampedFollow(0, FOLLOW);
  private readonly followZ = new DampedFollow(0, FOLLOW);
  private readonly followYaw = new DampedFollow(0, FOLLOW);
  private targetSeated = false;
  /** The vehicle they're driving (network/rides.ts moves everybody's copy of it), or null on foot. */
  ride: RideState | null = null;
  /** Whether their latest snapshot has them sitting, on a bench or in a vehicle. */
  get seated(): boolean { return this.targetSeated; }
  /** The next update jumps straight to the target instead of gliding (first sight, or a teleport). */
  private snap = true;
  /** Counts avatar loads, so a slow load that finishes after a newer one doesn't put the old avatar back on. */
  private loadId = 0;
  private disposed = false;

  constructor(scene: THREE.Scene, snapshot: PlayerSnapshot, anisotropy = 1) {
    this.id = snapshot.id;
    this.name = snapshot.name;
    this.modelIndex = snapshot.modelIndex ?? 0;
    this.look = snapshot.look;
    this.lifestyle = snapshot.lifestyle;
    this.anisotropy = anisotropy;

    this.group = new THREE.Group();
    this.group.position.set(snapshot.x, snapshot.y, snapshot.z);
    this.group.rotation.y = snapshot.yaw;
    this.yawUnwrapped = snapshot.yaw;
    this.followX.reset(snapshot.x);
    this.followY.reset(snapshot.y);
    this.followZ.reset(snapshot.z);
    this.followYaw.reset(snapshot.yaw);
    scene.add(this.group);

    // Nametag billboard
    this.nameSprite = makeNameSprite(this.name, false, this.lifestyle);
    this.group.add(this.nameSprite);

    // Temporary placeholder capsule while GLB loads
    const placeholder = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32, 0.8, 2, 8),
      new THREE.MeshLambertMaterial({ color: 0x4a90e2 })
    );
    placeholder.position.y = 0.95;
    placeholder.name = 'remote_placeholder';
    this.group.add(placeholder);

    this.body = new CharacterBody(this.group);
    // The baked Mixamo clips, so their dances and taunts show here as on their own screen (bodyEmotes.ts).
    loadAllGestures()
      .then((clips) => {
        if (!this.disposed) this.body.setGestures(clips);
      })
      .catch(() => {}); // they still walk and sit without it
    this.loadModel(this.modelIndex);

    this.applySnapshot(snapshot);
  }

  private loadModel(modelIdx: number): void {
    const opt = AVATAR_OPTIONS[modelIdx] ?? AVATAR_OPTIONS[0];
    const id = ++this.loadId;
    getOrLoadAsset(opt.url, this.anisotropy, opt.stride)
      .then((asset) => {
        if (this.disposed || id !== this.loadId) return;
        this.removePlaceholder();
        this.body.attach(asset);
        this.asset = asset;
        this.dressed = false; // a new body, with the shared materials
        this.wear();
      })
      .catch((err) => console.warn(`[RemotePlayer] failed to load avatar ${opt.url} for ${this.id}:`, err));
  }

  /** Dresses the body in their look (their skin tone and clothes), as the player sees themselves. */
  private wear(): void {
    const look = decodeLook(this.look);
    if (!this.asset || !look) return;
    if (this.dressed) restyle(this.group, lookOf(look));
    else dress(this.group, this.asset.template, lookOf(look), true);
    this.dressed = true;
  }

  /** Acts out an emote they sent (a dance, a taunt) on their body; only the bubble while they sit or ride. True if it did. */
  perform(emote: EmoteId): boolean {
    return performEmote(this.body, emote) !== null;
  }

  applySnapshot(snap: PlayerSnapshot): void {
    const status = snap.lifestyle;
    if (snap.name !== this.name || status !== this.lifestyle) {
      this.name = snap.name;
      this.lifestyle = status;
      if (this.nameSprite) {
        this.group.remove(this.nameSprite);
        disposeSprite(this.nameSprite);
        this.nameSprite = makeNameSprite(this.name, false, this.lifestyle);
        this.group.add(this.nameSprite);
      }
    }

    if (typeof snap.modelIndex === 'number' && snap.modelIndex !== this.modelIndex) {
      this.modelIndex = snap.modelIndex;
      this.loadModel(this.modelIndex);
    }
    if (snap.look !== this.look) {
      this.look = snap.look;
      this.wear();
    }

    this.targetPos.set(snap.x, snap.y, snap.z);
    this.targetYaw = snap.yaw;
    this.yawUnwrapped += angleTo(this.yawUnwrapped, snap.yaw);
    this.targetSeated = !!snap.seated;
    this.ride = snap.ride ?? null;
    this.voice = snap.voice === true;
    // Further than anyone can run between two snapshots: they teleported (spawned, ?at=...), so don't glide there.
    if (this.group.position.distanceTo(this.targetPos) > TELEPORT) this.snap = true;
  }

  update(dt: number): void {
    if (this.disposed) return;

    this.body.seated = this.targetSeated;
    if (this.snap) {
      this.snap = false;
      this.group.position.copy(this.targetPos);
      this.followX.reset(this.targetPos.x);
      this.followY.reset(this.targetPos.y);
      this.followZ.reset(this.targetPos.z);
      this.group.rotation.y = this.yawUnwrapped;
      this.followYaw.reset(this.yawUnwrapped);
      this.body.settleNow(); // don't play a sprint for the jump
      return;
    }
    // Critically damped followers chase the latest snapshot. Unlike a plain lerp they carry velocity, so an
    // irregular snapshot interval does not change how the avatar eases into a stop or a new heading.
    this.group.position.set(
      this.followX.step(this.targetPos.x, dt),
      this.followY.step(this.targetPos.y, dt),
      this.followZ.step(this.targetPos.z, dt),
    );
    this.group.rotation.y = this.followYaw.step(this.yawUnwrapped, dt);

    // The body animates from how far the root moved, so the gait follows from the movement itself.
    this.body.update(dt);
  }

  dispose(scene: THREE.Scene): void {
    this.disposed = true;
    if (this.nameSprite) disposeSprite(this.nameSprite);
    this.removePlaceholder();
    scene.remove(this.group);
  }

  private removePlaceholder(): void {
    const ph = this.group.getObjectByName('remote_placeholder') as THREE.Mesh | undefined;
    if (!ph) return;
    this.group.remove(ph);
    ph.geometry.dispose();
    (ph.material as THREE.Material).dispose();
  }
}

/** Metres between snapshots beyond which a remote player is moved at once rather than glided. */
const TELEPORT = 8;
/** Spring frequency of the remote-player followers (rad/s), near the old 16/s lerp's response but frame-rate independent. */
const FOLLOW = 16;

function disposeSprite(sprite: THREE.Sprite): void {
  sprite.material.map?.dispose(); // the canvas texture is not freed with the material
  sprite.material.dispose();
}
