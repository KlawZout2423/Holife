// Keke fares: the job that gives driving a keke its point. While you drive, people wave you down at named places
// round the campus and the town (the minimap's places); stop beside them and they climb onto the bench and say where
// they're going; stop there and they get out and pay, with a tip if you were quick and didn't bump anything. Three can
// ride at once, each going somewhere different, as in a real shared keke.
//
// Pure: no three.js, no DOM. The passengers' bodies are somebody else's (Riders: the townspeople, crowdRiders.ts), the
// money is the wallet's (wallet.ts), and fares.ts only decides who waits where, who gets in, and who pays what.
import { rng } from './crowd.ts';
import type { Seat } from './seating.ts';
import { taken } from './seating.ts';
import type { FareTaken, Wallet } from './wallet.ts';

/** [guess] unless marked. Money in pesewas. */
export const FARES = {
  /** [guess] What a short drop costs: GH₵ 3, about what a shared keke ride round Ho costs. */
  base: 300,
  /** And for each km of road on top. */
  perKm: 400,
  /** Roads wander: the way by road is about this much longer than the straight line. */
  roadFactor: 1.3,
  /** Roads this wide (m) or wider take a keke (grounds.ts: service roads are 4.5, footways 2). */
  drivable: 4.5,
  /** A place further than this (m) from such a road gets no stop. */
  snap: 80,
  /** The keke stops this far (m) in from the road's edge; passengers wait this far beyond it. */
  edgeIn: 1.0,
  waitOut: 0.7,
  /** Somebody waves you down at a stop between these distances (m) from you... */
  hailNear: 25,
  hailFar: 220,
  /** ...going between these distances (m), as the crow flies, from where they wait. */
  minTrip: 150,
  maxTrip: 700,
  /** Stopped (m/s or slower) this close (m) to them, they get in... */
  pickupReach: 7,
  /** ...and this close to their stop, they get out. */
  dropReach: 10,
  stopSpeed: 1.0,
  /** No more than this many waiting for you at once. */
  maxWaiting: 2,
  /** Seconds before the first wave once you're driving, and between waves after that. */
  firstHail: 2,
  hailEvery: [5, 12] as const,
  /** Seconds somebody waits for you, and how far (m) you can drive away before they give up. */
  patience: 150,
  farAway: 320,
  /** Seconds somebody who asked for a keke on the phone (book) waits: they don't give up because you're far off. */
  bookedPatience: 480,
  /** Seconds to get in before giving up (the keke drove off while they were climbing in). */
  boardTime: 25,
  /** Seconds passengers sit in a keke nobody is driving before they get out (and don't pay). */
  abandon: 60,
  /** Hitting something at this speed (m/s) or harder is a bump they feel; one complaint per this many seconds. */
  bumpHit: 2.5,
  bumpEvery: 3,
  /** The pace (m/s, by road, stops and all) a fair ride keeps, and the seconds of slack on top, for a tip. */
  pace: 6,
  slack: 20,
};

/** A place a keke stops: by the road nearest a named place, and where people wait for it. */
export interface FareStop {
  name: string;
  /** Where the keke pulls up: on the road, just in from its edge on the place's side. */
  x: number;
  z: number;
  /** Where passengers stand: just off the road. */
  wait: { x: number; z: number };
}

/** The fare for a trip of `distance` m as the crow flies, in pesewas, to the 50 pesewas. */
export function farePrice(distance: number): number {
  const km = (Math.max(0, distance) * FARES.roadFactor) / 1000;
  return Math.round((FARES.base + FARES.perKm * km) / 50) * 50;
}

/** A tip for a good ride: a quarter of the fare, to the 50 pesewas, at least 50. */
export function tipFor(price: number): number {
  return Math.max(50, Math.round(price / 4 / 50) * 50);
}

/** Seconds a ride of `distance` m (as the crow flies) may take and still earn a tip. */
export function expectedTime(distance: number): number {
  return (distance * FARES.roadFactor) / FARES.pace + FARES.slack;
}

type P2 = readonly [number, number];

/**
 * A stop for each named place: the nearest point of a road a keke can drive (FARES.drivable), moved across the road
 * towards the place to just in from the edge. `ok(x, z)` says whether a keke can stand there; a stop that isn't ok
 * moves in towards the middle a metre at a time, and a place with nowhere ok (or no road within FARES.snap) has none.
 */
export function fareStops(places: readonly { name: string; x: number; z: number }[], roads: readonly { line: readonly P2[]; width: number }[], ok: (x: number, z: number) => boolean): FareStop[] {
  const out: FareStop[] = [];
  const names = new Set<string>();
  for (const p of places) {
    if (names.has(p.name)) continue;
    let best: { x: number; z: number; ux: number; uz: number; width: number; d: number } | null = null;
    for (const r of roads) {
      if (r.width < FARES.drivable) continue;
      for (let i = 0; i + 1 < r.line.length; i++) {
        const [ax, az] = r.line[i];
        const [bx, bz] = r.line[i + 1];
        const [dx, dz] = [bx - ax, bz - az];
        const l2 = dx * dx + dz * dz;
        if (l2 < 1e-6) continue;
        const t = Math.min(1, Math.max(0, ((p.x - ax) * dx + (p.z - az) * dz) / l2));
        const [cx, cz] = [ax + dx * t, az + dz * t];
        const d = Math.hypot(p.x - cx, p.z - cz);
        if (!best || d < best.d) {
          const l = Math.sqrt(l2);
          best = { x: cx, z: cz, ux: dx / l, uz: dz / l, width: r.width, d };
        }
      }
    }
    if (!best || best.d > FARES.snap) continue;
    // Across the road, towards the place.
    let [nx, nz] = [-best.uz, best.ux];
    if ((p.x - best.x) * nx + (p.z - best.z) * nz < 0) [nx, nz] = [-nx, -nz];
    const half = best.width / 2;
    for (let off = half - FARES.edgeIn; off >= 0; off -= 1) {
      const [x, z] = [best.x + nx * off, best.z + nz * off];
      if (!ok(x, z)) continue;
      const w = half + FARES.waitOut;
      out.push({ name: p.name, x, z, wait: { x: best.x + nx * w, z: best.z + nz * w } });
      names.add(p.name);
      break;
    }
  }
  return out;
}

/** The people who ride: whoever gives the fares a body (crowdRiders.ts: the townspeople). Ids are theirs. */
export interface Riders {
  /**
   * Somebody waiting at (x, z), facing (faceX, faceZ) (a woman or a man if `female` says which): their id, and whether
   * she's a woman; null if nobody can.
   */
  wait(x: number, z: number, faceX: number, faceZ: number, female?: boolean): { id: number; female: boolean } | null;
  /** Where they are, or null if they've gone. */
  where(id: number): { x: number; z: number } | null;
  /** Gets them into `seat` (they claim it at once); false if they can't. */
  board(id: number, seat: Seat): boolean;
  /** Sat down in it. */
  seated(id: number): boolean;
  /** Gets them out of their seat and down onto the ground. */
  alight(id: number): void;
  /** Out and standing on the ground. */
  standing(id: number): boolean;
  /** Done with: they go about their business (and their seat, if any, is freed). */
  release(id: number): void;
}

/** The keke you're driving, as the fares need it. */
export interface DrivenKeke {
  x: number;
  z: number;
  /** m/s, negative reversing. */
  speed: number;
  /** How hard it hit something this step, m/s (driving.ts Motion.hit). */
  hit: number;
  /** The passengers' bench. */
  bench: readonly Seat[];
}

export type FareState = 'waiting' | 'boarding' | 'riding' | 'alighting' | 'leaving';

export interface Fare {
  readonly id: number;
  /** The passenger's name. */
  readonly name: string;
  readonly female: boolean;
  readonly from: FareStop;
  readonly to: FareStop;
  /** Pesewas. */
  readonly price: number;
  /** Their id with the riders. */
  readonly rider: number;
  /** Asked for on the phone (book): waits however far off you are. */
  readonly booked: boolean;
  seat: Seat | null;
  state: FareState;
  /** Seconds in this state. */
  time: number;
  /** Seconds on the road (riding). */
  rode: number;
  /** Seconds riding in a keke nobody's driving. */
  idle: number;
  bumps: number;
  bumpCool: number;
}

export type FareEvent =
  | { kind: 'hail'; fare: Fare }
  | { kind: 'aboard'; fare: Fare }
  | { kind: 'bump'; fare: Fare }
  | { kind: 'paid'; fare: Fare; tip: number; taken: FareTaken }
  | { kind: 'left'; fare: Fare; why: 'waited' | 'gaveUp' | 'abandoned' };

/**
 * [ho] Names in Ho, which is Ewe country: Ewe names (some by the day of birth: Kodzo, Abla), and a few Akan ones. None
 * of them your friends' (life.ts FRIENDS) or the cast's (cast.ts), so a stranger isn't taken for somebody you know.
 */
export const RIDER_NAMES = {
  female: ['Enyonam', 'Esinam', 'Senam', 'Yayra', 'Mawuena', 'Etornam', 'Elinam', 'Sedinam', 'Akpene', 'Abla', 'Ama', 'Akosua'],
  male: ['Yao', 'Worlali', 'Kwasi', 'Kwaku', 'Delali', 'Kodzo', 'Komla', 'Senyo', 'Dodzi', 'Kafui', 'Kwesi', 'Kwame'],
};

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export class FareJob {
  /** Everybody the job is dealing with: waiting, getting in, riding, getting out. */
  readonly fares: Fare[] = [];
  private readonly stops: readonly FareStop[];
  private readonly riders: Riders;
  private readonly wallet: Wallet;
  private readonly rand: () => number;
  private nextId = 1;
  private hailTimer: number = FARES.firstHail;

  constructor(opts: { stops: readonly FareStop[]; riders: Riders; wallet: Wallet; seed?: number }) {
    this.stops = opts.stops;
    this.riders = opts.riders;
    this.wallet = opts.wallet;
    this.rand = rng(opts.seed ?? 1);
  }

  /** One step. `keke` is the keke you're driving, or null when you aren't. Returns what happened. */
  update(dt: number, keke: DrivenKeke | null): FareEvent[] {
    const events: FareEvent[] = [];
    for (const f of [...this.fares]) {
      f.time += dt;
      this.step(f, dt, keke, events);
    }
    if (keke) this.maybeHail(dt, keke, events);
    else this.hailTimer = FARES.firstHail;
    return events;
  }

  private step(f: Fare, dt: number, keke: DrivenKeke | null, events: FareEvent[]): void {
    const r = this.riders;
    const stopped = !!keke && Math.abs(keke.speed) <= FARES.stopSpeed;
    switch (f.state) {
      case 'waiting': {
        const at = r.where(f.rider);
        const patience = f.booked ? FARES.bookedPatience : FARES.patience;
        if (!at || f.time > patience || (!f.booked && keke && dist(keke, f.from) > FARES.farAway)) {
          this.finish(f);
          events.push({ kind: 'left', fare: f, why: 'waited' });
          return;
        }
        if (!keke || !stopped || dist(keke, at) > FARES.pickupReach) return;
        const seat = keke.bench.find((s) => !taken.has(s));
        if (seat && r.board(f.rider, seat)) this.enter(f, 'boarding', seat);
        return;
      }
      case 'boarding':
        if (r.seated(f.rider)) {
          this.enter(f, 'riding', f.seat);
          events.push({ kind: 'aboard', fare: f });
        } else if (f.time > FARES.boardTime || !r.where(f.rider)) {
          this.finish(f);
          events.push({ kind: 'left', fare: f, why: 'gaveUp' });
        }
        return;
      case 'riding': {
        const mine = !!keke && !!f.seat && keke.bench.includes(f.seat);
        if (!mine) {
          f.idle += dt;
          if (f.idle > FARES.abandon) {
            r.alight(f.rider);
            this.enter(f, 'leaving', f.seat);
          }
          return;
        }
        f.idle = 0;
        f.rode += dt;
        f.bumpCool -= dt;
        if (keke.hit >= FARES.bumpHit && f.bumpCool <= 0) {
          f.bumps++;
          f.bumpCool = FARES.bumpEvery;
          events.push({ kind: 'bump', fare: f });
        }
        if (stopped && dist(keke, f.to) <= FARES.dropReach) {
          r.alight(f.rider);
          this.enter(f, 'alighting', f.seat);
        }
        return;
      }
      case 'alighting':
        if (!r.standing(f.rider)) return;
        {
          const quick = f.rode <= expectedTime(dist(f.from, f.to));
          const tip = quick && f.bumps === 0 ? tipFor(f.price) : 0;
          const taken = this.wallet.takeFare(f.price, tip);
          this.finish(f);
          events.push({ kind: 'paid', fare: f, tip, taken });
        }
        return;
      case 'leaving':
        if (!r.standing(f.rider) && r.where(f.rider)) return;
        this.finish(f);
        events.push({ kind: 'left', fare: f, why: 'abandoned' });
        return;
    }
  }

  private enter(f: Fare, state: FareState, seat: Seat | null): void {
    f.state = state;
    f.seat = seat;
    f.time = 0;
  }

  /** Done with them: they walk off, and the job forgets them. */
  private finish(f: Fare): void {
    this.riders.release(f.rider);
    this.fares.splice(this.fares.indexOf(f), 1);
  }

  /**
   * A ride asked for on the phone: `who` waits at `from` (however far off you are, for FARES.bookedPatience s) to go
   * to `to` for the agreed price. Null if there's no room for them to stand there.
   */
  book(from: FareStop, to: FareStop, who: { name: string; female: boolean; price: number }): Fare | null {
    const w = this.riders.wait(from.wait.x, from.wait.z, from.x, from.z, who.female);
    if (!w) return null;
    const fare: Fare = {
      id: this.nextId++,
      name: who.name,
      female: who.female,
      from,
      to,
      price: who.price,
      rider: w.id,
      booked: true,
      seat: null,
      state: 'waiting',
      time: 0,
      rode: 0,
      idle: 0,
      bumps: 0,
      bumpCool: 0,
    };
    this.fares.push(fare);
    return fare;
  }

  /** Every so often, while there's room on the bench, somebody at a stop in reach waves you down. */
  private maybeHail(dt: number, keke: DrivenKeke, events: FareEvent[]): void {
    this.hailTimer -= dt;
    if (this.hailTimer > 0) return;
    const [lo, hi] = FARES.hailEvery;
    this.hailTimer = lo + this.rand() * (hi - lo);
    const waiting = this.fares.filter((f) => f.state === 'waiting');
    if (waiting.length >= FARES.maxWaiting || this.fares.length >= keke.bench.length) return;
    const busy = this.fares.filter((f) => f.state === 'waiting' || f.state === 'boarding').map((f) => f.from);
    const from = this.pick(this.stops.filter((s) => {
      const d = dist(s, keke);
      return d >= FARES.hailNear && d <= FARES.hailFar && !busy.some((b) => dist(b, s) < 15);
    }));
    if (!from) return;
    const to = this.pick(this.stops.filter((s) => {
      const d = dist(s, from);
      return s.name !== from.name && d >= FARES.minTrip && d <= FARES.maxTrip;
    }));
    if (!to) return;
    const who = this.riders.wait(from.wait.x, from.wait.z, from.x, from.z);
    if (!who) return;
    const names = who.female ? RIDER_NAMES.female : RIDER_NAMES.male;
    const fare: Fare = {
      id: this.nextId++,
      name: names[Math.floor(this.rand() * names.length)],
      female: who.female,
      from,
      to,
      price: farePrice(dist(from, to)),
      rider: who.id,
      booked: false,
      seat: null,
      state: 'waiting',
      time: 0,
      rode: 0,
      idle: 0,
      bumps: 0,
      bumpCool: 0,
    };
    this.fares.push(fare);
    events.push({ kind: 'hail', fare });
  }

  private pick<T>(list: readonly T[]): T | null {
    return list.length ? list[Math.floor(this.rand() * list.length)] : null;
  }
}
