// The HTU bus line in the game: the three hostel buses at the bus park by Defiat Hostel, their AI drivers running the
// timetable, and your runs (the phone offers you one, or sit in a parked bus's driver's seat): townspeople wait at
// the stops and climb in, the trip through town past Mawuli School towards UHAS is a card on screen, and the transport office
// pays when you're back at the hostel. main.ts makes it once (createBusLine), lets it drive its buses over the
// routine's plan (steer), and calls update() each frame after the vehicles have moved; lifeGame.ts puts its offers on
// the phone and its row on the missions card.
import type * as THREE from 'three';
import { BUS, BusRoster, BusRun, departuresBetween, DRIVERS, type Departure, type Dest, type RunCrowd, type RunEvent, type StopId, type StopPoints } from './busLine.ts';
import { BAYS, clearAhead, followPath, linePaths, newFollower, pointAt, type Follower, type LinePaths, type Mover, type P, type Pose } from './busRoute.ts';
import type { Agent, Crowd } from './crowd.ts';
import { footprintClear, newMotion, restOn, type DriveControls, type DriveWorld } from './driving.ts';
import type { FaresGame } from './faresGame.ts';
import { formatTime } from './scene/dayclock.ts';
import type { DoorPoint, VehicleFleet, VehiclePlan } from './scene/vehicleFleets.ts';
import { CAR_SPECS } from './scene/vehicleSpecs.ts';
import { boardingOf, onCarrier, taken, type Seat } from './seating.ts';
import { beacon, dispose } from './ui/fares.ts';
import type { MapMarker, Minimap } from './ui/minimap.ts';
import type { AlertText, MissionRow } from './ui/phone.ts';
import { toast } from './ui/toast.ts';
import { cedis } from './wallet.ts';
import type { WorldInfo } from './world.ts';

export const BUS_COLOR = '#22d3ee';

const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);
const metres = (d: number) => (d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1)} km`);
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];
const STOP_NAMES: Record<StopId | 'exit', string> = {
  bay: 'Defiat Hostel bus park',
  gateIn: 'HTU Main Gate',
  gateOut: 'HTU Main Gate',
  hostel: 'Defiat Hostel',
  mirage: 'Mawuli School',
  uhas: 'Sogakofe Road (for UHAS)',
  exit: 'Sogakofe Road, out to Ho town and UHAS',
};
const DEST_NAMES: Record<Dest, string> = { gate: 'HTU', mirage: 'Mawuli School', uhas: 'UHAS', hostel: 'Defiat Hostel' };
const KIND_NAMES = { toCampus: 'to school', toHostels: 'home to the hostels' } as const;

/** The line's stops for bus b: its bay, and the points along its paths. */
function stopPoints(paths: LinePaths, b: number): StopPoints {
  return {
    bay: BAYS[b],
    gateIn:  pointAt(paths.out, paths.gateIn),
    mirage:  pointAt(paths.out, paths.mirageOut),
    uhas:    pointAt(paths.out, paths.uhasOut),
    exit:    pointAt(paths.out, paths.out.length),
    gateOut: pointAt(paths.back, paths.gateOut),
    hostel:  pointAt(paths.back, paths.back.length),
  };
}

/** The passenger seats of a bus (not the driver's), free ones first. */
function passengerSeats(seats: readonly Seat[]): Seat[] {
  return seats.filter((s) => !boardingOf(s)?.driver);
}

// --- who rides ----------------------------------------------------------------------------------------------------

/**
 * Your passengers: townspeople who wait at the stop (held), walk to the door and climb in, and get out and walk off
 * at theirs. Those for the town vanish while the bus is off the map, and those from it are sat down there.
 */
class Townspeople implements RunCrowd {
  private readonly people: { id: number; to: Dest; at: StopId; phase: 'waiting' | 'boarding' | 'aboard' | 'alighting' | 'gone' }[] = [];
  private readonly crowd: Crowd;
  private readonly seats: () => readonly Seat[];
  private readonly spot: (at: StopId, k: number) => { x: number; z: number; faceX: number; faceZ: number };
  /** The one getting off now, and the last one who did, until they have stepped clear of the door. Passengers get
   *  down one at a time, in the order they got on, instead of all rising and pouring out together. */
  private alighting: number | null = null;
  private cleared: { id: number; x: number; z: number } | null = null;

  constructor(crowd: Crowd, seats: () => readonly Seat[], spot: (at: StopId, k: number) => { x: number; z: number; faceX: number; faceZ: number }) {
    this.crowd = crowd;
    this.seats = seats;
    this.spot = spot;
  }

  private agent(id: number): Agent | null {
    return this.crowd.agents.find((a) => a.id === id) ?? null;
  }

  private free(): Seat | null {
    return this.seats().find((s) => !taken.has(s)) ?? null;
  }

  wait(at: StopId, to: Dest, n: number): void {
    for (let k = 0; k < n; k++) {
      const p = this.spot(at, this.people.filter((q) => q.at === at).length);
      const a = this.crowd.placeWaiting(p.x, p.z, p.faceX, p.faceZ);
      if (a) this.people.push({ id: a.id, to, at, phase: 'waiting' });
    }
  }

  board(at: StopId): boolean {
    let busy = false;
    for (const q of this.people) {
      if (q.at !== at || (q.phase !== 'waiting' && q.phase !== 'boarding')) continue;
      const a = this.agent(q.id);
      if (!a) {
        q.phase = 'gone';
        continue;
      }
      if (q.phase === 'waiting') {
        const seat = this.free();
        if (seat && this.crowd.boardSeat(a, seat)) q.phase = 'boarding';
        else {
          this.crowd.release(a); // no room, or no way in: they'll catch the next one
          q.phase = 'gone';
          continue;
        }
      }
      if (a.state === 'seated') q.phase = 'aboard';
      else if (!a.seat) {
        this.crowd.release(a); // gave up getting in
        q.phase = 'gone';
      } else busy = true;
    }
    return !busy;
  }

  alight(to: Dest): boolean {
    // Finish the one who is getting off; only when they are down and walking clear does the next start.
    if (this.alighting !== null) {
      const q = this.people.find((p) => p.id === this.alighting);
      const a = q ? this.agent(q.id) : null;
      if (!q) this.alighting = null;
      else if (!a) {
        q.phase = 'gone';
        this.alighting = null;
      } else if (!a.seat && a.state === 'wait') {
        this.cleared = { id: a.id, x: a.x, z: a.z };
        this.crowd.release(a); // out and on their way
        q.phase = 'gone';
        this.alighting = null;
      } else return false;
    }
    if (this.cleared) {
      const a = this.agent(this.cleared.id);
      if (a && Math.hypot(a.x - this.cleared.x, a.z - this.cleared.z) < 1.4) return false; // still in the doorway
      this.cleared = null;
    }
    for (const q of this.people) {
      if (q.to !== to || q.phase !== 'aboard') continue;
      const a = this.agent(q.id);
      if (!a) {
        q.phase = 'gone';
        continue;
      }
      this.crowd.leaveSeat(a);
      q.phase = 'alighting';
      this.alighting = q.id;
      return false; // one at a time
    }
    return true;
  }

  abandon(at: StopId): number {
    let n = 0;
    for (const q of this.people) {
      if (q.at !== at || (q.phase !== 'waiting' && q.phase !== 'boarding')) continue;
      const a = this.agent(q.id);
      if (a) this.crowd.release(a);
      q.phase = 'gone';
      n++;
    }
    return n;
  }

  swap(off: readonly Dest[], on: readonly { to: Dest; n: number }[]): void {
    for (const q of this.people) {
      if (!off.includes(q.to) || q.phase === 'gone') continue;
      const a = this.agent(q.id);
      if (a) this.crowd.dismiss(a);
      q.phase = 'gone';
    }
    for (const o of on) {
      for (let k = 0; k < o.n; k++) {
        const seat = this.free();
        const a = seat ? this.crowd.placeSeated(seat) : null;
        if (a) this.people.push({ id: a.id, to: o.to, at: 'hostel', phase: 'aboard' });
      }
    }
  }

  aboard(to?: Dest): number {
    return this.people.filter((q) => q.phase === 'aboard' && (to === undefined || q.to === to)).length;
  }

  end(): void {
    for (const q of this.people) {
      if (q.phase === 'gone') continue;
      const a = this.agent(q.id);
      if (a) this.crowd.release(a);
      q.phase = 'gone';
    }
  }

  /** Where everybody is, for the doors, with the bus they are getting into or out of. */
  moving(): DoorPoint[] {
    const out = this.people
      .filter((q) => q.phase === 'boarding' || q.phase === 'alighting')
      .flatMap((q) => this.agent(q.id) ?? [])
      .map((a) => ({ x: a.x, z: a.z, carrier: a.seat ? boardingOf(a.seat)?.carrier : undefined }));
    // Keep the door open while the last one out steps clear, so it doesn't flap between passengers.
    const clearing = this.cleared ? this.agent(this.cleared.id) : null;
    if (clearing) out.push({ x: clearing.x, z: clearing.z, carrier: undefined });
    return out;
  }
}

/**
 * An AI bus's passengers: counted, with a few sat in it for the look (placed, not walked in) while it's on the map.
 * Getting on and off takes a little while at each stop, with the door open.
 */
class Counted implements RunCrowd {
  private readonly waiting: { at: StopId; to: Dest }[] = [];
  private readonly riders: { to: Dest; agent: number | null }[] = [];
  private readonly crowd: Crowd;
  private readonly seats: () => readonly Seat[];
  /** Seconds left of the people getting on or off; the door is open meanwhile. */
  timer = 0;
  private serving: string | null = null;
  /** On the map: bodies may be sat in it. */
  visible = true;

  constructor(crowd: Crowd, seats: () => readonly Seat[]) {
    this.crowd = crowd;
    this.seats = seats;
  }

  tick(dt: number): void {
    this.timer = Math.max(0, this.timer - dt);
  }

  private start(what: string, seconds: number): boolean {
    if (this.serving !== what) {
      this.serving = what;
      this.timer = seconds;
    }
    if (this.timer > 0) return false;
    this.serving = null;
    return true;
  }

  wait(at: StopId, to: Dest, n: number): void {
    for (let k = 0; k < n; k++) this.waiting.push({ at, to });
  }

  board(at: StopId): boolean {
    const n = this.waiting.filter((w) => w.at === at).length;
    if (!this.start(`on ${at}`, 4 + n)) return false;
    for (let k = this.waiting.length - 1; k >= 0; k--) {
      if (this.waiting[k].at !== at) continue;
      this.riders.push({ to: this.waiting[k].to, agent: null });
      this.waiting.splice(k, 1);
    }
    this.seat();
    return true;
  }

  alight(to: Dest): boolean {
    if (!this.riders.some((r) => r.to === to)) return true;
    if (!this.start(`off ${to}`, 6)) return false;
    for (let k = this.riders.length - 1; k >= 0; k--) {
      if (this.riders[k].to !== to) continue;
      this.let(this.riders[k], false);
      this.riders.splice(k, 1);
    }
    return true;
  }

  abandon(at: StopId): number {
    const n = this.waiting.filter((w) => w.at === at).length;
    for (let k = this.waiting.length - 1; k >= 0; k--) if (this.waiting[k].at === at) this.waiting.splice(k, 1);
    return n;
  }

  swap(off: readonly Dest[], on: readonly { to: Dest; n: number }[]): void {
    for (let k = this.riders.length - 1; k >= 0; k--) {
      if (!off.includes(this.riders[k].to)) continue;
      this.let(this.riders[k], true);
      this.riders.splice(k, 1);
    }
    for (const o of on) for (let k = 0; k < o.n; k++) this.riders.push({ to: o.to, agent: null });
  }

  aboard(to?: Dest): number {
    return this.riders.filter((r) => to === undefined || r.to === to).length;
  }

  end(): void {
    for (const r of this.riders) this.let(r, false);
    this.riders.length = 0;
    this.waiting.length = 0;
  }

  /** Sits bodies in it for those aboard without one (up to the seats), while it's on the map. */
  seat(): void {
    if (!this.visible) return;
    for (const r of this.riders) {
      if (r.agent !== null) continue;
      const s = this.seats().find((x) => !taken.has(x));
      if (!s) return;
      r.agent = this.crowd.placeSeated(s)?.id ?? null;
    }
  }

  /** Takes every body out (the bus is going off the map), keeping the count. */
  hide(): void {
    this.visible = false;
    for (const r of this.riders) {
      const a = r.agent === null ? null : this.crowd.agents.find((x) => x.id === r.agent);
      if (a) this.crowd.dismiss(a);
      r.agent = null;
    }
  }

  private let(r: { agent: number | null }, vanish: boolean): void {
    const a = r.agent === null ? null : this.crowd.agents.find((x) => x.id === r.agent);
    if (a) {
      if (vanish) this.crowd.dismiss(a);
      else this.crowd.release(a); // out of the bus and off about their business
    }
    r.agent = null;
  }
}

// --- the buses ----------------------------------------------------------------------------------------------------

interface LineBus {
  b: number;
  /** Index in the vehicle fleet. */
  i: number;
  paths: LinePaths;
  stops: StopPoints;
  run: BusRun | null;
  mine: boolean;
  riders: Townspeople | Counted | null;
  f: Follower;
  /** The AI driver sat at the wheel. */
  driver: number | null;
  /** Off the map (an AI bus on the town part of its run), and waiting to come back on it. */
  hidden: boolean;
  returning: boolean;
  /** Seconds since its run ended (an AI bus waits a little at the hostel before it's parked). */
  idle: number;
}

export interface BusLineGame {
  /** Your bus is held still (the trip through the town is on screen). */
  readonly holding: boolean;
  /** You're on a run, or have one coming. */
  readonly busy: boolean;
  /** The opening story's run is on your roster or under way (its row on the missions card is the bus line's). */
  readonly storyActive: boolean;
  /** Book the opening run for the story (idempotent while it is still on your roster). */
  startStoryRun(): Departure | null;
  /** The AI buses' controls this frame, over the routine's plan for the cars (which leaves buses parked). */
  steer(plan: VehiclePlan, movers: readonly Mover[]): VehiclePlan;
  /** After the vehicles have moved: the runs, the stops, the people, the pay. `remote`: cars other players drive. */
  update(dt: number, hours: number, me: P, remote: ReadonlySet<number>): void;
  /** Where the AI buses' doors should be open (people getting on or off). */
  doorPoints(): DoorPoint[];
  /** The phone: a run to offer now and then, its alert, taking it, the mission row and the roster. */
  offer(dt: number, hours: number): Departure | null;
  alert(d: Departure, me: P): AlertText;
  accept(d: Departure): void;
  rows(me: P): { rows: MissionRow[]; marks: MapMarker[] };
  sections(): { title: string; rows: [string, string][] }[];
}

/** The bus line, or null in a world without buses or townspeople (?nocrowd, the fixed views). Browser only. */
export function createBusLine(opts: {
  scene: THREE.Scene;
  world: WorldInfo;
  crowd: Crowd | null;
  fares: FaresGame | null;
  minimap: Minimap | null;
  /** The opening story listens here: a safe run or a failed one, with its stars. */
  onRunResult?: (result: 'done' | 'failed', stars: number) => void;
}): BusLineGame | null {
  const { scene, world, crowd, fares } = opts;
  const fleet: VehicleFleet | null = world.vehicles;
  if (!crowd || !fleet) return null;
  const idx = fleet.spots.flatMap((s, i) => (s.key === 'bus' ? [i] : [])).slice(0, BAYS.length);
  if (!idx.length) return null;
  const spec = CAR_SPECS.bus;
  const drive: DriveWorld = { colliders: world.colliders, walls: world.walls, bounds: world.bounds, ground: world.ground, surface: world.surface };
  const buses: LineBus[] = idx.map((i, b) => {
    const paths = linePaths(b);
    return { b, i, paths, stops: stopPoints(paths, b), run: null, mine: false, riders: null, f: newFollower(), driver: null, hidden: false, returning: false, idle: 0 };
  });
  const roster = new BusRoster(buses.length);
  const dispatched = new Set<string>();
  let hoursNow = 0;
  let me: P = { x: 0, z: 0 };
  let movers: readonly Mover[] = [];
  let remote: ReadonlySet<number> = new Set();
  let mark: THREE.Group | null = null;
  let card: { el: HTMLDivElement; left: number } | null = null;
  let toldNoRun = false;
  /** The run booked for Chapter 01; kept so re-entering the stage cannot book a second one. */
  let storyDep: Departure | null = null;
  /** Whether update() has told us the time yet: booking before it would book "the 00:00 run". */
  let clockKnown = false;

  const seatsOf = (L: LineBus) => () => passengerSeats(fleet.seats[L.i]);
  const driverSeat = (L: LineBus) => fleet.seats[L.i].find((s) => boardingOf(s)?.driver) ?? null;
  const pose = (L: LineBus): Pose => fleet.spots[L.i];
  const atBay = (L: LineBus) => dist(pose(L), BAYS[L.b]) < 3 && !L.hidden;
  const busyWheel = (L: LineBus) => fleet.driven === L.i || remote.has(L.i);
  const myBus = () => buses.find((L) => L.mine && L.run) ?? null;

  /** Puts bus L at p, stopped (keeping its damage), and everything on it with it. */
  const put = (L: LineBus, p: Pose) => {
    const s = fleet.spots[L.i];
    const m = fleet.motions[L.i];
    const { engine, condition } = m;
    Object.assign(m, newMotion(0), { engine, condition });
    s.x = p.x;
    s.z = p.z;
    s.yaw = p.yaw;
    restOn(s, m, world.ground, spec);
    fleet.moved(L.i);
  };
  /** Whether a bus fits at p (out round something stopped: nothing solid there, the kekes and cars included). */
  const roomFor = (p: Pose) => footprintClear({ x: p.x, z: p.z, yaw: p.yaw }, drive, world.colliders, spec);
  const fits = (L: LineBus) => (p: Pose) =>
    footprintClear({ x: p.x, z: p.z, yaw: p.yaw }, drive, world.colliders, spec) &&
    [...movers].every((o) => dist(o, p) > 7 || (dist(o, pose(L)) < 0.5)) &&
    buses.every((o) => o === L || o.hidden || dist(pose(o), p) > 10);

  // The AI driver's body at the wheel (crowdView gives anybody in a seat with grips their hands on it).
  const seatDriver = (L: LineBus) => {
    const s = driverSeat(L);
    if (L.driver !== null || !s || taken.has(s)) return;
    L.driver = crowd.placeSeated(s)?.id ?? null;
  };
  const unseatDriver = (L: LineBus, vanish: boolean) => {
    const a = L.driver === null ? null : crowd.agents.find((x) => x.id === L.driver);
    if (a) {
      if (vanish) crowd.dismiss(a);
      else crowd.release(a);
    }
    L.driver = null;
  };

  // Where people wait: by the door side of the bus in its bay, and on the walkway at the gate on Poly Road.
  const waitSpot = (L: LineBus) => (at: StopId, k: number) => {
    const p: Pose = at === 'bay' ? BAYS[L.b] : pointAt(L.paths.back, L.paths.gateOut);
    const out = at === 'bay' ? spec.width / 2 + 0.8 : 4.4; // its right-hand side, the door's (local -x)
    const q = onCarrier(p, -out, 2.8 - k * 0.9);
    const f = onCarrier(p, 0, 2.8 - k * 0.9);
    return { x: q.x, z: q.z, faceX: f.x, faceZ: f.z };
  };

  // --- the away card (the trip through the town is off the map) ---------------------------------------------------
  const showCard = (lines: string[]) => {
    if (typeof document === 'undefined') return;
    const el = document.createElement('div');
    el.style.cssText =
      'position:fixed;inset:0;z-index:95;display:flex;align-items:center;justify-content:center;pointer-events:none;' +
      'background:radial-gradient(circle at 50% 45%,rgba(6,40,48,.93),rgba(0,0,0,.97));color:#e0fbff;font:15px/1.5 system-ui,sans-serif;transition:opacity .6s';
    const body = lines.map((l) => `<div style="opacity:.92">${l.replace(/[&<>]/g, '')}</div>`).join('');
    el.innerHTML =
      `<div style="text-align:center;max-width:min(420px,86vw)"><div style="font-size:34px">🚌</div>` +
      `<div style="font-size:19px;font-weight:600;margin:6px 0 10px">On the road through Ho</div>${body}` +
      `<div style="margin-top:14px;height:4px;background:rgba(255,255,255,.15);border-radius:2px;overflow:hidden">` +
      `<div class="bar" style="height:100%;width:0;background:${BUS_COLOR};transition:width ${BUS.awayCard}s linear"></div></div></div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => {
      const bar = el.querySelector('.bar') as HTMLDivElement | null;
      if (bar) bar.style.width = '100%';
    });
    card = { el, left: BUS.awayCard };
  };
  const hideCard = () => {
    if (!card) return;
    const el = card.el;
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 700);
    card = null;
  };

  // --- starting runs ------------------------------------------------------------------------------------------------
  const startRun = (L: LineBus, dep: Departure, mine: boolean) => {
    const riders = mine ? new Townspeople(crowd, seatsOf(L), waitSpot(L)) : new Counted(crowd, seatsOf(L));
    L.riders = riders;
    L.mine = mine;
    L.run = new BusRun(dep, riders, L.stops, { scored: mine, seed: Math.floor(Math.random() * 1e9) });
    L.f = newFollower();
    L.idle = 0;
    if (!mine) seatDriver(L);
  };

  /** Whether bus L is free for a run: parked in its bay, nobody on a run in it or at its wheel. */
  const free = (L: LineBus) => !L.run && atBay(L) && !busyWheel(L);

  const describe = (d: Departure) => `the ${formatTime(d.at)} run ${KIND_NAMES[d.kind]}`;

  const handle = (L: LineBus, ev: RunEvent) => {
    if (L.mine) {
      switch (ev.kind) {
        case 'boarded':
          if (ev.n) toast(`🚌 ${ev.n} on at ${STOP_NAMES[ev.at]}.${ev.at === 'bay' ? ' First stop: HTU Main Gate, on Gbalave Street.' : ' Next: Defiat Hostel.'}`);
          break;
        case 'dropped':
          toast(`🚌 ${ev.n} off at ${STOP_NAMES[ev.at]}${ev.at === 'gateIn' ? '. Now up Poly Road past Nogora Junction and left onto Sogakofe Road, for Mawuli School and UHAS.' : '.'}`);
          break;
        case 'left':
          toast(`😤 You left ${ev.n} behind at ${STOP_NAMES[ev.at]}.`);
          break;
        case 'missed':
          if (ev.n) toast(`😩 You drove past the gate: ${ev.n} for HTU are going to be late.`);
          break;
        case 'away':
          showCard(ev.lines);
          put(L, startOfBack(L) ?? pointAt(L.paths.back, 0));
          break;
        case 'returned':
          hideCard();
          toast(L.run?.dep.kind === 'toHostels' ? '🚌 Back in Ho. Stop at HTU Main Gate on Poly Road for the HTU students.' : '🚌 Back in Ho. Take the bus home to Defiat Hostel.');
          break;
        case 'bump':
        case 'crash':
        case 'speeding':
          toast(`${ev.kind === 'crash' ? '💥 ' : ''}${ev.line} · safety ${ev.safety}`);
          break;
        case 'done': {
          const p = ev.pay;
          fares?.wallet.receive(p.total);
          fares?.showMoney();
          storyDep = null;
          opts.onRunResult?.('done', p.stars);
          toast(`🚌 Run done! ${'★'.repeat(p.stars)}${'☆'.repeat(3 - p.stars)} · paid ${cedis(p.total)}`, 'money');
          toast(`Wage ${cedis(p.wage)} + students ${cedis(p.students)}${p.bonus ? ` + smooth driving ${cedis(p.bonus)}` : ''}${p.fines ? ` − fines ${cedis(p.fines)}` : ''}. "${ev.line}"`);
          break;
        }
        case 'failed':
          hideCard();
          storyDep = null;
          opts.onRunResult?.('failed', 0);
          toast(`❌ ${ev.why} No pay for this run.`, 'big');
          break;
      }
    } else if (ev.kind === 'away') {
      // off the map for the town: out of sight until it comes back down Sogakofe Road
      unseatDriver(L, true);
      (L.riders as Counted).hide();
      put(L, { x: 2000 + 40 * L.b, z: 2000, yaw: 0 });
      L.hidden = true;
    } else if (ev.kind === 'returned') L.returning = true;
  };

  /** Where a bus comes back onto the map: the start of its way back, or a little further down if that's taken. */
  const startOfBack = (L: LineBus): Pose | null => clearAhead(L.paths.back, 0, fits(L), 40);

  const park = (L: LineBus) => {
    unseatDriver(L, false);
    L.riders?.end();
    L.run = null;
    L.riders = null;
    L.mine = false;
    L.hidden = false;
    L.returning = false;
    put(L, BAYS[L.b]);
  };

  const unseen = (p: P, r = 70) => dist(me, p) > r;

  return {
    get holding() {
      return !!card;
    },
    get busy() {
      return !!myBus() || roster.mine.size > 0;
    },
    get storyActive() {
      return !!storyDep && (roster.mine.has(storyDep.id) || myBus()?.run?.dep === storyDep);
    },

    startStoryRun() {
      // Still on your roster, or under way: nothing to book. (A failed run clears it: the next departure is booked.)
      if (storyDep && (roster.mine.has(storyDep.id) || myBus()?.run?.dep === storyDep)) return storyDep;
      if (!clockKnown) return null; // the story asks again next frame
      const next = departuresBetween(hoursNow - 0.25, hoursNow + 1.5, buses.length)[0];
      const dep: Departure = next ?? {
        id: `story-${Math.floor(hoursNow * 60)}`,
        bus: 1 % buses.length,
        at: hoursNow,
        kind: hoursNow < BUS.turn ? 'toCampus' : 'toHostels',
      };
      // The first job waits for a new player walking to the bus park, however long that takes (a game hour is two
      // real minutes, and an ordinary run goes back to its driver half an hour after it is due).
      roster.take(dep, { waits: true });
      storyDep = dep;
      toast(`🚌 Transport office: ${describe(dep)} is your first job. Get to the bus park at Defiat Hostel and drive safely — bring the bus back.`, 'big');
      return dep;
    },

    steer(plan, now) {
      movers = now;
      const controls = [...plan.controls];
      const engine = [...plan.engine];
      for (const L of buses) {
        if (!L.run || L.mine || busyWheel(L)) continue;
        const s = fleet.spots[L.i];
        const m = fleet.motions[L.i];
        const hold: DriveControls = { pedal: 0, steer: 0, handbrake: true };
        const run = L.run;
        if (L.hidden || run.over) {
          controls[L.i] = null;
          engine[L.i] = false;
          continue;
        }
        let ctl = hold;
        if (run.stage === 'out' || run.stage === 'back') {
          const path = run.stage === 'out' ? L.paths.out : L.paths.back;
          const next = run.todo[0];
          const stopAt = run.stage === 'out' ? (next === 'gateIn' ? L.paths.gateIn : path.length) : next === 'gateOut' ? L.paths.gateOut : path.length;
          const others = movers.filter((o) => dist(o, s) > 0.5);
          ctl = followPath(spec, s, m.speed, path, L.f, stopAt, others, 1 / 60, roomFor).controls;
        }
        controls[L.i] = ctl;
        engine[L.i] = true;
      }
      return { controls, engine };
    },

    update(dt, hours, at, remoteNow) {
      hoursNow = hours;
      clockKnown = true;
      me = at;
      remote = remoteNow;
      if (card) card.left -= dt;

      // You in the driver's seat of a line bus: your run starts (the one you took, or the next on the timetable).
      const sat = buses.find((L) => fleet.driven === L.i) ?? null;
      if (sat && !sat.run && !myBus()) {
        const h = hours % 24;
        const booked = [...roster.mine.values()].sort((a, b) => a.at - b.at)[0];
        if (dist(pose(sat), BAYS[sat.b]) > 8) {
          if (!toldNoRun) toast('🚌 Runs start from the bus park at Defiat Hostel: bring it back to its bay.');
          toldNoRun = true;
        } else if (booked || (h >= BUS.first - 0.5 && h <= BUS.last + 1)) {
          const dep: Departure = booked ?? { id: `walk-${Math.floor(hours * 60)}`, bus: sat.b, at: hours, kind: h < BUS.turn ? 'toCampus' : 'toHostels' };
          roster.started(dep);
          startRun(sat, dep, true);
          toast(
            dep.kind === 'toCampus'
              ? `🚌 Bus ${sat.b + 1}, ${describe(dep)}. Wait for the students to get on, then out by the east road to Gbalave Street.`
              : `🚌 Bus ${sat.b + 1}, ${describe(dep)}. Up Gbalave Street and Poly Road, left onto Sogakofe Road past Mawuli School, out towards UHAS.`,
            'big',
          );
          toldNoRun = false;
        } else if (!toldNoRun) {
          toast(`No runs now: the HTU buses leave Defiat Hostel from ${formatTime(BUS.first)} to ${formatTime(BUS.last)}.`);
          toldNoRun = true;
        }
      } else if (!sat) toldNoRun = false;

      // Runs you took and never turned up for go to the bus's own driver.
      for (const d of roster.expired(hours)) toast(`🚌 You missed ${describe(d)}. ${DRIVERS[d.bus % DRIVERS.length]} drove it.`);

      // The runs.
      for (const L of buses) {
        if (!L.run) continue;
        if (L.riders instanceof Counted) L.riders.tick(dt);
        const s = fleet.spots[L.i];
        const m = fleet.motions[L.i];
        if (L.returning) {
          // back down Sogakofe Road and Poly Road from the town, once there's room
          const p = startOfBack(L);
          if (p) {
            put(L, p);
            L.hidden = false;
            L.returning = false;
            L.f = newFollower(0);
            seatDriver(L);
            (L.riders as Counted).visible = true;
            (L.riders as Counted).seat();
          }
          continue;
        }
        const driven = L.mine ? fleet.driven === L.i : !busyWheel(L);
        const evs = L.run.update(dt, { x: s.x, z: s.z, speed: m.speed, hit: L.mine ? m.hit : 0, driven });
        for (const e of evs) handle(L, e);
        if (L.run.over) {
          if (L.mine) {
            L.mine = false;
            L.run = null;
            L.riders = null;
            if (card) hideCard();
          } else {
            L.idle += dt;
            // an AI bus waits a moment at the hostel, then the yard parks it (where you can't see it happen)
            if (L.idle > 8 && unseen(s, 50) && unseen(BAYS[L.b], 50)) park(L);
          }
          continue;
        }
        // an AI bus held up for good (a keke parked in each lane, say) moves on, where nobody's watching
        if (!L.mine && !L.hidden && (L.f.held > 25 || L.f.stuck > 8) && unseen(s) && (L.run.stage === 'out' || L.run.stage === 'back')) {
          const path = L.run.stage === 'out' ? L.paths.out : L.paths.back;
          const p = clearAhead(path, L.f.at + 14, fits(L));
          if (p) {
            put(L, p);
            L.f.held = L.f.stuck = 0;
            L.f.shift = 0;
            L.f.passUntil = -1;
          }
        }
      }

      // The timetable: each departure goes with a free bus and its own driver, unless it's yours. One bus stays
      // at the park for you while you have a run coming.
      for (const d of departuresBetween(hours - 1, hours, buses.length)) {
        if (dispatched.has(d.id) || roster.mine.has(d.id)) continue;
        const spare = buses.filter(free);
        const keep = roster.mine.size > 0 ? 1 : 0;
        if (spare.length <= keep) continue;
        const L = spare.find((x) => x.b === d.bus) ?? spare[0];
        dispatched.add(d.id);
        startRun(L, d, false);
      }

      // Buses left about the map (yours after a run, or driven off for a spin) go back to their bays, unseen.
      for (const L of buses) {
        if (L.run || busyWheel(L) || atBay(L) || L.hidden) continue;
        if (unseen(pose(L), 80) && unseen(BAYS[L.b], 60)) park(L);
      }

      // Your run's next stop: a beam over it, and on the minimap (rows()).
      const mineL = myBus();
      const next = mineL?.run?.next() ?? null;
      if (next) {
        if (!mark) {
          mark = beacon('Bus stop', BUS_COLOR, 'rgba(8, 64, 76, .88)');
          scene.add(mark);
        }
        mark.position.set(next.at.x, 0, next.at.z);
        mark.visible = dist(me, next.at) > 12;
      } else if (mark) {
        dispose(mark);
        mark = null;
      }
    },

    doorPoints() {
      const out: DoorPoint[] = [];
      for (const L of buses) {
        if (L.riders instanceof Counted && L.riders.timer > 0 && !L.hidden) out.push({ ...fleet.spots[L.i], carrier: fleet.spots[L.i] });
        if (L.riders instanceof Townspeople) out.push(...L.riders.moving());
      }
      return out;
    },

    offer(dt, hours) {
      return roster.offer(dt, hours, !!myBus() || roster.mine.size > 0, () => true);
    },

    alert(d, at) {
      const park = BAYS[0];
      return {
        icon: '🚌',
        from: 'HTU Transport Office',
        title: `Bus duty: ${describe(d)}`,
        body:
          (d.kind === 'toCampus' ? 'Defiat Hostel → HTU Main Gate → Mawuli School → UHAS, and back.' : 'Out to UHAS and Mawuli School → HTU Main Gate → Defiat Hostel.') +
          ` ${cedis(BUS.wage)} + ${cedis(BUS.perStudent)} a student if you drive safely. The bus park is ${metres(dist(at, park))} away.`,
      };
    },

    accept(d) {
      roster.take(d);
      toast(`🚌 ${describe(d)} is yours. Get to the bus park at Defiat Hostel: stand at a bus's front corner, by the door, and F to drive.`, 'big');
    },

    rows(at) {
      const rows: MissionRow[] = [];
      const marks: MapMarker[] = [];
      const L = myBus();
      const run = L?.run;
      if (L && run) {
        const next = run.next();
        const where = run.stage === 'away' ? 'On the road through the town…' : next ? `${STOP_NAMES[next.id]} · ${metres(dist(at, next.at))}` : '';
        const aboard = L.riders?.aboard() ?? 0;
        rows.push({
          color: BUS_COLOR,
          title: `🚌 ${run.dep === storyDep ? 'First job · ' : ''}Bus ${L.b + 1}: ${describe(run.dep)}`,
          sub: `${run.stage === 'board' && dist(at, BAYS[L.b]) > 12 ? `Bus park · ${metres(dist(at, BAYS[L.b]))}` : where} · ${aboard} aboard · safety ${run.safety}`,
          meter: run.safety / 100,
        });
        if (next) marks.push({ x: next.at.x, z: next.at.z, color: BUS_COLOR, label: next.id === 'exit' ? 'To UHAS' : STOP_NAMES[next.id] });
      } else {
        const d = [...roster.mine.values()].sort((a, b) => a.at - b.at)[0];
        if (d) {
          const there = dist(at, BAYS[1]) < 25;
          rows.push({ color: BUS_COLOR, title: `🚌 ${d === storyDep ? 'First job' : 'Bus duty'}: ${describe(d)}`, sub: there ? 'Front corner of a bus, by the door: F to drive' : `Defiat Hostel bus park · ${metres(dist(at, BAYS[1]))}` });
          marks.push({ x: BAYS[1].x, z: BAYS[1].z, color: BUS_COLOR, label: 'Bus park' });
        }
      }
      return { rows, marks };
    },

    sections() {
      const rows: [string, string][] = departuresBetween(hoursNow - 0.5, hoursNow + 6, buses.length)
        .slice(0, 6)
        .map((d) => [`${formatTime(d.at)} ${d.kind === 'toCampus' ? 'to school' : 'home'}`, roster.driver(d)]);
      const out = buses.map((L): [string, string] => {
        const r = L.run;
        const state = !r ? 'parked at Defiat Hostel' : L.hidden || r.stage === 'away' ? 'in town: Mawuli School, UHAS' : r.stage === 'board' ? 'loading at the bus park' : r.stage === 'out' ? 'on the way out' : 'on the way back';
        return [`Bus ${L.b + 1}${L.mine ? ' (you)' : r ? ` · ${DRIVERS[L.b % DRIVERS.length]}` : ''}`, state];
      });
      return [
        { title: 'HTU buses · timetable', rows: rows.length ? rows : [['No more runs today', '']] },
        { title: 'HTU buses · now', rows: out },
      ];
    },
  };
}
