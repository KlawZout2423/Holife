// The two 27–28 November HDRIs, used by a few opt-in PBR materials only. The real Ho sky is still the background and
// `scene.environment` stays unset: in three.js that would light every Lambert surface in town, a known regression.
// These maps change reflections and restrained fill on the materials registered here, and dim with the day like the sky.
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { ENV_BASE_KEY, registerStage1Material } from './stage1Materials.ts';

export const SCOPED_ENVIRONMENTS = {
  gardens: 'textures/env/gardens-512.exr',
  workshop: 'textures/env/workshop-512.exr',
} as const;
export type ScopedEnvironment = keyof typeof SCOPED_ENVIRONMENTS;

export const SCOPED_ENVIRONMENT_KEY = 'scopedEnvironment';
const maps = new Map<ScopedEnvironment, THREE.Texture | null>();
const users = new Map<ScopedEnvironment, Set<THREE.MeshStandardMaterial>>();
let turn = 0;
let level = 1;
let started = false;

/** Stage-1's global loops leave these materials alone; this module drives their env maps instead. */
export function isScopedEnvironment(m: THREE.Material): boolean {
  return m.userData[SCOPED_ENVIRONMENT_KEY] !== undefined;
}

function apply(kind: ScopedEnvironment): void {
  const tex = maps.get(kind) ?? null;
  for (const m of users.get(kind) ?? []) {
    m.envMap = tex;
    m.envMapRotation.set(0, turn, 0);
    m.envMapIntensity = (m.userData[ENV_BASE_KEY] ?? 1) * level;
    m.needsUpdate = true; // the shader is rebuilt when an env map first appears
  }
}

/**
 * Makes a Standard material answer one local HDRI instead of the sky. `share` is its env-map intensity at full daylight;
 * dayclock multiplies it by the same daylight level as the sky reflections. Safe before the EXR has loaded.
 */
export function registerScopedEnvironment<T extends THREE.MeshStandardMaterial>(
  m: T, kind: ScopedEnvironment, share = m.envMapIntensity,
): T {
  m.userData[SCOPED_ENVIRONMENT_KEY] = kind;
  registerStage1Material(m); // captures the share in ENV_BASE_KEY; stage1's per-frame loops skip scoped materials
  m.userData[ENV_BASE_KEY] = share;
  let set = users.get(kind);
  if (!set) users.set(kind, set = new Set());
  set.add(m);
  apply(kind);
  return m;
}

/** Starts both small EXR loads once, from the browser only; a missing map leaves the material unlit by it. */
export function loadScopedEnvironments(): void {
  if (typeof window === 'undefined' || started) return;
  started = true;
  for (const [kind, url] of Object.entries(SCOPED_ENVIRONMENTS) as [ScopedEnvironment, string][]) {
    maps.set(kind, null);
    new EXRLoader().load(
      url,
      (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        maps.set(kind, tex);
        apply(kind);
      },
      undefined,
      () => console.warn(`[environments] ${url} did not load; keeping the sky reflection only`),
    );
  }
}

/** Turn local reflections with the photographed sky, as the day goes on. */
export function setScopedEnvironmentRotation(radians: number): void {
  if (turn === radians) return;
  turn = radians;
  for (const kind of users.keys()) apply(kind);
}

/** Fade local reflections with the daylight, exactly as the sky's stage-1 reflections do. */
export function setScopedEnvironmentLevel(daylight: number): void {
  if (Math.abs(level - daylight) < 0.005) return;
  level = daylight;
  for (const kind of users.keys()) apply(kind);
}
