// Stage 1's scoped PBR materials. These are used only by the measured road section's street batch, shopfronts and
// kiosks. Everything else in the town keeps its cheap Lambert material (nature.ts / kit.ts); this file is what keeps
// the conversion isolated and reversible instead of turning into a world-wide material overhaul.
import * as THREE from 'three';

// The sky photo, used as a reflection source by these materials alone. It is deliberately NOT scene.environment:
// in three.js that also feeds MeshLambertMaterial, which lifted the brightness of the whole town. The renderer
// still builds the PMREM it needs from this equirectangular texture, but only the opt-in surfaces receive it.
const environment = { texture: null as THREE.Texture | null, level: 1 };
const users = new Set<THREE.MeshStandardMaterial>();
/** Opt-in materials in scopedEnvironments.ts are driven by their own local HDRI, never by these global sky loops. */
const scoped = (m: THREE.MeshStandardMaterial): boolean => m.userData.scopedEnvironment !== undefined;
// The people (character.ts) take their fill light from it too: without it a face turned from the sun was lit by
// the hemisphere light alone and read as a dark blob.

/** Each material's own share of the sky, before the time of day scales it (setStage1EnvironmentLevel). */
export const ENV_BASE_KEY = 'stage1EnvBase';
const BASE = ENV_BASE_KEY;

/** Called when the sky photo finishes loading; may run before or after the stage-1 materials are built. */
export function setStage1Environment(tex: THREE.Texture | null, turn = 0): void {
  environment.texture = tex;
  for (const m of users) {
    if (scoped(m)) continue;
    m.envMap = tex;
    m.envMapRotation.set(0, turn, 0); // line reflections up with the turned sky photo
    m.needsUpdate = true; // the shader has to be rebuilt when an env map first appears
  }
}

/** Turns the reflections with the photographed sky as the day goes on (DayClock calls this). */
export function setStage1EnvironmentRotation(turn: number): void {
  for (const m of users) if (!scoped(m)) m.envMapRotation.set(0, turn, 0);
}

/**
 * How bright the sky is now, 0..1 of the photo's daylight (DayClock: the same level as the sky photo shown), so the
 * reflections and the fill on faces fade at dusk instead of glowing at night.
 */
export function setStage1EnvironmentLevel(level: number): void {
  if (Math.abs(level - environment.level) < 0.005) return;
  environment.level = level;
  for (const m of users) if (!scoped(m)) m.envMapIntensity = (m.userData[BASE] ?? 1) * level;
}

/**
 * Registers a material made elsewhere (the stage-1 container steel in nature.ts; the people's skin and clothes,
 * character.ts and outfits.ts). Its envMapIntensity is its share of the sky by day. A clone of a registered material
 * (Material.clone copies userData) must be registered itself.
 */
export function registerStage1Material<T extends THREE.MeshStandardMaterial>(m: T): T {
  if (m.userData[BASE] === undefined) m.userData[BASE] = m.envMapIntensity;
  m.envMapIntensity = m.userData[BASE] * environment.level;
  m.envMap = environment.texture;
  users.add(m);
  return m;
}

/**
 * A matte surface that takes a restrained fill from the sky photo. `envMapIntensity` is the share of that fill the
 * surface accepts: concrete and painted timber are rough, so they catch only a little of the sky. Coloured by vertex
 * (merged batches, street.ts); `instanced` for kit.ts boxes(), which colour each instance instead and have no vertex
 * colours: a material that asks for them there gets black (tests/materials.test.ts).
 */
export function stage1SurfaceMaterial(side: THREE.Side = THREE.FrontSide, roughness = 0.88, envMapIntensity = 0.32, instanced = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: !instanced,
    roughness,
    metalness: 0,
    envMapIntensity,
    side,
  });
  return registerStage1Material(m);
}
