// Materials and solid footprints for the downloaded models (29-nov-decor.glb and 27-28-static.glb).
// Their colours are right in the files themselves (tools/blender/atlas_bake.py), so nothing here brightens or tints them:
// an earlier version lifted every dark pixel on load, which hid a faulty bake and washed the real colours out.
import * as THREE from 'three';
import { registerStage1Material } from './stage1Materials.ts';

/** How shiny a model is; its colours come from its own picture. */
export interface DecorMaterialPreset {
  readonly roughness?: number;
  readonly metalness?: number;
  /** Share of the sky's fill light it takes (stage1Materials.ts). */
  readonly envMapIntensity?: number;
  readonly doubleSide?: boolean;
}

/** The model's own picture on a material that takes the sky's light. Nets and glass keep their see-through parts. */
export function decorMaterial(mesh: THREE.Mesh, preset: DecorMaterialPreset): THREE.MeshStandardMaterial {
  const raw = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial | undefined;
  const map = raw?.map ?? null;
  if (map) map.anisotropy = 4;
  const seeThrough = raw?.transparent === true || (raw?.alphaTest ?? 0) > 0;
  const mat = new THREE.MeshStandardMaterial({
    map,
    roughness: preset.roughness ?? 0.72,
    metalness: preset.metalness ?? 0.06,
    envMapIntensity: preset.envMapIntensity ?? 0.65,
    side: preset.doubleSide === false ? THREE.FrontSide : THREE.DoubleSide,
    transparent: seeThrough,
    alphaTest: seeThrough ? 0.04 : 0, // the holes themselves must not hide what stands behind them
  });
  return registerStage1Material(mat);
}

/** Compute a world-space 4-corner solid ring [x0,z0,...] for a box centred at (x,z) with half-extents (hx,hz) turned by rotY. */
export function rotatedFootprintRing(x: number, z: number, hx: number, hz: number, rotY: number): number[] {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const pt = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
  return [...pt(-hx, -hz), ...pt(hx, -hz), ...pt(hx, hz), ...pt(-hx, hz)];
}

/** A solid part of a model, in its own unscaled metres about its middle: [x0, z0, x1, z1]. */
export type SolidBox = readonly [number, number, number, number];

/** The ground outlines of a placed model's solid parts. */
export function solidRingsOf(p: { x: number; z: number; rotY: number; scale?: number; mirror?: boolean }, boxes: readonly SolidBox[]): number[][] {
  const k = p.scale ?? 1;
  const side = p.mirror ? -1 : 1;
  return boxes.map(([x0, z0, x1, z1]) => {
    const mid = localToWorld(p.x, p.z, ((x0 + x1) / 2) * k * side, ((z0 + z1) / 2) * k, p.rotY);
    return rotatedFootprintRing(mid.x, mid.z, ((x1 - x0) / 2) * k, ((z1 - z0) / 2) * k, p.rotY);
  });
}

/** A turn brought within -pi..pi, as a seat's yaw must be (kit.ts Seat). */
export const wrapTurn = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Rotate a local offset (lx, lz) around (x, z) by rotY. */
export function localToWorld(x: number, z: number, lx: number, lz: number, rotY: number): { x: number; z: number } {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return { x: x + lx * c + lz * s, z: z - lx * s + lz * c };
}
