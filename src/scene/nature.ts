// Grass, earth, trees and the hard surfaces, looking grown and worn rather than placed: textured ground with
// patches of dry grass and bare earth that never repeat in an obvious grid; Poly Haven photo asphalt, concrete,
// plaster bumps and bark; trees (broad shade trees like the mango and neem round the campus, tall trees, coconut
// palms; their shapes are in trees.ts), each a different size, lean and tint, swaying in the wind; leafy shrubs.
// [photo] campus lawns green with worn and dry patches, red laterite elsewhere, big shade trees by every block,
// palms by the gate; [guess] everything else.
import * as THREE from 'three';
import { lambert, seeded, single, type Placement } from './kit.ts';
import { registerStage1Material } from './stage1Materials.ts';
import { broadleaf, leafTexture, palm, shrub, type BroadleafSpec, type Detail, type LeafKind, type PalmSpec, type TreeShape } from './trees.ts';

/** Seconds since start, shared by every swaying material. main.ts moves it on each frame. */
export const windTime = { value: 0 };

// ---------------------------------------------------------------------------------------------------------
// Ground textures

/** Smooth noise that wraps round at the edges (so the texture tiles), `cells` lattice points across. */
function wrappingNoise(size: number, cells: number, rand: () => number): Float32Array {
  const lattice = Array.from({ length: cells * cells }, () => rand());
  const out = new Float32Array(size * size);
  const s = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells;
    const y0 = Math.floor(fy);
    const ty = s(fy - y0);
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const x0 = Math.floor(fx);
      const tx = s(fx - x0);
      const at = (i: number, j: number) => lattice[(j % cells) * cells + (i % cells)];
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
      out[y * size + x] = a + (b - a) * ty;
    }
  }
  return out;
}

/** Several octaves of wrappingNoise added up, roughly 0..1. */
function fbm(size: number, firstCells: number, octaves: number, seed: number): Float32Array {
  const rand = seeded(seed);
  const out = new Float32Array(size * size);
  let amp = 0.5;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = wrappingNoise(size, firstCells << o, rand);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

type Rgb = [number, number, number];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (e0: number, e1: number, v: number) => {
  const t = clamp01((v - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** Paints a tileable texture pixel by pixel, then lets `strokes` draw on top (wrapping round the edges). */
function paintTexture(size: number, pixel: (i: number) => Rgb, strokes?: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null; // the Node tests
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    const [r, g, b] = pixel(i);
    img.data.set([r, g, b, 255], i * 4);
  }
  ctx.putImageData(img, 0, 0);
  strokes?.(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Short strokes, drawn three times over so ones crossing an edge carry on at the other side. */
function blades(ctx: CanvasRenderingContext2D, size: number, count: number, colors: string[], seed: number, len: [number, number]): void {
  const rand = seeded(seed);
  ctx.lineWidth = 1.2;
  ctx.lineCap = 'round';
  for (let k = 0; k < count; k++) {
    const x = rand() * size;
    const y = rand() * size;
    const a = rand() * Math.PI * 2;
    const l = len[0] + rand() * (len[1] - len[0]);
    ctx.strokeStyle = colors[Math.floor(rand() * colors.length)];
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        if ((ox !== 0 || oy !== 0) && (x + ox < -l || x + ox > size + l || y + oy < -l || y + oy > size + l)) continue;
        ctx.beginPath();
        ctx.moveTo(x + ox, y + oy);
        ctx.lineTo(x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l);
        ctx.stroke();
      }
    }
  }
}

let grassTex: THREE.CanvasTexture | null | undefined;
let earthTex: THREE.CanvasTexture | null | undefined;
let macroTex: THREE.CanvasTexture | null | undefined;
let asphaltTex: THREE.CanvasTexture | null | undefined;
let concreteTex: THREE.CanvasTexture | null | undefined;
let plasterTex: THREE.CanvasTexture | null | undefined;
let paversTex: THREE.CanvasTexture | null | undefined;

/** Lawn seen from above, 8 m across: greens of every shade, yellowed dry patches, a little bare earth showing. */
function grassTexture(): THREE.CanvasTexture | null {
  if (grassTex !== undefined) return grassTex;
  const size = 512;
  const patches = fbm(size, 4, 4, 11);
  const fine = fbm(size, 32, 3, 12);
  const rand = seeded(13);
  const dark: Rgb = [62, 98, 40];
  const lush: Rgb = [92, 132, 54];
  const dry: Rgb = [146, 146, 78];
  const soil: Rgb = [128, 92, 60];
  grassTex = paintTexture(
    size,
    (i) => {
      let c = mix(dark, lush, smooth(0.3, 0.7, fine[i]));
      c = mix(c, dry, smooth(0.58, 0.75, patches[i]) * 0.75);
      c = mix(c, soil, smooth(0.74, 0.82, patches[i]) * smooth(0.55, 0.75, fine[i]) * 0.8);
      const n = 0.9 + rand() * 0.2;
      return [c[0] * n, c[1] * n, c[2] * n];
    },
    (ctx) => blades(ctx, size, 9000, ['#3d6a26', '#4f7f30', '#6f9a40', '#88a24c', '#2f5a20'], 14, [2, 6]),
  );
  return grassTex;
}

/** Red laterite earth, 10 m across: rusty browns, darker damp patches, pale grit, the odd tuft of weeds. */
function earthTexture(): THREE.CanvasTexture | null {
  if (earthTex !== undefined) return earthTex;
  const size = 512;
  const patches = fbm(size, 4, 4, 21);
  const fine = fbm(size, 48, 3, 22);
  const rand = seeded(23);
  const red: Rgb = [160, 92, 50];
  const deep: Rgb = [126, 70, 38];
  const pale: Rgb = [184, 132, 90];
  const weed: Rgb = [110, 112, 58];
  earthTex = paintTexture(
    size,
    (i) => {
      let c = mix(deep, red, smooth(0.25, 0.7, patches[i]));
      c = mix(c, pale, smooth(0.6, 0.85, fine[i]) * 0.6);
      c = mix(c, weed, smooth(0.76, 0.86, patches[i]) * smooth(0.45, 0.7, fine[i]) * 0.7);
      const n = rand() < 0.02 ? 1.25 : 0.92 + rand() * 0.16; // grit
      return [c[0] * n, c[1] * n, c[2] * n];
    },
    (ctx) => blades(ctx, size, 700, ['#6e6a34', '#7d7a3c', '#5d5a2c'], 24, [1.5, 4]),
  );
  return earthTex;
}

/** Large, soft light and dark patches (one tile is 170 m), so the detail textures never line up in a grid. */
export function macroTexture(): THREE.CanvasTexture | null {
  if (macroTex !== undefined) return macroTex;
  const size = 128;
  const n = fbm(size, 3, 4, 31);
  macroTex = paintTexture(size, (i) => {
    const v = n[i] * 255;
    return [v, v, v];
  });
  if (macroTex) macroTex.colorSpace = THREE.NoColorSpace;
  return macroTex;
}

const GROUND_SHADER = {
  vertexHead: 'varying vec2 vGroundXZ;',
  vertex: `
    vec4 groundWorld = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      groundWorld = instanceMatrix * groundWorld;
    #endif
    vGroundXZ = (modelMatrix * groundWorld).xz;`,
  fragmentHead: `varying vec2 vGroundXZ; uniform sampler2D groundDetail; uniform sampler2D groundMacro; uniform float groundTile; uniform float groundMacroAmount;
    uniform sampler2D groundPhoto; uniform sampler2D groundPhotoBump; uniform sampler2D groundPhotoArm; uniform vec3 groundPhotoMean; uniform float groundPhotoTile; uniform float groundPhotoAmount; uniform float groundPhotoBumpAmount;
    uniform sampler2D groundGravel; uniform sampler2D groundGravelBump; uniform sampler2D groundGravelArm; uniform vec3 groundGravelMean; uniform float groundGravelAmount; uniform float groundGravelTile;
    uniform vec3 groundEarthColor; uniform float groundEarthContrast; uniform vec3 groundDustTint;
    uniform sampler2D groundTracks; uniform vec3 groundTracksMean; uniform float groundTracksAmount;`,
  fragment: `
    vec2 gp = vGroundXZ / groundTile;
    vec3 gd = mix(texture2D(groundDetail, gp).rgb, texture2D(groundDetail, mat2(0.8, -0.6, 0.6, 0.8) * gp * 0.37 + 0.31).rgb, 0.35);
    float gm = texture2D(groundMacro, vGroundXZ / 170.0).r;
    float gmMid = texture2D(groundMacro, vGroundXZ / 38.0 + vec2(0.23, 0.61)).r;
    float gmFine = texture2D(groundMacro, vGroundXZ / 14.0 + vec2(0.71, 0.19)).r;
    // [Poly Haven] Bare earth from real scans, each at its real size: red_dirt_mud_01, Ho's laterite with its fine
    // gravel; dry_ground_rocks, the pale dust and pebbles lying over it in drifts; muddy_tracks, the darker ground the
    // tyres pack. Each is divided by its own mean and laid on the measured colour of the Nogora road (groundEarthColor),
    // so the colour is the road's while the light and dark, grain and stones are the photos'. Two turned scales of each
    // so no tile shows. Grass keeps its painted texture (groundPhotoAmount 0).
    float gmSmall = texture2D(groundMacro, vGroundXZ / 6.0 + vec2(0.37, 0.83)).r;
    vec2 pp = vGroundXZ / groundPhotoTile;
    vec2 ppRot = mat2(0.6, 0.8, -0.8, 0.6) * pp * 0.53 + 0.17;
    vec3 ph = mix(texture2D(groundPhoto, pp).rgb, texture2D(groundPhoto, ppRot).rgb, 0.4);
    vec2 grUv = vGroundXZ / groundGravelTile;
    vec2 grRot = mat2(0.8, -0.6, 0.6, 0.8) * grUv * 0.59 + 0.41;
    vec3 gr = mix(texture2D(groundGravel, grUv).rgb, texture2D(groundGravel, grRot).rgb, 0.38);
    float dustMix = smoothstep(0.42, 0.74, gmMid * 0.55 + gmFine * 0.3 + gmSmall * 0.15) * groundGravelAmount;
    vec3 earthRatio = mix(ph / groundPhotoMean, gr / groundGravelMean * groundDustTint, dustMix);
    vec2 trUv = vGroundXZ / 2.4;
    vec3 tr = texture2D(groundTracks, trUv).rgb / groundTracksMean;
    float trackMix = smoothstep(0.56, 0.84, 1.0 - gmMid * 0.6 - gm * 0.4) * groundTracksAmount;
    earthRatio = mix(earthRatio, earthRatio * mix(vec3(1.0), tr, 0.75) * 0.84, trackMix);
    // The scans' ambient occlusion (ARM red): the gaps between grains and round the stones.
    float aoSand = mix(texture2D(groundPhotoArm, pp).r, texture2D(groundPhotoArm, ppRot).r, 0.4);
    float aoGravel = mix(texture2D(groundGravelArm, grUv).r, texture2D(groundGravelArm, grRot).r, 0.38);
    float earthAo = mix(1.0, mix(aoSand, aoGravel, dustMix), 0.7);
    vec3 earth = groundEarthColor * max(vec3(0.0), 1.0 + groundEarthContrast * (earthRatio - 1.0)) * earthAo;
    gd = mix(gd, earth, groundPhotoAmount);
    diffuseColor.rgb *= gd * (1.0 - groundMacroAmount + 2.0 * groundMacroAmount * gm);`,
  normal: `
    vec2 gbSand = texture2D(groundPhotoBump, vGroundXZ / groundPhotoTile).xy * 2.0 - 1.0;
    vec2 gbGravel = texture2D(groundGravelBump, vGroundXZ / groundGravelTile).xy * 2.0 - 1.0;
    vec2 gb = mix(gbSand, gbGravel, dustMix); // dustMix: worked out with the colour above
    vec3 gn = (vec4(normal, 0.0) * viewMatrix).xyz;
    gn = normalize(gn + vec3(gb.x, 0.0, gb.y) * groundPhotoBumpAmount); // as surfAlong does for flat ground
    normal = normalize((viewMatrix * vec4(gn, 0.0)).xyz);`,
};

/**
 * Bare earth from three real scans with their normal and occlusion maps (GROUND_SHADER says how they are laid), so the
 * untarred roads and lots have grain, stones and ruts rather than one flat colour. [Poly Haven] red_dirt_mud_01 1.5 m,
 * dry_ground_rocks 4 m, muddy_tracks 2.4 m; tools/fetch_textures.py says why each.
 */
const EARTH_PHOTO = { folder: 'textures/red_dirt_mud_01/', tile: 1.5, amount: 1, bump: 1.4 };
const DUST_PHOTO = { folder: 'textures/dry_ground_rocks/', tile: 4 };
/**
 * [photo] The colour of the bare road, picked so that drawn in the game's light and look (look.ts) it comes out as the
 * user's photos of the Nogora road measure: about sRGB 165, 110, 68 (hue 26 degrees, saturation 0.6), on the road strips
 * (brightness 1.15). Found by rendering in the game's sun, sky and look and measuring. The 16:42 build came out at
 * saturation 0.87, "like soup". `contrast` scales the scans' own light and dark; `dust` is how much paler
 * and greyer the dust drifts are than the laterite.
 */
export const EARTH_TONE = { color: 0x8b634c, contrast: 1.25, dust: [1.1, 1.15, 1.2] as const };
const earthPhoto = {
  photo: { value: null as THREE.Texture | null },
  bump: { value: null as THREE.Texture | null },
  arm: { value: null as THREE.Texture | null },
  mean: { value: new THREE.Vector3(1, 1, 1) },
  amount: { value: 0 },
  bumpAmount: { value: 0 },
  gravel: { value: null as THREE.Texture | null },
  gravelBump: { value: null as THREE.Texture | null },
  gravelArm: { value: null as THREE.Texture | null },
  gravelMean: { value: new THREE.Vector3(1, 1, 1) },
  gravelAmount: { value: 0 },
  tracks: { value: null as THREE.Texture | null },
  tracksMean: { value: new THREE.Vector3(1, 1, 1) },
  tracksAmount: { value: 0 },
};
let earthPhotoAsked = false;

/** The multi-layer earth textures, loading in the background (flat white and no bumps till then). */
function earthPhotoUniforms(): typeof earthPhoto {
  if (!earthPhotoAsked && typeof document !== 'undefined') {
    earthPhotoAsked = true;
    const white = solidTexture(0xffffff, THREE.SRGBColorSpace);
    const flatN = solidTexture(0x8080ff, THREE.NoColorSpace);
    const fullAo = solidTexture(0xffffff, THREE.NoColorSpace);
    earthPhoto.photo.value = white;
    earthPhoto.bump.value = flatN;
    earthPhoto.arm.value = fullAo;
    earthPhoto.gravel.value = white;
    earthPhoto.gravelBump.value = flatN;
    earthPhoto.gravelArm.value = fullAo;
    earthPhoto.tracks.value = white;
    sharedPhoto(`${EARTH_PHOTO.folder}diff.jpg`, true, (tex) => {
      earthPhoto.mean.value = averageLinear(tex.image as HTMLImageElement);
      earthPhoto.photo.value = tex;
      earthPhoto.amount.value = EARTH_PHOTO.amount;
    });
    sharedPhoto(`${EARTH_PHOTO.folder}nor.jpg`, false, (tex) => {
      earthPhoto.bump.value = tex;
      earthPhoto.bumpAmount.value = EARTH_PHOTO.bump;
    });
    sharedPhoto(`${EARTH_PHOTO.folder}arm.jpg`, false, (tex) => {
      earthPhoto.arm.value = tex;
    });
    sharedPhoto(`${DUST_PHOTO.folder}diff.jpg`, true, (tex) => {
      earthPhoto.gravelMean.value = averageLinear(tex.image as HTMLImageElement);
      earthPhoto.gravel.value = tex;
      earthPhoto.gravelAmount.value = 1;
    });
    sharedPhoto(`${DUST_PHOTO.folder}nor.jpg`, false, (tex) => {
      earthPhoto.gravelBump.value = tex;
    });
    sharedPhoto(`${DUST_PHOTO.folder}arm.jpg`, false, (tex) => {
      earthPhoto.gravelArm.value = tex;
    });
    sharedPhoto('textures/muddy_tracks/diff.jpg', true, (tex) => {
      earthPhoto.tracksMean.value = averageLinear(tex.image as HTMLImageElement);
      earthPhoto.tracks.value = tex;
      earthPhoto.tracksAmount.value = 0.65;
    });
  }
  return earthPhoto;
}

/** The old laterite photo, now used only for the red earth thrown up onto wall feet (not the main ground). */
const LATERITE_PHOTO = { folder: 'textures/red_laterite_soil_stones/', tile: 2 };
const lateritePhoto = {
  photo: { value: null as THREE.Texture | null },
  mean: { value: new THREE.Vector3(1, 1, 1) },
};
let lateritePhotoAsked = false;

function lateritePhotoUniforms(): typeof lateritePhoto {
  if (!lateritePhotoAsked && typeof document !== 'undefined') {
    lateritePhotoAsked = true;
    lateritePhoto.photo.value = solidTexture(0xffffff, THREE.SRGBColorSpace);
    sharedPhoto(`${LATERITE_PHOTO.folder}diff.jpg`, true, (tex) => {
      lateritePhoto.mean.value = averageLinear(tex.image as HTMLImageElement);
      lateritePhoto.photo.value = tex;
    });
  }
  return lateritePhoto;
}

/**
 * A ground material: `kind`'s texture laid on in world space (no UVs needed, so it fits any flat shape), with
 * large soft patches over it. `tint` and `brightness` multiply it. Outside a browser it is a plain colour.
 */
export function groundMaterial(kind: 'grass' | 'earth', tint = 0xffffff, brightness = 1): THREE.MeshLambertMaterial {
  const detail = kind === 'grass' ? grassTexture() : earthTexture();
  const macro = macroTexture();
  if (!detail || !macro) return groundOf(lambert({ color: kind === 'grass' ? multiply(0x5f8a3a, tint) : multiply(0x9a5b2e, tint) }), kind);
  const m = lambert({ color: tint });
  m.color.multiplyScalar(brightness);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.groundDetail = { value: detail };
    shader.uniforms.groundMacro = { value: macro };
    shader.uniforms.groundTile = { value: kind === 'grass' ? 8 : 10 };
    shader.uniforms.groundMacroAmount = { value: kind === 'grass' ? 0.22 : 0.15 };
    const ep = earthPhotoUniforms();
    const none = kind === 'grass';
    shader.uniforms.groundPhoto = none ? { value: ep.photo.value } : ep.photo;
    shader.uniforms.groundPhotoBump = none ? { value: ep.bump.value } : ep.bump;
    shader.uniforms.groundPhotoArm = none ? { value: ep.arm.value } : ep.arm;
    shader.uniforms.groundPhotoMean = none ? { value: new THREE.Vector3(1, 1, 1) } : ep.mean;
    shader.uniforms.groundPhotoTile = { value: EARTH_PHOTO.tile };
    shader.uniforms.groundPhotoAmount = none ? { value: 0 } : ep.amount;
    shader.uniforms.groundPhotoBumpAmount = none ? { value: 0 } : ep.bumpAmount;
    shader.uniforms.groundGravel = none ? { value: ep.gravel.value } : ep.gravel;
    shader.uniforms.groundGravelBump = none ? { value: ep.gravelBump.value } : ep.gravelBump;
    shader.uniforms.groundGravelArm = none ? { value: ep.gravelArm.value } : ep.gravelArm;
    shader.uniforms.groundGravelMean = none ? { value: new THREE.Vector3(1, 1, 1) } : ep.gravelMean;
    shader.uniforms.groundGravelAmount = none ? { value: 0 } : ep.gravelAmount;
    shader.uniforms.groundGravelTile = { value: DUST_PHOTO.tile };
    shader.uniforms.groundEarthColor = { value: new THREE.Color(EARTH_TONE.color) }; // linear, as the shader works
    shader.uniforms.groundEarthContrast = { value: EARTH_TONE.contrast };
    shader.uniforms.groundDustTint = { value: new THREE.Vector3(...EARTH_TONE.dust) };
    shader.uniforms.groundTracks = none ? { value: ep.tracks.value } : ep.tracks;
    shader.uniforms.groundTracksMean = none ? { value: new THREE.Vector3(1, 1, 1) } : ep.tracksMean;
    shader.uniforms.groundTracksAmount = none ? { value: 0 } : ep.tracksAmount;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${GROUND_SHADER.vertexHead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${GROUND_SHADER.vertex}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GROUND_SHADER.fragmentHead}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${GROUND_SHADER.fragment}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${GROUND_SHADER.normal}`);
  };
  m.customProgramCacheKey = () => `ground-${kind}`;
  return groundOf(m, kind);
}

/** Marks what ground a material is (ground.ts GroundKind: tyres grip by it). */
function groundOf<M extends THREE.Material>(m: M, kind: SurfaceKind | 'earth' | 'grass'): M {
  m.userData.ground = kind === 'asphaltWorn' ? 'asphalt' : kind;
  return m;
}

// ---------------------------------------------------------------------------------------------------------
// Hard-surface textures: asphalt, concrete pavement and plaster walls

/**
 * Worn asphalt, 6 m tile: dark aggregate with lighter patches of weathering, fine cracks and grit.
 * Enough variation to break the visual flatness without looking hand-painted.
 */
function asphaltTexture(): THREE.CanvasTexture | null {
  if (asphaltTex !== undefined) return asphaltTex;
  const size = 512;
  const wear = fbm(size, 6, 4, 51);
  const fine = fbm(size, 64, 3, 52);
  const rand = seeded(53);
  const base: Rgb = [52, 53, 56];
  const pale: Rgb = [78, 78, 80];
  const dark: Rgb = [36, 36, 38];
  asphaltTex = paintTexture(
    size,
    (i) => {
      let c = mix(base, pale, smooth(0.42, 0.72, wear[i]) * 0.55);
      c = mix(c, dark, smooth(0.72, 0.88, fine[i]) * 0.45);
      const g = rand() < 0.015 ? 1.35 : 0.9 + rand() * 0.2; // aggregate grit
      return [c[0] * g, c[1] * g, c[2] * g];
    },
    (ctx) => {
      // Hair-thin cracks: short dark lines at random angles
      ctx.strokeStyle = 'rgba(22,22,24,0.55)';
      ctx.lineWidth = 0.9;
      const r2 = seeded(54);
      for (let k = 0; k < 160; k++) {
        const x = r2() * size;
        const y = r2() * size;
        const a = r2() * Math.PI;
        const l = 6 + r2() * 18;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
        ctx.stroke();
      }
    },
  );
  return asphaltTex;
}

/**
 * Worn concrete pavement slab, 2 m tile: near-white with aggregate patches, slight staining and joint lines.
 */
function concreteTexture(): THREE.CanvasTexture | null {
  if (concreteTex !== undefined) return concreteTex;
  const size = 256;
  const grain = fbm(size, 16, 3, 61);
  const stain = fbm(size, 4, 3, 62);
  const rand = seeded(63);
  const light: Rgb = [188, 184, 174];
  const mid: Rgb = [162, 158, 150];
  const dark: Rgb = [138, 134, 126];
  concreteTex = paintTexture(size, (i) => {
    let c = mix(light, mid, smooth(0.3, 0.7, grain[i]));
    c = mix(c, dark, smooth(0.6, 0.85, stain[i]) * 0.4);
    const g = rand() < 0.012 ? 1.3 : 0.92 + rand() * 0.16;
    return [c[0] * g, c[1] * g, c[2] * g];
  });
  return concreteTex;
}

/**
 * HTU's grey interlocking concrete pavers, 1.8 m tile: blocks 0.2 x 0.1 m with darker sand joints. Its average is the
 * colour the photo (patterned_concrete_pavers) is matched to: [photo] the user's drone photo of the auditorium's
 * forecourt, a light warm grey in the sun; the user: "not red but kind of greyish". Then the user's own photos
 * (2026-11-25, overcast by day and under the lamps at night) against the white kerbs beside them: a grey with a
 * little red in it, pavers to kerb (0.94, 0.82, 0.81) by day; so a little rosier than the drone shot.
 */
function paversTexture(): THREE.CanvasTexture | null {
  if (paversTex !== undefined) return paversTex;
  const size = 256;
  const stain = fbm(size, 4, 3, 81);
  const rand = seeded(82);
  const brick: Rgb = [178, 158, 150];
  const worn: Rgb = [166, 149, 142];
  const joint: Rgb = [136, 122, 116];
  const per = size / 18; // 18 bricks across 1.8 m
  paversTex = paintTexture(size, (i) => {
    const x = i % size;
    const y = Math.floor(i / size);
    const row = Math.floor(y / (per / 2));
    const u = (x + (row % 2) * (per / 2)) % per;
    const v = y % (per / 2);
    if (u < 1 || v < 1) return joint;
    const c = mix(brick, worn, smooth(0.45, 0.8, stain[i]) * 0.6);
    const g = 0.94 + rand() * 0.12;
    return [c[0] * g, c[1] * g, c[2] * g];
  });
  return paversTex;
}

/**
 * Painted cement-plaster wall, 4 m tile: subtle brush/roller marks, damp-stain variation, the occasional
 * tiny crack — the characteristic look of Ghanaian rendered-block walls seen up close.
 */
function plasterTexture(): THREE.CanvasTexture | null {
  if (plasterTex !== undefined) return plasterTex;
  const size = 512;
  const broad = fbm(size, 4, 3, 71);
  const fine = fbm(size, 32, 3, 72);
  const rand = seeded(73);
  const a: Rgb = [235, 230, 215]; // near the highlight (clean plaster)
  const b: Rgb = [208, 202, 188]; // mid tone
  const c2: Rgb = [178, 168, 152]; // damp / stain shadow
  plasterTex = paintTexture(size, (i) => {
    let c = mix(a, b, smooth(0.3, 0.68, broad[i]));
    c = mix(c, c2, smooth(0.62, 0.84, fine[i]) * 0.5);
    const g = 0.93 + rand() * 0.14;
    return [c[0] * g, c[1] * g, c[2] * g];
  });
  return plasterTex;
}

// ---------------------------------------------------------------------------------------------------------
// Photo textures for the hard surfaces (Poly Haven, CC0: see public/textures/CREDITS.md)

type SurfaceKind = 'asphalt' | 'asphaltWorn' | 'concrete' | 'plaster' | 'blocks' | 'container' | 'pavers' | 'planks' | 'wood' | 'sand' | 'chippings';

interface Photo {
  /** The painted texture: shown until the photo arrives, and the colour the photo is matched to. */
  painted: () => THREE.CanvasTexture | null;
  paintedTile: number;
  /** Folder under public/ holding diff.jpg (unless `keepPainted`) and nor.jpg (OpenGL normal map). */
  folder: string;
  /** Metres one photo tile covers on the ground or wall: the size Poly Haven gives for it. */
  tile: number;
  /** Keep the painted colour and take only the photo's bumps (the beige wall photo is one flat colour). */
  keepPainted?: boolean;
  /** How much of the photo's own light/dark variation to keep, 0..1 (its stains, worn patches). */
  contrast: number;
  /** How much lighter than the painted texture it is shown (1 = the same). */
  lift?: number;
  /** How strongly the normal map tilts the light, 0 = flat. */
  bump: number;
  /** How far up the foot of a wall red earth is splashed, 0..1: rain throws laterite up the bottom half metre. */
  splash?: number;
}

/**
 * [User's 28 Nov download] asphalt_02, 3 m (measured from its .blend): the main tarmac. The earlier asphalt_01 is kept
 * only as `asphaltWorn` for broken ramps and pothole rims, so both photos earn their place without a second road kit.
 * [Poly Haven] concrete_floor_02 2 m, painted_plaster_wall 2 m (tools/fetch_textures.py says why each). The plaster is
 * near-white paint over cement render, so the paint colours chosen for the buildings hold. Sun-bleached tarmac is a
 * mid grey, about what the photo measures; the painted one it stands in for was half as light and went black in shade.
 */
export const PHOTOS: Record<SurfaceKind, Photo> = {
  asphalt: { painted: asphaltTexture, paintedTile: 6, folder: 'textures/asphalt_02/', tile: 3, contrast: 1.05, bump: 0.45, lift: 1.9 },
  asphaltWorn: { painted: asphaltTexture, paintedTile: 6, folder: 'textures/asphalt_01/', tile: 2.08, contrast: 1.8, bump: 1.6, lift: 1.9 },
  concrete: { painted: concreteTexture, paintedTile: 2, folder: 'textures/concrete_floor_02/', tile: 2, contrast: 0.6, bump: 0.8 },
  plaster: { painted: plasterTexture, paintedTile: 4, folder: 'textures/painted_plaster_wall/', tile: 2, contrast: 1.1, bump: 1.1, splash: 1 },
  // Bare sandcrete blocks and their mortar courses: how most compound walls in Ho are left.
  blocks: { painted: concreteTexture, paintedTile: 2, folder: 'textures/concrete_block_wall/', tile: 2, contrast: 1.0, bump: 1.2, splash: 1 },
  // Corrugated container steel (made neutral grey), for the kiosks: its ribs run up and down, as on a container.
  container: { painted: concreteTexture, paintedTile: 2, folder: 'textures/container_side/', tile: 1.94, contrast: 1.0, bump: 1.4, splash: 0.5 },
  // HTU's grey interlocking concrete pavers on the walkways, drives and forecourts (campus.ts, grounds.ts).
  pavers: { painted: paversTexture, paintedTile: 1.8, folder: 'textures/patterned_concrete_pavers/', tile: 1.8, contrast: 0.9, bump: 1.0 },
  // [Poly Haven] weathered_planks 2 m: upright boards gone dark in the sun, as board-built drinking spots and kiosks are
  // (the Nogora Junction Pub). Its boards run up the photo, so they stand upright on a wall. The paint is the vertex colour.
  planks: { painted: plasterTexture, paintedTile: 4, folder: 'textures/weathered_planks/', tile: 2, contrast: 1.35, bump: 1.3 },
  // [Poly Haven] rough_wood 0.5 m, laid on at 0.75 m so its cracks run long: the split grey-brown wood of the electricity
  // poles, and of posts, rafters and fascia boards.
  wood: { painted: plasterTexture, paintedTile: 4, folder: 'textures/rough_wood/', tile: 0.75, contrast: 1.0, bump: 1.1 },
  // [User's 28 Nov download] gravelly_sand 2.48 m: building sand, heaped where a house is going up.
  sand: { painted: plasterTexture, paintedTile: 4, folder: 'textures/gravelly_sand/', tile: 2.48, contrast: 1.2, bump: 1.2 },
  // [Poly Haven] gravel_floor_02 2 m: grey quarry chippings, heaped beside the same works.
  chippings: { painted: plasterTexture, paintedTile: 4, folder: 'textures/gravel_floor_02/', tile: 2, contrast: 1.0, bump: 1.4 },
};

/**
 * One surface's textures as shader uniforms, shared by every material that uses it, so a photo that loads
 * late reaches them all. The shader scales the texture by target / mean (both average colours, linear), so
 * the colours tuned against the painted texture still hold once the photo replaces it.
 */
interface Surface {
  kind: SurfaceKind;
  detail: { value: THREE.Texture };
  tile: { value: number };
  mean: { value: THREE.Vector3 };
  target: { value: THREE.Vector3 };
  contrast: { value: number };
  bump: { value: THREE.Texture };
  bumpTile: { value: number };
  bumpAmount: { value: number };
  macro: { value: THREE.Texture };
  splash: { value: number };
  splashPhoto: { value: THREE.Texture | null };
  splashMean: { value: THREE.Vector3 };
  splashTile: { value: number };
}

const surfaces = new Map<SurfaceKind, Surface | null>();

/** The surface's uniforms, with its photos loading in the background. Null outside a browser (the Node tests). */
function surface(kind: SurfaceKind): Surface | null {
  if (surfaces.has(kind)) return surfaces.get(kind)!;
  const photo = PHOTOS[kind];
  const painted = photo.painted();
  const macro = macroTexture();
  const laterite = lateritePhotoUniforms();
  if (!painted || !macro) {
    surfaces.set(kind, null);
    return null;
  }
  const flat = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  flat.needsUpdate = true;
  const target = averageLinear(painted.image as HTMLCanvasElement);
  const s: Surface = {
    kind,
    detail: { value: painted },
    tile: { value: photo.paintedTile },
    mean: { value: target.clone() },
    target: { value: target.clone().multiplyScalar(photo.lift ?? 1) },
    contrast: { value: 1 },
    bump: { value: flat },
    bumpTile: { value: photo.tile },
    bumpAmount: { value: 0 },
    macro: { value: macro },
    splash: { value: photo.splash ?? 0 },
    splashPhoto: laterite.photo,
    splashMean: laterite.mean,
    splashTile: { value: LATERITE_PHOTO.tile },
  };
  surfaces.set(kind, s);
  if (!photo.keepPainted) {
    loadPhoto(`${photo.folder}diff.jpg`, true, (tex) => {
      s.mean.value = averageLinear(tex.image as HTMLImageElement);
      s.detail.value = tex;
      s.tile.value = photo.tile;
      s.contrast.value = photo.contrast;
    });
  }
  loadPhoto(`${photo.folder}nor.jpg`, false, (tex) => {
    s.bump.value = tex;
    s.bumpAmount.value = photo.bump;
  });
  return s;
}

let photoLoader: THREE.TextureLoader | undefined;

function loadPhoto(url: string, color: boolean, done: (tex: THREE.Texture) => void): void {
  photoLoader ??= new THREE.TextureLoader();
  photoLoader.load(
    url,
    (tex) => {
      tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 8;
      done(tex);
    },
    undefined,
    () => console.warn(`[nature] ${url} did not load; keeping the painted texture`),
  );
}

/** The average colour of an image, linear RGB. */
function averageLinear(image: CanvasImageSource): THREE.Vector3 {
  const n = 64;
  const canvas = document.createElement('canvas');
  canvas.width = n;
  canvas.height = n;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, n, n);
  const d = ctx.getImageData(0, 0, n, n).data;
  const c = new THREE.Color();
  const sum = new THREE.Vector3();
  for (let i = 0; i < d.length; i += 4) {
    c.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace);
    sum.x += c.r;
    sum.y += c.g;
    sum.z += c.b;
  }
  return sum.divideScalar(n * n).max(new THREE.Vector3(1e-3, 1e-3, 1e-3));
}

/**
 * Lays a surface on in world space, so no UVs are needed: flat ground on x/z, a wall on whichever of the x/y
 * and z/y planes it faces most. The normal map tilts the light the same way, along those two world axes.
 */
const SURFACE_SHADER = {
  vertexHead: 'varying vec3 vSurfPos; varying vec3 vSurfNormal;',
  vertex: `
    vec4 surfPos = vec4(transformed, 1.0);
    vec3 surfNormal = objectNormal;
    #ifdef USE_INSTANCING
      surfPos = instanceMatrix * surfPos;
      surfNormal = mat3(instanceMatrix) * surfNormal;
    #endif
    vSurfPos = (modelMatrix * surfPos).xyz;
    vSurfNormal = mat3(modelMatrix) * surfNormal;`,
  fragmentHead: `
    varying vec3 vSurfPos; varying vec3 vSurfNormal;
    uniform sampler2D surfDetail; uniform sampler2D surfBump; uniform sampler2D surfMacro;
    uniform float surfTile; uniform float surfBumpTile; uniform float surfContrast; uniform float surfBumpAmount;
    uniform vec3 surfMean; uniform vec3 surfTarget; uniform float surfSplash;
    uniform sampler2D surfSplashPhoto; uniform vec3 surfSplashMean; uniform float surfSplashTile;
    vec2 surfPlane(vec3 p, vec3 n) {
      vec3 a = abs(n);
      return a.y >= max(a.x, a.z) ? p.xz : (a.x > a.z ? p.zy : p.xy);
    }
    vec3 surfAlong(vec2 t, vec3 n) {
      vec3 a = abs(n);
      return a.y >= max(a.x, a.z) ? vec3(t.x, 0.0, t.y) : (a.x > a.z ? vec3(0.0, t.y, t.x) : vec3(t.x, t.y, 0.0));
    }`,
  color: `
    vec2 surfUv = surfPlane(vSurfPos, vSurfNormal) / surfTile;
    vec3 surfD = mix(texture2D(surfDetail, surfUv).rgb, texture2D(surfDetail, mat2(0.8, -0.6, 0.6, 0.8) * surfUv * 0.61 + 0.31).rgb, 0.35);
    surfD = surfTarget * max(vec3(0.0), 1.0 + surfContrast * (surfD / surfMean - 1.0));
    float surfM = texture2D(surfMacro, vSurfPos.xz / 170.0).r;
    diffuseColor.rgb *= surfD * (0.88 + 0.24 * surfM);
    // Red earth splashed up the foot of the walls, higher in some places than others.
    float surfSide = 1.0 - smoothstep(0.35, 0.7, abs(normalize(vSurfNormal).y));
    float surfReach = 0.2 + 0.55 * texture2D(surfMacro, vec2(surfPlane(vSurfPos, vSurfNormal).x / 6.0, 0.37)).r;
    float surfSplashed = surfSplash * surfSide * (1.0 - smoothstep(0.12 * surfReach, surfReach, vSurfPos.y));
    vec2 surfSplashUv = surfPlane(vSurfPos, vSurfNormal) / surfSplashTile;
    vec3 surfSplashedEarth = max(vec3(0.0), texture2D(surfSplashPhoto, surfSplashUv).rgb / surfSplashMean);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * surfSplashedEarth * 1.15, surfSplashed * 0.85);`,
  normal: `
    vec2 surfB = texture2D(surfBump, surfPlane(vSurfPos, vSurfNormal) / surfBumpTile).xy * 2.0 - 1.0;
    vec3 surfN = (vec4(normal, 0.0) * viewMatrix).xyz; // view to world: the view matrix is a rotation
    surfN = normalize(surfN + surfAlong(surfB, vSurfNormal) * surfBumpAmount);
    normal = normalize((viewMatrix * vec4(surfN, 0.0)).xyz);`,
};

/** Injects the world-space photo shader. Shared by the world's Lambert helpers and the one stage-1 PBR batch. */
function applySurfaceShader(m: THREE.MeshLambertMaterial | THREE.MeshStandardMaterial, s: Surface): void {
  m.userData.surface = s.kind; // which photo: ground.ts tells surfaces apart by it
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      surfDetail: s.detail,
      surfTile: s.tile,
      surfMean: s.mean,
      surfTarget: s.target,
      surfContrast: s.contrast,
      surfBump: s.bump,
      surfBumpTile: s.bumpTile,
      surfBumpAmount: s.bumpAmount,
      surfMacro: s.macro,
      surfSplash: s.splash,
      surfSplashPhoto: s.splashPhoto,
      surfSplashMean: s.splashMean,
      surfSplashTile: s.splashTile,
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SURFACE_SHADER.vertexHead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SURFACE_SHADER.vertex}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SURFACE_SHADER.fragmentHead}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${SURFACE_SHADER.color}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SURFACE_SHADER.normal}`);
  };
}

function surfaceMaterial(s: Surface, tint: number, brightness: number, vertexColors = false): THREE.MeshLambertMaterial {
  const m = lambert({ color: tint, vertexColors });
  m.color.multiplyScalar(brightness);
  applySurfaceShader(m, s);
  m.customProgramCacheKey = () => 'world-surface';
  return m;
}

/** Asphalt or concrete pavement, for flat ground. `tint` and `brightness` multiply it. */
export function pavementMaterial(kind: 'asphalt' | 'asphaltWorn' | 'concrete', tint = 0xffffff, brightness = 1, vertexColors = false): THREE.MeshLambertMaterial {
  const s = surface(kind);
  if (!s) return groundOf(lambert({ color: kind === 'concrete' ? multiply(0x8f8b84, tint) : multiply(0x3d3e40, tint), vertexColors }), kind);
  return groundOf(surfaceMaterial(s, tint, brightness, vertexColors), kind);
}

let paversMat: THREE.MeshLambertMaterial | undefined;

/**
 * HTU's grey interlocking pavers, for flat ground (one material shared by every paved walk, so where two overlap at
 * the same height they look the same and can't flicker). Hard underfoot and under tyres, like concrete.
 */
export function paversMaterial(): THREE.MeshLambertMaterial {
  if (paversMat) return paversMat;
  const s = surface('pavers');
  paversMat = s ? surfaceMaterial(s, 0xffffff, 1) : lambert({ color: 0xb2aa9e });
  paversMat.userData.surface = 'pavers';
  return groundOf(paversMat, 'concrete');
}

/**
 * Painted cement plaster for walls, on any box face. `tint` is the paint colour (e.g. 0xf2e3c6 cream),
 * multiplied into the near-white plaster; with `vertexColors` each vertex's colour is its paint as well.
 */
export function plasterMaterial(tint = 0xffffff, brightness = 1, vertexColors = false): THREE.MeshLambertMaterial {
  const s = surface('plaster');
  if (!s) return lambert({ color: multiply(0xe8dfc8, tint), vertexColors });
  return surfaceMaterial(s, tint, brightness, vertexColors);
}

/** Painted container steel (market.ts kiosks): `tint` and the vertex colours are the paint. */
export function containerMaterial(tint = 0xffffff, brightness = 1, vertexColors = false): THREE.MeshLambertMaterial {
  const s = surface('container');
  if (!s) return lambert({ color: tint, vertexColors });
  return surfaceMaterial(s, tint, brightness, vertexColors);
}

/**
 * Stage 1 only: the same photographed container steel on a Standard material, so the kiosk in the measured road
 * section answers the HDR environment instead of staying flat. Scoped deliberately — the whole-world helper above
 * is untouched, so this cannot silently become a global material overhaul.
 */
export function stage1ContainerMaterial(tint = 0xffffff, brightness = 1, vertexColors = false): THREE.MeshStandardMaterial {
  const s = surface('container');
  const m = new THREE.MeshStandardMaterial({ color: tint, vertexColors, roughness: 0.82, metalness: 0.06, envMapIntensity: 0.4 });
  m.color.multiplyScalar(brightness);
  if (s) {
    applySurfaceShader(m, s);
    m.customProgramCacheKey = () => 'stage1-container';
  }
  return registerStage1Material(m);
}

/**
 * A photographed material on any shape, laid on in world space: `planks` for board walls and decks, `wood` for poles,
 * posts and rafters, `sand` and `chippings` for heaps. The vertex colours (or `tint`) are its colour; the photo's grain,
 * gaps, cracks and stones lie over it.
 */
export function photoMaterial(kind: 'planks' | 'wood' | 'sand' | 'chippings', tint = 0xffffff, brightness = 1, vertexColors = false): THREE.MeshLambertMaterial {
  const s = surface(kind);
  if (!s) return lambert({ color: tint, vertexColors });
  return surfaceMaterial(s, tint, brightness, vertexColors);
}

/** Bare sandcrete block walls (compounds.ts), on any box face; `vertexColors` multiplies in each vertex's colour. */
export function blockMaterial(tint = 0xffffff, brightness = 1, vertexColors = false): THREE.MeshLambertMaterial {
  const s = surface('blocks');
  if (!s) return lambert({ color: multiply(0xa9a49a, tint), vertexColors });
  return surfaceMaterial(s, tint, brightness, vertexColors);
}

/**
 * Roofing sheets, the two kinds on Ho's roofs: corrugated galvanised "zinc" on older houses (it rusts brown), and
 * box-profile long-span aluminium, painted, on newer houses and the HTU blocks. [Poly Haven] corrugated_iron 1.12 m,
 * box_profile_metal_sheet 2 m (made neutral grey by tools/fetch_textures.py). The geometry carries UVs in tiles,
 * running down the slope so the corrugations do too (footprints.ts).
 */
export const SHEETS = {
  zinc: { folder: 'textures/corrugated_iron/', tile: 1.12, bump: 1.2 },
  span: { folder: 'textures/box_profile_metal_sheet/', tile: 2, bump: 1.0 },
  // [Poly Haven] rusty_corrugated_iron 2 m: zinc gone wholly to rust, on the oldest houses (nogora.ts).
  rusty: { folder: 'textures/rusty_corrugated_iron/', tile: 2, bump: 1.2 },
} as const;
/** The kinds the town's roofs are drawn in (footprints.ts); `rusty` is only for hand-built houses. */
export type SheetKind = 'zinc' | 'span';

/**
 * A roof of `kind` sheets, coloured by its vertices. The photo is divided by its own mean colour, so on average a
 * roof shows the colour its vertices were given, with the photo's ridges, dents and streaks on top.
 */
export function sheetMaterial(kind: keyof typeof SHEETS): THREE.MeshLambertMaterial {
  const def = SHEETS[kind];
  if (typeof document === 'undefined') return lambert({ vertexColors: true });
  const m = lambert({ vertexColors: true, map: solidTexture(0xffffff, THREE.SRGBColorSpace), normalMap: solidTexture(0x8080ff, THREE.NoColorSpace) });
  m.normalScale.set(def.bump, def.bump);
  sharedPhoto(`${def.folder}diff.jpg`, true, (tex) => {
    const mean = averageLinear(tex.image as HTMLImageElement);
    m.color.setRGB(1 / mean.x, 1 / mean.y, 1 / mean.z);
    m.map = tex;
  });
  sharedPhoto(`${def.folder}nor.jpg`, false, (tex) => (m.normalMap = tex));
  return m;
}

function multiply(a: number, b: number): number {
  const ca = new THREE.Color(a);
  return ca.multiply(new THREE.Color(b)).getHex();
}

// ---------------------------------------------------------------------------------------------------------
// Trees

export type TreeKind = 'shade' | 'tall' | 'palm';

/** One tree to plant: where, what kind, and how big (1 = typical). */
export interface TreeSpot {
  x: number;
  z: number;
  kind: TreeKind;
  size?: number;
}

// ---------------------------------------------------------------------------------------------------------
// Trees (their shapes and leaf pictures are in trees.ts)

/** [guess] Two broad shade trees (mango, neem), a taller tree, a coconut palm. Every tree of a kind shares its shape. */
const SHADE_SPECS: BroadleafSpec[] = [
  { seed: 41, forkHeight: 2.0, trunkRadius: 0.24, crownRadius: 3.1, crownHeight: 3.7, limbs: 4, cards: 100, cardSize: 1.8, barkTile: 1 },
  { seed: 42, forkHeight: 2.4, trunkRadius: 0.22, crownRadius: 2.7, crownHeight: 4.0, limbs: 5, cards: 95, cardSize: 1.7, barkTile: 1 },
];
const TALL_SPEC: BroadleafSpec = { seed: 43, forkHeight: 4.2, trunkRadius: 0.21, crownRadius: 2.1, crownHeight: 4.6, limbs: 4, cards: 80, cardSize: 1.5, barkTile: 1 };
const PALM_SPEC: PalmSpec = { seed: 44, height: 7.5, trunkRadius: 0.16, fronds: 13, frondLength: 3.6, curve: 0.9, barkTile: 1.3 };

interface TreeKindDef {
  shape: (detail: Detail) => TreeShape;
  leaf: LeafKind;
  /** Poly Haven bark photo folder, and its average colour (shown until the photo loads). */
  bark: string;
  barkAverage: number;
  /** How far the wind bends the tree (grows with height squared), and how much the leaves flutter. */
  sway: number;
  flutter: number;
  /** Multiplied into the bark and leaf pictures, one picked per tree. */
  woodTints: number[];
  leafTints: number[];
}

const BROAD_WOOD = [0xffffff, 0xe6ddd2, 0xd4ccc0, 0xf2eadc];
const SHADE_LEAVES = [0xffffff, 0xeef5e4, 0xdfe9d2, 0xf6fbe6, 0xe4eccd];
const TREE_KINDS: Record<string, TreeKindDef> = {
  shade0: { shape: (d) => broadleaf(SHADE_SPECS[0], d), leaf: 'broad', bark: 'textures/bark_brown_02/', barkAverage: 0x5f5640, sway: 0.004, flutter: 0.04, woodTints: BROAD_WOOD, leafTints: SHADE_LEAVES },
  shade1: { shape: (d) => broadleaf(SHADE_SPECS[1], d), leaf: 'broad', bark: 'textures/bark_brown_02/', barkAverage: 0x5f5640, sway: 0.004, flutter: 0.04, woodTints: BROAD_WOOD, leafTints: SHADE_LEAVES },
  tall: { shape: (d) => broadleaf(TALL_SPEC, d), leaf: 'fine', bark: 'textures/bark_brown_02/', barkAverage: 0x5f5640, sway: 0.0025, flutter: 0.05, woodTints: BROAD_WOOD, leafTints: [0xffffff, 0xf4fbdd, 0xe8f2d4] },
  palm: { shape: (d) => palm(PALM_SPEC, d), leaf: 'frond', bark: 'textures/palm_tree_bark/', barkAverage: 0x9c9081, sway: 0.0025, flutter: 0.06, woodTints: [0xffffff, 0xeee8dc, 0xdcd6cc], leafTints: [0xffffff, 0xf2f6dc, 0xe6eed0] },
};

/** A 1 × 1 texture of one colour. */
function solidTexture(hex: number, colorSpace: THREE.ColorSpace): THREE.DataTexture {
  const c = new THREE.Color().setHex(hex, THREE.NoColorSpace);
  const t = new THREE.DataTexture(new Uint8Array([c.r * 255, c.g * 255, c.b * 255, 255]), 1, 1);
  t.colorSpace = colorSpace;
  t.needsUpdate = true;
  return t;
}

const leafTextures = new Map<LeafKind, THREE.DataTexture | null>();

/**
 * Bends a tree with the wind, more the higher up (height squared, so the trunk barely moves and the crown
 * sways), each tree on its own beat; wood and leaves bend alike, so the leaves stay on their branches. Leaves
 * also flutter. Leaf cards take their light from the crown's shape on both faces, and keep their see-through
 * gaps from closing up in the distance (the mipmaps' alpha is scaled back up by how far down it is sampled).
 */
function treeMaterial(params: THREE.MeshLambertMaterialParameters, def: TreeKindDef, part: 'wood' | 'leaves', key: string): THREE.MeshLambertMaterial {
  const m = lambert(params);
  const flutter = part === 'leaves' ? def.flutter : 0;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = windTime;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float windTime;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #if defined(USE_BATCHING)
        float windPhase = batchingMatrix[3].x * 0.37 + batchingMatrix[3].z * 0.23;
      #elif defined(USE_INSTANCING)
        float windPhase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
      #else
        float windPhase = 0.0;
      #endif
      float windH = max(transformed.y - 1.0, 0.0);
      float windBend = ${def.sway.toFixed(4)} * windH * windH;
      transformed.x += windBend * (sin(windTime * 1.1 + windPhase) + 0.35 * sin(windTime * 2.7 + windPhase * 1.7));
      transformed.z += windBend * 0.7 * cos(windTime * 0.9 + windPhase * 1.3);
      transformed += objectNormal * ${flutter.toFixed(3)} * min(length(position.xz), 3.0) / 3.0 * sin(windTime * 4.3 + dot(position, vec3(2.1, 1.3, 1.7)) + windPhase);`,
    );
    if (part === 'leaves') {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <alphatest_fragment>',
          `#ifdef USE_MAP
            vec2 leafTexel = vMapUv * vec2(textureSize(map, 0));
            float leafLod = max(0.0, 0.5 * log2(max(dot(dFdx(leafTexel), dFdx(leafTexel)), dot(dFdy(leafTexel), dFdy(leafTexel)))));
            diffuseColor.a *= 1.0 + leafLod * 0.28;
          #endif
          #include <alphatest_fragment>`,
        )
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    }
  };
  m.customProgramCacheKey = () => `tree-${part}-${key}`;
  return m;
}

/**
 * Leaf pictures rendered from leaves modelled at real size in Blender (tools/blender/build_leaves.py): mango
 * rosettes with copper-red young leaves, neem's toothed leaflets, a coconut frond. Same layouts as the painted
 * pictures (trees.ts leafTexture), which show until these load: row 0 at v = 0, so flipY stays off.
 */
const LEAF_PICTURES: Record<LeafKind, string> = {
  broad: 'textures/leaves/broad.png',
  fine: 'textures/leaves/fine.png',
  frond: 'textures/leaves/frond.png',
};
const leafPictures = new Map<LeafKind, { tex?: THREE.Texture; waiting: ((tex: THREE.Texture) => void)[] }>();

function renderedLeaf(kind: LeafKind, done: (tex: THREE.Texture) => void): void {
  const known = leafPictures.get(kind);
  if (known?.tex) return done(known.tex);
  if (known) return void known.waiting.push(done);
  const entry: { tex?: THREE.Texture; waiting: ((tex: THREE.Texture) => void)[] } = { waiting: [done] };
  leafPictures.set(kind, entry);
  new THREE.TextureLoader().load(
    LEAF_PICTURES[kind],
    (tex) => {
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.anisotropy = 4;
      entry.tex = tex;
      for (const w of entry.waiting) w(tex);
      entry.waiting = [];
    },
    undefined,
    () => console.warn(`[nature] ${LEAF_PICTURES[kind]} did not load; keeping the painted leaves`),
  );
}

function leafMaterial(def: TreeKindDef, key: string): THREE.MeshLambertMaterial {
  if (!leafTextures.has(def.leaf)) leafTextures.set(def.leaf, leafTexture(def.leaf));
  const map = leafTextures.get(def.leaf);
  if (!map) return treeMaterial({ vertexColors: true, color: 0x557f36, side: THREE.DoubleSide }, def, 'leaves', key);
  const m = treeMaterial({ vertexColors: true, map, alphaTest: 0.5, side: THREE.DoubleSide }, def, 'leaves', key);
  renderedLeaf(def.leaf, (tex) => (m.map = tex));
  return m;
}

/** Shrubs: small neem-like leaves, no wood, no sway (they are low), a slight flutter. */
const SHRUB: TreeKindDef = { shape: () => ({}) as TreeShape, leaf: 'fine', bark: '', barkAverage: 0, sway: 0, flutter: 0.03, woodTints: [], leafTints: [] };
let shrubShape: THREE.BufferGeometry | undefined;

/** The average colour (linear) of a leaf picture's leaves, leaving out the see-through parts. */
function leafAverage(tex: THREE.DataTexture): THREE.Color {
  const d = tex.image.data as Uint8Array;
  const sum = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 200) continue;
    sum[0] += d[i];
    sum[1] += d[i + 1];
    sum[2] += d[i + 2];
    n++;
  }
  return new THREE.Color().setRGB(sum[0] / n / 255, sum[1] / n / 255, sum[2] / n / 255, THREE.SRGBColorSpace);
}

/**
 * Leafy, clipped round shrubs (trees.ts `shrub`) placed as kit.ts `placed` places things: centre, turn, scale,
 * radius 1 at scale 1. Each one averages its placement's colour (or `color`), so colours read off photos hold.
 */
export function leafyShrubs(name: string, specs: readonly Placement[], color: number): THREE.InstancedMesh {
  shrubShape ??= shrub(91);
  const material = leafMaterial(SHRUB, 'shrub');
  const mesh = new THREE.InstancedMesh(shrubShape, material, specs.length);
  // leaf picture × shading (about 0.8 on average) × instance colour should come out at the wanted colour
  const avg = (material.map ? leafAverage(material.map as THREE.DataTexture) : material.color.clone()).multiplyScalar(0.8);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  specs.forEach((spec, i) => {
    const k = spec.scale ?? 1;
    const [sx, sy, sz] = typeof k === 'number' ? [k, k, k] : k;
    mesh.setMatrixAt(i, m.compose(p.set(spec.x, spec.y ?? 0, spec.z), q.setFromEuler(e.set(0, spec.rotY ?? 0, 0)), s.set(sx, sy, sz)));
    c.setHex(spec.color ?? color);
    mesh.setColorAt(i, c.setRGB(c.r / avg.r, c.g / avg.g, c.b / avg.b));
  });
  mesh.name = name;
  mesh.computeBoundingSphere();
  return mesh;
}

const photos = new Map<string, { tex?: THREE.Texture; waiting: ((tex: THREE.Texture) => void)[] }>();

/** loadPhoto, but each picture is loaded (and sent to the graphics card) only once, however many materials use it. */
function sharedPhoto(url: string, color: boolean, done: (tex: THREE.Texture) => void): void {
  const known = photos.get(url);
  if (known?.tex) return done(known.tex);
  if (known) return void known.waiting.push(done);
  const entry: { tex?: THREE.Texture; waiting: ((tex: THREE.Texture) => void)[] } = { waiting: [done] };
  photos.set(url, entry);
  loadPhoto(url, color, (tex) => {
    entry.tex = tex;
    for (const w of entry.waiting) w(tex);
    entry.waiting = [];
  });
}

/** Bark: the photo and its normal map once they load. Till then, and in the Node tests, its average colour. */
function woodMaterial(def: TreeKindDef, key: string): THREE.MeshLambertMaterial {
  if (typeof document === 'undefined') return treeMaterial({ vertexColors: true, color: def.barkAverage }, def, 'wood', key);
  const m = treeMaterial({ vertexColors: true, map: solidTexture(def.barkAverage, THREE.SRGBColorSpace), normalMap: solidTexture(0x8080ff, THREE.NoColorSpace) }, def, 'wood', key);
  sharedPhoto(`${def.bark}diff.jpg`, true, (tex) => (m.map = tex));
  sharedPhoto(`${def.bark}nor.jpg`, false, (tex) => (m.normalMap = tex));
  return m;
}

/** Closer than this a tree is drawn in full; further off, with fewer and bigger leaf cards (trees.ts 'far'). */
const TREE_NEAR = 110;
/** Further than this a tree is lost in the fog (it is thickest from 280 m) and is not drawn at all. */
const TREE_FAR = 300;

/**
 * Plants every tree in one go: two draw calls per kind of tree (its wood and its leaves, each a BatchedMesh).
 * Each tree gets its own size, turn, lean and tint. Only the trees in view are drawn; distant
 * ones swap to their cheap shape and those lost in the fog are dropped, rechecked whenever the camera has moved
 * a few metres. Returns the trunks' outlines, for collision.
 */
export function buildTrees(scene: THREE.Scene, spots: readonly TreeSpot[], seed = 5): number[][] {
  const rand = seeded(seed);
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  const rings: number[][] = [];
  const shapes = new Map<string, TreeShape>();
  const shapeOf = (key: string, detail: Detail = 'near') => {
    const id = `${key} ${detail}`;
    return shapes.get(id) ?? shapes.set(id, TREE_KINDS[key].shape(detail)).get(id)!;
  };
  type Plan = { matrices: THREE.Matrix4[]; wood: number[]; leaves: number[] };
  const plans = new Map<string, Plan>();
  const pick = (list: number[]) => list[Math.floor(rand() * list.length)];

  for (const t of spots) {
    const size = (t.size ?? 1) * (0.8 + rand() * 0.45);
    const isPalm = t.kind === 'palm';
    const lean = rand() * (isPalm ? 0.1 : 0.04);
    const leanDir = rand() * Math.PI * 2;
    const yaw = rand() * Math.PI * 2;
    const key = t.kind === 'shade' ? `shade${Math.floor(rand() * SHADE_SPECS.length)}` : t.kind;
    const def = TREE_KINDS[key];
    if (isPalm) {
      const girth = 0.85 + rand() * 0.3;
      s.set(girth, (6.5 * size + rand() * 2) / PALM_SPEC.height, girth);
    } else {
      const spread = size * (0.9 + rand() * 0.2);
      s.set(spread, size * (0.9 + rand() * 0.2), spread);
    }
    e.set(Math.sin(leanDir) * lean, yaw, -Math.cos(leanDir) * lean);
    q.setFromEuler(e);
    const plan = plans.get(key) ?? plans.set(key, { matrices: [], wood: [], leaves: [] }).get(key)!;
    plan.matrices.push(new THREE.Matrix4().compose(p.set(t.x, 0, t.z), q, s));
    plan.wood.push(pick(def.woodTints));
    plan.leaves.push(c.setHex(pick(def.leafTints)).multiplyScalar(0.94 + rand() * 0.12).getHex());
    const h = shapeOf(key).trunkRadius * s.x * 0.8; // about the trunk's own half-width at the foot
    rings.push([t.x - h, t.z - h, t.x + h, t.z - h, t.x + h, t.z + h, t.x - h, t.z + h]);
  }

  for (const [key, plan] of plans) {
    const def = TREE_KINDS[key];
    const batch = (part: 'wood' | 'leaves', material: THREE.Material, tints: number[]) => {
      const [near, far] = [shapeOf(key, 'near')[part], shapeOf(key, 'far')[part]];
      const vertices = near.getAttribute('position').count + far.getAttribute('position').count;
      const indices = near.getIndex()!.count + far.getIndex()!.count;
      const mesh = new THREE.BatchedMesh(plan.matrices.length, vertices, indices, material);
      mesh.sortObjects = false; // sorting near-to-far cost ~4 ms a frame on the HD 520 for nothing visible
      const ids = { mesh, near: mesh.addGeometry(near), far: mesh.addGeometry(far) };
      plan.matrices.forEach((mat, i) => {
        const id = mesh.addInstance(ids.near);
        mesh.setMatrixAt(id, mat);
        mesh.setColorAt(id, c.setHex(tints[i]));
      });
      mesh.computeBoundingSphere();
      return ids;
    };
    const wood = batch('wood', woodMaterial(def, key), plan.wood);
    const leaves = batch('leaves', leafMaterial(def, key), plan.leaves);
    wood.mesh.name = `${key} tree trunks`;
    leaves.mesh.name = `${key} tree crowns`;

    const at = plan.matrices.map((m) => new THREE.Vector3().setFromMatrixPosition(m));
    const shown = new Int8Array(at.length); // 0 near, 1 far, 2 not drawn
    const camAt = new THREE.Vector3();
    const last = new THREE.Vector3(Infinity, 0, 0);
    const lod = (camera: THREE.Camera) => {
      camAt.setFromMatrixPosition(camera.matrixWorld);
      if (camAt.distanceToSquared(last) < 16) return;
      last.copy(camAt);
      for (let i = 0; i < at.length; i++) {
        const d = at[i].distanceTo(camAt);
        const want = d > TREE_FAR ? 2 : d > TREE_NEAR ? 1 : 0;
        if (want === shown[i]) continue;
        shown[i] = want;
        for (const part of [wood, leaves]) {
          part.mesh.setVisibleAt(i, want !== 2);
          if (want !== 2) part.mesh.setGeometryIdAt(i, want === 0 ? part.near : part.far);
        }
      }
    };
    for (const part of [wood, leaves]) {
      const draw = part.mesh.onBeforeRender.bind(part.mesh);
      part.mesh.onBeforeRender = (renderer, sc, camera, geometry, material, group) => {
        lod(camera);
        draw(renderer, sc, camera, geometry, material, group);
      };
    }
    scene.add(wood.mesh, leaves.mesh);
  }
  return rings;
}

/** A flat shape on the ground with the given ground material (keeps call sites short). */
export function groundShape(name: string, geometry: THREE.BufferGeometry, kind: 'grass' | 'earth', tint = 0xffffff): THREE.Mesh {
  return single(name, geometry, groundMaterial(kind, tint));
}
