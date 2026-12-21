// The town's lights after dark: the street lamps on Poly Road's poles and down the campus boulevard, a strip light
// under every shop's awning, a bulb at every stall, and porch bulbs over the doors of the houses and campus blocks.
// They come on one by one as dusk falls (each at its own darkness, the street lamps first, on their photocells) and
// go off again at dawn; the shops' tubes flicker as they start.
//
// Hundreds of lamps can't each be a three.js light (every light costs every pixel of the town, every frame, on the
// HD 520). So each lamp is drawn as a glow (a point sprite) and the light it throws as a soft pool added onto the
// ground under it: two draw calls for the glows, one for the pools. Only the two lamps nearest the player are real
// lights as well, so the walls and the road round you are lit and shaded properly; they're there from the start
// (by day at nothing), so lighting up never makes every material recompile.
import * as THREE from 'three';

export type LampKind = 'street' | 'campus' | 'shop' | 'stall' | 'porch' | 'globe';

/** One lamp: where its light is, where its pool falls, and the darkness (dayclock.ts) it comes on at. */
export interface Lamp {
  kind: LampKind;
  x: number;
  y: number;
  z: number;
  /** The middle of its pool of light on the ground (under it, or thrown out in front of a shop or door). */
  px: number;
  pz: number;
  /** Comes on once the darkness reaches this, goes off below it (minus a little). */
  on: number;
  color: THREE.Color;
}

/**
 * How each kind of lamp lights [guess]: `reach` the radius of its pool (m), `pool` how bright that is, `glow` the
 * size of the glow round the lamp (m), `light` its strength as a real light (candela) when it's one of the nearest.
 */
export const LAMP_KINDS: Record<LampKind, { reach: number; pool: number; glow: number; light: number; colors: number[]; on: [number, number] }> = {
  // Sodium-warm street lamps, on photocells: the first on, while the low sun is still about
  street: { reach: 10, pool: 0.58, glow: 2.8, light: 26, colors: [0xffd9a0, 0xfff1dc], on: [0.24, 0.34] },
  campus: { reach: 10, pool: 0.58, glow: 2.8, light: 26, colors: [0xffd9a0, 0xffe7c2], on: [0.24, 0.34] },
  // fluorescent tubes under the awnings: blue-white
  shop: { reach: 4.5, pool: 0.4, glow: 1.1, light: 1.6, colors: [0xe8fff4, 0xf0f6ff], on: [0.36, 0.54] },
  // bare bulbs at the stalls: warm
  stall: { reach: 3.6, pool: 0.5, glow: 0.9, light: 1.5, colors: [0xffd49a, 0xffc680, 0xfff0d8], on: [0.42, 0.62] },
  // a bulb over the door: warm or a cool LED
  porch: { reach: 3.4, pool: 0.42, glow: 0.8, light: 1.2, colors: [0xffd8a8, 0xffe2b8, 0xeef2ff], on: [0.52, 0.82] },
  // a bulb in a white globe on a short post by the campus walks (paving.ts): low, soft, on a timer with the others
  globe: { reach: 3.2, pool: 0.4, glow: 0.9, light: 1.0, colors: [0xfff0d8, 0xf6f4ee], on: [0.46, 0.64] },
};

/** What the town has that lights up. */
export interface LampSources {
  /** Poly Road's electricity poles (street.ts): every other one has a lamp on an arm out over the road (towards -x). */
  poles: readonly { x: number; z: number }[];
  /** The campus boulevard's light poles (campus.ts addStreetLights): a lamp on an arm 2 m towards +x. */
  campusPoles: readonly { x: number; z: number }[];
  /** Shopfronts (shops.ts): the front wall's x (the shop is behind it, towards -x), the middle z, and the width. */
  shops: readonly { front: number; z: number; w: number }[];
  /** Stalls (market.ts): their outline and which side of their road they're on (-1: facing +x). */
  stalls: readonly { minX: number; maxX: number; minZ: number; maxZ: number; side: -1 | 1 }[];
  /** Doors (interiors.ts): their two ends and outward normal, and whether it's a campus block. */
  doors: readonly { ax: number; az: number; bx: number; bz: number; nx: number; nz: number; campus: boolean; y?: number }[];
  /** Globe lamps on short posts along the campus walks (paving.ts): the middle of each globe. */
  globes?: readonly { x: number; y: number; z: number }[];
  /** Lamps fixed where a building puts them (afeti.ts: the auditorium's floodlight): the lamp and its pool. */
  fixtures?: readonly { kind: LampKind; x: number; y: number; z: number; px: number; pz: number }[];
}

/**
 * A material that lights up after dark (afeti.ts: lit windows, the glass block round a lit stair): its emissive
 * goes up to `strength` once the darkness passes `on`. Only a number changes, so no shader is rebuilt at dusk.
 */
export interface NightGlow {
  material: THREE.MeshLambertMaterial;
  on: number;
  strength: number;
}

/** Every lamp in town, from what's been built. `rand` decides which porches have a bulb, and its colour. */
export function planLamps(src: LampSources, rand: () => number): Lamp[] {
  const out: Lamp[] = [];
  const add = (kind: LampKind, x: number, y: number, z: number, px: number, pz: number) => {
    const k = LAMP_KINDS[kind];
    const on = k.on[0] + (k.on[1] - k.on[0]) * rand();
    out.push({ kind, x, y, z, px, pz, on, color: new THREE.Color(k.colors[Math.floor(rand() * k.colors.length)]) });
  };
  src.poles.forEach((p, i) => {
    if (i % 2 === 0) add('street', p.x - 2.2, 7.05, p.z, p.x - 2.6, p.z); // street.ts buildPoles: the lamp 2.2 m out
  });
  for (const p of src.campusPoles) add('campus', p.x + 2.0, 8.62, p.z, p.x + 2.4, p.z);
  for (const s of src.shops) add('shop', s.front + 0.35, 2.55, s.z, s.front + 1.6, s.z);
  for (const s of src.stalls) {
    const front = s.side < 0 ? s.maxX : s.minX;
    const out1 = -s.side; // the way it faces
    add('stall', front - out1 * 0.3, 2.1, (s.minZ + s.maxZ) / 2, front + out1 * 0.9, (s.minZ + s.maxZ) / 2);
  }
  for (const d of src.doors) {
    if (rand() > (d.campus ? 0.85 : 0.65)) continue; // not every house has its porch light on
    const mx = (d.ax + d.bx) / 2;
    const mz = (d.az + d.bz) / 2;
    add('porch', mx + d.nx * 0.18, (d.y ?? 0) + 2.45, mz + d.nz * 0.18, mx + d.nx * 1.6, mz + d.nz * 1.6);
  }
  // A bulb in each globe: small and warm, its pool round the post. Last, so the lamps above keep their own draws.
  for (const g of src.globes ?? []) add('globe', g.x, g.y, g.z, g.x, g.z);
  // Fixed lamps last of all, for the same reason.
  for (const f of src.fixtures ?? []) add(f.kind, f.x, f.y, f.z, f.px, f.pz);
  return out;
}

/** The lamps, lit: their glows, their pools on the ground, and the two nearest as real lights. */
export class NightLights {
  readonly lamps: readonly Lamp[];
  readonly group = new THREE.Group();
  /**
   * The glows and pools, drawn only once a lamp is lit. The real lights stay outside it, in `group`, which is always
   * shown: three.js builds every lit material's shader for the lights it finds in the visible scene, so lights that
   * appeared at dusk made the whole town recompile at once (a 12-16 s freeze on the HD 520).
   */
  private readonly drawn = new THREE.Group();
  /** Each lamp's brightness now, 0..1. */
  readonly level: Float32Array;
  private readonly pools: THREE.InstancedMesh;
  /** The big street lamps' glows and the small ones' (point sprites are all one size). */
  private readonly glows: { points: THREE.Points; index: number[] }[];
  private readonly real: THREE.PointLight[];
  private readonly c = new THREE.Color();
  private readonly flicker: Float32Array;
  private pick = 0;
  private lit = false;
  /** Materials that glow after dark, and how far up each one is now (0..1). */
  private readonly glowing: (NightGlow & { level: number })[] = [];

  constructor(lamps: readonly Lamp[], ground: (x: number, z: number) => number, realLights = 2) {
    this.lamps = lamps;
    this.level = new Float32Array(lamps.length);
    this.flicker = new Float32Array(lamps.length);
    this.group.name = 'night lights';
    this.drawn.name = 'lamp glows and pools';
    this.group.add(this.drawn);
    const additive = (map: THREE.Texture | null, extra: THREE.MeshBasicMaterialParameters = {}) => ({
      map,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      ...extra,
    });
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.pools = new THREE.InstancedMesh(
      flat,
      new THREE.MeshBasicMaterial(additive(texture('pool'), { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })),
      Math.max(1, lamps.length),
    );
    this.pools.name = 'lamp pools';
    const m = new THREE.Matrix4();
    lamps.forEach((l, i) => {
      const r = LAMP_KINDS[l.kind].reach;
      m.makeScale(r * 2, 1, r * 2).setPosition(l.px, ground(l.px, l.pz) + 0.025, l.pz);
      this.pools.setMatrixAt(i, m);
      this.pools.setColorAt(i, this.c.setRGB(0, 0, 0));
    });
    if (!lamps.length) this.pools.count = 0;
    this.pools.frustumCulled = false; // spread over the whole town; the GPU drops what's off screen
    this.pools.renderOrder = 2;
    this.drawn.add(this.pools);

    const big = (k: LampKind) => k === 'street' || k === 'campus';
    this.glows = [true, false].map((large) => {
      const index = lamps.flatMap((l, i) => (big(l.kind) === large ? [i] : []));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(index.flatMap((i) => [lamps[i].x, lamps[i].y, lamps[i].z]), 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(index.length * 3), 3));
      const points = new THREE.Points(
        g,
        new THREE.PointsMaterial({ ...additive(texture('glow')), size: large ? LAMP_KINDS.street.glow : LAMP_KINDS.porch.glow, sizeAttenuation: true, vertexColors: true }),
      );
      points.name = large ? 'street lamp glows' : 'lamp glows';
      points.frustumCulled = false;
      points.renderOrder = 3;
      this.drawn.add(points);
      return { points, index };
    });
    this.real = Array.from({ length: realLights }, () => {
      const p = new THREE.PointLight(0xffffff, 0, 16, 2);
      this.group.add(p);
      return p;
    });
    this.drawn.visible = false;
  }

  /** Materials to light up after dark along with the lamps (dark by day). */
  glow(list: readonly NightGlow[]): void {
    for (const g of list) {
      g.material.emissiveIntensity = 0;
      this.glowing.push({ ...g, level: 0 });
    }
  }

  /**
   * One frame: each lamp towards on or off for this darkness (0 day .. 1 night), and the real lights onto the lit
   * lamps nearest `focus` (the player). Optional `powerAt(x, z, kind)` scales lamp output (0..1) for ECG dumsor.
   */
  update(
    dt: number,
    darkness: number,
    focus: { x: number; z: number },
    powerAt?: (x: number, z: number, kind: LampKind) => number,
  ): void {
    let changed = false;
    let any = false;
    for (let i = 0; i < this.lamps.length; i++) {
      const l = this.lamps[i];
      const was = this.level[i];
      const base = darkness >= (was > 0 ? l.on - 0.08 : l.on) ? 1 : 0;
      const want = base * (powerAt ? powerAt(l.x, l.z, l.kind) : 1);
      if (Math.abs(want - was) > 1e-3 || this.flicker[i] > 0) {
        let v = Math.abs(want - was) <= dt * 3 ? want : was + Math.sign(want - was) * dt * 3;
        // a fluorescent tube blinks a couple of times before it stays on
        if (l.kind === 'shop' && want > 0.5 && was === 0) this.flicker[i] = 0.7;
        if (this.flicker[i] > 0) {
          this.flicker[i] = Math.max(0, this.flicker[i] - dt);
          v = this.flicker[i] > 0 ? (Math.sin(this.flicker[i] * 40 + i) > 0.2 ? want : 0.05 * want) : want;
        }
        this.level[i] = Math.max(0, Math.min(1, v));
        changed = true;
      }
      if (this.level[i] > 0) any = true;
    }
    this.drawn.visible = any;
    if (changed) this.recolor();
    const campusGlow = powerAt ? powerAt(0, -40, 'porch') : 1;
    for (const g of this.glowing) {
      const want = (darkness >= (g.level > 0 ? g.on - 0.08 : g.on) ? 1 : 0) * (0.2 + 0.8 * campusGlow);
      if (Math.abs(want - g.level) <= 1e-3) continue;
      g.level = Math.abs(want - g.level) <= dt * 0.8 ? want : Math.max(0, Math.min(1, g.level + Math.sign(want - g.level) * dt * 0.8));
      g.material.emissiveIntensity = g.level * g.strength;
    }
    this.pick -= dt;
    if (any && this.pick <= 0) {
      this.pick = 0.25;
      this.placeReal(focus);
    }
    if (!any) for (const p of this.real) p.intensity = 0;
  }

  /** The glows' and pools' colours for the lamps' levels now. */
  private recolor(): void {
    this.lamps.forEach((l, i) => {
      this.pools.setColorAt(i, this.c.copy(l.color).multiplyScalar(LAMP_KINDS[l.kind].pool * this.level[i]));
    });
    if (this.pools.instanceColor) this.pools.instanceColor.needsUpdate = true;
    for (const { points, index } of this.glows) {
      const col = points.geometry.getAttribute('color') as THREE.BufferAttribute;
      index.forEach((i, j) => {
        this.c.copy(this.lamps[i].color).multiplyScalar(this.level[i]);
        col.setXYZ(j, this.c.r, this.c.g, this.c.b);
      });
      col.needsUpdate = true;
    }
  }

  /** Puts the real lights on the lit lamps nearest `focus` (within 30 m), the strongest-looking first. */
  private placeReal(focus: { x: number; z: number }): void {
    const near: { i: number; d: number }[] = [];
    this.lamps.forEach((l, i) => {
      if (this.level[i] <= 0) return;
      const d = Math.hypot(l.x - focus.x, l.z - focus.z);
      if (d < 30) near.push({ i, d: d / Math.sqrt(LAMP_KINDS[l.kind].light) }); // a street lamp further off can matter more
    });
    near.sort((a, b) => a.d - b.d);
    this.real.forEach((p, k) => {
      const n = near[k];
      if (!n) {
        p.intensity = 0;
        return;
      }
      const l = this.lamps[n.i];
      // a little out from the wall a shop's tube or a porch bulb is fixed to, so the wall isn't burnt white
      p.position.set((l.x * 2 + l.px) / 3, l.y - 0.15, (l.z * 2 + l.pz) / 3);
      p.color.copy(l.color);
      p.intensity = LAMP_KINDS[l.kind].light * this.level[n.i];
      p.distance = LAMP_KINDS[l.kind].reach * 2;
    });
  }
}

/** A soft round glow (for the lamps), or a soft round pool of light (brightest under the lamp, fading out). */
function texture(kind: 'glow' | 'pool'): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  const stops: [number, number][] =
    kind === 'glow'
      ? [[0, 1], [0.12, 0.9], [0.3, 0.35], [0.6, 0.08], [1, 0]]
      : [[0, 1], [0.25, 0.7], [0.55, 0.28], [0.8, 0.08], [1, 0]];
  for (const [at, a] of stops) g.addColorStop(at, `rgba(255,255,255,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
