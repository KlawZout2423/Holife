// Townspeople: students, workers and vendors who walk the roads and paths round the player, stop now and then, sit
// on the benches, stools and chairs outside, and get up and move on. Pure simulation, with no three.js: it moves
// plain agents with the same locomotion (stepLocomotion) and collision as the player, and crowdView.ts draws them.
// The same agents could later be driven by the network for other players.
//
// Where people walk: the road and path network (OSM and the hand-built approach), on a lane near one edge, as
// people do on Ghanaian roads with or without a pavement. Roads are kept clear of buildings, stalls, walls and
// trees, so a lane is a clear line to walk; anything left in the way is handled like the player handles it (slide
// along it), and someone who still gets stuck turns back.
import { moveWithCollision, overlapsAny } from './collision.ts';
import { angleTo, stepLocomotion, type Gait, type Locomotion } from './locomotion.ts';
import { boardingOf, chooseWay, onCarrier3, seatedRoot, standSpot, taken, yawToward, type Seat, type Spot, type Way } from './seating.ts';
import type { WorldInfo } from './world.ts';

export type P2 = [number, number];

/** A road or path to walk along: its centreline and width (grounds.ts RoadLine). */
export interface WalkLine {
  line: readonly P2[];
  width: number;
}

export interface WalkLink {
  to: number;
  /** Width of the road this link runs along. */
  width: number;
}

export interface WalkGraph {
  nodes: { x: number; z: number; links: WalkLink[] }[];
}

/** [guess] how the crowd behaves. */
export const CROWD = {
  walkers: 22, // people walking round the player at any time
  seated: 10, // at most this many sitting outside round the player
  spawnNear: 45, // m: new walkers appear at least this far from the player (anywhere at the start) ...
  spawnFar: 85, // ... and at most this far
  despawn: 100, // m: and go once this far
  seatRange: 60, // m: seats this close may have somebody on them
  seatChance: 0.35, // of a seat coming into range having somebody on it
  laneIn: 0.9, // m: a lane runs this far in from the road's edge
  join: 6, // m: a dead end of the road network this close to another road is joined to it
  radius: 0.3, // m: a townsperson's collision radius (the player is 0.35)
  personal: 1.1, // m: people keep at least this far apart where they can
  pauseChance: 0.06, // at each junction or bend: stop for a few seconds
  sitChance: 0.25, // at each junction or bend with a free seat within 12 m: go and sit on it
  jogChance: 0.08, // of a walker jogging rather than walking
};

const SETTLE = 0.6; // s to sit down or get up, as the player
const STEP = 0.45; // s to step up into a keke's cab, or down out of it
const DEFAULT_HIPS = { x: 0, y: 0.55, z: 0.1 };

/** A tiny seeded random number generator (mulberry32), so a crowd is the same each run of a test. */
export function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Closest point to (x, z) on the segment a..b, and how far along it (0..1). */
function closestOn(ax: number, az: number, bx: number, bz: number, x: number, z: number): { x: number; z: number; t: number } {
  const [dx, dz] = [bx - ax, bz - az];
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
  return { x: ax + dx * t, z: az + dz * t, t };
}

/**
 * The walking network: every road's vertices (shared ones merged, so OSM junctions join up), the links between
 * them, and each dead end joined to the nearest other road within CROWD.join where the way across is clear (the
 * hand-built roads meet the OSM ones without sharing a point). Only links with both ends in `inside` are kept.
 */
export function buildWalkGraph(lines: readonly WalkLine[], inside: (x: number, z: number) => boolean, isClear: (x: number, z: number) => boolean): WalkGraph {
  const nodes: WalkGraph['nodes'] = [];
  const ids = new Map<string, number>();
  const node = (x: number, z: number) => {
    const k = `${Math.round(x * 10)},${Math.round(z * 10)}`;
    let i = ids.get(k);
    if (i === undefined) {
      i = nodes.length;
      ids.set(k, i);
      nodes.push({ x, z, links: [] });
    }
    return i;
  };
  const link = (a: number, b: number, width: number) => {
    if (a === b || nodes[a].links.some((l) => l.to === b)) return;
    nodes[a].links.push({ to: b, width });
    nodes[b].links.push({ to: a, width });
  };
  const unlink = (a: number, b: number) => {
    nodes[a].links = nodes[a].links.filter((l) => l.to !== b);
    nodes[b].links = nodes[b].links.filter((l) => l.to !== a);
  };
  for (const r of lines) {
    for (let i = 0; i + 1 < r.line.length; i++) {
      const [a, b] = [r.line[i], r.line[i + 1]];
      if (!inside(a[0], a[1]) || !inside(b[0], b[1])) continue;
      link(node(a[0], a[1]), node(b[0], b[1]), r.width);
    }
  }
  const clearWay = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
    for (let k = 1; k < n; k++) if (!isClear(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
    return true;
  };
  // Dead ends: join each to the nearest point of a link it isn't on, splitting that link there.
  const ends = nodes.map((n, i) => (n.links.length === 1 ? i : -1)).filter((i) => i >= 0);
  for (const e of ends) {
    const p = nodes[e];
    let best: { a: number; b: number; x: number; z: number; t: number; d: number } | null = null;
    nodes.forEach((n, a) => {
      for (const l of n.links) {
        const b = l.to;
        if (b < a || a === e || b === e || p.links.some((q) => q.to === a || q.to === b)) continue;
        const c = closestOn(n.x, n.z, nodes[b].x, nodes[b].z, p.x, p.z);
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        if (d < CROWD.join && (!best || d < best.d)) best = { a, b, ...c, d };
      }
    });
    if (!best) continue;
    const { a, b, x, z, t } = best as { a: number; b: number; x: number; z: number; t: number };
    if (!clearWay(p.x, p.z, x, z)) continue;
    const width = nodes[a].links.find((l) => l.to === b)!.width;
    const L = Math.hypot(nodes[b].x - nodes[a].x, nodes[b].z - nodes[a].z);
    let m: number;
    if (t * L < 1) m = a;
    else if ((1 - t) * L < 1) m = b;
    else {
      m = nodes.length;
      nodes.push({ x, z, links: [] });
      unlink(a, b);
      link(a, m, width);
      link(m, b, width);
    }
    link(e, m, Math.min(width, p.links[0].width));
  }
  return { nodes };
}

/** How far in from the centreline a lane runs on a road this wide (0 on a footpath: walk down the middle). */
export function laneOffset(width: number): number {
  return Math.max(0, width / 2 - CROWD.laneIn);
}

/** The point to walk to at the end of the link from a to b: node b, moved sideways onto the walker's lane. */
export function lanePoint(g: WalkGraph, a: number, b: number, side: number, jitter: number): P2 {
  const [A, B] = [g.nodes[a], g.nodes[b]];
  const width = A.links.find((l) => l.to === b)?.width ?? 2;
  const L = Math.hypot(B.x - A.x, B.z - A.z) || 1;
  const [dx, dz] = [(B.x - A.x) / L, (B.z - A.z) / L];
  const off = Math.max(0, laneOffset(width) + jitter) * side;
  return [B.x - dz * off, B.z + dx * off]; // right of the way you're going is (-dz, dx)
}

/**
 * What a townsperson is doing. The keke passengers' states (fares.ts, crowdRiders.ts): `wait` standing by the road
 * for a keke (or just got out of one), `toKeke` walking to its door, `stepIn` / `stepOut` stepping up into the cab or
 * down out of it; on the seat itself they `sit`, are `seated` and are `rising` like anyone on a bench.
 */
export type AgentState = 'walk' | 'pause' | 'toSeat' | 'sitting' | 'seated' | 'rising' | 'rejoin' | 'wait' | 'toKeke' | 'stepIn' | 'stepOut';

export interface Agent {
  readonly id: number;
  /** Which body to wear (index into the view's models). */
  readonly model: number;
  x: number;
  y: number;
  z: number;
  /** Facing, as a three.js rotation.y (front is local -Z), like the player group. */
  yaw: number;
  readonly loco: Locomotion;
  state: AgentState;
  /** Walking the link from -> to. */
  from: number;
  to: number;
  /** Which side of the road (+1 right of the way they're going, -1 left), and a personal nudge to the lane. */
  side: number;
  jitter: number;
  gait: Gait;
  timer: number;
  seat: Seat | null;
  spot: Spot | null;
  settleFrom: { x: number; y: number; z: number; yaw: number };
  /** Seconds of making little headway. */
  stuck: number;
  /** For the body: seated (plays Sit) and scripted (being glided, don't read the movement as walking). */
  seated: boolean;
  scripted: boolean;
  /**
   * Somebody else (the fares) has them: they stay where they're told and aren't sent away however far the player
   * goes, and they don't get up from a seat by themselves. release() lets them go.
   */
  held: boolean;
  /** Asked to get up (leaveSeat) while still sitting down: they get up as soon as they're sat. */
  leaving: boolean;
  /** The way into (or out of) a vehicle seat: its door and where they stand inside. */
  way: Way | null;
}

/** What the crowd needs from the world. */
export interface CrowdWorld {
  graph: WalkGraph;
  /** Outdoor seats the crowd may use. */
  seats: readonly Seat[];
  /** Moves (x, z) by (dx, dz) with collision, as the player moves; returns true if anything stopped part of it. */
  move: (p: { x: number; z: number }, dx: number, dz: number, radius: number) => boolean;
  /** Whether a person of the crowd's radius fits at (x, z). */
  isClear: (x: number, z: number) => boolean;
}

/**
 * The townspeople round one point (the player). Each update moves everyone, sends away those who have fallen too
 * far behind, and brings new walkers in on the roads ahead and round about, and sitters onto seats coming into range.
 */
export class Crowd {
  readonly agents: Agent[] = [];
  private readonly world: CrowdWorld;
  private readonly rand: () => number;
  private readonly models: number;
  private readonly hips: (model: number) => { x: number; y: number; z: number };
  private nextId = 1;
  private started = false;
  /** Seats that came into range and were given (or not given) somebody; forgotten when out of range again. */
  private readonly rolled = new Set<Seat>();
  /** Link lengths, for picking a random point on the network weighted by length. */
  private readonly linkList: { a: number; b: number; len: number }[] = [];
  private totalLen = 0;
  /** Where the player is, so people step round them. */
  private readonly focus = { x: 0, z: 0 };

  constructor(world: CrowdWorld, opts: { seed?: number; models?: number; hips?: (model: number) => { x: number; y: number; z: number } } = {}) {
    this.world = world;
    this.rand = rng(opts.seed ?? 1);
    this.models = Math.max(1, opts.models ?? 1);
    this.hips = opts.hips ?? (() => DEFAULT_HIPS);
    world.graph.nodes.forEach((n, a) => {
      for (const l of n.links) {
        if (l.to < a) continue;
        const len = Math.hypot(world.graph.nodes[l.to].x - n.x, world.graph.nodes[l.to].z - n.z);
        this.linkList.push({ a, b: l.to, len });
        this.totalLen += len;
      }
    });
  }

  /** One step. `focus` is the player's position. Returns the agents that left this step (their seats are freed). */
  update(dt: number, focus: { x: number; z: number }): Agent[] {
    this.focus.x = focus.x;
    this.focus.z = focus.z;
    const gone: Agent[] = [];
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      if (!a.held && Math.hypot(a.x - focus.x, a.z - focus.z) > CROWD.despawn) {
        this.remove(i);
        gone.push(a);
      }
    }
    this.fillSeats();
    let walkers = 0;
    for (const a of this.agents) if (a.state !== 'seated' && a.state !== 'sitting') walkers++;
    // At the start fill the whole circle at once; after that a few tries a frame, so a spot with little road in
    // range (a dead end, the edge of the world) doesn't cost a long search every frame.
    let budget = this.started ? 12 : 400;
    while (walkers < CROWD.walkers && budget > 0) {
      const r = this.spawnWalker(this.started ? CROWD.spawnNear : 0, budget);
      budget -= r.tries;
      if (!r.ok) break;
      walkers++;
    }
    this.started = true;
    for (const a of this.agents) this.step(a, dt);
    return gone;
  }

  private remove(i: number): void {
    const a = this.agents[i];
    if (a.seat) taken.delete(a.seat);
    this.agents.splice(i, 1);
  }

  private make(x: number, z: number, from: number, to: number, model?: number): Agent {
    const r = this.rand;
    return {
      id: this.nextId++,
      model: model ?? Math.floor(r() * this.models),
      x,
      y: 0,
      z,
      yaw: 0,
      loco: { speed: 0, heading: 0 },
      state: 'walk',
      from,
      to,
      side: r() < 0.5 ? -1 : 1,
      jitter: (r() - 0.5) * 0.6,
      gait: r() < CROWD.jogChance ? 'jog' : 'walk',
      timer: 0,
      seat: null,
      spot: null,
      settleFrom: { x: 0, y: 0, z: 0, yaw: 0 },
      stuck: 0,
      seated: false,
      scripted: false,
      held: false,
      leaving: false,
      way: null,
    };
  }

  // --- keke passengers (crowdRiders.ts) ---------------------------------------------------------------------------

  /**
   * Somebody waiting for a keke (or for you) at (x, z), or the nearest clear point within a metre or so, facing
   * (faceX, faceZ): held, so they stay there. `wants` picks which bodies will do (a woman's, say). Null if there's
   * no room.
   */
  placeWaiting(x: number, z: number, faceX: number, faceZ: number, wants?: (model: number) => boolean): Agent | null {
    const p = this.clearNear(x, z);
    if (!p) return null;
    const n = this.nearestNode(p.x, p.z);
    const fit = wants ? [...Array(this.models).keys()].filter(wants) : [];
    const a = this.make(p.x, p.z, n, n, fit.length ? fit[Math.floor(this.rand() * fit.length)] : undefined);
    a.state = 'wait';
    a.held = true;
    a.yaw = a.loco.heading = yawToward(faceX - p.x, faceZ - p.z);
    this.agents.push(a);
    return a;
  }

  /**
   * Sends somebody to sit in `seat`: a vehicle's by its nearer clear door, stepping up into the cab, any other as
   * they'd go to a bench. The seat is theirs at once. False if it's taken or there's no way to it.
   */
  boardSeat(a: Agent, seat: Seat): boolean {
    if (a.seat || taken.has(seat)) return false;
    const b = boardingOf(seat);
    if (b) {
      const way = chooseWay(b, a.x, a.z, (x, z) => this.world.isClear(x, z));
      if (!way) return false;
      a.way = way;
      a.state = 'toKeke';
    } else {
      const spot = standSpot(seat, (x, z) => this.world.isClear(x, z));
      if (!spot) return false;
      a.spot = spot;
      a.state = 'toSeat';
    }
    taken.add(seat);
    a.seat = seat;
    a.timer = 20;
    a.stuck = 0;
    a.leaving = false;
    return true;
  }

  /** Gets somebody up from their seat (out of a vehicle by a clear door); held, they then stand and wait ('wait'). */
  leaveSeat(a: Agent): void {
    if (a.state === 'toKeke' || a.state === 'toSeat') {
      this.freeSeat(a);
      a.state = a.held ? 'wait' : 'rejoin';
      if (!a.held) this.rejoin(a);
    } else if (a.seat) a.leaving = true; // seated (or still sitting down): up as soon as they can
  }

  /** Lets go of somebody held: they give up any seat they were heading for, get out of any they're in, and walk on. */
  release(a: Agent): void {
    a.held = false;
    if (a.state === 'toKeke' || a.state === 'toSeat') this.giveUpSeat(a);
    else if (a.seat) a.leaving = true;
  }

  private freeSeat(a: Agent): void {
    if (a.seat) taken.delete(a.seat);
    a.seat = null;
    a.spot = null;
    a.way = null;
  }

  /** (x, z) if somebody fits there, else the nearest point that fits within about a metre, or null. */
  private clearNear(x: number, z: number): { x: number; z: number } | null {
    for (const r of [0, 0.4, 0.8, 1.2]) {
      for (let k = 0; k < (r ? 8 : 1); k++) {
        const [px, pz] = [x + r * Math.cos((k * Math.PI) / 4), z + r * Math.sin((k * Math.PI) / 4)];
        if (this.world.isClear(px, pz) && !this.agents.some((o) => Math.hypot(o.x - px, o.z - pz) < 2 * CROWD.radius)) return { x: px, z: pz };
      }
    }
    return null;
  }

  /** On a moving seat (a keke's), the seated go where it goes. */
  private followSeat(a: Agent): void {
    const s = a.seat!;
    const p = seatedRoot(s, this.hips(a.model));
    a.x = p.x;
    a.y = p.y;
    a.z = p.z;
    a.yaw = s.yaw;
    a.loco.heading = s.yaw;
  }

  /** The links that pass within CROWD.spawnFar of the focus, refreshed once it has moved 5 m. */
  private inRange(): { links: { a: number; b: number; len: number }[]; total: number } {
    const f = this.focus;
    const c = this.near;
    if (c && Math.hypot(c.x - f.x, c.z - f.z) < 5) return c;
    const n = this.world.graph.nodes;
    const links = this.linkList.filter((l) => {
      const p = closestOn(n[l.a].x, n[l.a].z, n[l.b].x, n[l.b].z, f.x, f.z);
      return Math.hypot(p.x - f.x, p.z - f.z) < CROWD.spawnFar;
    });
    this.near = { x: f.x, z: f.z, links, total: links.reduce((s, l) => s + l.len, 0) };
    return this.near;
  }

  private near: { x: number; z: number; links: { a: number; b: number; len: number }[]; total: number } | null = null;

  /**
   * A new walker at a random clear point of the network between `near` and CROWD.spawnFar from the focus, in at
   * most `budget` tries. Says whether it found one, and how many tries it took.
   */
  private spawnWalker(near: number, budget: number): { ok: boolean; tries: number } {
    const g = this.world.graph;
    const { links, total } = this.inRange();
    let tries = 0;
    while (tries < Math.min(budget, 40) && links.length) {
      tries++;
      let pick = this.rand() * total;
      let l = links[links.length - 1];
      for (const c of links) {
        if (pick < c.len) {
          l = c;
          break;
        }
        pick -= c.len;
      }
      const [from, to] = this.rand() < 0.5 ? [l.a, l.b] : [l.b, l.a];
      const t = this.rand();
      const [A, B] = [g.nodes[from], g.nodes[to]];
      const a = this.make(0, 0, from, to);
      // On the lane: the line from the lane point at `from` (walking the other way) to the one at `to`.
      const [ex, ez] = lanePoint(g, from, to, a.side, a.jitter);
      const [sx, sz] = [ex - (B.x - A.x), ez - (B.z - A.z)];
      const [x, z] = [sx + (ex - sx) * t, sz + (ez - sz) * t];
      const d = Math.hypot(x - this.focus.x, z - this.focus.z);
      if (d < near || d > CROWD.spawnFar || !this.world.isClear(x, z) || this.crowded(x, z, null)) continue;
      a.x = x;
      a.z = z;
      a.loco.heading = Math.atan2(-(B.x - A.x), -(B.z - A.z));
      a.yaw = a.loco.heading;
      this.agents.push(a);
      return { ok: true, tries };
    }
    return { ok: false, tries: Math.max(1, tries) };
  }

  /** Somebody (or the player) within the personal distance of (x, z), other than `me`. */
  private crowded(x: number, z: number, me: Agent | null): boolean {
    if (Math.hypot(x - this.focus.x, z - this.focus.z) < CROWD.personal) return true;
    return this.agents.some((o) => o !== me && Math.hypot(o.x - x, o.z - z) < CROWD.personal);
  }

  /** Seats coming into range get somebody on them by chance; seats going out of range are forgotten. */
  private fillSeats(): void {
    let seated = this.agents.filter((a) => a.state === 'seated' || a.state === 'sitting').length;
    for (const s of this.world.seats) {
      const d = Math.hypot(s.x - this.focus.x, s.z - this.focus.z);
      if (d > CROWD.seatRange) {
        this.rolled.delete(s);
        continue;
      }
      if (this.rolled.has(s)) continue;
      this.rolled.add(s);
      // Not right next to the player as they arrive (nobody pops into a seat in plain view), and not taken.
      if (seated >= CROWD.seated || taken.has(s) || (this.started && d < CROWD.spawnNear) || this.rand() >= CROWD.seatChance) continue;
      const a = this.make(s.x, s.z, this.nearestNode(s.x, s.z), -1);
      a.to = a.from;
      this.seatAgent(a, s);
      a.timer = 40 + this.rand() * 200;
      this.agents.push(a);
      seated++;
    }
  }

  private seatAgent(a: Agent, s: Seat): void {
    taken.add(s);
    a.seat = s;
    const p = seatedRoot(s, this.hips(a.model));
    a.x = p.x;
    a.y = p.y;
    a.z = p.z;
    a.yaw = s.yaw;
    a.loco.heading = s.yaw;
    a.loco.speed = 0;
    a.state = 'seated';
    a.seated = true;
    a.scripted = true;
  }

  private nearestNode(x: number, z: number): number {
    let best = 0;
    let bd = Infinity;
    this.world.graph.nodes.forEach((n, i) => {
      if (!n.links.length) return;
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  private step(a: Agent, dt: number): void {
    a.timer -= dt;
    switch (a.state) {
      case 'walk': {
        const [tx, tz] = lanePoint(this.world.graph, a.from, a.to, a.side, a.jitter);
        if (Math.hypot(tx - a.x, tz - a.z) < 0.9) this.arrive(a);
        else this.walkTo(a, tx, tz, a.gait, dt);
        break;
      }
      case 'pause':
        this.walkTo(a, a.x, a.z, 'walk', dt); // slow to a stop and stand
        if (a.timer <= 0) a.state = 'walk';
        break;
      case 'toSeat': {
        const sp = a.spot!;
        if (Math.hypot(sp.x - a.x, sp.z - a.z) < 0.2) this.startSettle(a, 'sitting');
        else if (a.timer <= 0 || a.stuck > 1.5) this.giveUpSeat(a);
        else this.walkTo(a, sp.x, sp.z, 'walk', dt);
        break;
      }
      case 'sitting':
      case 'rising':
      case 'stepIn':
      case 'stepOut':
        this.settle(a);
        break;
      case 'seated':
        if (boardingOf(a.seat!)) this.followSeat(a);
        if (a.leaving || (!a.held && a.timer <= 0)) this.stand(a);
        break;
      case 'wait':
        if (!a.held) this.rejoin(a);
        else this.walkTo(a, a.x, a.z, 'walk', dt); // come to a stop and stand
        break;
      case 'toKeke': {
        const b = boardingOf(a.seat!)!;
        const door = onCarrier3(b.carrier, a.way!.door.x, 0, a.way!.door.z);
        if (Math.hypot(door.x - a.x, door.z - a.z) < 0.25) this.startSettle(a, 'stepIn');
        else if (a.stuck > 1.5) {
          // Something's in the way: try the other door.
          const other = b.ways.find((w) => w.door.x !== a.way!.door.x && this.world.isClear(onCarrier3(b.carrier, w.door.x, 0, w.door.z).x, onCarrier3(b.carrier, w.door.x, 0, w.door.z).z));
          if (other) a.way = other;
          a.stuck = 0;
        } else this.walkTo(a, door.x, door.z, 'walk', dt, false);
        break;
      }
      case 'rejoin': {
        const n = this.world.graph.nodes[a.to];
        if (Math.hypot(n.x - a.x, n.z - a.z) < 1.5) {
          a.state = 'walk';
          this.arrive(a);
        } else if (a.stuck > 1.5) {
          a.to = this.otherNode(a);
          a.stuck = 0;
        } else this.walkTo(a, n.x, n.z, 'walk', dt);
        break;
      }
    }
  }

  /** At the end of a link: maybe stop, maybe go and sit down, then on along another link (back only at a dead end). */
  private arrive(a: Agent): void {
    const g = this.world.graph;
    const here = a.to;
    const links = g.nodes[here].links;
    const onward = links.filter((l) => l.to !== a.from);
    const next = (onward.length ? onward : links)[Math.floor(this.rand() * (onward.length || links.length))];
    a.from = here;
    a.to = next ? next.to : a.from;
    if (this.rand() < CROWD.sitChance && this.tryToSit(a)) return;
    if (this.rand() < CROWD.pauseChance) {
      a.state = 'pause';
      a.timer = 2 + this.rand() * 6;
    }
  }

  /** Heads for the nearest free seat within 12 m that has a clear place to stand by it. */
  private tryToSit(a: Agent): boolean {
    let best: Seat | null = null;
    let bd = 12;
    for (const s of this.world.seats) {
      if (taken.has(s)) continue;
      const d = Math.hypot(s.x - a.x, s.z - a.z);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    if (!best) return false;
    const spot = standSpot(best, (x, z) => this.world.isClear(x, z));
    if (!spot) return false;
    taken.add(best);
    a.seat = best;
    a.spot = spot;
    a.state = 'toSeat';
    a.timer = 15;
    a.stuck = 0;
    return true;
  }

  private giveUpSeat(a: Agent): void {
    this.freeSeat(a);
    // Somebody held (waiting for a keke, or for you) goes back to waiting; anyone else walks on.
    if (a.held) a.state = 'wait';
    else this.rejoin(a);
  }

  private rejoin(a: Agent): void {
    a.state = 'rejoin';
    a.from = a.to = this.nearestNode(a.x, a.z);
    a.stuck = 0;
  }

  /** Another node near the agent than the one it's stuck trying to reach. */
  private otherNode(a: Agent): number {
    const links = this.world.graph.nodes[a.to].links;
    return links.length ? links[Math.floor(this.rand() * links.length)].to : a.to;
  }

  private stand(a: Agent): void {
    const s = a.seat!;
    const b = boardingOf(s);
    if (b) {
      // Out of a vehicle by the nearer door that's clear (of things and of people).
      const way = chooseWay(b, a.x, a.z, (x, z) => this.world.isClear(x, z) && !this.agents.some((o) => o !== a && !o.scripted && Math.hypot(o.x - x, o.z - z) < 2 * CROWD.radius));
      if (!way) {
        a.timer = 1; // somebody's in the way: try again in a moment
        return;
      }
      a.way = way;
      a.leaving = false;
      this.startSettle(a, 'rising');
      return;
    }
    const spot = standSpot(s, (x, z) => this.world.isClear(x, z) && !this.crowded(x, z, a));
    if (!spot) {
      a.timer = 3; // somebody's in the way: try again in a moment
      return;
    }
    a.spot = spot;
    a.leaving = false;
    this.startSettle(a, 'rising');
  }

  private startSettle(a: Agent, state: 'sitting' | 'rising' | 'stepIn' | 'stepOut'): void {
    a.settleFrom = { x: a.x, y: a.y, z: a.z, yaw: a.yaw };
    a.state = state;
    a.timer = state === 'stepIn' || state === 'stepOut' ? STEP : SETTLE;
    a.loco.speed = 0;
    a.scripted = true;
    a.seated = state === 'sitting';
  }

  /**
   * Where a glide ends: on the seat (sitting); standing in the cab in front of it (stepping in, or rising from a
   * vehicle seat); down at its door (stepping out); or at the spot beside a bench (rising from one).
   */
  private glideTarget(a: Agent): { x: number; y: number; z: number; yaw: number } {
    const s = a.seat!;
    if (a.state === 'sitting') return { ...seatedRoot(s, this.hips(a.model)), yaw: s.yaw };
    const b = boardingOf(s);
    if (b && a.way) {
      const feet = onCarrier3(b.carrier, a.way.feet.x, b.floor, a.way.feet.z);
      if (a.state !== 'stepOut') return { ...feet, yaw: s.yaw };
      const door = onCarrier3(b.carrier, a.way.door.x, 0, a.way.door.z);
      return { ...door, yaw: yawToward(door.x - feet.x, door.z - feet.z) };
    }
    return { x: a.spot!.x, y: 0, z: a.spot!.z, yaw: a.spot!.yaw };
  }

  /**
   * Glides between the seat and the spot by it while the body blends in or out of the seated pose; for a vehicle,
   * from its door up into the cab and onto the seat, and back down. Targets are worked out afresh each frame, so
   * a vehicle that moves takes them along.
   */
  private settle(a: Agent): void {
    const k = Math.min(1, 1 - a.timer / (a.state === 'stepIn' || a.state === 'stepOut' ? STEP : SETTLE));
    const e = k * k * (3 - 2 * k);
    const s = a.seat!;
    const to = this.glideTarget(a);
    const f = a.settleFrom;
    a.x = f.x + (to.x - f.x) * e;
    a.y = f.y + (to.y - f.y) * e;
    a.z = f.z + (to.z - f.z) * e;
    a.yaw = f.yaw + angleTo(f.yaw, to.yaw) * e;
    if (k < 1) return;
    const vehicle = !!boardingOf(s);
    switch (a.state) {
      case 'stepIn':
        this.startSettle(a, 'sitting');
        return;
      case 'sitting':
        a.state = 'seated';
        // Somebody let go on the way in gets straight out of a vehicle again.
        a.timer = vehicle && !a.held ? 0 : 20 + this.rand() * 100;
        return;
      case 'rising':
        if (vehicle) {
          this.startSettle(a, 'stepOut');
          return;
        }
        break;
    }
    // On the ground again.
    this.freeSeat(a);
    a.loco.heading = a.yaw;
    a.scripted = false;
    a.y = 0;
    if (a.held) a.state = 'wait';
    else this.rejoin(a);
  }

  /**
   * Walks towards (tx, tz) with momentum and collision, stepping round the player and other people: a push away
   * from anyone within the personal distance, stronger the closer they are, added to the way they want to go.
   */
  private walkTo(a: Agent, tx: number, tz: number, gait: Gait, dt: number, shy = true): void {
    let [ix, iz] = [tx - a.x, tz - a.z];
    const len = Math.hypot(ix, iz);
    if (len < 0.05) [ix, iz] = [0, 0];
    else [ix, iz] = [ix / len, iz / len];
    if (len >= 0.05) {
      const [wx, wz] = [ix, iz]; // the way they want to go
      let [sx, sz] = [0, 0];
      const push = (ox: number, oz: number, reach: number) => {
        const [dx, dz] = [a.x - ox, a.z - oz];
        const d = Math.hypot(dx, dz);
        if (d >= reach || d < 1e-6) return;
        const w = (reach - d) / reach;
        // Away from them, plus a step to their own right, so two people meeting head on pass each other.
        sx += (dx / d) * w * 1.5 - wz * w * 0.6; // right of (wx, wz) is (-wz, wx)
        sz += (dz / d) * w * 1.5 + wx * w * 0.6;
      };
      // Not shy of the player when walking up to the keke they're driving.
      if (shy) push(this.focus.x, this.focus.z, CROWD.personal + 0.4);
      for (const o of this.agents) if (o !== a && o.state !== 'seated' && !o.scripted) push(o.x, o.z, CROWD.personal);
      [ix, iz] = [wx + sx, wz + sz];
      const l2 = Math.hypot(ix, iz);
      if (l2 > 1e-6) [ix, iz] = [ix / l2, iz / l2];
    }
    const want = len < 0.05 ? null : { x: ix, z: iz, gait };
    const m = stepLocomotion(a.loco, want, dt);
    const p = { x: a.x, z: a.z };
    this.world.move(p, m.dx, m.dz, CROWD.radius);
    const moved = Math.hypot(p.x - a.x, p.z - a.z);
    const meant = Math.hypot(m.dx, m.dz);
    a.stuck = want && meant > 1e-4 && moved < 0.3 * meant ? a.stuck + dt : Math.max(0, a.stuck - dt);
    a.x = p.x;
    a.z = p.z;
    a.yaw = a.loco.heading;
    if (a.state === 'walk' && a.stuck > 1.5) {
      // Turn back the way they came.
      [a.from, a.to] = [a.to, a.from];
      a.stuck = 0;
    }
  }
}

/**
 * Keeps the player out of the townspeople: if a move would end closer than the two radii to somebody, the part of
 * the move towards them is taken off, so the player slides round people instead of through them.
 */
export function slideRound(from: { x: number; z: number }, dx: number, dz: number, radius: number, people: readonly { x: number; z: number }[], theirs = CROWD.radius): [number, number] {
  for (const o of people) {
    const [nx, nz] = [from.x + dx - o.x, from.z + dz - o.z];
    const d = Math.hypot(nx, nz);
    const min = radius + theirs;
    if (d >= min || d < 1e-9) continue;
    const [ux, uz] = [nx / d, nz / d];
    const into = dx * ux + dz * uz; // negative: moving towards them
    if (into < 0) {
      dx -= into * ux;
      dz -= into * uz;
    }
  }
  return [dx, dz];
}

/**
 * The crowd's view of the game world: the walking network from the roads (`lines`, grounds.ts allRoads), the seats
 * outdoors (nobody wanders into houses yet), and the player's own collision. Outdoors only: a point inside a
 * building doesn't count as clear, so nobody is sent to stand in a doorway.
 */
export function crowdWorld(world: WorldInfo, lines: readonly WalkLine[]): CrowdWorld {
  const b = world.bounds;
  const r = CROWD.radius;
  const inside = (x: number, z: number) => x > b.minX + 1 && x < b.maxX - 1 && z > b.minZ + 1 && z < b.maxZ - 1;
  const isClear = (x: number, z: number) =>
    inside(x, z) && !overlapsAny(x, z, r, world.colliders) && !world.walls.overlaps(x, z, r) && world.indoors(x, z) === null;
  return {
    graph: buildWalkGraph(lines, inside, isClear),
    // Not a keke's seats: a seated townsperson stays where they sat down, and a keke drives off (boarding is for later).
    seats: world.seats.filter((s) => world.indoors(s.x, s.z) === null && !boardingOf(s)),
    move: (p, dx, dz, radius) => moveWithCollision(p, dx, dz, radius, world.colliders, world.bounds, world.walls),
    isClear,
  };
}
