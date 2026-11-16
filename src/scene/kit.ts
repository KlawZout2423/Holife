// Small helpers for building the scene out of cheap, instanced shapes.
import * as THREE from 'three';

/** One axis-aligned box. x/z = centre on the ground, w = size along x, d = along z, h = height, y = bottom. */
export interface BoxSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  y?: number;
  color?: number;
}

/** A flat patch lying on the ground (roads, drains, lawns). */
export interface FlatSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  color?: number;
}

/** A placed copy of any geometry. */
export interface Placement {
  x: number;
  z: number;
  y?: number;
  rotY?: number;
  scale?: number | [number, number, number];
  color?: number;
}

export interface Options {
  /** The player collides with it (only for things that reach the ground). */
  solid?: boolean;
  material?: THREE.Material;
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); // pivot at the base
const UNIT_FLAT = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

const m4 = new THREE.Matrix4();
const pos = new THREE.Vector3();
const quat = new THREE.Quaternion();
const scl = new THREE.Vector3();
const col = new THREE.Color();
const eul = new THREE.Euler();

export const lambert = (params: THREE.MeshLambertMaterialParameters = {}): THREE.MeshLambertMaterial =>
  new THREE.MeshLambertMaterial({ color: 0xffffff, ...params });

function finish<T extends THREE.Object3D>(obj: T, name: string, opts: Options): T {
  obj.name = name;
  obj.userData.solid = opts.solid === true;
  return obj;
}

/** Many boxes in one draw call, each with its own colour. */
export function boxes(name: string, specs: readonly BoxSpec[], color: number, opts: Options = {}): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(UNIT_BOX, opts.material ?? lambert(), specs.length);
  specs.forEach((b, i) => {
    m4.compose(pos.set(b.x, b.y ?? 0, b.z), quat.identity(), scl.set(b.w, b.h, b.d));
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, col.setHex(b.color ?? color));
  });
  return finish(mesh, name, opts);
}

/** Flat patches on the ground at height y. Keep layers about a centimetre apart so they don't flicker. */
export function flats(name: string, specs: readonly FlatSpec[], color: number, y: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(UNIT_FLAT, lambert(), specs.length);
  specs.forEach((f, i) => {
    m4.compose(pos.set(f.x, y, f.z), quat.identity(), scl.set(f.w, 1, f.d));
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, col.setHex(f.color ?? color));
  });
  return finish(mesh, name, {});
}

/** Copies of one geometry, each placed, turned and scaled. */
export function placed(name: string, geometry: THREE.BufferGeometry, specs: readonly Placement[], color: number, opts: Options = {}): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, opts.material ?? lambert(), specs.length);
  specs.forEach((p, i) => {
    const s = p.scale ?? 1;
    const [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s;
    m4.compose(pos.set(p.x, p.y ?? 0, p.z), quat.setFromEuler(eul.set(0, p.rotY ?? 0, 0)), scl.set(sx, sy, sz));
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, col.setHex(p.color ?? color));
  });
  return finish(mesh, name, opts);
}

/** One ordinary mesh. */
export function single(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, opts: Options = {}): THREE.Mesh {
  return finish(new THREE.Mesh(geometry, material), name, opts);
}

/** Draws on a 2D canvas and turns it into a texture. Returns null outside a browser (the Node tests). */
export function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Writes bold text centred at (cx, cy), shrinking the font until it fits maxWidth. Uses the system's own fonts. */
export function fitText(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxWidth: number, maxSize: number, color: string, spacing = 0): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.letterSpacing = `${spacing}px`;
  let size = maxSize;
  do {
    ctx.font = `bold ${size}px "Segoe UI", Arial, sans-serif`;
    size -= 2;
  } while (ctx.measureText(text).width > maxWidth && size > 8);
  ctx.fillText(text, cx, cy);
}

/** A w × h rectangle facing +z whose texture comes from one slot (u0..u1, v0..v1) of a shared atlas. */
export function atlasPlane(w: number, h: number, u0: number, v0: number, u1: number, v1: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}

/** Repeatable pseudo-random numbers, so the scene is identical on every run (fair benchmarks). */
export function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
