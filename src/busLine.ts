// The HTU bus line, the job: the hostel buses carry students between Defiat Hostel, the main gate, Mawuli School and UHAS,
// and drivers are put on the roster for runs. In the morning a run takes them to school: everybody gets on at the
// hostel bus park, the HTU students get off outside the main gate, and the rest ride on through the town to Mawuli School
// and UHAS before the bus comes back empty. From noon a run brings them back: out to UHAS and Mawuli School, the HTU
// students at the gate, and everybody off at the hostel. Drive safely (no bumps, no crashes, not too fast) and the
// run pays a wage and a cedi a student; drive badly and the students report you, and it pays nothing.
//
// There are three buses, each with a driver of its own (the AI, busLineGame.ts); the phone offers you a run on one,
// or sit in a parked one's driver's seat at the bus park and the next run on it is yours.
//
// Pure: no three.js, no DOM. The paths are busRoute.ts's; the bodies (who waits, who gets on) are the game's (RunCrowd).
import { rng } from './crowd.ts';
import { RIDER_NAMES } from './fares.ts';
import type { P } from './busRoute.ts';

export type RunKind = 'toCampus' | 'toHostels';
/** Where somebody on the bus is going. */
export type Dest = 'gate' | 'mirage' | 'uhas' | 'hostel';
/** The line's stops: the bus park, the gate on the way out (Gbalave Street) and back (Poly Road), Mawuli School, the Sogakofe Road stop for UHAS, the hostel. */
export type StopId = 'bay' | 'gateIn' | 'gateOut' | 'mirage' | 'uhas' | 'hostel';

/** [guess] unless marked. Money in pesewas, times in game hours unless it says seconds. */
export const BUS = {
  /** The timetable: a bus leaves the bus park every `every` hours from `first` to `last`; before `turn` they go to school. */
  first: 6,
  last: 19.5,
  every: 1.5,
  turn: 12,
  /** A run's pay: a wage, a cedi a student delivered, and a bonus for a smooth one (three stars). */
  wage: 2500,
  perStudent: 100,
  smoothBonus: 500,
  /** How many ride: HTU students (to or from the gate), and those for the town, at Mawuli School and at UHAS. */
  htu: [4, 6] as const,
  mirage: [1, 2] as const,
  uhas: [1, 3] as const,
  /** Safety, out of 100: what a bump, a crash and going too fast cost, and the fine (pesewas) off the pay for each. */
  bump: { hit: 2.5, points: 10, fine: 200 },
  crash: { hit: 6, points: 25, fine: 500 },
  speeding: { limit: 50 / 3.6, points: 5, fine: 100, every: 8 },
  /** Seconds between two complaints about bumps (one knock can last several frames). */
  bumpEvery: 2,
  /** Below this the students report you: the run fails and pays nothing. */
  sack: 40,
  /** Stars: this safe or better for three, for two. */
  stars: [90, 70] as const,
  /** Within this (m) of a stop's point and this slow (m/s), the bus is at the stop. */
  stopReach: 8,
  stopSpeed: 0.6,
  /** Drive further than this (m) from a stop with people still to get on, and they're left behind. */
  leaveReach: 25,
  /** Seconds out of the driver's seat in the middle of a run before it's given up as abandoned. */
  abandon: 60,
  /** Real seconds the trip to Mawuli School and UHAS takes on your screen (it is off the map: a card), and an AI bus's. */
  awayCard: 7,
  awayAI: 70,
  /** Seconds a run waits at a stop for the people getting on or off before going without them. */
  stopWait: 45,
};

/** [guess] The line's own drivers, one to a bus. */
export const DRIVERS = ['Mr Kafui', 'Auntie Dzifa', 'Mr Senyo'];

/** What students say when the driving is rough, or smooth. */
export const SAY = {
  bump: ['Driver! Small small o!', 'Ei, my head 😩', 'Driver, are we carrying firewood?', 'Chale, gently!'],
  crash: ['Jesus! Driver, you want to kill us?', 'Ah! We will report you to the transport office!', 'My phone has fallen 😭'],
  speeding: ['Driver, this is not the Accra road!', 'Slow down, chale!', 'Eiii, we are late but not THAT late!'],
  thanks: ['Thank you, driver!', 'God bless you, driver 🙏', 'Driver, you dey drive smooth 👌', 'Ayekoo, driver!'],
};

/** One departure from the bus park. */
export interface Departure {
  /** Unique across days: `${day}-${hour}`. */
  id: string;
  bus: number;
  /** Game hours since the clock started (day * 24 + hour). */
  at: number;
  kind: RunKind;
}

/** Day `day`'s runs, round the `buses` buses in turn (`bus` is whose turn it is; any free bus can take it). */
export function timetable(day: number, buses: number): Departure[] {
  const out: Departure[] = [];
  for (let k = 0; BUS.first + k * BUS.every <= BUS.last; k++) {
    const h = BUS.first + k * BUS.every;
    out.push({ id: `${day}-${k}`, bus: k % buses, at: day * 24 + h, kind: h < BUS.turn ? 'toCampus' : 'toHostels' });
  }
  return out;
}

/** The departures from `from` to `to` hours (inclusive of from), today's and tomorrow's. */
export function departuresBetween(from: number, to: number, buses: number): Departure[] {
  const day = Math.floor(from / 24);
  return [...timetable(day, buses), ...timetable(day + 1, buses)].filter((d) => d.at >= from && d.at <= to);
}

/** Where the stops are in the world (busRoute.ts gives the points). */
export interface StopPoints {
  bay: P;
  gateIn: P;
  mirage: P;
  uhas: P;
  /** Where the bus leaves the map for the town: up Poly Road. */
  exit: P;
  gateOut: P;
  hostel: P;
}

/** The bodies for a run: townspeople for yours (busLineGame.ts), cheaper ones for the AI's. */
export interface RunCrowd {
  /** `n` people going to `to` start waiting at stop `at`. */
  wait(at: StopId, to: Dest, n: number): void;
  /** Those waiting at `at` get on: true once they're all sat down (or have given up). */
  board(at: StopId): boolean;
  /** Those going to `to` get off: true once they're all out. */
  alight(to: Dest): boolean;
  /** Those still waiting at `at` give up and walk off; how many there were. */
  abandon(at: StopId): number;
  /** Out of sight on the road: those going to the `off` places are gone, and new people sit down going to `on.to`. */
  swap(off: readonly Dest[], on: readonly { to: Dest; n: number }[]): void;
  /** How many going to `to` are aboard (any destination if none given). */
  aboard(to?: Dest): number;
  /** The run is over: everybody waiting or aboard goes about their business. */
  end(): void;
}

export type RunStage = 'board' | 'out' | 'away' | 'back' | 'done' | 'failed';

export interface Pay {
  wage: number;
  students: number;
  bonus: number;
  fines: number;
  total: number;
  stars: number;
}

export type RunEvent =
  | { kind: 'boarded'; at: StopId; n: number }
  | { kind: 'dropped'; at: StopId; n: number }
  | { kind: 'left'; at: StopId; n: number }
  | { kind: 'missed'; at: StopId; n: number }
  | { kind: 'away'; lines: string[] }
  | { kind: 'returned' }
  | { kind: 'bump' | 'crash' | 'speeding'; line: string; safety: number }
  | { kind: 'done'; pay: Pay; line: string }
  | { kind: 'failed'; why: string };

/** The bus as a run sees it, each frame. */
export interface BusNow extends P {
  /** m/s. */
  speed: number;
  /** How hard it hit something this step (driving.ts Motion.hit). */
  hit: number;
  /** Somebody (you, or its AI driver) is in the driver's seat. */
  driven: boolean;
}

const near = (a: P, b: P, r: number) => Math.hypot(a.x - b.x, a.z - b.z) <= r;

/**
 * One run of one bus, from the bus park and back to the hostel: where it stops next, who gets on and off there, and
 * how well it is driven. `scored` runs (yours) count bumps, crashes and speeding and pay at the end; the AI's don't.
 */
export class BusRun {
  readonly dep: Departure;
  readonly crowd: RunCrowd;
  readonly stops: StopPoints;
  readonly scored: boolean;
  stage: RunStage;
  /** Out of 100. */
  safety = 100;
  fines = 0;
  delivered = 0;
  /** Seconds left of the trip through the town (the away stage). */
  awayLeft = 0;
  /** Stops still to make, in order. */
  readonly todo: StopId[];
  private readonly rand: () => number;
  private bumpWait = 0;
  private speedWait = 0;
  private outOfSeat = 0;
  private stopTime = 0;
  /** Whether the people at the current stop have started getting on or off. */
  private serving = false;
  /** How many were to get off when this stop's serving began, for its one 'dropped' event. */
  private offCount = -1;
  /** Somebody has sat in the driver's seat: the run has started. */
  private begun = false;

  constructor(dep: Departure, crowd: RunCrowd, stops: StopPoints, opts: { scored?: boolean; seed?: number } = {}) {
    this.dep = dep;
    this.crowd = crowd;
    this.stops = stops;
    this.scored = opts.scored ?? false;
    this.rand = rng(opts.seed ?? 1);
    const n = ([lo, hi]: readonly [number, number]) => lo + Math.floor(this.rand() * (hi - lo + 1));
    if (dep.kind === 'toCampus') {
      crowd.wait('bay', 'gate', n(BUS.htu));
      crowd.wait('bay', 'mirage', n(BUS.mirage));
      crowd.wait('bay', 'uhas', n(BUS.uhas));
      this.todo = ['bay', 'gateIn', 'mirage', 'uhas', 'hostel'];
      this.stage = 'board';
    } else {
      crowd.wait('gateOut', 'hostel', n(BUS.htu));
      crowd.wait('uhas', 'hostel', n(BUS.uhas));
      crowd.wait('mirage', 'hostel', n(BUS.mirage));
      this.todo = ['uhas', 'mirage', 'gateOut', 'hostel'];
      this.stage = 'out';
    }
  }

  /** Where the bus has to go next: the next stop, or out of the map for the town. */
  next(): { id: StopId | 'exit'; at: P } | null {
    if (this.stage === 'done' || this.stage === 'failed' || this.stage === 'away') return null;
    // Only go to 'exit' when there are no more real stops left in the outbound direction
    const outboundStops: StopId[] = ['gateIn', 'mirage', 'uhas'];
    if (this.stage === 'out' && !outboundStops.includes(this.todo[0] as StopId)) {
      return { id: 'exit', at: this.stops.exit };
    }
    const id = this.todo[0];
    return id ? { id, at: this.stops[id] } : null;
  }

  get over(): boolean {
    return this.stage === 'done' || this.stage === 'failed';
  }

  /** One frame. */
  update(dt: number, bus: BusNow): RunEvent[] {
    if (this.over) return [];
    const ev: RunEvent[] = [];
    if (this.stage === 'away') {
      this.awayLeft -= dt;
      if (this.awayLeft <= 0) {
        this.stage = 'back';
        ev.push({ kind: 'returned' });
      }
      return ev;
    }
    // nothing happens until somebody first sits in the driver's seat (the people wait)
    if (bus.driven) this.begun = true;
    if (!this.begun) return ev;
    if (this.scored) this.score(dt, bus, ev);
    if (this.over) return ev;

    // abandoned: out of the seat too long in the middle of a run
    this.outOfSeat = bus.driven ? 0 : this.outOfSeat + dt;
    if (this.outOfSeat > BUS.abandon) return this.fail(ev, 'You left the bus standing in the middle of a run.');

    const stop = this.todo[0];
    // each stop in its own part of the run (the gate on Poly Road is beside the road out, too)
    const due = stop && (
      stop === 'bay'    ? this.stage === 'board' :
      stop === 'gateIn' ? this.stage === 'out' :
      stop === 'mirage' ? (this.stage === 'out' || this.stage === 'back') :
      stop === 'uhas'   ? (this.stage === 'out' || this.stage === 'back') :
                          this.stage === 'back'
    );
    if (stop && due) {
      const here = this.stops[stop];
      const at = near(bus, here, BUS.stopReach) && Math.abs(bus.speed) <= BUS.stopSpeed && bus.driven;
      if (at) this.serving = true;
      if (this.serving) {
        this.stopTime += dt;
        const finished = this.serve(stop, ev);
        if (finished) this.nextStop();
        else if (!near(bus, here, BUS.leaveReach) || this.stopTime > BUS.stopWait) {
          // drove off (or waited long enough): whoever hasn't got on is left behind
          const n = this.crowd.abandon(stop);
          if (n) ev.push({ kind: 'left', at: stop, n });
          this.nextStop();
        }
      } else if (stop === 'bay' && !near(bus, here, BUS.leaveReach)) {
        // drove off without stopping for them at all
        const n = this.crowd.abandon(stop);
        if (n) ev.push({ kind: 'left', at: stop, n });
        this.nextStop();
      } else if (stop === 'gateIn' && near(bus, this.stops.exit, 14)) {
        // drove past the gate without stopping: they ride on to the town and come back by trotro
        ev.push({ kind: 'missed', at: stop, n: this.crowd.aboard('gate') });
        this.nextStop();
      } else if (stop === 'gateOut' && near(bus, this.stops.hostel, 60)) {
        const n = this.crowd.abandon(stop);
        if (n) ev.push({ kind: 'left', at: stop, n });
        this.nextStop();
      }
    }

    if (this.stage === 'out' && this.todo[0] !== 'gateIn' && near(bus, this.stops.exit, 14)) this.goAway(ev);
    if (this.stage === 'back' && !this.todo.length) this.finish(ev);
    return ev;
  }

  /** Gets the people at `stop` on or off; true when that's done. */
  private serve(stop: StopId, ev: RunEvent[]): boolean {
    // boarding stops: the bus park (toCampus), the gate on Poly Road (toHostels), and
    // Mawuli School/UHAS (toHostels — picking up passengers there)
    const boarding = stop === 'bay' || stop === 'gateOut' ||
      (stop === 'mirage' && this.dep.kind === 'toHostels') ||
      (stop === 'uhas'   && this.dep.kind === 'toHostels');
    if (boarding) {
      const before = this.crowd.aboard();
      if (!this.crowd.board(stop)) return false;
      ev.push({ kind: 'boarded', at: stop, n: this.crowd.aboard() - before });
      return true;
    }
    // alighting stops
    const destMap: Partial<Record<StopId, Dest>> = {
      gateIn: 'gate',
      mirage: 'mirage',
      uhas:   'uhas',
      hostel: 'hostel',
    };
    const to = destMap[stop];
    if (!to) return true;
    // Counted once, when the stop starts: passengers get off one at a time, so the running total would fall away
    // before the last one is down.
    if (this.offCount < 0) this.offCount = this.crowd.aboard(to);
    const n = this.offCount;
    if (!this.crowd.alight(to)) return false;
    this.offCount = -1;
    if (n) {
      this.delivered += n;
      ev.push({ kind: 'dropped', at: stop, n });
    }
    return true;
  }

  private nextStop(): void {
    this.todo.shift();
    this.serving = false;
    this.stopTime = 0;
    this.offCount = -1;
    // Transition stages
    if (this.stage === 'board') this.stage = 'out';
    else if (this.stage === 'out') {
      // toCampus: after uhas stop, switch to back; toHostels stays in back-ish direction the whole time
      const nextId = this.todo[0];
      if (nextId === 'gateOut' || nextId === 'hostel') this.stage = 'back';
    }
  }

  /** Off the map: those for Mawuli School and UHAS get off (to school), or on (home). */
  private goAway(ev: RunEvent[]): void {
    const lines: string[] = [];
    if (this.dep.kind === 'toCampus') {
      const m = this.crowd.aboard('mirage');
      const u = this.crowd.aboard('uhas');
      const g = this.crowd.aboard('gate');
      this.delivered += m + u;
      lines.push(m ? `Mawuli School: ${m} got off.` : 'Mawuli School: nobody for here.', u ? `UHAS: ${u} got off.` : 'UHAS: nobody for here.');
      if (g) lines.push(`${g} for HTU rode all the way and took a trotro back.`);
      this.crowd.swap(['mirage', 'uhas', 'gate'], []);
      lines.push('Back to Ho, empty.');
    } else {
      const n = ([lo, hi]: readonly [number, number]) => lo + Math.floor(this.rand() * (hi - lo + 1));
      const u = n(BUS.uhas);
      const m = n(BUS.mirage);
      this.crowd.swap([], [{ to: 'hostel', n: u + m }]);
      lines.push(`UHAS: ${u} got on.`, `Mawuli School: ${m} got on.`, 'Back to Ho for the HTU students.');
    }
    this.stage = 'away';
    this.awayLeft = this.scored ? BUS.awayCard : BUS.awayAI;
    ev.push({ kind: 'away', lines });
  }

  private finish(ev: RunEvent[]): void {
    this.stage = 'done';
    this.crowd.end();
    const pay = this.pay();
    ev.push({ kind: 'done', pay, line: SAY.thanks[Math.floor(this.rand() * SAY.thanks.length)] });
  }

  private fail(ev: RunEvent[], why: string): RunEvent[] {
    this.stage = 'failed';
    this.crowd.end();
    ev.push({ kind: 'failed', why });
    return ev;
  }

  /** What the run pays now: the wage, the students, the bonus, less the fines (never below nothing). */
  pay(): Pay {
    const stars = this.safety >= BUS.stars[0] ? 3 : this.safety >= BUS.stars[1] ? 2 : 1;
    const students = this.delivered * BUS.perStudent;
    const bonus = stars === 3 ? BUS.smoothBonus : 0;
    const total = Math.max(0, BUS.wage + students + bonus - this.fines);
    return { wage: BUS.wage, students, bonus, fines: this.fines, total, stars };
  }

  /** Bumps, crashes and speeding, while somebody drives with people aboard (or on the way to them). */
  private score(dt: number, bus: BusNow, ev: RunEvent[]): void {
    this.bumpWait = Math.max(0, this.bumpWait - dt);
    this.speedWait = Math.max(0, this.speedWait - dt);
    if (!bus.driven) return;
    const say = (list: readonly string[]) => list[Math.floor(this.rand() * list.length)];
    const who = () => {
      const female = this.rand() < 0.5;
      const names = female ? RIDER_NAMES.female : RIDER_NAMES.male;
      return names[Math.floor(this.rand() * names.length)];
    };
    const aboard = this.crowd.aboard() > 0;
    if (bus.hit >= BUS.bump.hit && this.bumpWait <= 0) {
      this.bumpWait = BUS.bumpEvery;
      const crash = bus.hit >= BUS.crash.hit;
      const rule = crash ? BUS.crash : BUS.bump;
      this.safety = Math.max(0, this.safety - rule.points);
      this.fines += rule.fine;
      const line = aboard ? `${who()}: "${say(crash ? SAY.crash : SAY.bump)}"` : crash ? 'Crash! The transport office will hear of this.' : 'Bump! Mind the bus.';
      ev.push({ kind: crash ? 'crash' : 'bump', line, safety: this.safety });
    } else if (Math.abs(bus.speed) > BUS.speeding.limit && this.speedWait <= 0) {
      this.speedWait = BUS.speeding.every;
      this.safety = Math.max(0, this.safety - BUS.speeding.points);
      this.fines += BUS.speeding.fine;
      ev.push({ kind: 'speeding', line: aboard ? `${who()}: "${say(SAY.speeding)}"` : 'Too fast for a bus: 50 km/h at most.', safety: this.safety });
    }
    if (this.safety < BUS.sack) this.fail(ev, 'The students reported your driving. The transport office took you off the run.');
  }
}

// --- the roster ---------------------------------------------------------------------------------------------------

/** [guess] When the phone offers you a run: this long (game hours) before it leaves, at most, and at least. */
export const OFFER = { ahead: 1.5, least: 0.25, late: 0.5, every: [90, 180] as readonly [number, number], first: 30 };

/**
 * Who drives which run: the line's own drivers unless you've taken it. Offers you a run now and then (the next one
 * still far enough off to get to the bus park), and gives a run back to its driver if you don't turn up for it.
 */
export class BusRoster {
  readonly buses: number;
  /** Runs you've taken: departure id -> its departure. */
  readonly mine = new Map<string, Departure>();
  /** Of those, the ones that wait for you however late you are (the opening story's first job). */
  private readonly waiting = new Set<string>();
  private readonly offered = new Set<string>();
  private wait: number = OFFER.first;

  constructor(buses: number) {
    this.buses = buses;
  }

  /** The driver of a departure: "You", or the bus's own. */
  driver(d: Departure): string {
    return this.mine.has(d.id) ? 'You' : DRIVERS[d.bus % DRIVERS.length];
  }

  /** A run for the phone to offer, now and then; `busy` says you already have one. */
  offer(dt: number, hours: number, busy: boolean, free: (d: Departure) => boolean): Departure | null {
    this.wait -= dt;
    if (busy || this.wait > 0) return null;
    const d = departuresBetween(hours + OFFER.least, hours + OFFER.ahead, this.buses).find((x) => !this.offered.has(x.id) && !this.mine.has(x.id) && free(x));
    this.wait = OFFER.every[0] + Math.random() * (OFFER.every[1] - OFFER.every[0]);
    if (!d) return null;
    this.offered.add(d.id);
    return d;
  }

  /** The run is yours; `waits`: it never goes back to its driver, however late you are (a new player's first job). */
  take(d: Departure, opts: { waits?: boolean } = {}): void {
    this.mine.set(d.id, d);
    this.offered.add(d.id);
    if (opts.waits) this.waiting.add(d.id);
    else this.waiting.delete(d.id);
  }

  /** Your runs nobody started in time: given back to their drivers. */
  expired(hours: number): Departure[] {
    const out: Departure[] = [];
    for (const d of this.mine.values()) if (hours > d.at + OFFER.late && !this.waiting.has(d.id)) out.push(d);
    for (const d of out) this.mine.delete(d.id);
    return out;
  }

  /** You've started (or finished) it: no longer waiting for you. */
  started(d: Departure): void {
    this.mine.delete(d.id);
    this.waiting.delete(d.id);
  }
}
