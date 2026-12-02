// Dust and tyre smoke behind the wheels. Ho's side roads are untarred laterite, and in the dry season every keke and
// car going along one drags a red cloud behind it; on tarmac there's nothing until the tyres slide, and then they
// smoke. Pure (no three.js): this moves plain puffs about, and scene/dustView.ts draws them as soft sprites.
//
// A puff starts at a back wheel, left nearly where it was thrown up (the tread flings the dirt back about as fast as
// the car goes forward), with a little of the car's speed, an upward kick and a sideways spread; then it slows in the
// air, grows, rises, drifts with the breeze and fades out.
import type { Motion, VehicleSpec } from './driving.ts';
import type { GroundKind } from './ground.ts';
import type { Carrier } from './seating.ts';

/** A vehicle the wheels of which may raise dust: where it is, how it moves, its size. */
export interface DustSource {
  c: Carrier;
  m: Motion;
  spec: VehicleSpec;
}

export type PuffKind = 'dust' | 'smoke';

export interface Puff {
  kind: PuffKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Seconds since it was thrown up, and how long it lasts. */
  age: number;
  life: number;
  /** How wide it is now (m), and how fast it spreads (m/s). */
  size: number;
  grow: number;
  /** How thick it is now (0 clear .. 1), and the most it gets. */
  alpha: number;
  thick: number;
  /** 0..1: lighter or darker than the rest, so a cloud isn't one flat colour. And a turn, for the sprite. */
  shade: number;
  spin: number;
}

/** [guess] game feel, checked by eye against videos of cars on dirt roads. */
export const DUST = {
  /** The most puffs about at once, all vehicles together (the HD 520's fill rate). */
  max: 900,
  /** Seconds a puff lasts, at least and at most. */
  life: [1.6, 3.2] as [number, number],
  /** How thick a puff gets at most. */
  alpha: { dust: 0.38, smoke: 0.3 } as Record<PuffKind, number>,
  /** Puffs a second from each back wheel for every m/s over `from`, by the ground under it. */
  rate: { earth: 2.2, grass: 0.5, concrete: 0, asphalt: 0 } as Record<GroundKind, number>,
  /** m/s: slower than this the wheels hardly stir the dust. */
  from: 2,
  /** Pulling away flat out on loose ground the back wheels spin: puffs a second from each at a standstill, none by `under` m/s. */
  spin: { rate: 40, under: 5 },
  /** On a hard surface tyres smoke once they slide faster than `from` m/s sideways: puffs a second per m/s over that. */
  smoke: { from: 1.2, rate: 12 },
  /** How wide a new puff is (m) and how fast it spreads (m/s), at least and at most. */
  size: [0.5, 0.9] as [number, number],
  grow: [0.9, 1.6] as [number, number],
  /** How fast the air slows a puff (per second), how fast it rises (m/s), and the breeze it drifts with (m/s). */
  drag: 1.4,
  rise: 0.35,
  wind: { x: 0.25, z: 0.12 },
};

/** Every puff about, and where new ones come from. */
export class Dust {
  readonly puffs: Puff[] = [];
  private seed: number;

  constructor(seed = 1) {
    this.seed = seed;
  }

  /** A seeded random number 0..1 (mulberry32), so a run of a test is the same every time. */
  private rand(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** New puffs from the back wheels of every source this step, by the ground under each wheel. */
  emit(sources: readonly DustSource[], surface: (x: number, z: number) => GroundKind, dt: number): void {
    for (const s of sources) {
      const { c, m, spec } = s;
      const v = Math.abs(m.speed);
      const slide = Math.abs(m.slip);
      if (v < 0.3 && m.load < 0.5) continue;
      const sin = Math.sin(c.yaw);
      const cos = Math.cos(c.yaw);
      const sides = spec.track < 0.2 ? [0] : [1, -1];
      for (const side of sides) {
        // the back wheel's contact patch, just behind its middle
        const lx = (side * spec.track) / 2;
        const lz = spec.rearAxle - spec.tyre * 0.5;
        const x = c.x + lx * cos + lz * sin;
        const z = c.z - lx * sin + lz * cos;
        const kind = surface(x, z);
        const loose = DUST.rate[kind];
        let rate = loose * Math.max(0, v - DUST.from);
        if (loose > 0 && m.load > 0.5) rate += DUST.spin.rate * (loose / DUST.rate.earth) * m.load * Math.max(0, 1 - v / DUST.spin.under);
        if (loose > 0 && m.braking && v > 2) rate += loose * 2.5;
        const smoking = loose === 0 && slide > DUST.smoke.from;
        if (smoking) rate = DUST.smoke.rate * (slide - DUST.smoke.from);
        const want = rate * dt;
        const n = Math.floor(want) + (this.rand() < want - Math.floor(want) ? 1 : 0);
        for (let i = 0; i < n && this.puffs.length < DUST.max; i++) this.puff(smoking ? 'smoke' : 'dust', x, (c.y ?? 0) + spec.tyre * 0.4, z, s, sin, cos);
      }
    }
  }

  private puff(kind: PuffKind, x: number, y: number, z: number, s: DustSource, sin: number, cos: number): void {
    const r = () => this.rand();
    const { m } = s;
    // a little of the car's own motion (forward, and the slide sideways), flung outwards and up
    const fwd = m.speed * 0.15;
    const out = (r() - 0.5) * 1.6;
    const lat = m.slip * 0.3 + out;
    const [lo, hi] = DUST.life;
    this.puffs.push({
      kind,
      x: x + (r() - 0.5) * 0.3,
      y,
      z: z + (r() - 0.5) * 0.3,
      vx: sin * fwd + cos * lat,
      vy: 0.4 + r() * 0.8,
      vz: cos * fwd - sin * lat,
      age: 0,
      life: lo + r() * (hi - lo),
      size: DUST.size[0] + r() * (DUST.size[1] - DUST.size[0]),
      grow: DUST.grow[0] + r() * (DUST.grow[1] - DUST.grow[0]),
      alpha: 0,
      thick: DUST.alpha[kind] * (0.7 + 0.3 * r()),
      shade: r(),
      spin: r() * Math.PI * 2,
    });
  }

  /** Moves every puff on by dt: slowing in the air, rising, drifting, growing, fading; the spent ones go. */
  step(dt: number): void {
    const drag = Math.exp(-DUST.drag * dt);
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.puffs[i] = this.puffs[this.puffs.length - 1];
        this.puffs.pop();
        continue;
      }
      p.vx *= drag;
      p.vy *= drag;
      p.vz *= drag;
      p.x += (p.vx + DUST.wind.x) * dt;
      p.y += (p.vy + DUST.rise) * dt;
      p.z += (p.vz + DUST.wind.z) * dt;
      p.size += p.grow * dt * (1 - 0.6 * (p.age / p.life)); // spreading fast at first, then slower
      // in quickly, then thinning out as it spreads
      const t = p.age / p.life;
      p.alpha = p.thick * Math.min(1, t / 0.12) * (1 - t) ** 1.5;
    }
  }
}
