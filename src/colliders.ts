import * as THREE from 'three';
import type { Rect } from './collision.ts';

const box = new THREE.Box3();
const m = new THREE.Matrix4();

const footprint = (b: THREE.Box3): Rect => ({ minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z, top: b.max.y });

/**
 * Ground footprints (in world space) of every mesh under `root` marked `userData.solid = true`.
 * Instanced meshes give one rectangle per drawn instance. Meant for box-like shapes that are
 * not rotated (or rotated in steps of 90°); anything else gets a looser box around it.
 * Overhead parts (beams, roofs, awnings) are simply never marked solid.
 */
export function collidersFromScene(root: THREE.Object3D): Rect[] {
  root.updateMatrixWorld(true);
  const out: Rect[] = [];
  root.traverse((obj) => {
    if (obj.userData.solid !== true || !(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const local = mesh.geometry.boundingBox!;

    if ((obj as THREE.InstancedMesh).isInstancedMesh) {
      const inst = obj as THREE.InstancedMesh;
      for (let i = 0; i < inst.count; i++) {
        inst.getMatrixAt(i, m);
        m.premultiply(inst.matrixWorld);
        out.push(footprint(box.copy(local).applyMatrix4(m)));
      }
    } else {
      out.push(footprint(box.copy(local).applyMatrix4(mesh.matrixWorld)));
    }
  });
  return out;
}

/**
 * Outlines at any angle that block the player: every `userData.solidRings` (a list of rings, in world
 * coordinates, on a mesh that is not moved) under `root`. walls.ts turns them into wall segments.
 */
export function ringsFromScene(root: THREE.Object3D): number[][] {
  const out: number[][] = [];
  root.traverse((obj) => {
    const rings = obj.userData.solidRings as number[][] | undefined;
    if (rings) out.push(...rings);
  });
  return out;
}
