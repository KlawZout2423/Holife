// What the town's walls are made of, so a house or a shop is not a flat painted card: eleven real photographed
// surfaces (Poly Haven, CC0, packed into one sheet by tools/build_walls.py), and on top of them what the weather does
// to a wall in Ho: rain draws faint streaks down from the roof's edge and throws red earth up the foot. Many walls have
// their lower metre painted a darker colour, to hide exactly that. Kept light on purpose: with strong stains the town
// looked abandoned (the user, 2026-12-19), and most of Ho is painted and looked after.
//
// One material draws all of it, whatever mix of surfaces is in the mesh: every corner says which surface it is, how
// high its wall stands and how it has weathered (the `wallLook` attribute). Four readings of a texture a pixel.
import * as THREE from 'three';
import { lambert } from './kit.ts';
import { macroTexture } from './nature.ts';

/** In the order they stand in the sheet: LAYERS in tools/build_walls.py. `tile`: metres one photo covers. */
export const WALL_KINDS = {
  /** Painted cement render, kept up. */
  paint: { layer: 0, tile: 2 },
  /** The same some years on: streaked and faded. */
  aged: { layer: 1, tile: 2 },
  /** Paint flaking off the cement in sheets. */
  flaked: { layer: 2, tile: 2 },
  /** Cracked, with pieces fallen out. */
  peeling: { layer: 3, tile: 1.8 },
  /** Black and green with algae, where the rain runs. */
  mossy: { layer: 4, tile: 1.8 },
  /** Bare cement render, never painted. */
  cement: { layer: 5, tile: 2 },
  /** Bare sandcrete blocks. */
  block: { layer: 6, tile: 2 },
  /** A shop's roll-up steel shutter, and one that has rusted. */
  shutter: { layer: 7, tile: 2 },
  rusty: { layer: 8, tile: 1.8 },
  /** Glazed tiles, as banks and phone shops face their fronts with. */
  tiles: { layer: 9, tile: 1.27 },
  /** Old corrugated roofing sheet. */
  sheet: { layer: 10, tile: 1.8 },
} as const;
export type WallKind = keyof typeof WALL_KINDS;
const LAYERS = Object.keys(WALL_KINDS).length;
/** Pixels along one side of a layer in the game (the sheet on disk has more: the HD 520 shares the laptop's memory). */
const SIZE = 768;
const SHEET = { photos: 'textures/walls/photos.jpg', paint: 'textures/walls/paint.jpg' };

/** The colours the lower metre is painted: none, then brown, oxblood, navy, green, grey. [guess] */
export const DADO = [null, 0x80543a, 0x98483b, 0x4a6b9e, 0x4c7a56, 0x8a857e] as const;

/** How one wall (or one box) looks. */
export interface WallLook {
  kind: WallKind;
  /** Where its foot stands and where the rain starts down it, in the mesh's own metres. */
  base: number;
  top: number;
  /** 0..1: shifts the photo and the stains, so no two walls have the same. */
  seed?: number;
  /** An index into DADO. */
  dado?: number;
}

/** The four numbers the shader reads at every corner of the wall. */
export function wallNumbers(w: WallLook): [number, number, number, number] {
  const seed = Math.min(0.999, Math.max(0, w.seed ?? 0));
  return [WALL_KINDS[w.kind].layer, w.base, w.top, (w.dado ?? 0) + seed];
}

const SHADER = {
  vertexHead: `
    attribute vec4 wallLook;
    varying vec4 vWall; varying vec2 vWallUv; varying vec3 vWallAlong;`,
  vertex: `
    vec4 wallPos = vec4(transformed, 1.0);
    vec3 wallN = objectNormal;
    #ifdef USE_INSTANCING
      wallPos = instanceMatrix * wallPos;
      wallN = mat3(instanceMatrix) * wallN;
    #endif
    wallPos = modelMatrix * wallPos;
    wallN = normalize(mat3(modelMatrix) * wallN);
    // Along the wall whichever way it faces, so the photo is not stretched on a house that stands at an angle.
    bool wallLies = abs(wallN.y) > 0.8;
    vWallAlong = wallLies ? vec3(1.0, 0.0, 0.0) : normalize(vec3(wallN.z, 0.0, -wallN.x));
    vWallUv = wallLies ? (int(wallLook.x + 0.5) == 10 ? wallPos.zx : vec2(wallPos.x, -wallPos.z)) : // a roofing sheet's ribs run down the slope
       vec2(dot(wallPos.xz, vWallAlong.xz), wallPos.y);
    vWall = vec4(wallLook.x, wallPos.y - wallLook.y, wallLies ? -1.0 : wallLook.z - wallPos.y, wallLook.w);`,
  fragmentHead: `
    varying vec4 vWall; varying vec2 vWallUv; varying vec3 vWallAlong;
    uniform mediump sampler2DArray wallPhotos; uniform sampler2D wallNoise;
    uniform float wallTiles[${LAYERS}]; uniform vec3 wallUnder[${LAYERS}]; uniform vec3 wallDados[${DADO.length}];`,
  color: `
    int wallKind = int(vWall.x + 0.5);
    float wallSeed = fract(vWall.w);
    int wallDado = int(vWall.w);
    bool wallPlain = wallKind < 6; // no courses, slats or ribs to line up: a second, bigger reading hides the repeat
    vec2 wallAt = vWallUv / wallTiles[wallKind] + vec2(wallSeed * 7.31, wallPlain ? wallSeed * 3.17 : 0.0);
    vec4 wallPhoto = texture(wallPhotos, vec3(wallAt, float(wallKind)));
    vec4 wallWide = texture(wallPhotos, vec3(wallAt * 0.39 + 0.31, float(wallKind)));
    float wallPatch = texture2D(wallNoise, vec2(vWallUv.x / 11.0 + wallSeed * 5.0, vWallUv.y / 14.0 + wallSeed)).r;
    float wallLight = wallPhoto.r * wallPhoto.r * 4.0;
    float wallPaint = wallPhoto.a;
    const float wallGrain = 0.7; // how much of a photo's own light and dark shows through the paint
    if (wallPlain) {
      wallLight = mix(1.0, mix(wallLight, wallWide.r * wallWide.r * 4.0, 0.45), wallGrain);
      wallPaint = mix(1.0, wallPhoto.a, smoothstep(0.56, 0.72, wallPatch) * 0.8); // gone in a patch or two, not all over
    }
    vec3 wallColor = diffuseColor.rgb;
    float wallH = vWall.y;
    if (wallDado > 0 && vWall.z > 0.0) {
      float line = 0.85 + 0.3 * wallSeed;
      wallColor = mix(wallDados[wallDado], wallColor, smoothstep(-0.006, 0.006 + fwidth(wallH), wallH - line));
    }
    wallColor = mix(wallUnder[wallKind], wallColor, wallPaint) * wallLight;
    if (vWall.z > -0.5) {
      // Rain: black streaks from the roof's edge down, further in some places than others. Shade right under the edge.
      float d = max(vWall.z, 0.0);
      float streak = texture2D(wallNoise, vec2(vWallUv.x * 0.45 + wallSeed * 3.0, vWallUv.y * 0.012 + wallSeed)).r;
      float reach = 0.25 + 1.4 * wallPatch * wallPatch;
      float run = (1.0 - smoothstep(0.0, reach, d)) * smoothstep(0.36, 0.7, streak);
      wallColor *= mix(vec3(1.0), vec3(0.5, 0.48, 0.43), run * 0.38);
      wallColor *= 1.0 - 0.2 * exp(-d * 6.0);
      // Red earth splashed up the foot, and the dark line where wall meets ground.
      float splash = 1.0 - smoothstep(0.03, 0.12 + 0.42 * wallPatch, wallH);
      wallColor = mix(wallColor, vec3(0.27, 0.105, 0.045) * (0.45 + 0.75 * wallLight), splash * 0.42);
      wallColor *= 1.0 - 0.28 * exp(-max(wallH, 0.0) * 14.0);
    }
    diffuseColor.rgb = wallColor;`,
  normal: `
    vec2 wallLean = (wallPhoto.gb * 2.0 - 1.0) * 1.15;
    normal = normalize(normal + (viewMatrix * vec4(vWallAlong, 0.0)).xyz * wallLean.x * faceDirection + viewMatrix[1].xyz * wallLean.y * step(-0.5, vWall.z));`,
};

/** What shows where the paint has gone (linear): cement under walls, algae on the mossy one, rust under steel. */
const UNDER: Record<WallKind, [number, number, number]> = {
  paint: [0.25, 0.23, 0.2],
  aged: [0.25, 0.23, 0.2],
  flaked: [0.24, 0.22, 0.19],
  peeling: [0.26, 0.23, 0.19],
  mossy: [0.055, 0.058, 0.036],
  cement: [0.25, 0.23, 0.2],
  block: [0.22, 0.2, 0.17],
  shutter: [0.16, 0.07, 0.035],
  rusty: [0.16, 0.066, 0.03],
  tiles: [0.2, 0.18, 0.15],
  sheet: [0.2, 0.075, 0.04],
};

let shared: Record<string, THREE.IUniform> | null | undefined;

/** The sheet and its tables, shared by every wall material. Null outside a browser (the Node tests). */
function uniforms(): Record<string, THREE.IUniform> | null {
  if (shared !== undefined) return shared;
  const noise = macroTexture();
  if (!noise) return (shared = null);
  const kinds = Object.values(WALL_KINDS);
  const photos: THREE.IUniform<THREE.DataArrayTexture> = { value: wallSheet(new Uint8Array(4 * LAYERS).map((_, i) => (i % 4 === 3 ? 255 : 128)), 1) };
  shared = {
    wallPhotos: photos,
    wallNoise: { value: noise },
    wallTiles: { value: kinds.map((k) => k.tile) },
    wallUnder: { value: (Object.keys(WALL_KINDS) as WallKind[]).map((k) => new THREE.Vector3(...UNDER[k])) },
    wallDados: { value: DADO.map((c) => new THREE.Color(c ?? 0)) },
  };
  load().then(
    (data) => {
      photos.value.dispose();
      photos.value = wallSheet(data, SIZE);
    },
    (e: unknown) => console.warn('[walls] the wall photos did not load; plain painted walls', e),
  );
  return shared;
}

function wallSheet(data: Uint8Array<ArrayBuffer>, size: number): THREE.DataArrayTexture {
  const t = new THREE.DataArrayTexture(data, size, size, LAYERS);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = size > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = size > 1;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** The two pictures as one block of RGBA layers: light, lean along, lean up, paint. */
async function load(): Promise<Uint8Array<ArrayBuffer>> {
  const [photos, paint] = await Promise.all(
    [SHEET.photos, SHEET.paint].map(async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    }),
  );
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const read = (image: ImageBitmap, layer: number) => {
    const h = image.height / LAYERS;
    ctx.drawImage(image, 0, layer * h, image.width, h, 0, 0, SIZE, SIZE);
    return ctx.getImageData(0, 0, SIZE, SIZE).data;
  };
  const out = new Uint8Array(SIZE * SIZE * 4 * LAYERS);
  for (let k = 0; k < LAYERS; k++) {
    const at = k * SIZE * SIZE * 4;
    const [look, painted] = [read(photos, k), read(paint, k)];
    for (let i = 3; i < look.length; i += 4) look[i] = painted[i - 3];
    // A canvas has its first row at the top, a texture at the bottom: turned over, so up on the photo is up the wall.
    const row = SIZE * 4;
    for (let y = 0; y < SIZE; y++) out.set(look.subarray(y * row, (y + 1) * row), at + (SIZE - 1 - y) * row);
    await new Promise((r) => setTimeout(r)); // a layer at a time, so the game never stops for it
  }
  photos.close();
  paint.close();
  return out;
}

/**
 * Walls of any of WALL_KINDS. The mesh needs the `wallLook` attribute: per corner (merged meshes, footprints.ts) or per
 * box (setWallLooks). `vertexColors` when the paint is in the corners' colours rather than the boxes'.
 */
export function wallMaterial(vertexColors = false, side: THREE.Side = THREE.FrontSide): THREE.MeshLambertMaterial {
  const m = lambert({ vertexColors, side });
  m.userData.surface = 'walls';
  // The sun's picture is drawn from the backs of things, and a house wall is one sheet: drawn both ways, or the sun
  // shines in through it along the foot of the room behind.
  m.shadowSide = THREE.DoubleSide;
  const u = uniforms();
  if (!u) return m;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SHADER.vertexHead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SHADER.vertex}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SHADER.fragmentHead}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${SHADER.color}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SHADER.normal}`);
  };
  m.customProgramCacheKey = () => 'world-walls';
  return m;
}

/** Painted plaster indoors, coloured by vertex, for a mesh with no `wallLook`: no rain, no dust, all of it kept clean. */
export function indoorMaterial(): THREE.MeshLambertMaterial {
  const m = wallMaterial(true);
  if (!uniforms()) return m;
  const outdoors = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    outdoors.call(m, shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('attribute vec4 wallLook;', `const vec4 wallLook = vec4(${WALL_KINDS.paint.layer}.0, -20.0, 60.0, 0.2);`);
  };
  m.customProgramCacheKey = () => 'world-walls-indoors';
  return m;
}

/** Gives every box of an instanced mesh (kit.ts boxes) its look. The mesh gets its own copy of the shared box. */
export function setWallLooks(mesh: THREE.InstancedMesh, looks: readonly WallLook[]): void {
  mesh.geometry = mesh.geometry.clone();
  mesh.geometry.setAttribute('wallLook', new THREE.InstancedBufferAttribute(new Float32Array(looks.flatMap(wallNumbers)), 4));
}

/** The surface a house in town has, by its id: nearly all are painted and kept up, one in ten is flaking or mossy, a few were never painted. [guess] */
export function townWall(id: number, institutional: boolean, newer: boolean): { kind: WallKind; dado: number; seed: number } {
  const n = (salt: number) => ((Math.imul(id ^ salt, 2654435761) >>> 8) % 1000) / 1000;
  const r = n(71);
  const kind: WallKind = institutional
    ? r < 0.72 ? 'paint' : r < 0.97 ? 'aged' : 'mossy'
    : newer
      ? r < 0.68 ? 'paint' : r < 0.94 ? 'aged' : r < 0.96 ? 'flaked' : 'block'
      : r < 0.42 ? 'paint' : r < 0.8 ? 'aged' : r < 0.85 ? 'flaked' : r < 0.88 ? 'peeling' : r < 0.9 ? 'mossy' : r < 0.95 ? 'cement' : 'block';
  const bare = kind === 'cement' || kind === 'block';
  const dado = bare || n(73) > 0.45 ? 0 : 1 + Math.floor(n(79) * (DADO.length - 1));
  return { kind, dado, seed: n(83) };
}
