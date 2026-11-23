// Windows and doors as they are in Ho: modelled at real size in Blender and rendered into one atlas
// (tools/blender/build_openings.py, public/textures/openings/atlas.jpg), then laid on the buildings' window and door
// quads (footprints.ts). Which building gets which follows how Ho builds:
//   older houses (rusted zinc roofs): naco louvres behind burglar-proof bars, or painted wooden shutters
//   newer houses (long-span roofs): bronze-tinted sliding windows, or louvres, behind bars
//   the HTU blocks: clear louvres behind white bars, aluminium double doors
//   house doors: painted steel security doors (most) or mahogany panel doors
// [guess] the shares of each, from how Ho's streets usually look.
import * as THREE from 'three';
import { lambert } from './kit.ts';

export type WindowKind = 'louvre' | 'sliding' | 'shutter' | 'campus';
export type DoorKind = 'steel' | 'wood' | 'double';

/** Pixel rectangles in the 2048 x 1024 atlas (x, y from the top-left, w, h): ATLAS_CELLS in build_openings.py. */
export const OPENING_CELLS: Record<WindowKind | DoorKind, [number, number, number, number]> = {
  louvre: [0, 0, 512, 512],
  sliding: [512, 0, 512, 512],
  shutter: [0, 512, 512, 512],
  campus: [512, 512, 512, 512],
  steel: [1024, 0, 256, 1024],
  wood: [1280, 0, 256, 1024],
  double: [1536, 0, 512, 1024],
};
const ATLAS = { url: 'textures/openings/atlas.jpg', w: 2048, h: 1024 };

/**
 * UVs for a quad given corner by corner as footprints.ts lays them: bottom at the viewer's right, bottom at their
 * left, top left, top right (someone outside facing the wall).
 */
export function openingUv(kind: WindowKind | DoorKind): number[] {
  const [x, y, w, h] = OPENING_CELLS[kind];
  const u0 = x / ATLAS.w;
  const u1 = (x + w) / ATLAS.w;
  const vTop = 1 - y / ATLAS.h;
  const vBottom = 1 - (y + h) / ATLAS.h;
  return [u1, vBottom, u0, vBottom, u0, vTop, u1, vTop];
}

/** Repeatable pick from a list by a building's id. */
const pick = <T>(list: readonly T[], id: number, salt: number): T => list[Math.abs(Math.imul(id ^ salt, 2654435761) >>> 9) % list.length];

/** The windows a building gets: by what it is and how old its roof says it is. */
export function windowFor(id: number, campus: boolean, newer: boolean): WindowKind {
  if (campus) return 'campus';
  return newer ? pick(['sliding', 'sliding', 'louvre'] as const, id, 11) : pick(['louvre', 'louvre', 'shutter'] as const, id, 11);
}

/** Paint on a steel security door: the atlas has it pale grey, and these multiply it. [guess] */
const STEEL_PAINT = [0x2f6b45, 0x2a4f86, 0x6e2424, 0x9a9a9a, 0x3a3a3a, 0xd8d4c8];

/** The door a building gets, and the colour to multiply its picture by (white keeps it as rendered). */
export function doorFor(id: number, campus: boolean): { kind: DoorKind; tint: number } {
  if (campus) return { kind: 'double', tint: 0xffffff };
  const kind = pick(['steel', 'steel', 'steel', 'wood'] as const, id, 13);
  return { kind, tint: kind === 'steel' ? pick(STEEL_PAINT, id, 17) : 0xffffff };
}

/** The atlas, tinted by vertex colour. Until it loads the openings are the old dark glass colour. */
export function openingsMaterial(): THREE.MeshLambertMaterial {
  if (typeof document === 'undefined') return lambert({ vertexColors: true, color: 0x3d4b5a });
  const dark = new THREE.DataTexture(new Uint8Array([61, 75, 90, 255]), 1, 1);
  dark.colorSpace = THREE.SRGBColorSpace;
  dark.needsUpdate = true;
  const m = lambert({ vertexColors: true, map: dark });
  new THREE.TextureLoader().load(
    ATLAS.url,
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      m.map = tex;
    },
    undefined,
    () => console.warn(`[openings] ${ATLAS.url} did not load; plain dark windows`),
  );
  return m;
}
