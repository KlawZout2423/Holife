// Draws the goats, hens and dogs (animals.ts): a body each, put on when one comes near enough to make out and handed
// back when it goes, in one of a few coats. Only those that were on screen last frame are animated.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { ANIMALS, type Animal, type AnimalKind } from './animals.ts';
import { createGLTFLoader } from './assets/gltfLoader.ts';
import { registerStage1Material } from './scene/stage1Materials.ts';

/** m: past this they're too small to make out, and aren't drawn. */
export const SEEN: Record<AnimalKind, number> = { goat: 75, hen: 45, dog: 75 };

interface Coat {
  /** Times the picture's own colour (over 1 is lighter). */
  readonly tint: readonly [number, number, number];
  /** 0..1: how much of the picture's colour is taken out first, for the white and grey ones. */
  readonly bleach: number;
}
/** [guess] the mix seen about Ho: goats brown, black, white and tan; brown and black hens, a few white; tan dogs. */
export const COATS: Record<AnimalKind, readonly Coat[]> = {
  goat: [
    { tint: [1.25, 1.2, 1.15], bleach: 0 },
    { tint: [0.26, 0.24, 0.22], bleach: 0.6 },
    { tint: [3.6, 3.35, 2.9], bleach: 0.85 },
    { tint: [2.1, 1.75, 1.35], bleach: 0.15 },
  ],
  hen: [
    { tint: [1.1, 1.1, 1.1], bleach: 0 },
    { tint: [1.5, 1.35, 1.1], bleach: 0.1 },
    { tint: [0.38, 0.36, 0.36], bleach: 0.5 },
    { tint: [3.5, 3.3, 2.9], bleach: 0.8 },
  ],
  dog: [
    { tint: [1, 1, 1], bleach: 0 },
    { tint: [1.3, 1.22, 1.08], bleach: 0.12 },
    { tint: [0.3, 0.3, 0.32], bleach: 0.5 },
  ],
};
/** They're not all one size: this much either way. */
const SIZES = 0.12;
const FADE = 0.3; // s between clips
/** Walk cycles a second at the most: running, its legs go no faster than this. */
const QUICKEST: Record<AnimalKind, number> = { goat: 3.2, hen: 5.5, dog: 3.4 };
const SHADOW = { most: 32, dark: 0.42, size: { goat: [0.42, 0.95], hen: [0.26, 0.36], dog: [0.36, 1] } as Record<AnimalKind, [number, number]> };

type ClipName = 'Idle' | 'Walk' | 'Feed';
interface Source {
  scene: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  coats: THREE.Material[];
}
interface Body {
  readonly kind: AnimalKind;
  readonly group: THREE.Group;
  readonly mesh: THREE.SkinnedMesh;
  readonly mixer: THREE.AnimationMixer;
  readonly actions: Map<string, THREE.AnimationAction>;
  playing: ClipName;
  size: number;
  /** The last frame it was drawn in, and s of time it hasn't been shown yet. */
  drawn: number;
  pending: number;
}
type Load = (kind: AnimalKind) => Promise<{ scene: THREE.Object3D; animations: THREE.AnimationClip[] }>;

const fraction = (v: number) => v - Math.floor(v);

export class AnimalsView {
  /** The height of the walkable surface at (x, z) (WorldInfo.ground). */
  ground: (x: number, z: number) => number = () => 0;
  /** How many are near enough to draw. */
  drawn = 0;
  /** Once every model has loaded, or failed to. */
  readonly loaded: Promise<void>;
  readonly shadows: THREE.InstancedMesh;
  private readonly scene: THREE.Scene;
  private readonly sources = new Map<AnimalKind, Source>();
  private readonly bodies = new Map<number, Body>();
  private readonly spare: Record<AnimalKind, Body[]> = { goat: [], hen: [], dog: [] };
  private readonly m = new THREE.Matrix4();
  private frame = 0;

  constructor(scene: THREE.Scene, load: Load = (kind) => createGLTFLoader().loadAsync(ANIMALS[kind].url), anisotropy = 1) {
    this.scene = scene;
    this.shadows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1, 2, 2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x05070c, map: roundPatch(), transparent: true, opacity: SHADOW.dark, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      SHADOW.most,
    );
    this.shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shadows.name = 'animal shadows';
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = 1;
    this.shadows.count = 0;
    scene.add(this.shadows);
    this.loaded = Promise.all(
      (Object.keys(ANIMALS) as AnimalKind[]).map((kind) =>
        load(kind)
          .then((gltf) => void this.sources.set(kind, prepare(kind, gltf, anisotropy)))
          .catch((err) => console.warn(`[HoLife] ${ANIMALS[kind].url} failed to load; the town has no ${kind}s`, err)),
      ),
    ).then(() => {});
  }

  /** Puts each where the town says it is. `sun` is the way to the sun or moon, `darkness` 0..1. */
  update(dt: number, animals: readonly Animal[], camera: THREE.Camera, sun: THREE.Vector3, darkness: number): void {
    this.frame++;
    const near = new Set<number>();
    for (const a of animals) {
      if (this.sources.has(a.kind) && Math.hypot(a.x - camera.position.x, a.z - camera.position.z) < SEEN[a.kind]) near.add(a.id);
    }
    for (const [id, body] of this.bodies) {
      if (near.has(id)) continue;
      this.bodies.delete(id);
      this.scene.remove(body.group);
      this.spare[body.kind].push(body);
    }
    this.drawn = near.size;
    const lean = Math.min(0.5, (0.25 * Math.hypot(sun.x, sun.z)) / Math.max(sun.y, 0.1)) / Math.max(1e-6, Math.hypot(sun.x, sun.z));
    let k = 0;
    for (const a of animals) {
      if (!near.has(a.id)) continue;
      const body = this.bodies.get(a.id) ?? this.take(a);
      const y = this.ground(a.x, a.z);
      body.group.position.set(a.x, y, a.z);
      body.group.rotation.y = a.yaw;
      this.act(body, a, dt);
      if (k < SHADOW.most) {
        const [wide, long] = SHADOW.size[a.kind];
        const [s, c] = [Math.sin(a.yaw) * body.size, Math.cos(a.yaw) * body.size];
        const off = lean * SHADOW.size[a.kind][0]; // the body is above it, so it lies a little away from the sun
        this.m.set(c * wide, 0, s * long, a.x - sun.x * off, 0, 1, 0, y + 0.02, -s * wide, 0, c * long, a.z - sun.z * off, 0, 0, 0, 1);
        this.shadows.setMatrixAt(k++, this.m);
      }
    }
    this.shadows.count = k;
    this.shadows.visible = k > 0;
    this.shadows.instanceMatrix.needsUpdate = true;
    (this.shadows.material as THREE.MeshBasicMaterial).opacity = SHADOW.dark * (1 - 0.6 * darkness);
  }

  private act(body: Body, a: Animal, dt: number): void {
    const want: ClipName = a.speed > 0.02 ? 'Walk' : a.state === 'feed' && body.actions.has('Feed') ? 'Feed' : 'Idle';
    if (want !== body.playing) {
      body.actions.get(body.playing)!.fadeOut(FADE);
      body.actions.get(want)!.reset().fadeIn(FADE).play();
      body.playing = want;
    }
    if (want === 'Walk') {
      const walk = body.actions.get('Walk')!;
      const cycles = Math.min(QUICKEST[a.kind], a.speed / (ANIMALS[a.kind].stride * body.size));
      walk.timeScale = cycles * walk.getClip().duration; // as many steps as the ground it covers needs
    }
    body.pending += dt;
    if (body.drawn < this.frame - 2) return; // off screen: it catches up when it's looked at
    body.mixer.update(Math.min(body.pending, 0.5));
    body.pending = 0;
  }

  /** A body for this animal, spare or new, in its own coat and size, already doing what it's doing. */
  private take(a: Animal): Body {
    const source = this.sources.get(a.kind)!;
    const body = this.spare[a.kind].pop() ?? this.make(a.kind, source);
    body.mesh.material = source.coats[Math.min(source.coats.length - 1, Math.floor(a.look * source.coats.length))];
    body.size = 1 + SIZES * (2 * fraction(a.look * 17.3) - 1);
    body.group.scale.setScalar(body.size);
    body.mixer.stopAllAction();
    body.playing = a.state === 'feed' && body.actions.has('Feed') ? 'Feed' : 'Idle';
    const action = body.actions.get(body.playing)!.reset().setEffectiveWeight(1).play();
    action.time = fraction(a.look * 5.7) * action.getClip().duration; // a herd doesn't nod together
    body.mixer.update(0);
    body.drawn = -Infinity;
    body.pending = 0;
    this.bodies.set(a.id, body);
    this.scene.add(body.group);
    return body;
  }

  private make(kind: AnimalKind, source: Source): Body {
    const model = cloneSkinned(source.scene);
    const group = new THREE.Group();
    group.name = `animal ${kind}`;
    group.add(model);
    const mesh = skinnedIn(model);
    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map([...source.clips].map(([name, clip]) => [name, mixer.clipAction(clip)]));
    const body: Body = { kind, group, mesh, mixer, actions, playing: 'Idle', size: 1, drawn: -Infinity, pending: 0 };
    mesh.onBeforeRender = () => {
      body.drawn = this.frame;
    };
    return body;
  }
}

function skinnedIn(root: THREE.Object3D): THREE.SkinnedMesh {
  let found: THREE.SkinnedMesh | null = null;
  root.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) found = o as THREE.SkinnedMesh;
  });
  if (!found) throw new Error('no skinned body in the model');
  return found;
}

function prepare(kind: AnimalKind, gltf: { scene: THREE.Object3D; animations: THREE.AnimationClip[] }, anisotropy: number): Source {
  const mesh = skinnedIn(gltf.scene);
  const base = mesh.material as THREE.MeshStandardMaterial;
  if (base.map) base.map.anisotropy = anisotropy;
  // Its size for three.js's own culling, from how far it reaches in every clip and not just standing.
  const [box, v] = [new THREE.Box3(), new THREE.Vector3()];
  const mixer = new THREE.AnimationMixer(gltf.scene);
  for (const clip of gltf.animations) {
    const action = mixer.clipAction(clip).play();
    for (const t of [0, 0.15, 0.4, 0.7]) {
      mixer.setTime(t * clip.duration);
      gltf.scene.updateMatrixWorld(true);
      for (let i = 0; i < mesh.geometry.getAttribute('position').count; i += 3) box.expandByPoint(mesh.getVertexPosition(i, v));
    }
    action.stop();
  }
  mesh.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  mesh.boundingSphere.radius *= 1.1;
  return { scene: gltf.scene, clips: new Map(gltf.animations.map((c) => [c.name, c])), coats: COATS[kind].map((c) => wear(base, c)) };
}

/** The model's own material in another colour. */
function wear(base: THREE.MeshStandardMaterial, coat: Coat): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.color.setRGB(...coat.tint);
  m.envMapIntensity = 1; // lit by the sky all round, as the people are (character.ts)
  m.onBeforeCompile = (shader) => {
    shader.uniforms.bleach = { value: coat.bleach };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float bleach;')
      .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef USE_MAP
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuse * dot( sampledDiffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) ), bleach );
#endif`);
  };
  m.customProgramCacheKey = () => 'animal coat';
  return registerStage1Material(m);
}

/** A soft dark oval; null outside the browser. */
function roundPatch(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.6)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}
