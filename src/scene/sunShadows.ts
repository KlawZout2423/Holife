// The sun's shadows: buildings, trees, poles and walls throw them on the ground and on each other, round the player.
//
// Drawn so a laptop's built-in graphics can carry it. What stands still is drawn into one shadow picture, and only drawn
// again when the player has walked some way, the sun has moved, or something new has loaded: most frames only look
// shadows up, once for each pixel. What moves (people, kekes, cars) keeps a soft patch under it instead: people here,
// vehicles in their own files.
import * as THREE from 'three';

export const SUN_SHADOWS = {
  /** The shadow picture's side, in pixels. */
  pixels: 2048,
  /** It covers this far (m) each way from its middle, which is `ahead` in front of the player. */
  reach: 85,
  ahead: 35,
  /** Drawn again once its middle has moved this far (m) from where it should be, or the sun has turned this far (degrees). */
  step: 14,
  turn: 0.75,
  /** Things no higher than this (m) are left out: their shadow would be lost under them. */
  low: 0.35,
  /** How often to look for things that have just loaded (s). */
  look: 2,
} as const;

/**
 * What moves by itself: its shadow would be left behind in the picture. Also what stands in rooms, which the roof shades;
 * but not the rooms' walls: a house wall facing the sun is drawn from behind here, and only its inner face stops the light.
 */
const MOVES = /^(vehicles|kekes?|bikes?|staff|coach|bus|player|crowd|people|remote)\b|insides:|seats|chairs/i;

/** three.js's five lookups a pixel become one (the card blends four neighbours itself), fading out at the picture's edge. */
function oneLookup(): void {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;
  const text = chunks.shadowmap_pars_fragment;
  const [start, end] = ['vec2 texelSize = vec2( 1.0 ) / shadowMapSize;', ') * 0.2;'];
  const from = text.indexOf(start);
  const to = text.indexOf(end, from);
  if (text.includes('the edge of the sun')) return;
  if (from < 0 || to < 0) {
    console.warn(`[shadows] three.js ${THREE.REVISION} looks shadows up another way; using its own`);
    return;
  }
  chunks.shadowmap_pars_fragment = `${text.slice(0, from)}// fading out towards the edge of the sun's picture
				vec2 side = abs( shadowCoord.xy * 2.0 - 1.0 );
				shadow = mix( texture( shadowMap, shadowCoord.xyz ), 1.0, smoothstep( 0.82, 0.98, max( side.x, side.y ) ) );${text.slice(to + end.length)}`;
}

export class SunShadows {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly sun: THREE.DirectionalLight;
  /** Holds the sun and what it points at, so both go with the player while dayclock.ts goes on setting its direction. */
  private readonly rig = new THREE.Group();
  private readonly seen = new WeakSet<THREE.Object3D>();
  private readonly at = new THREE.Vector3(Infinity, 0, 0);
  private readonly dir = new THREE.Vector3();
  private sinceLook = Infinity;
  /** How many times the picture has been drawn. */
  drawn = 0;

  /** Call before anything is compiled: whether there are shadows is part of every material's shader. */
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sun: THREE.DirectionalLight) {
    this.renderer = renderer;
    this.scene = scene;
    this.sun = sun;
    oneLookup();
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const r = SUN_SHADOWS.reach;
    const s = sun.shadow;
    s.mapSize.set(SUN_SHADOWS.pixels, SUN_SHADOWS.pixels);
    Object.assign(s.camera, { left: -r, right: r, top: r, bottom: -r, near: -120, far: 320 });
    s.bias = -0.0004;
    s.normalBias = 0.12;
    sun.castShadow = true;
    this.rig.name = 'the sun and its shadows';
    this.rig.add(sun, sun.target);
    scene.add(this.rig);
  }

  /**
   * Keeps the picture round the player at (x, z); `yaw` is the way the camera looks (0 along +z). `ground` is how far
   * the ground is raised when it is drawn, where the town has hills.
   */
  update(dt: number, x: number, z: number, yaw: number, ground: (x: number, z: number) => number = () => 0): void {
    const S = SUN_SHADOWS;
    this.sinceLook += dt;
    let fresh = false;
    if (this.sinceLook > S.look) {
      this.sinceLook = 0;
      fresh = this.findNew();
    }
    const [mx, mz] = [x + Math.sin(yaw) * S.ahead, z + Math.cos(yaw) * S.ahead];
    const dir = this.sun.position.clone().normalize(); // within the rig: the direction alone
    const turned = dir.angleTo(this.dir) > (S.turn * Math.PI) / 180;
    if (!fresh && !turned && Math.hypot(mx - this.at.x, mz - this.at.z) < S.step) return;
    this.at.set(mx, ground(mx, mz), mz);
    this.dir.copy(dir);
    this.rig.position.copy(this.at);
    this.renderer.shadowMap.needsUpdate = true;
    this.drawn++;
  }

  /** Says of everything new whether it throws a shadow and whether one can fall on it. True if something new throws one. */
  private findNew(): boolean {
    let found = false;
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || this.seen.has(o)) return;
      this.seen.add(o);
      const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (!m || (m as THREE.ShaderMaterial).isShaderMaterial || (m as THREE.MeshBasicMaterial).isMeshBasicMaterial) return;
      mesh.receiveShadow = !m.transparent;
      mesh.castShadow = stands(mesh, m);
      found ||= mesh.castShadow;
    });
    return found;
  }
}

/** Whether something stands still and high enough to throw a shadow worth drawing. */
export function stands(mesh: THREE.Mesh, material: THREE.Material): boolean {
  if ((mesh as THREE.SkinnedMesh).isSkinnedMesh || (mesh as THREE.BatchedMesh).isBatchedMesh) return false;
  if (material.transparent && !material.alphaTest) return false;
  for (let o: THREE.Object3D | null = mesh; o; o = o.parent) if (MOVES.test(o.name)) return false;
  const g = mesh.geometry;
  if (!g.getAttribute('position')) return false;
  if (!g.boundingBox) g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const box = new THREE.Box3();
  const instances = mesh as THREE.InstancedMesh;
  if (!instances.isInstancedMesh) return box.set(min, max).applyMatrix4(mesh.matrixWorld).max.y > SUN_SHADOWS.low;
  if (instances.instanceMatrix.usage === THREE.DynamicDrawUsage) return false;
  const m = new THREE.Matrix4();
  for (let k = 0; k < instances.count; k++) {
    instances.getMatrixAt(k, m);
    if (box.set(min, max).applyMatrix4(m).applyMatrix4(mesh.matrixWorld).max.y > SUN_SHADOWS.low) return true;
  }
  return false;
}

// --- people ---------------------------------------------------------------------------------------------------------

/** How many people near the camera get a shadow, and out to how far (m). */
const PEOPLE = { most: 48, far: 60, tall: 1.7, wide: 0.62, longest: 3.2, dark: 0.5 };

/** A soft shadow at each person's feet, stretched away from the sun: they move every frame, so the picture can't hold them. */
export class PeopleShadows {
  readonly mesh: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();

  constructor(scene: THREE.Scene) {
    const map = softPatch();
    const flat = new THREE.PlaneGeometry(1, 1, 2, 4).rotateX(-Math.PI / 2).translate(0, 0, 0.5); // the feet at its near end
    this.mesh = new THREE.InstancedMesh(
      flat,
      new THREE.MeshBasicMaterial({ color: 0x05070c, map, transparent: true, opacity: PEOPLE.dark, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      PEOPLE.most,
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.name = 'people shadows';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  /** `sun` the direction to the sun (or the moon), `darkness` 0..1: by night only a faint patch is left. */
  update(people: Iterable<{ x: number; y: number; z: number }>, sun: THREE.Vector3, darkness: number, eye: { x: number; z: number }): void {
    const flat = Math.hypot(sun.x, sun.z);
    const long = Math.min(PEOPLE.longest, 0.5 + (PEOPLE.tall * flat) / Math.max(sun.y, 0.05));
    const yaw = Math.atan2(-sun.x, -sun.z);
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    let k = 0;
    for (const p of people) {
      if (k >= PEOPLE.most) break;
      if (Math.abs(p.x - eye.x) > PEOPLE.far || Math.abs(p.z - eye.z) > PEOPLE.far) continue;
      // a step back, so the darkest part is under the feet
      this.m.set(c * PEOPLE.wide, 0, s * long, p.x - s * 0.28, 0, 1, 0, p.y + 0.02, -s * PEOPLE.wide, 0, c * long, p.z - c * 0.28, 0, 0, 0, 1);
      this.mesh.setMatrixAt(k++, this.m);
    }
    this.mesh.count = k;
    this.mesh.visible = k > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    (this.mesh.material as THREE.MeshBasicMaterial).opacity = PEOPLE.dark * (1 - 0.6 * darkness);
  }
}

/** Dark at the feet, fading along its length; null outside the browser. */
function softPatch(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const [w, h] = [32, 64];
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const ctx = canvas.getContext('2d')!;
  const px = ctx.createImageData(w, h);
  for (let j = 0; j < h; j++) {
    const along = (j + 0.5) / h; // the picture's top row is at the feet
    for (let i = 0; i < w; i++) {
      const across = Math.abs((i + 0.5) / w - 0.5) * 2;
      const end = Math.min(1, along / 0.12) * Math.min(1, (1 - along) / 0.35);
      const side = Math.max(0, 1 - across ** 2);
      px.data[(j * w + i) * 4 + 3] = Math.round(255 * Math.max(0, end) ** 0.8 * side * (1 - 0.45 * along));
    }
  }
  ctx.putImageData(px, 0, 0);
  return new THREE.CanvasTexture(canvas);
}
