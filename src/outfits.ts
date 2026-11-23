// Each townsperson's own clothes and skin, so a crowd of a few Rocketbox avatars doesn't read as a crowd of twins.
// HTU is a Gen Z campus: students in their own colours, not one grey hoodie twenty times.
//
// How: every Rocketbox avatar shares one 80-bone Biped skeleton, so each vertex's skin weights say whether it is on
// the top (spine, neck, arms) or the bottom (pelvis, legs); head, hands and feet are left alone. A shader dyes the
// cloth of each part with the person's own colour, keeping the texture's folds and seams (each texel's lightness
// against that part's average), and leaves skin, told apart by its colour, as it is. Avatars that weren't made with
// dark skin (CROWD_MODELS `tone`) also have their skin brought to a Ghanaian tone the same way, and their hair darkened.
import * as THREE from 'three';

/** [guess] What Gen Z students on a Ghanaian campus wear on top: black and white basics, pastels, bold colours, earth tones. */
export const TOPS: readonly string[] = [
  '#141414', '#f2f0ea', '#e8dcc4', '#c9b8e8', '#a9c8e8', '#a8c3a0', '#f2d98a', '#e9a6b8',
  '#c0392b', '#e67e22', '#1f4fa3', '#1e7a4c', '#6b4a2f', '#556b2f', '#7a1f3d', '#f5c518',
];
/** [guess] ...and below: black, two denims, khaki, grey joggers, olive cargo, off-white, dark brown. */
export const BOTTOMS: readonly string[] = ['#1a1a1a', '#2f4a6d', '#6f8fb3', '#c8b48a', '#7d7d7d', '#4b5320', '#e6e2d8', '#3b2f2a'];
/** [guess] Ghanaian skin tones, deep to lighter brown (sRGB). */
export const SKINS: readonly string[] = ['#3d2418', '#4b2c1d', '#5a3723', '#6a422b', '#7b4f33', '#8c5d3c'];
/** How many wear their avatar's own clothes rather than dyed ones (the dye looks best on plain cloth). */
const UNDYED = 0.25;

export interface Look {
  readonly top: THREE.Color;
  readonly bottom: THREE.Color;
  /** 1 dyes the clothes, 0 keeps the avatar's own. */
  readonly dye: number;
  /** The skin tone, used only on avatars that need one (CROWD_MODELS `tone`). */
  readonly skin: THREE.Color;
}

const pick = <T,>(list: readonly T[], r: () => number): T => list[Math.min(list.length - 1, Math.floor(r() * list.length))];

export function pickLook(r: () => number): Look {
  return {
    top: new THREE.Color(pick(TOPS, r)),
    bottom: new THREE.Color(pick(BOTTOMS, r)),
    dye: r() < UNDYED ? 0 : 1,
    skin: new THREE.Color(pick(SKINS, r)),
  };
}

/** Which part of the clothes a bone carries (GLTFLoader names Rocketbox's 'Bip01 L UpperArm' 'Bip01_L_UpperArm'). */
export function boneZone(name: string): 'top' | 'bottom' | null {
  if (/Spine|Neck|Clavicle|UpperArm|Forearm/.test(name)) return 'top';
  if (/Pelvis|Thigh|Calf/.test(name)) return 'bottom';
  return null; // head, face, hands, feet: skin and shoes keep their own colour
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * How much a texel (sRGB 0..1) looks like skin, 0..1: warm (red over green over blue), moderately saturated, not
 * black. Brown and tan cloth pass too and so keep their colour. `lips` lets the redder lips count (on the face only:
 * on the body that hue is a red shirt). SKIN_GLSL is the same test.
 */
export function skinness(r: number, g: number, b: number, lips = false): number {
  if (r < g || g < b) return 0;
  const sat = (r - b) / Math.max(r, 1e-4);
  const hue = (g - b) / Math.max(r - b, 1e-4); // 0 red .. 1 yellow
  const hueLo = lips ? 1 : smooth(0.06, 0.14, hue);
  return smooth(0.12, 0.2, sat) * (1 - smooth(0.62, 0.75, sat)) * hueLo * (1 - smooth(0.62, 0.75, hue)) * smooth(0.04, 0.1, r);
}

const SKIN_GLSL = /* glsl */ `
float hlSkinness(vec3 c, float lips) {
  if (c.r < c.g || c.g < c.b) return 0.0;
  float sat = (c.r - c.b) / max(c.r, 1e-4);
  float hue = (c.g - c.b) / max(c.r - c.b, 1e-4);
  float hueLo = lips > 0.5 ? 1.0 : smoothstep(0.06, 0.14, hue);
  return smoothstep(0.12, 0.2, sat) * (1.0 - smoothstep(0.62, 0.75, sat)) * hueLo * (1.0 - smoothstep(0.62, 0.75, hue)) * smoothstep(0.04, 0.1, c.r);
}`;

/** Gives a body geometry its `zone` attribute (x: top, y: bottom, from the skin weights), once per geometry. */
export function addZones(mesh: THREE.SkinnedMesh): void {
  const g = mesh.geometry;
  if (g.getAttribute('zone')) return;
  const idx = g.getAttribute('skinIndex');
  const w = g.getAttribute('skinWeight');
  const zoneOf = mesh.skeleton.bones.map((b) => boneZone(b.name));
  const out = new Float32Array(idx.count * 2);
  for (let i = 0; i < idx.count; i++) {
    for (let k = 0; k < 4; k++) {
      const z = zoneOf[idx.getComponent(i, k)];
      const wk = w.getComponent(i, k);
      if (z === 'top') out[i * 2] += wk;
      else if (z === 'bottom') out[i * 2 + 1] += wk;
    }
  }
  g.setAttribute('zone', new THREE.BufferAttribute(out, 2));
}

/** A model's average cloth and skin lightness (linear), which the dye maps to the person's own colours. */
interface Refs {
  top: number;
  bottom: number;
  skin: number;
}
const DEFAULT_REFS: Refs = { top: 0.15, bottom: 0.1, skin: 0.12 };
const refsOf = new WeakMap<THREE.Object3D, Refs>();

const toLinear = (v: number) => Math.pow(v / 255, 2.2);

/** Reads a texture's pixels (small), or null where there is no canvas (tests) or the image can't be drawn. */
function pixels(tex: THREE.Texture | null): ((u: number, v: number) => [number, number, number]) | null {
  const img = tex?.image as CanvasImageSource | undefined;
  if (!img || typeof document === 'undefined') return null;
  const N = 256;
  try {
    const cv = document.createElement('canvas');
    cv.width = cv.height = N;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, N, N);
    const d = ctx.getImageData(0, 0, N, N).data;
    // glTF textures aren't flipped: uv (0, 0) is the image's top left
    return (u, v) => {
      const x = Math.min(N - 1, Math.max(0, Math.floor((u - Math.floor(u)) * N)));
      const y = Math.min(N - 1, Math.max(0, Math.floor((v - Math.floor(v)) * N)));
      const o = (y * N + x) * 4;
      return [d[o], d[o + 1], d[o + 2]];
    };
  } catch {
    return null;
  }
}

/** Measures a model's Refs once, from its body and head textures at its vertices. */
function measure(template: THREE.Object3D): Refs {
  const known = refsOf.get(template);
  if (known) return known;
  const sum = { top: 0, topW: 0, bottom: 0, bottomW: 0, skin: 0, skinW: 0 };
  template.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    const body = /_body/.test(mat.name);
    const head = /_head/.test(mat.name);
    if (!body && !head) return;
    const px = pixels(mat.map);
    const uv = mesh.geometry.getAttribute('uv');
    if (!px || !uv) return;
    if (body) addZones(mesh);
    const zone = mesh.geometry.getAttribute('zone');
    for (let i = 0; i < uv.count; i++) {
      const [r, g, b] = px(uv.getX(i), uv.getY(i));
      const L = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
      const sk = skinness(r / 255, g / 255, b / 255, head);
      sum.skin += L * sk;
      sum.skinW += sk;
      if (!body || !zone) continue;
      const t = zone.getX(i) * (1 - sk);
      const bt = zone.getY(i) * (1 - sk);
      sum.top += L * t;
      sum.topW += t;
      sum.bottom += L * bt;
      sum.bottomW += bt;
    }
  });
  const avg = (s: number, w: number, d: number) => (w > 20 ? Math.max(0.03, s / w) : d);
  const refs = {
    top: avg(sum.top, sum.topW, DEFAULT_REFS.top),
    bottom: avg(sum.bottom, sum.bottomW, DEFAULT_REFS.bottom),
    skin: avg(sum.skin, sum.skinW, DEFAULT_REFS.skin),
  };
  refsOf.set(template, refs);
  return refs;
}

/** Hair on toned avatars: their hair cards (the `_opacity` material) darkened to near black, keeping their streaks. */
const DARK_HAIR = new THREE.Color(0.06, 0.05, 0.045);

/**
 * Dresses one person's body (a clone of `template`, which has the shared materials) in `look`: their own dyed body
 * material and, on a `tone` avatar, their own skin on the face and darker hair. Materials made here share one program.
 */
export function dress(group: THREE.Object3D, template: THREE.Object3D, look: Look, tone: boolean): void {
  const refs = measure(template);
  group.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (/_body/.test(mat.name)) {
      addZones(mesh);
      mesh.material = dyed(mat, look, refs, tone, false);
    } else if (tone && /_head/.test(mat.name)) {
      mesh.material = dyed(mat, look, refs, tone, true);
    } else if (tone && /_opacity/.test(mat.name)) {
      const m = mat.clone();
      m.color.copy(DARK_HAIR);
      mesh.material = m;
    }
  });
}

/** Puts a dressed body (dress) into a new look without new materials: a pooled body worn by the next person. */
export function restyle(group: THREE.Object3D, look: Look): void {
  group.traverse((o) => {
    const mat = (o as THREE.Mesh).material as THREE.Material | undefined;
    const u = mat && !Array.isArray(mat) ? (mat.userData.hlLook as DyeUniforms | undefined) : undefined;
    if (!u) return;
    u.hlTop.value.copy(look.top);
    u.hlBottom.value.copy(look.bottom);
    u.hlSkin.value.copy(look.skin);
    if (u.hlLips.value === 0) u.hlDye.value = look.dye;
  });
}

type DyeUniforms = {
  hlTop: { value: THREE.Color };
  hlBottom: { value: THREE.Color };
  hlDye: { value: number };
  hlSkin: { value: THREE.Color };
  hlTone: { value: number };
  hlRefs: { value: THREE.Vector3 };
  hlLips: { value: number };
};

function dyed(base: THREE.MeshStandardMaterial, look: Look, refs: Refs, tone: boolean, face: boolean): THREE.MeshStandardMaterial {
  const m = base.clone();
  const u: DyeUniforms = {
    hlTop: { value: look.top.clone() },
    hlBottom: { value: look.bottom.clone() },
    hlDye: { value: face ? 0 : look.dye },
    hlSkin: { value: look.skin.clone() },
    hlTone: { value: tone ? 1 : 0 },
    hlRefs: { value: new THREE.Vector3(refs.top, refs.bottom, refs.skin) },
    hlLips: { value: face ? 1 : 0 },
  };
  m.userData.hlLook = u; // for restyle
  if (!face) m.defines = { ...m.defines, HL_ZONES: '' };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    if (!face) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 zone;\nvarying vec2 vZone;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvZone = zone;');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 hlTop;
uniform vec3 hlBottom;
uniform float hlDye;
uniform vec3 hlSkin;
uniform float hlTone;
uniform vec3 hlRefs;
uniform float hlLips;
#ifdef HL_ZONES
varying vec2 vZone;
#endif
${SKIN_GLSL}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
#ifdef USE_MAP
{
  vec3 lin = sampledDiffuseColor.rgb;
  float sk = hlSkinness(sqrt(lin), hlLips); // sqrt: near enough to sRGB to tell skin from cloth
  float L = dot(lin, vec3(0.2126, 0.7152, 0.0722));
  vec3 c = lin;
#ifdef HL_ZONES
  float zs = vZone.x + vZone.y;
  if (zs > 0.01 && hlDye > 0.0) {
    vec3 cloth = (vZone.x * hlTop * min(L / hlRefs.x, 2.2) + vZone.y * hlBottom * min(L / hlRefs.y, 2.2)) / zs;
    c = mix(c, min(cloth, vec3(1.0)), min(zs, 1.0) * (1.0 - sk) * hlDye);
  }
#endif
  c = mix(c, hlSkin * min(L / hlRefs.z, 2.0), sk * hlTone);
  diffuseColor.rgb = diffuse * c;
}
#endif`,
      );
  };
  m.customProgramCacheKey = () => (face ? 'holife-outfit-face' : 'holife-outfit-body');
  return m;
}
