// The goats, hens and dogs of Ho: a few goats cropping the verge, hens scratching about the compounds, a dog or two
// going from gate to gate. Pure simulation with no three.js, like crowd.ts; animalsView.ts draws them.
//
// Where they live: the town is cut into squares, and each square always has the same herd (or none) with the same home,
// near a building but off the campus. Only the herds round the player are awake. Everything an animal does is a straight
// walk that has been looked along first, so it never ends up in a wall; a keke or a person too close sends it running.
import { overlapsAny, type Rect } from './collision.ts';
import { rng, type Mover } from './crowd.ts';
import { pointInRing } from './walls.ts';
import { OSM_CAMPUS } from './scene/osmData.ts';
import type { WorldInfo } from './world.ts';

export type AnimalKind = 'goat' | 'hen' | 'dog';
export type AnimalState = 'stand' | 'feed' | 'walk' | 'flee';

/** [guess] everything but the models' own numbers (url, stride). */
export interface AnimalSpec {
  /** Its model, under public/ (tools/build_animals.mjs). */
  readonly url: string;
  /** Metres it covers in one cycle of its Walk clip. */
  readonly stride: number;
  /** m: kept this clear of walls. */
  readonly radius: number;
  /** m/s. */
  readonly walk: number;
  readonly run: number;
  /** How many live together. */
  readonly herd: readonly [number, number];
  /** m: they keep this near their home, and go this far at a time. */
  readonly range: number;
  readonly legs: readonly [number, number];
  /** s spent feeding or standing between walks, and how often it's feeding. */
  readonly stay: readonly [number, number];
  readonly feeds: number;
  /** m: a person nearer than this sends it off. */
  readonly shy: number;
  /** The hours it is out; null all day and night. */
  readonly out: readonly [number, number] | null;
  /** Of the town's squares, the share with a herd of them. */
  readonly share: number;
}

export const ANIMALS: Record<AnimalKind, AnimalSpec> = {
  goat: { url: 'models/animals/goat.glb', stride: 0.31, radius: 0.35, walk: 0.5, run: 2.8, herd: [2, 4], range: 9, legs: [0.8, 4], stay: [5, 14], feeds: 0.8, shy: 1.3, out: [5.75, 19], share: 0.26 },
  hen: { url: 'models/animals/hen.glb', stride: 0.15, radius: 0.15, walk: 0.35, run: 2.2, herd: [3, 6], range: 6, legs: [0.3, 1.8], stay: [3, 9], feeds: 0.75, shy: 1.6, out: [5.5, 18.5], share: 0.34 },
  dog: { url: 'models/animals/dog.glb', stride: 0.52, radius: 0.3, walk: 0.85, run: 3.4, herd: [1, 2], range: 24, legs: [4, 16], stay: [3, 10], feeds: 0, shy: 0.9, out: null, share: 0.2 },
};

export const HERDS = {
  square: 36, // m: the side of one of the town's squares
  near: 50, // m: a herd wakes with its home between this far off ...
  far: 66, // ... and this far (nearer too at the start, or after a jump across town)
  gone: 80, // m: and sleeps again past this
  most: 26, // animals awake at once
  apart: 0.25, // m of room they leave between them
  traffic: 0.8, // m/s: a vehicle slower than this doesn't frighten them
  ahead: 1.6, // s: they run from where it will be this soon ...
  clear: 1.5, // ... when that is this close (m), and half its width
  turn: 5, // rad/s
  bolt: 14, // rad/s, running away
} as const;

export interface Animal {
  readonly id: number;
  readonly kind: AnimalKind;
  x: number;
  z: number;
  yaw: number;
  /** m/s over the ground, for the legs. */
  speed: number;
  state: AnimalState;
  readonly home: { readonly x: number; readonly z: number };
  /** 0..1: which coat it has, and how big it is. */
  readonly look: number;
  /** Where it is going, and s until it thinks again. */
  tx: number;
  tz: number;
  wait: number;
}

export interface AnimalWorld {
  /** Ground an animal of this kind and size may stand on. */
  open(x: number, z: number, radius: number, kind: AnimalKind): boolean;
  /** Somewhere a herd may have its home. */
  home(x: number, z: number): boolean;
}

/** The real town: open ground outdoors, the tarmac and paving left to the dogs; homes by a building, off the campus. */
export function animalWorld(world: WorldInfo): AnimalWorld {
  const b = world.bounds;
  return {
    open(x, z, r, kind) {
      if (x < b.minX + 2 || x > b.maxX - 2 || z < b.minZ + 2 || z > b.maxZ - 2) return false;
      if (kind !== 'dog') {
        const under = world.surface(x, z);
        if (under !== 'earth' && under !== 'grass') return false;
      }
      return !world.walls.overlaps(x, z, r) && !overlapsAny(x, z, r, world.colliders) && world.indoors(x, z) === null;
    },
    home: (x, z) => !pointInRing(x, z, OSM_CAMPUS) && world.walls.overlaps(x, z, 9),
  };
}

interface Herd {
  readonly key: string;
  readonly kind: AnimalKind;
  readonly x: number;
  readonly z: number;
  readonly seed: number;
}

const between = ([lo, hi]: readonly [number, number], t: number) => lo + (hi - lo) * t;
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class Animals {
  /** Those awake round the player. */
  readonly list: Animal[] = [];
  private readonly world: AnimalWorld;
  private readonly seed: number;
  private readonly rand: () => number;
  /** Every square looked at so far: its herd, or null for none. */
  private readonly squares = new Map<string, Herd | null>();
  private readonly awake = new Map<string, Animal[]>();
  private nextId = 0;
  private last: { x: number; z: number } | null = null;

  constructor(world: AnimalWorld, seed = 1) {
    this.world = world;
    this.seed = seed;
    this.rand = rng(seed);
  }

  /** `focus` the player, `traffic` whatever may be on the move, `hours` the time of day. */
  update(dt: number, focus: { x: number; z: number }, traffic: readonly Mover[] = [], hours = 12): void {
    const jumped = !this.last || Math.hypot(focus.x - this.last.x, focus.z - this.last.z) > 15;
    this.last = { x: focus.x, z: focus.z };
    this.wake(focus, hours, jumped ? 0 : HERDS.near);
    const moving = traffic.filter((m) => Math.abs(m.speed) > HERDS.traffic);
    for (const a of this.list) this.live(a, dt, focus, moving);
  }

  /** Herds coming into range join; those left behind, and shut in for the night out of sight, go. */
  private wake(focus: { x: number; z: number }, hours: number, near: number): void {
    const isOut = (kind: AnimalKind) => {
      const out = ANIMALS[kind].out;
      return !out || (hours >= out[0] && hours < out[1]);
    };
    for (const [key, herd] of this.awake) {
      const h = this.squares.get(key)!;
      const d = Math.hypot(h.x - focus.x, h.z - focus.z);
      if (d <= HERDS.gone && (isOut(h.kind) || d < HERDS.near)) continue;
      this.awake.delete(key);
      for (const a of herd) this.list.splice(this.list.indexOf(a), 1);
    }
    const S = HERDS.square;
    const reach = Math.ceil(HERDS.far / S);
    const [ci, cj] = [Math.floor(focus.x / S), Math.floor(focus.z / S)];
    const ready: { h: Herd; d: number }[] = [];
    for (let i = ci - reach; i <= ci + reach; i++) {
      for (let j = cj - reach; j <= cj + reach; j++) {
        const h = this.herdIn(i, j);
        if (!h || this.awake.has(h.key) || !isOut(h.kind)) continue;
        const d = Math.hypot(h.x - focus.x, h.z - focus.z);
        if (d >= near && d <= HERDS.far) ready.push({ h, d });
      }
    }
    for (const { h } of ready.sort((a, b) => a.d - b.d)) this.join(h);
  }

  /** The herd of square (i, j), always the same: what it is, and a home with room for it. */
  private herdIn(i: number, j: number): Herd | null {
    const key = `${i},${j}`;
    const known = this.squares.get(key);
    if (known !== undefined) return known;
    // Added, not xored: with xor (i, j) and (-i, -j) come out the same, and the town would repeat itself in a mirror.
    const seed = (Math.imul(i, 73856093) + Math.imul(j, 19349663) + Math.imul(this.seed, 83492791)) | 0;
    const rand = rng(seed);
    let herd: Herd | null = null;
    let pick = rand();
    const kind = (Object.keys(ANIMALS) as AnimalKind[]).find((k) => (pick -= ANIMALS[k].share) < 0);
    for (let t = 0; kind && !herd && t < 12; t++) {
      const [x, z] = [(i + rand()) * HERDS.square, (j + rand()) * HERDS.square];
      if (this.world.home(x, z) && this.world.open(x, z, 0.8, kind)) herd = { key, kind, x, z, seed };
    }
    this.squares.set(key, herd);
    return herd;
  }

  private join(h: Herd): void {
    const s = ANIMALS[h.kind];
    const rand = rng(h.seed + 1);
    const size = Math.round(between(s.herd, rand()));
    if (this.list.length + size > HERDS.most) return;
    const herd: Animal[] = [];
    for (let n = 0; n < size; n++) {
      for (let t = 0; t < 10; t++) {
        const [way, off] = [rand() * Math.PI * 2, (n + t * 0.3) * (s.radius * 2 + 0.4)];
        const [x, z] = [h.x + Math.sin(way) * off, h.z + Math.cos(way) * off];
        if (Math.hypot(x - h.x, z - h.z) > s.range || !this.clearWay(h.x, h.z, x, z, h.kind) || this.crowded(null, x, z, h.kind)) continue;
        const a: Animal = { id: this.nextId++, kind: h.kind, x, z, yaw: rand() * Math.PI * 2, speed: 0, state: 'stand', home: { x: h.x, z: h.z }, look: rand(), tx: x, tz: z, wait: rand() * s.stay[0] };
        herd.push(a);
        this.list.push(a);
        break;
      }
    }
    this.awake.set(h.key, herd);
  }

  private live(a: Animal, dt: number, focus: { x: number; z: number }, moving: readonly Mover[]): void {
    const s = ANIMALS[a.kind];
    this.startle(a, focus, moving);
    if (a.state === 'walk' || a.state === 'flee') {
      const left = Math.hypot(a.tx - a.x, a.tz - a.z);
      const flee = a.state === 'flee';
      const off = turnTo(a.yaw, Math.atan2(a.tx - a.x, a.tz - a.z));
      const most = (flee ? HERDS.bolt : HERDS.turn) * dt;
      a.yaw += Math.max(-most, Math.min(most, off));
      // It turns to face the way it's going before it sets off, so it never slides sideways.
      const go = Math.abs(off) > 0.6 ? 0 : Math.min(left, (flee ? s.run : s.walk) * dt);
      const [x, z] = left > 1e-6 ? [a.x + ((a.tx - a.x) / left) * go, a.z + ((a.tz - a.z) / left) * go] : [a.x, a.z];
      // Something that wasn't there when it looked: a keke pulled up, another animal in the way.
      const blocked = go > 0 && (!this.world.open(x, z, s.radius, a.kind) || (!flee && this.crowded(a, x, z, a.kind)));
      a.speed = blocked ? 0 : go / dt;
      if (!blocked) [a.x, a.z] = [x, z];
      if (blocked || left - go < 0.02) this.settle(a);
      return;
    }
    a.speed = 0;
    a.wait -= dt;
    if (a.wait > 0) return;
    const r = this.rand;
    for (let t = 0; t < 6; t++) {
      const [way, far] = [r() * Math.PI * 2, between(s.legs, r())];
      const [x, z] = [a.x + Math.sin(way) * far, a.z + Math.cos(way) * far];
      if (Math.hypot(x - a.home.x, z - a.home.z) > s.range || this.crowded(a, x, z, a.kind) || !this.clearWay(a.x, a.z, x, z, a.kind)) continue;
      [a.tx, a.tz, a.state] = [x, z, 'walk'];
      return;
    }
    this.settle(a);
  }

  private settle(a: Animal): void {
    const s = ANIMALS[a.kind];
    a.state = this.rand() < s.feeds ? 'feed' : 'stand';
    a.wait = between(s.stay, this.rand());
  }

  /** Too near a person, or in the way of something coming: off the other way, or as near to it as is open. */
  private startle(a: Animal, focus: { x: number; z: number }, moving: readonly Mover[]): void {
    const s = ANIMALS[a.kind];
    let from: { x: number; z: number } | null = Math.hypot(a.x - focus.x, a.z - focus.z) < s.shy ? focus : null;
    for (const m of moving) {
      const [dx, dz] = [Math.sin(m.yaw) * Math.sign(m.speed), Math.cos(m.yaw) * Math.sign(m.speed)];
      const along = (a.x - m.x) * dx + (a.z - m.z) * dz;
      if (along < -1 || along > Math.abs(m.speed) * HERDS.ahead + 2) continue;
      const on = { x: m.x + dx * along, z: m.z + dz * along };
      if (Math.hypot(a.x - on.x, a.z - on.z) < HERDS.clear + s.radius) from = on; // aside, not on along the road in front of it
    }
    if (!from) return;
    const away = (x: number, z: number) => Math.hypot(x - from!.x, z - from!.z);
    if (a.state === 'flee' && away(a.tx, a.tz) > s.shy + 0.5 && away(a.tx, a.tz) > away(a.x, a.z)) return; // already on its way
    const here = away(a.x, a.z);
    const back = here > 0.05 ? Math.atan2(a.x - from.x, a.z - from.z) : a.yaw;
    const homeward = Math.sign(turnTo(back, Math.atan2(a.home.x - a.x, a.home.z - a.z))) || 1;
    for (const far of [3.2, 2]) {
      for (const bend of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
        const way = back + bend * homeward;
        const [x, z] = [a.x + Math.sin(way) * far, a.z + Math.cos(way) * far];
        if (away(x, z) <= here || Math.hypot(x - a.home.x, z - a.home.z) > s.range + 5 || !this.clearWay(a.x, a.z, x, z, a.kind)) continue;
        [a.tx, a.tz, a.state] = [x, z, 'flee'];
        return;
      }
    }
  }

  /** Whether another animal is standing at (x, z), or on its way there. */
  private crowded(me: Animal | null, x: number, z: number, kind: AnimalKind): boolean {
    for (const o of this.list) {
      if (o === me) continue;
      const room = ANIMALS[kind].radius + ANIMALS[o.kind].radius + HERDS.apart;
      const now = Math.hypot(o.x - x, o.z - z);
      if (now < room && (!me || now < Math.hypot(o.x - me.x, o.z - me.z))) return true; // walking apart is always allowed
    }
    return false;
  }

  private clearWay(ax: number, az: number, bx: number, bz: number, kind: AnimalKind): boolean {
    const r = ANIMALS[kind].radius;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / Math.max(0.2, r)));
    for (let k = 1; k <= n; k++) if (!this.world.open(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, r + 0.02, kind)) return false;
    return true;
  }
}
