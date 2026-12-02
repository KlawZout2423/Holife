// Townspeople: students, workers and vendors who walk the roads and paths round the player, stop now and then, sit
// on the benches, stools and chairs outside, and get up and move on. Pure simulation, with no three.js: it moves
// plain agents with the same locomotion (stepLocomotion) and collision as the player, and crowdView.ts draws them.
// The same agents could later be driven by the network for other players.
//
// Where people walk: along the road and path network (OSM and the hand-built approach). Beside a road that traffic
// drives (a carriageway), on its sidewalk or verge, off the tarmac, wherever that is clear, and only at the very edge
// of the road where something stands right up to it; down a footpath, on a lane near one edge. Roads are kept clear of
// buildings, stalls, walls and trees, and a verge is only walked where it is clear too, so a lane is a clear line to
// walk; anything left in the way is handled like the player handles it (slide along it), and someone who still gets
// stuck turns back.
import { CROWD_REACTIONS, GESTURE_SECONDS } from './bodyEmotes.ts';
import { moveWithCollision, overlapsAny, type Rect } from './collision.ts';
import { angleTo, stepLocomotion, type Gait, type Locomotion } from './locomotion.ts';
import type { EmoteId } from './network/socialProtocol.ts';
import { genericSeats, rosterFor, type Role, type Roster } from './routine.ts';
import { boardingOf, chooseWay, onCarrier3, riders, seatedRoot, standSpot, taken, yawToward, type Seat, type Spot, type Way } from './seating.ts';
import type { WorldInfo } from './world.ts';
// The role annotations live with the bodies in crowdView.ts. That module imports `rng` and Agent from here, but only
// uses them at call time, so the cycle is safe: allowedModels reads CROWD_MODELS when a spawn asks, never at load.
import { CROWD_MODELS } from './crowdView.ts';

export type P2 = [number, number];

/** The roles in the fixed order the roster is filled, students giving way first (routine.ts cap). */
export const ROLES: readonly Role[] = ['student', 'footballer', 'staff', 'guard', 'keke-rider'];

/** Which body indices may be worn by `role`, from the annotations on CROWD_MODELS (a body can serve two roles). */
export function allowedModels(role: Role): number[] {
  const out: number[] = [];
  CROWD_MODELS.forEach((m, i) => {
    const r = m.role;
    if (Array.isArray(r) ? r.includes(role) : r === role) out.push(i);
  });
  return out;
}

/** A road or path to walk along: its centreline and width (grounds.ts RoadLine). */
export interface WalkLine {
  line: readonly P2[];
  width: number;
  /** Traffic drives on it: people walk beside it, not on it. */
  carriageway?: boolean;
}

export interface WalkLink {
  to: number;
  /** Width of the road this link runs along. */
  width: number;
  carriageway?: boolean;
  /** How far from the centreline the lanes run, right and left of the way to `to` (laneOffsets), in metres. */
  right: number;
  left: number;
}

export interface WalkGraph {
  /** `piece`: a point partway along a carriageway, where it was cut into CROWD.piece lengths (not a junction or bend). */
  nodes: { x: number; z: number; links: WalkLink[]; piece?: boolean }[];
}

/** [guess] how the crowd behaves. */
export const CROWD = {
  walkers: 22, // people walking round the player at any time
  seated: 10, // at most this many sitting outside round the player
  spawnNear: 60, // m: later walkers appear near the draw edge, not where the player can see them pop in (anywhere at the start) ...
  spawnFar: 74, // ... and at most this far (inside CrowdView's draw range: nobody exists unseen)
  despawn: 80, // m: and go once this far, just past the draw range
  seatRange: 60, // m: seats this close may have somebody on them
  seatChance: 0.35, // of a seat coming into range having somebody on it
  laneIn: 0.9, // m: a lane down a footpath runs this far in from its edge
  verges: [1.2, 0.8, 0.5], // m past a carriageway's edge for its lane, the first that's clear: the sidewalk or verge
  piece: 10, // m: a carriageway is cut into lengths this long at most, each with the lanes its own verges have room for
  edgeIn: 0.5, // m in from a carriageway's edge, where nothing beside it is clear
  jitter: 0.3, // m: each person walks up to this much either side of their lane
  join: 6, // m: a dead end of the road network this close to another road is joined to it
  radius: 0.3, // m: a townsperson's collision radius (the player is 0.35)
  personal: 1.1, // m: people keep at least this far apart where they can
  look: 12, // m: a held body faces the player/customer this close, else its next waypoint
  pauseChance: 0.06, // at each junction or bend: stop for a few seconds
  sitChance: 0.25, // at each junction or bend with a free seat within 12 m: go and sit on it
  jogChance: 0.08, // of a walker jogging rather than walking
};

/** A vehicle on the move: where it is, which way it faces (+z at yaw 0, as a keke) and its speed along that, m/s. */
export interface Mover {
  x: number;
  z: number;
  yaw: number;
  speed: number;
}

/** [guess] How people keep out of a moving keke's way. */
export const TRAFFIC = {
  moving: 0.5, // m/s: slower than this it's just creeping, not coming
  look: 3, // s: a keke this far off in time is coming
  behind: 3, // m: and it's still about until it's this far past
  clear: 1.6, // m: out of its path: half a keke (0.65), a person (0.3) and room to spare
  kerb: 1.2, // m: within this much more, they don't step towards its path
};

/** [guess] Acting a clip out (bodyEmotes.ts): stopping at a stall, flinching from a keke. */
export const ACTING = {
  browse: 2, // m: passing this close to a produce stall ...
  browseChance: 0.35, // ... they may stop and pick over the fruit (once per stall they pass)
  flinchSpeed: 4, // m/s: a keke this fast going right past somebody standing ...
  flinchSide: TRAFFIC.clear + TRAFFIC.kerb, // ... this close to its path ...
  flinchAlong: 1.5, // ... and this close to level with them makes them step back
  flinchAgain: 10, // s before the same person flinches again
  turn: 6, // rad/s: turning to face what they're acting at
};

/** The states somebody standing or walking about is in: they can stop and act a clip out. */
const ON_FOOT: ReadonlySet<AgentState> = new Set<AgentState>(['walk', 'pause', 'wait', 'toGoal', 'rejoin']);

/** Metres from (x, z) to the nearest point of a rectangle (0 inside it). */
function toRect(r: Rect, x: number, z: number): number {
  return Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));
}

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
 * them (a carriageway's cut into CROWD.piece lengths, so its lanes can follow the room beside it), and each dead end
 * joined to the nearest other road within CROWD.join where the way across is clear (the hand-built roads meet the OSM
 * ones without sharing a point). Only links with both ends in `inside` are kept. Each link's lanes (laneOffsets) are
 * worked out last.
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
  const link = (a: number, b: number, width: number, carriageway = false) => {
    if (a === b || nodes[a].links.some((l) => l.to === b)) return;
    nodes[a].links.push({ to: b, width, carriageway, right: 0, left: 0 });
    nodes[b].links.push({ to: a, width, carriageway, right: 0, left: 0 });
  };
  const unlink = (a: number, b: number) => {
    nodes[a].links = nodes[a].links.filter((l) => l.to !== b);
    nodes[b].links = nodes[b].links.filter((l) => l.to !== a);
  };
  for (const r of lines) {
    for (let i = 0; i + 1 < r.line.length; i++) {
      const [a, b] = [r.line[i], r.line[i + 1]];
      if (!inside(a[0], a[1]) || !inside(b[0], b[1])) continue;
      const n = r.carriageway ? Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / CROWD.piece) : 1;
      let prev = node(a[0], a[1]);
      for (let k = 1; k <= n; k++) {
        let next: number;
        if (k === n) next = node(b[0], b[1]);
        else {
          next = node(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n);
          if (nodes[next].links.length === 0) nodes[next].piece = true;
        }
        link(prev, next, r.width, r.carriageway);
        prev = next;
      }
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
    const { width, carriageway } = nodes[a].links.find((l) => l.to === b)!;
    const L = Math.hypot(nodes[b].x - nodes[a].x, nodes[b].z - nodes[a].z);
    let m: number;
    if (t * L < 1) m = a;
    else if ((1 - t) * L < 1) m = b;
    else {
      m = nodes.length;
      nodes.push({ x, z, links: [] });
      unlink(a, b);
      link(a, m, width, carriageway);
      link(m, b, width, carriageway);
    }
    link(e, m, Math.min(width, p.links[0].width));
  }
  // The lanes either side of every link, now that the network is whole.
  nodes.forEach((n, a) => {
    for (const l of n.links) {
      if (l.to < a) continue;
      const back = nodes[l.to].links.find((q) => q.to === a)!;
      const [right, left] = laneOffsets(n, nodes[l.to], l.width, !!l.carriageway, isClear);
      [l.right, l.left, back.right, back.left] = [right, left, left, right];
    }
  });
  return { nodes };
}

/**
 * How far from the centreline the lanes run on the right and the left of the way from A to B. Down a footpath, in from
 * its edges (laneOffset). Beside a carriageway, on the verge: the first of CROWD.verges past the edge where the whole
 * lane is clear for somebody walking a little wide of it, else just in from the road's edge.
 */
function laneOffsets(A: { x: number; z: number }, B: { x: number; z: number }, width: number, carriageway: boolean, isClear: (x: number, z: number) => boolean): [number, number] {
  if (!carriageway) return [laneOffset(width), laneOffset(width)];
  const L = Math.hypot(B.x - A.x, B.z - A.z) || 1;
  const [dx, dz] = [(B.x - A.x) / L, (B.z - A.z) / L];
  const steps = Math.ceil(L / 0.5);
  const clearAt = (off: number) => {
    for (let k = 0; k <= steps; k++) {
      const t = (k / steps) * L;
      if (!isClear(A.x + dx * t - dz * off, A.z + dz * t + dx * off)) return false; // right of the way is (-dz, dx)
    }
    return true;
  };
  const side = (s: number) => {
    for (const v of CROWD.verges) if (clearAt((width / 2 + v + CROWD.jitter) * s)) return width / 2 + v;
    return Math.max(0, width / 2 - CROWD.edgeIn);
  };
  return [side(1), side(-1)];
}

/** How far in from the centreline a lane runs on a road this wide (0 on a footpath: walk down the middle). */
export function laneOffset(width: number): number {
  return Math.max(0, width / 2 - CROWD.laneIn);
}

/** The point to walk to at the end of the link from a to b: node b, moved sideways onto the walker's lane. */
export function lanePoint(g: WalkGraph, a: number, b: number, side: number, jitter: number): P2 {
  const [A, B] = [g.nodes[a], g.nodes[b]];
  const link = A.links.find((l) => l.to === b);
  const lane = link ? (side > 0 ? link.right : link.left) : laneOffset(2);
  const L = Math.hypot(B.x - A.x, B.z - A.z) || 1;
  const [dx, dz] = [(B.x - A.x) / L, (B.z - A.z) / L];
  const off = Math.max(0, lane + jitter) * side;
  return [B.x - dz * off, B.z + dx * off]; // right of the way you're going is (-dz, dx)
}

/**
 * What a townsperson is doing. The keke passengers' states (fares.ts, crowdRiders.ts): `wait` standing by the road
 * for a keke (or just got out of one), `toKeke` walking to its door, `stepIn` / `stepOut` stepping up into the cab or
 * down out of it; on the seat itself they `sit`, are `seated` and are `rising` like anyone on a bench.
 */
export type AgentState = 'walk' | 'pause' | 'toSeat' | 'sitting' | 'seated' | 'rising' | 'rejoin' | 'wait' | 'toKeke' | 'stepIn' | 'stepOut' | 'toGoal';

export interface Agent {
  readonly id: number;
  /** Which body to wear (index into the view's models). */
  readonly model: number;
  /** The day/night job this body is doing (routine.ts); absent for the crowd before clocks or callers claim roles. */
  role?: Role;
  /** Whether a footballer-role body is actually in kit. Off for the casual student body used between drills. */
  kit?: boolean;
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
  /** A fixed look (a seed for outfits.ts pickLook) for somebody who looks the same each time they're about (cast.ts), else null. */
  look: number | null;
  /** On their way somewhere (sendTo): the nodes still ahead, then the point it ends at (state 'toGoal' for the last bit). */
  route: number[] | null;
  goal: { x: number; z: number } | null;
  /** The baked clip they were last asked to act out (bodyEmotes.ts), or null; `acts` counts them, so the view can tell a new one. */
  act: string | null;
  acts: number;
  /** Seconds still to stand while acting, and what they turn to face meanwhile. */
  still: number;
  face: { x: number; z: number } | null;
  /** Seconds before they can flinch from a keke again, and the produce stall they last passed. */
  flinch: number;
  browsed: Rect | null;
}

/**
 * The shortest way along the walking network from node `from` to node `to` (A*, as the crow flies for the guess),
 * both ends included; null if they aren't joined.
 */
export function findPath(g: WalkGraph, from: number, to: number): number[] | null {
  const n = g.nodes;
  if (!n[from] || !n[to]) return null;
  if (from === to) return [from];
  const h = (i: number) => Math.hypot(n[i].x - n[to].x, n[i].z - n[to].z);
  const cost = new Map<number, number>([[from, 0]]);
  const prev = new Map<number, number>();
  const done = new Set<number>();
  // A binary heap of [estimate, node].
  const heap: [number, number][] = [[h(from), from]];
  const push = (e: [number, number]) => {
    heap.push(e);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [, i] = pop();
    if (i === to) {
      const path = [to];
      while (path[0] !== from) path.unshift(prev.get(path[0])!);
      return path;
    }
    if (done.has(i)) continue;
    done.add(i);
    const c = cost.get(i)!;
    for (const l of n[i].links) {
      const nc = c + Math.hypot(n[l.to].x - n[i].x, n[l.to].z - n[i].z);
      if (nc < (cost.get(l.to) ?? Infinity)) {
        cost.set(l.to, nc);
        prev.set(l.to, i);
        push([nc + h(l.to), l.to]);
      }
    }
  }
  return null;
}

/** The nearest joined-up node to (x, z), or node 0 if the graph has no links (as for the crowd itself). */
export function nearestNode(g: WalkGraph, x: number, z: number): number {
  let best = 0;
  let bd = Infinity;
  g.nodes.forEach((n, i) => {
    if (!n.links.length) return;
    const d = Math.hypot(n.x - x, n.z - z);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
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
  /** Produce stalls (market.ts umbrellas) and shop counters passers-by may stop at to pick over the fruit. */
  stalls?: readonly Rect[];
  /** Indoor floors, for held role agents placed directly (the outdoor graph never leads inside). */
  indoors?: WorldInfo['indoors'];
  /** Height of the walkable surface, used to check an indoor stand point sits on its floor. */
  ground?: WorldInfo['ground'];
  /** Whether a body fits at an indoor point, checked against colliders, walls and bounds. */
  isClearIndoors?: (x: number, z: number) => boolean;
}

/**
 * The townspeople round one point (the player). Each update moves everyone, sends away those who have fallen too
 * far behind, and brings new walkers in on the roads ahead and round about, and sitters onto seats coming into range.
 */
export class Crowd {
  readonly agents: Agent[] = [];
  private readonly world: CrowdWorld;
  private readonly rand: () => number;
  /** For acting clips out: its own stream, so who walks and sits where is the same with or without it. */
  private readonly actRand: () => number;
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
    this.actRand = rng(((opts.seed ?? 1) * 7919 + 17) | 0);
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

  /** Whether a body can stand at (x, z) on the same clear ground this crowd walks on. */
  canStand(x: number, z: number): boolean {
    return this.world.isClear(x, z);
  }

  /** Vehicles on the move this step (Crowd.update), which people keep out of the way of. */
  private traffic: readonly Mover[] = [];

  /**
   * One step. `focus` is the player's position; `traffic` the vehicles moving round them. Returns the agents that left
   * this step (their seats are freed).
   */
  update(dt: number, focus: { x: number; z: number }, traffic: readonly Mover[] = [], hours?: number): Agent[] {
    this.focus.x = focus.x;
    this.focus.z = focus.z;
    this.traffic = traffic;
    // No hour: exactly the old crowd, so existing callers and tests are untouched.
    const roster = hours === undefined ? null : rosterFor(hours, focus);
    const gone: Agent[] = [];
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      if (!a.held && Math.hypot(a.x - focus.x, a.z - focus.z) > CROWD.despawn) {
        this.remove(i);
        gone.push(a);
      }
    }
    this.fillSeats(roster);
    let walkers = 0;
    for (const a of this.agents) if (a.state !== 'seated' && a.state !== 'sitting') walkers++;
    // At the start fill the whole circle at once; after that a few tries a frame, so a spot with little road in
    // range (a dead end, the edge of the world) doesn't cost a long search every frame.
    let budget = this.started ? 12 : 400;
    const near = this.started ? CROWD.spawnNear : 0;
    if (roster) {
      // Ask only for bodies the roster is short of. Held cast/fare/robbery agents are never re-roled or dismissed:
      // they keep the role they were claimed with (or none) and still count towards the 22-walker ceiling.
      const need: Role[] = [];
      for (const role of ROLES) {
        const pool = allowedModels(role).filter((i) => i < this.models);
        if (!pool.length) continue; // this caller has no body for the role, so it does not claim one
        const have = this.agents.filter((a) => a.role === role && a.state !== 'seated' && a.state !== 'sitting').length;
        for (let i = have; i < roster.walkers[role]; i++) need.push(role);
      }
      while (need.length && walkers < CROWD.walkers && budget > 0) {
        const role = need.shift()!;
        const r = this.spawnWalker(near, budget, role);
        budget -= r.tries;
        if (!r.ok) break;
        walkers++;
      }
    } else {
      while (walkers < CROWD.walkers && budget > 0) {
        const r = this.spawnWalker(near, budget);
        budget -= r.tries;
        if (!r.ok) break;
        walkers++;
      }
    }
    this.started = true;
    for (const a of this.agents) this.step(a, dt);
    return gone;
  }

  private remove(i: number): void {
    const a = this.agents[i];
    if (a.seat) this.unclaim(a.seat);
    this.agents.splice(i, 1);
  }

  private make(x: number, z: number, from: number, to: number, model?: number, role?: Role): Agent {
    const r = this.rand;
    return {
      id: this.nextId++,
      model: model ?? Math.floor(r() * this.models),
      role,
      kit: undefined,
      x,
      y: 0,
      z,
      yaw: 0,
      loco: { speed: 0, heading: 0 },
      state: 'walk',
      from,
      to,
      side: r() < 0.5 ? -1 : 1,
      jitter: (r() - 0.5) * 2 * CROWD.jitter,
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
      look: null,
      route: null,
      goal: null,
      act: null,
      acts: 0,
      still: 0,
      face: null,
      flinch: 0,
      browsed: null,
    };
  }

  // --- acting a clip out (bodyEmotes.ts: the baked Mixamo clips; crowdView.ts plays them) ----------------------------

  /**
   * Has somebody on their feet act out `gesture`: they stop where they are for `seconds`, turning to face `face`, then
   * carry on with whatever they were doing (sent somewhere meanwhile, they go once it's done). False if they're
   * sitting, riding, or on their way into a seat.
   */
  perform(a: Agent, gesture: string, seconds: number, face?: { x: number; z: number }): boolean {
    if (a.seated || a.scripted || a.seat || !ON_FOOT.has(a.state)) return false;
    a.act = gesture;
    a.acts++;
    a.still = seconds;
    a.face = face ? { x: face.x, z: face.z } : null;
    return true;
  }

  /**
   * A seated clerk can talk or nod without getting up: crowdView.ts watches `acts` just as for a standing agent, and
   * this adds a countdown for the seated state (the walking one above only counts `still` on foot).
   */
  performSeated(a: Agent, gesture: string, seconds: number, face?: { x: number; z: number }): boolean {
    // `scripted` marks any settled sitter so locomotion doesn't read the seat glide as steps; it must not stop them
    // answering with their existing sit/talk clips.
    if (!a.seat || a.state !== 'seated') return false;
    a.act = gesture;
    a.acts++;
    a.still = seconds;
    a.face = face ? { x: face.x, z: face.z } : null;
    return true;
  }

  /**
   * The townspeople near (x, z) answer a body emote done there (bodyEmotes.ts CROWD_REACTIONS): the nearest one
   * strolling about always, then others by chance, facing whoever did it. Nobody held (a fare, the cast, the robber)
   * or already acting answers. Returns who did.
   */
  react(x: number, z: number, emote: EmoteId): Agent[] {
    const r = CROWD_REACTIONS[emote];
    if (!r) return [];
    const near = this.agents
      .filter((a) => !a.held && !a.route && a.still <= 0 && (a.state === 'walk' || a.state === 'pause'))
      .map((a) => ({ a, d: Math.hypot(a.x - x, a.z - z) }))
      .filter((n) => n.d <= r.range)
      .sort((p, q) => p.d - q.d);
    const who: Agent[] = [];
    for (const { a } of near) {
      if (who.length >= r.most) break;
      if (who.length > 0 && this.actRand() >= r.chance) continue;
      if (this.perform(a, r.gesture, GESTURE_SECONDS[r.gesture], { x, z })) who.push(a);
    }
    return who;
  }

  /** Walking past a produce stall they haven't just passed: now and then they stop and pick over the fruit. */
  private browse(a: Agent): void {
    const stalls = this.world.stalls;
    if (!stalls?.length || a.held || a.route || a.gait !== 'walk') return;
    for (const s of stalls) {
      if (s === a.browsed || toRect(s, a.x, a.z) > ACTING.browse) continue;
      a.browsed = s; // one go per stall they pass
      if (this.actRand() < ACTING.browseChance) {
        this.perform(a, 'PickFruit', GESTURE_SECONDS.PickFruit, { x: (s.minX + s.maxX) / 2, z: (s.minZ + s.maxZ) / 2 });
      }
      return;
    }
  }

  /** Standing about, a keke going right past them fast makes them step back from it. */
  private startle(a: Agent): void {
    for (const v of this.traffic) {
      if (v.speed < ACTING.flinchSpeed) continue;
      const s = Math.sin(v.yaw);
      const k = Math.cos(v.yaw);
      const [dx, dz] = [a.x - v.x, a.z - v.z];
      if (Math.abs(dx * s + dz * k) > ACTING.flinchAlong || Math.abs(dx * k - dz * s) > ACTING.flinchSide) continue;
      if (this.perform(a, 'BackStep', GESTURE_SECONDS.BackStep, { x: v.x, z: v.z })) a.flinch = ACTING.flinchAgain;
      return;
    }
  }

  /** What a body standing still should look at: an acting target, then a nearby focus, else its next waypoint. */
  private standingLook(a: Agent): { x: number; z: number } | null {
    if (a.face) return a.face;
    if (a.state === 'wait') {
      const d = Math.hypot(this.focus.x - a.x, this.focus.z - a.z);
      if (d > 0.1 && d < CROWD.look) return { x: this.focus.x, z: this.focus.z };
    }
    const n = this.world.graph.nodes[a.to];
    return n ? { x: n.x, z: n.z } : null;
  }

  /** Turns somebody standing still towards what they're acting at, or a fixed point they are waiting for. */
  private turnToFace(a: Agent, dt: number, target = a.face): void {
    if (!target || Math.hypot(target.x - a.x, target.z - a.z) < 0.1) return;
    const off = angleTo(a.loco.heading, Math.atan2(-(target.x - a.x), -(target.z - a.z)));
    a.loco.heading = angleTo(0, a.loco.heading + Math.sign(off) * Math.min(Math.abs(off), ACTING.turn * dt));
    a.yaw = a.loco.heading;
  }

  // --- somebody in particular (cast.ts: the people with lives of their own) ----------------------------------------

  /**
   * Sends somebody walking to (x, z): onto the network, along the shortest way, and the last bit straight there; held,
   * they then stand and wait there, else they walk on. False if they're sat (get them up first) or there's no way.
   */
  sendTo(a: Agent, x: number, z: number): boolean {
    if (a.seat) return false;
    a.goal = { x, z };
    a.stuck = 0;
    const near = Math.hypot(x - a.x, z - a.z);
    if (near < 8 || this.nearestNode(a.x, a.z) === this.nearestNode(x, z)) {
      a.route = null;
      a.state = 'toGoal';
      return true;
    }
    // From a node near them to one near (x, z) on the same piece of the network: a bit of road at either end may not
    // join the rest (the gate's doesn't).
    const comp = this.components();
    const starts = this.nearestNodes(a.x, a.z, 4, 40);
    const ends = this.nearestNodes(x, z, 8, 60);
    let path: number[] | null = null;
    for (const s0 of starts) {
      const e = ends.find((i) => comp[i] === comp[s0]);
      if (e !== undefined && (path = findPath(this.world.graph, s0, e))) break;
    }
    if (!path) {
      // No way round by road: straight there if nothing's in the way (the gate's bit of road isn't joined up), else not.
      if (this.clearLine(a.x, a.z, x, z)) {
        a.route = null;
        a.state = 'toGoal';
        return true;
      }
      a.goal = null;
      return false;
    }
    if (path.length >= 2 && this.alongside(a, path[0], path[1])) {
      // Already beside its first stretch (the nearest node is often just behind them on a road cut in pieces): on
      // along it, on their lane, rather than back to its start.
      [a.from, a.to] = [path[0], path[1]];
      a.route = path.slice(2);
      a.state = 'walk';
      return true;
    }
    const start = path[0];
    a.route = path.slice(1);
    a.from = a.to = start;
    a.state = 'rejoin'; // to the first node, then along the route (arrive)
    return true;
  }

  /** Somebody already sat on `seat`, held there (indoors too: a classmate in a lecture). Null if it's taken. */
  placeSeated(seat: Seat, model?: number): Agent | null {
    if (taken.has(seat)) return null;
    const a = this.make(seat.x, seat.z, this.nearestNode(seat.x, seat.z), -1, model);
    a.to = a.from;
    this.seatAgent(a, seat);
    a.held = true;
    a.timer = Infinity;
    this.agents.push(a);
    return a;
  }

  /** Takes somebody out of the crowd at once (out of sight: gone indoors, or far off), freeing any seat they had. */
  dismiss(a: Agent): void {
    const i = this.agents.indexOf(a);
    if (i >= 0) this.remove(i);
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
    a.face = { x: faceX, z: faceZ }; // a fare/shop post keeps looking where it was told, even after the player moves
    this.agents.push(a);
    return a;
  }

  /**
   * Somebody held standing on a checked indoor floor, facing (faceX, faceZ). The outdoor graph has no nodes
   * indoors, so role agents behind a shop counter are placed directly, never sent there. Null unless the point is
   * indoors, on its floor and clear of colliders/walls. `wants` picks eligible bodies (e.g. the shopkeepers' filter).
   */
  placeIndoor(x: number, z: number, faceX: number, faceZ: number, wants?: (model: number) => boolean): Agent | null {
    const inside = this.world.indoors?.(x, z);
    if (!inside || !this.world.isClearIndoors?.(x, z)) return null;
    if (this.world.ground && Math.abs(this.world.ground(x, z) - inside.floor) > 0.05) return null;
    const fit = wants ? [...Array(this.models).keys()].filter(wants) : [];
    if (wants && !fit.length) return null;
    const n = this.nearestNode(x, z);
    const a = this.make(x, z, n, n, fit.length ? fit[Math.floor(this.rand() * fit.length)] : undefined);
    a.state = 'wait';
    a.held = true;
    a.timer = Infinity;
    a.y = inside.floor;
    a.yaw = a.loco.heading = yawToward(faceX - x, faceZ - z);
    a.face = { x: faceX, z: faceZ };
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
    this.claim(a, seat);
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
    if (a.seat) this.unclaim(a.seat);
    a.seat = null;
    a.spot = null;
    a.way = null;
  }

  /** `seat` is `a`'s from now on; a seat in a vehicle takes them along as it moves, once they're sat on it. */
  private claim(a: Agent, seat: Seat): void {
    taken.add(seat);
    a.seat = seat;
    if (!boardingOf(seat)) return;
    riders.set(seat, () => {
      if (a.seat === seat && a.state === 'seated') this.followSeat(a);
    });
  }

  private unclaim(seat: Seat): void {
    taken.delete(seat);
    riders.delete(seat);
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
  private spawnWalker(near: number, budget: number, role?: Role): { ok: boolean; tries: number } {
    const g = this.world.graph;
    const { links, total } = this.inRange();
    const pool = role ? allowedModels(role).filter((i) => i < this.models) : null;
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
      const model = pool?.length ? pool[Math.floor(this.rand() * pool.length)] : undefined;
      const a = this.make(0, 0, from, to, model, role);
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

  /**
   * Seats coming into range get somebody on them by chance; seats going out of range are forgotten. With a roster,
   * generic sitters stop at `genericSeats(roster)`, leaving the guard-room chair, JCR and keke driver seats free for
   * routineGame to claim as held role agents. Held sitters of any role never count against that generic allowance.
   */
  private fillSeats(roster: Roster | null = null): void {
    const genericRole = (a: Agent) => a.role === undefined || a.role === 'student';
    const studentBodies = roster ? allowedModels('student').filter((i) => i < this.models) : [];
    let seated = this.agents.filter((a) => (a.state === 'seated' || a.state === 'sitting') && genericRole(a)).length;
    const cap = roster ? genericSeats(roster) : CROWD.seated;
    for (const s of this.world.seats) {
      const d = Math.hypot(s.x - this.focus.x, s.z - this.focus.z);
      if (d > CROWD.seatRange) {
        this.rolled.delete(s);
        continue;
      }
      if (this.rolled.has(s) || seated >= cap) continue;
      this.rolled.add(s);
      // Not right next to the player as they arrive (nobody pops into a seat in plain view), and not taken.
      if (taken.has(s) || (this.started && d < CROWD.spawnNear) || this.rand() >= CROWD.seatChance) continue;
      const model = studentBodies.length ? studentBodies[Math.floor(this.rand() * studentBodies.length)] : undefined;
      const a = this.make(s.x, s.z, this.nearestNode(s.x, s.z), -1, model, roster ? 'student' : undefined);
      a.to = a.from;
      this.seatAgent(a, s);
      a.timer = 40 + this.rand() * 200;
      this.agents.push(a);
      seated++;
    }
  }

  private seatAgent(a: Agent, s: Seat): void {
    this.claim(a, s);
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

  /** Whether somebody could walk the straight line from (ax, az) to (bx, bz) (checked every half metre). */
  private clearLine(ax: number, az: number, bx: number, bz: number): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
    for (let k = 1; k < n; k++) if (!this.world.isClear(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
    return true;
  }

  /** The `k` nodes on the network nearest (x, z), within `r` m, nearest first. */
  private nearestNodes(x: number, z: number, k: number, r: number): number[] {
    return this.world.graph.nodes
      .map((p, i) => ({ i, d: p.links.length ? Math.hypot(p.x - x, p.z - z) : Infinity }))
      .filter((e) => e.d < r)
      .sort((p, q) => p.d - q.d)
      .slice(0, k)
      .map((e) => e.i);
  }

  /** Which joined-up piece of the network each node is in (worked out once). */
  private components(): number[] {
    if (this.comp) return this.comp;
    const n = this.world.graph.nodes;
    const comp = new Array<number>(n.length).fill(-1);
    let c = 0;
    for (let i = 0; i < n.length; i++) {
      if (comp[i] >= 0) continue;
      const stack = [i];
      comp[i] = c;
      while (stack.length) for (const l of n[stack.pop()!].links) if (comp[l.to] < 0) (comp[l.to] = c), stack.push(l.to);
      c++;
    }
    return (this.comp = comp);
  }
  private comp: number[] | null = null;

  /** Whether somebody stands beside the link from a to b, partway along it and no further out than its lanes go. */
  private alongside(p: { x: number; z: number }, a: number, b: number): boolean {
    const [A, B] = [this.world.graph.nodes[a], this.world.graph.nodes[b]];
    const link = A.links.find((l) => l.to === b);
    if (!link) return false;
    const c = closestOn(A.x, A.z, B.x, B.z, p.x, p.z);
    const reach = Math.max(link.right, link.left) + 2 * CROWD.jitter;
    return c.t > 0 && c.t < 1 && Math.hypot(p.x - c.x, p.z - c.z) <= reach;
  }

  private nearestNode(x: number, z: number): number {
    return nearestNode(this.world.graph, x, z);
  }

  private step(a: Agent, dt: number): void {
    a.timer -= dt;
    if (a.flinch > 0) a.flinch -= dt;
    // Acting a clip out: stand (still out of a keke's way), face what it's at, then on with whatever they were doing.
    if (a.still > 0 && ON_FOOT.has(a.state)) {
      a.still -= dt;
      this.walkTo(a, a.x, a.z, 'walk', dt);
      this.turnToFace(a, dt);
      if (a.still <= 0) a.face = null;
      return;
    }
    if (a.still > 0 && a.state === 'seated') {
      a.still -= dt;
      this.turnToFace(a, dt);
      if (a.still <= 0) a.face = null;
    }
    switch (a.state) {
      case 'walk': {
        this.browse(a);
        if (a.still > 0) break;
        const [tx, tz] = lanePoint(this.world.graph, a.from, a.to, a.side, a.jitter);
        if (Math.hypot(tx - a.x, tz - a.z) < 0.9) this.arrive(a);
        else this.walkTo(a, tx, tz, a.gait, dt);
        break;
      }
      case 'pause':
        this.walkTo(a, a.x, a.z, 'walk', dt); // slow to a stop and stand
        this.turnToFace(a, dt, this.standingLook(a));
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
        else {
          this.walkTo(a, a.x, a.z, 'walk', dt); // come to a stop and stand
          this.turnToFace(a, dt, this.standingLook(a));
        }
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
      case 'toGoal': {
        const gl = a.goal;
        if (!gl || Math.hypot(gl.x - a.x, gl.z - a.z) < 0.4 || a.stuck > 3) {
          // There (or as near as they'll get): stand and wait if held, else walk on.
          a.goal = null;
          a.route = null;
          a.stuck = 0;
          if (a.held) a.state = 'wait';
          else this.rejoin(a);
        } else this.walkTo(a, gl.x, gl.z, 'walk', dt);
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
    if (a.route) {
      // On their way somewhere: the next node along, and at the end of it the last bit straight there.
      a.from = a.to;
      const next = a.route.shift();
      if (next === undefined) {
        a.route = null;
        a.state = 'toGoal';
        a.stuck = 0;
      } else a.to = next;
      return;
    }
    const g = this.world.graph;
    const here = a.to;
    const links = g.nodes[here].links;
    const onward = links.filter((l) => l.to !== a.from);
    const next = (onward.length ? onward : links)[Math.floor(this.rand() * (onward.length || links.length))];
    a.from = here;
    a.to = next ? next.to : a.from;
    if (g.nodes[here].piece && links.length === 2) return; // partway along a road: walk straight on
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
  /**
   * A keke coming (within TRAFFIC.look seconds): somebody in its path gets out of it, to whichever side of it they're
   * on; somebody beside it doesn't step towards its path till it has passed. The way to go instead ([0, 0]: stand and
   * wait), or null with nothing coming. (ix, iz) is the way they want to go.
   */
  private dodge(a: Agent, ix: number, iz: number): [number, number] | null {
    for (const v of this.traffic) {
      if (v.speed < TRAFFIC.moving) continue;
      const s = Math.sin(v.yaw);
      const k = Math.cos(v.yaw);
      const [dx, dz] = [a.x - v.x, a.z - v.z];
      const ahead = dx * s + dz * k;
      if (ahead < -TRAFFIC.behind || ahead > v.speed * TRAFFIC.look + TRAFFIC.behind) continue;
      const side = dx * k - dz * s; // to the keke's left (k, -s)
      const sign = side >= 0 ? 1 : -1;
      if (Math.abs(side) < TRAFFIC.clear) return [sign * k, -sign * s];
      if (Math.abs(side) < TRAFFIC.clear + TRAFFIC.kerb && (ix * k - iz * s) * sign < 0) return [0, 0];
    }
    return null;
  }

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
    const away = this.dodge(a, ix, iz);
    const want = away ? (away[0] || away[1] ? { x: away[0], z: away[1], gait: 'jog' as Gait } : null) : len < 0.05 ? null : { x: ix, z: iz, gait };
    const m = stepLocomotion(a.loco, want, dt);
    const p = { x: a.x, z: a.z };
    this.world.move(p, m.dx, m.dz, CROWD.radius);
    const moved = Math.hypot(p.x - a.x, p.z - a.z);
    const meant = Math.hypot(m.dx, m.dz);
    a.stuck = want && meant > 1e-4 && moved < 0.3 * meant ? a.stuck + dt : Math.max(0, a.stuck - dt);
    a.x = p.x;
    a.z = p.z;
    a.yaw = a.loco.heading;
    if (a.flinch <= 0 && a.loco.speed < 0.3 && this.traffic.length) this.startle(a);
    if (a.state === 'walk' && a.stuck > 1.5) {
      a.stuck = 0;
      // On their way somewhere: on to the next point along it; anyone else turns back the way they came.
      if (a.route) this.arrive(a);
      else [a.from, a.to] = [a.to, a.from];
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
  const graph = buildWalkGraph(lines, inside, isClear);
  // A road can run through a building's outline: its solid walls used to keep the crowd out. The guard room is
  // walkable for the guard on duty, so the crowd's own links must not lead through an inside; role agents are placed
  // there directly (routineGame.ts), never routed over this graph.
  graph.nodes.forEach((n, a) => {
    for (const link of [...n.links]) {
      const b = link.to;
      if (b < a) continue;
      const steps = Math.ceil(Math.hypot(graph.nodes[b].x - n.x, graph.nodes[b].z - n.z) / 0.5);
      let indoor = false;
      for (let k = 0; k <= steps; k++) {
        const t = k / steps;
        if (world.indoors(n.x + (graph.nodes[b].x - n.x) * t, n.z + (graph.nodes[b].z - n.z) * t)) {
          indoor = true;
          break;
        }
      }
      if (indoor) {
        n.links = n.links.filter((l) => l.to !== b);
        graph.nodes[b].links = graph.nodes[b].links.filter((l) => l.to !== a);
      }
    }
  });
  return {
    graph,
    // Not a keke's seats: a seated townsperson stays where they sat down, and a keke drives off (boarding is for later).
    seats: world.seats.filter((s) => world.indoors(s.x, s.z) === null && !boardingOf(s)),
    move: (p, dx, dz, radius) => moveWithCollision(p, dx, dz, radius, world.colliders, world.bounds, world.walls),
    isClear,
    indoors: (x, z) => world.indoors(x, z),
    ground: (x, z) => world.ground(x, z),
    isClearIndoors: (x, z) => inside(x, z) && !overlapsAny(x, z, r, world.colliders) && !world.walls.overlaps(x, z, r),
    // Table-top sellers under the big umbrellas and the permanent produce shop counter.
    stalls: world.stalls.filter((s) => s.kind === 'umbrella' || s.kind === 'produce'),
  };
}
