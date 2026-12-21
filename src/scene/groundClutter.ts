/**
 * Real 3D ground clutter around the player on rough earth surfaces: CC0 Poly Haven scans of small stones and clumps of
 * Bermuda grass, the roadside grass of Ghana (public/models/ground/*.glb, built by tools/build_ground_clutter.mjs).
 *
 * 2026-12-20, the user: "the way those stuffs are on the [ground] I don't like them, get a better one". What was wrong:
 * each model was a whole scan sheet, so every "stone" was a metre-long row of five stones and every "tuft" a 1.7 m row of
 * grass sprigs; the grass had no cut-out (Poly Haven ships it as a separate Alpha map, now bermuda_alpha.jpg) and drew as
 * dark spikes; the twigs read as black worms (taken out); and the far edge shrank everything to dots in a ring. Now: five
 * single stones and three round grass clumps, Lambert, lit like the rest of the town (a blade's back as its front), in
 * patches from a smooth noise, thinning out at the edge rather than shrinking.
 *
 * Uses a streaming circle of InstancedMeshes around the player (same deterministic grid pattern
 * as grass.ts) so every stone and tuft stays locked to its world spot, follows world.ground(x, z)
 * (including sloped terrain), never appears on smooth tarred asphalt / concrete / indoors, and
 * costs only a handful of draw calls.
 */
import * as THREE from 'three';
import { createGLTFLoader } from '../assets/gltfLoader.ts';
import { lambert } from './kit.ts';
import type { GroundKind } from '../ground.ts';
import { GROWTH, type GrassMask } from './grass.ts';

export interface ClutterWorld {
  surface(x: number, z: number): GroundKind;
  ground(x: number, z: number): number;
  indoors(x: number, z: number): { floor: number; ceiling: number } | null;
  grass: GrassMask;
}

interface ClutterSpec {
  url: string;
  /** Which category of clutter: controls density, scale, and whether it may appear on dirt roads. */
  kind: 'stone' | 'weed';
  /** Maximum distinct sub-mesh variants to extract from the GLB. */
  maxVariants: number;
  /** InstancedMesh capacity per variant. */
  capacity: number;
  /** Target scale multiplier range [min, max]. */
  scale: readonly [number, number];
  /** Fraction of height sunk into the soil so nothing ever floats on slopes. */
  sink: number;
  /** The colour as a multiple of the scan's own (linear RGB; above 1 to lift it). */
  lift: readonly [number, number, number];
  /** A cut-out map (white where the blades are) for a model whose colour map has no alpha. */
  alpha?: string;
}

const SPECS: readonly ClutterSpec[] = [
  // [Poly Haven] namaqualand_stones_01: five stones, 7-15 cm as scanned, 260 triangles each. [photo] The loose stones on
  // the Nogora road (the user's photo 10) are the road's own red-brown, a quarter brighter than it: the scan's grey-brown
  // (linear 0.262, 0.178, 0.109) lifted to the packed earth's colour (EARTH_TONE x 1.15) x 1.25. A darker tint drew them
  // as dark specks, like holes.
  { url: 'models/ground/stones.glb', kind: 'stone', maxVariants: 5, capacity: 140, scale: [0.5, 1.2], sink: 0.35, lift: [1.4, 1.0, 0.95] },
  // [Poly Haven] grass_bermuda_01: three clumps of its sprigs (15 cm tall as scanned, 240-710 triangles); the blades'
  // dark olive (sRGB 85, 93, 47) lifted to the dry season's yellow-green, about sRGB 120, 128, 62 (photos 2 and 10).
  { url: 'models/ground/bermuda.glb', kind: 'weed', maxVariants: 3, capacity: 130, scale: [1.5, 2.5], sink: 0.03, lift: [2.0, 1.95, 1.7], alpha: 'models/ground/bermuda_alpha.jpg' },
];

/** How far from the player grass clumps are drawn, metres. */
const WEED_REACH = 18;

/** Smooth 0..1 noise over the ground, `size` metres across a blob: where grass grows thick and stones gather. */
function patch(x: number, z: number, size: number, salt: number): number {
  const [u, v] = [x / size, z / size];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [fu, fv] = [u - i, v - j];
  const [su, sv] = [fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)];
  const a = hash(i, j, salt), b = hash(i + 1, j, salt), c = hash(i, j + 1, salt), d = hash(i + 1, j + 1, salt);
  return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
}

/** Deterministic 0..1 hash from integer cell coords and channel. */
function hash(i: number, j: number, k: number): number {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

interface Layer {
  kind: ClutterSpec['kind'];
  variant: number;
  mesh: THREE.InstancedMesh;
  height: number;
  scale: readonly [number, number];
  sink: number;
}

/** Normalize a mesh geometry so its base sits at y = 0 and it is centered in X/Z. */
function groundGeometry(raw: THREE.BufferGeometry, matrix: THREE.Matrix4): { geo: THREE.BufferGeometry; height: number } {
  const geo = raw.clone().applyMatrix4(matrix); // the node's own size and place
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  geo.translate(-cx, -box.min.y, -cz);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const height = Math.max(0.02, box.max.y - box.min.y);
  return { geo, height };
}

/** The scan's colour (and normal) map on a Lambert material, as the rest of the town is lit, with the cut-out if it has one. */
function tuneMaterial(src: THREE.Material, spec: ClutterSpec, alpha: THREE.Texture | null): THREE.Material {
  const from = src as THREE.MeshStandardMaterial;
  const mat = lambert({ map: from.map ?? null, normalMap: from.normalMap ?? null });
  if (from.color) mat.color.copy(from.color);
  mat.color.multiply(new THREE.Color(...spec.lift));
  if (alpha) {
    mat.alphaMap = alpha;
    mat.alphaTest = 0.5;
    mat.side = THREE.DoubleSide;
    // The blades' normals are bent up at build time: light both faces with them, don't turn the back face's round.
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''),
      );
    };
    mat.customProgramCacheKey = () => 'ground-clutter-blades';
  }
  return mat;
}

export class GroundClutterField {
  private readonly scene: THREE.Scene;
  private readonly world: ClutterWorld;
  private readonly radius: number;
  private readonly layers: Layer[] = [];
  private cx = Infinity;
  private cz = Infinity;
  private lastX = 0;
  private lastZ = 0;
  private dirty = false;

  constructor(scene: THREE.Scene, world: ClutterWorld, radius = 26) {
    this.scene = scene;
    this.world = world;
    this.radius = radius;
    if (typeof document !== 'undefined') this.loadAll();
  }

  private loadAll(): void {
    const loader = createGLTFLoader();
    const textures = new THREE.TextureLoader();
    for (const spec of SPECS) {
      const cut = spec.alpha
        ? textures.loadAsync(spec.alpha).then((t) => {
            t.flipY = false; // glTF's UVs
            t.colorSpace = THREE.NoColorSpace;
            return t;
          })
        : Promise.resolve(null);
      Promise.all([loader.loadAsync(spec.url), cut]).then(([gltf, alpha]) => {
        const meshes: THREE.Mesh[] = [];
        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh && m.geometry && m.material && !Array.isArray(m.material)) {
            meshes.push(m);
          }
        });
        if (!meshes.length) return;
        // Pick evenly spaced variants from the GLB (e.g. different stone shapes / tuft clumps).
        const step = Math.max(1, Math.floor(meshes.length / spec.maxVariants));
        let added = 0;
        for (let idx = 0; idx < meshes.length && added < spec.maxVariants; idx += step) {
          const src = meshes[idx];
          const { geo, height } = groundGeometry(src.geometry, src.matrixWorld);
          const mat = tuneMaterial(src.material as THREE.Material, spec, alpha);
          const inst = new THREE.InstancedMesh(geo, mat, spec.capacity);
          inst.name = `ground clutter ${spec.kind} ${added}`;
          inst.count = 0;
          inst.frustumCulled = false;
          inst.receiveShadow = true;
          inst.castShadow = false; // small ground stones/tufts don't need shadow-map passes
          inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          this.scene.add(inst);
          this.layers.push({
            kind: spec.kind,
            variant: added,
            mesh: inst,
            height,
            scale: spec.scale,
            sink: spec.sink,
          });
          added++;
        }
        this.dirty = true;
        this.populate(this.lastX, this.lastZ);
      }).catch((err) => {
        console.warn(`[HoLife] ground clutter ${spec.url} failed to load:`, err);
      });
    }
  }

  /** Call every frame with player/camera focus position; updates once moved > 3.5 m or when a GLB finishes loading. */
  update(x: number, z: number): void {
    this.lastX = x;
    this.lastZ = z;
    if (!this.layers.length) return;
    if (!this.dirty && Math.hypot(x - this.cx, z - this.cz) < 3.5) return;
    this.populate(x, z);
  }

  private populate(x: number, z: number): void {
    this.cx = x;
    this.cz = z;
    this.dirty = false;

    const r = this.radius;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const counts = new Int32Array(this.layers.length);

    // Group layer indices by kind for fast O(1) lookup inside the cell loop.
    const byKind: Record<ClutterSpec['kind'], number[]> = { stone: [], weed: [] };
    for (let li = 0; li < this.layers.length; li++) byKind[this.layers[li].kind].push(li);

    const step = 2;
    const place = (kind: ClutterSpec['kind'], i: number, j: number, salt: number, extraScale = 1): void => {
      // i, j: a 2 m cell's corner; the item may stand anywhere in it (not just its first metre, which made rows).
      const list = byKind[kind];
      if (!list.length) return;
      const li = list[Math.floor(hash(i, j, salt + 1) * list.length)];
      const layer = this.layers[li];
      const n = counts[li];
      if (n >= layer.mesh.instanceMatrix.count) return;

      const px = i + hash(i, j, salt + 2) * step;
      const pz = j + hash(i, j, salt + 3) * step;
      const d = Math.hypot(px - x, pz - z);
      const reach = kind === 'weed' ? Math.min(r, WEED_REACH) : r; // grass is costly to draw: only near, where it shows
      if (d > reach) return;
      // Double-check exact point is still earth and outdoors (keeps smooth roads/pavers 100% spotless).
      if (this.world.surface(px, pz) !== 'earth' || this.world.indoors(px, pz) !== null) return;

      // Thin out towards the edge (shrinking them drew a ring of dots).
      const fade = Math.min(1, (reach - d) / (reach * 0.3));
      if (hash(i, j, salt + 9) > fade) return;
      const baseScale = (layer.scale[0] + hash(i, j, salt + 4) * (layer.scale[1] - layer.scale[0])) * extraScale;

      const yaw = hash(i, j, salt + 5) * Math.PI * 2;
      // Subtle random tilt for stones/rocks so each instance looks unique
      const tiltX = kind === 'weed' ? 0 : (hash(i, j, salt + 6) - 0.5) * 0.35;
      const tiltZ = kind === 'weed' ? 0 : (hash(i, j, salt + 7) - 0.5) * 0.35;
      const py = this.world.ground(px, pz) - layer.height * baseScale * layer.sink;

      q.setFromEuler(e.set(tiltX, yaw, tiltZ));
      const sy = kind === 'weed' ? baseScale * (0.8 + hash(i, j, salt + 8) * 0.65) : baseScale * (0.75 + hash(i, j, salt + 8) * 0.45);
      m.compose(p.set(px, py, pz), q, s.set(baseScale, sy, baseScale));
      layer.mesh.setMatrixAt(n, m);
      counts[li] = n + 1;
    };

    // Scan 2 m cells for fast O(R^2 / 4) rebuild (~650 cells max -> < 1 ms per rebuild!)
    const i0 = Math.floor((x - r) / step) * step;
    const i1 = Math.ceil((x + r) / step) * step;
    const j0 = Math.floor((z - r) / step) * step;
    const j1 = Math.ceil((z + r) / step) * step;

    for (let j = j0; j <= j1; j += step) {
      for (let i = i0; i <= i1; i += step) {
        const cx = i + 1;
        const cz = j + 1;
        if (Math.hypot(cx - x, cz - z) > r + 1.5) continue;
        if (this.world.surface(cx, cz) !== 'earth' || this.world.indoors(cx, cz) !== null) continue;

        const g = this.world.grass.at(cx, cz);
        const onDirtRoad = g === GROWTH.bare; // untarred laterite road carriageway

        // 1. Small stones: loose on the packed road (photo 10), more where the noise gathers them (verges, by the drains).
        const stony = patch(cx, cz, 9, 50);
        const stoneChance = onDirtRoad ? 0.25 + 0.35 * stony : 0.15 + 0.55 * stony;
        if (hash(i, j, 10) < stoneChance) place('stone', i, j, 100, onDirtRoad ? 0.8 : 1.0);
        if (!onDirtRoad && stony > 0.7 && hash(i, j, 11) < 0.6) place('stone', i, j, 150, 0.85);

        // 2. Bermuda grass off the road, in patches: thick (up to three clumps a cell) where the noise is high, none where low.
        if (!onDirtRoad) {
          const grassy = patch(cx, cz, 7, 60) * 0.75 + patch(cx, cz, 2.5, 61) * 0.25;
          const clumps = grassy > 0.72 ? 3 : grassy > 0.58 ? 2 : grassy > 0.46 ? 1 : 0;
          for (let k = 0; k < clumps; k++) place('weed', i, j, 300 + k * 20, 0.8 + grassy * 0.5);
        }
      }
    }

    for (let li = 0; li < this.layers.length; li++) {
      const mesh = this.layers[li].mesh;
      mesh.count = counts[li];
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
