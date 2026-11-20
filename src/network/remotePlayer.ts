import * as THREE from 'three';
import { CharacterBody, loadCharacter, type CharacterAsset, CHARACTER_URL } from '../character.ts';
import { angleTo } from '../locomotion.ts';
import { AVATAR_OPTIONS } from './identity.ts';
import type { PlayerSnapshot, GaitType } from './protocol.ts';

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

export function makeNameSprite(name: string, isSelf = false): THREE.Sprite {
  if (typeof document === 'undefined') {
    return new THREE.Sprite();
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = isSelf ? 'rgba(15, 30, 55, 0.75)' : 'rgba(0, 0, 0, 0.55)';
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(8, 8, 240, 48, 8);
      ctx.fill();
      if (isSelf) {
        ctx.strokeStyle = 'rgba(92, 156, 230, 0.6)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    } else {
      ctx.fillRect(8, 8, 240, 48);
    }
    ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = isSelf ? '#aadcff' : '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 128, 32);
  }
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.position.y = 2.15;
  sprite.scale.set(1.3, 0.325, 1);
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
  readonly group: THREE.Group;
  readonly body: CharacterBody;

  private readonly anisotropy: number;
  private nameSprite: THREE.Sprite | null = null;
  private targetPos = new THREE.Vector3();
  private targetYaw = 0;
  private targetSpeed = 0;
  private targetGait: GaitType = 'idle';
  private targetSeated = false;

  private currentSpeed = 0;
  private disposed = false;

  constructor(scene: THREE.Scene, snapshot: PlayerSnapshot, anisotropy = 1) {
    this.id = snapshot.id;
    this.name = snapshot.name;
    this.modelIndex = snapshot.modelIndex ?? 0;
    this.anisotropy = anisotropy;

    this.group = new THREE.Group();
    this.group.position.set(snapshot.x, snapshot.y, snapshot.z);
    this.group.rotation.y = snapshot.yaw;
    scene.add(this.group);

    // Nametag billboard
    this.nameSprite = makeNameSprite(this.name);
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
    this.loadModel(this.modelIndex);

    this.applySnapshot(snapshot);
  }

  private loadModel(modelIdx: number): void {
    const opt = AVATAR_OPTIONS[modelIdx] ?? AVATAR_OPTIONS[0];
    getOrLoadAsset(opt.url, this.anisotropy, opt.stride)
      .then((asset) => {
        if (this.disposed) return;
        const ph = this.group.getObjectByName('remote_placeholder');
        if (ph) this.group.remove(ph);
        this.body.attach(asset);
      })
      .catch((err) => console.warn(`[RemotePlayer] failed to load avatar ${opt.url} for ${this.id}:`, err));
  }

  applySnapshot(snap: PlayerSnapshot): void {
    if (snap.name !== this.name) {
      this.name = snap.name;
      if (this.nameSprite) {
        this.group.remove(this.nameSprite);
        this.nameSprite.material.dispose();
        this.nameSprite = makeNameSprite(this.name);
        this.group.add(this.nameSprite);
      }
    }

    if (typeof snap.modelIndex === 'number' && snap.modelIndex !== this.modelIndex) {
      this.modelIndex = snap.modelIndex;
      this.loadModel(this.modelIndex);
    }

    this.targetPos.set(snap.x, snap.y, snap.z);
    this.targetYaw = snap.yaw;
    this.targetSpeed = snap.speed;
    this.targetGait = snap.gait;
    this.targetSeated = !!snap.seated;
  }

  update(dt: number): void {
    if (this.disposed) return;

    // Smooth exponential decay interpolation for position (lambda = 16)
    const factor = 1 - Math.exp(-16 * dt);
    this.group.position.lerp(this.targetPos, factor);

    // Smooth yaw rotation via shortest angle
    const diff = angleTo(this.group.rotation.y, this.targetYaw);
    this.group.rotation.y += diff * factor;

    // Smooth speed interpolation
    this.currentSpeed += (this.targetSpeed - this.currentSpeed) * factor;

    // Update body animations
    this.body.seated = this.targetSeated;
    this.body.update(dt);
  }

  dispose(scene: THREE.Scene): void {
    this.disposed = true;
    if (this.nameSprite) {
      this.nameSprite.material.dispose();
    }
    scene.remove(this.group);
  }
}
