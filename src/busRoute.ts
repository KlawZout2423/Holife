// The HTU bus line's roads: where the hostel buses drive between Defiat Hostel, the main gate and the town past
// Nogora Junction, as paths a nine-metre coach can follow (in its lane, kept to the right as in Ghana, the corners
// rounded to what it can turn), and the AI driver that follows one.
//
// Why these roads: a coach can't turn off Gbalave Street into the main gate (a 140° turn on a junction about 20 m
// across, with a row of posts on the kerb), and nowhere near Nogora Junction is wide enough to turn round in
// (holife-b5's survey, 2026-11-27). So the bus stops outside the gate, where the students walk in, and leaves the
// walkable world up Poly Road past Nogora Junction, left at its end onto Sogakofe Road, past Mawuli School and out
// towards Ho town and UHAS; it comes back the same way (busLine.ts). [osm] every road; checked 2026-12-17 against
// the 2026 satellite: Poly Street ends at Sogakofe Road, nothing runs straight on.
//
// Pure: no three.js, no DOM.
import type { DriveControls } from './driving.ts';
import { APPROACH, BOUNDS, TOWN } from './scene/layout.ts';
import { OSM_ROADS } from './scene/osmData.ts';

export interface P {
  x: number;
  z: number;
}

/** Where a bus stands: a heading as everywhere else, front (sin yaw, cos yaw). */
export interface Pose extends P {
  yaw: number;
}

/** [guess] unless marked. Metres and m/s. */
export const ROUTE = {
  /** How far the bus keeps right of a road's centreline: on the 5-6.5 m roads, and on Poly Road (7.5 m, busy). */
  lane: 1.3,
  /** On Poly Road a keke pulled in at the kerb leaves this much: the bus runs nearer the middle there. */
  polyLane: 0.9,
  /** The tightest corner a path is rounded to (the coach turns in about 10.4 m: CAR_SPECS.bus). */
  radius: 12,
  /** Points along a path, this far apart. */
  step: 1,
  /** Cruising, and in the town on Poly Road. 9 m/s is about 32 km/h. */
  cruise: 9,
  polyCruise: 7,
  /** Sideways and slowing-down acceleration a bus driver keeps to (m/s²), comfortable for people standing. */
  sideways: 1.4,
  slowing: 1.1,
  /** A stop counts as reached within this of its point, at this speed or slower. */
  stopReach: 3,
  stopSpeed: 0.4,
};

// --- the roads ----------------------------------------------------------------------------------------------------

/**
 * [osm] The earth road down Defiat Hostel's east side and on to Gbalave Street (OSM ways 27, 47 and 29 in allRoads
 * order), southbound. [guess] (414, 4) and (413.5, -6): the world's edge (x 420) cuts OSM's corner at (420, -3).
 */
export const EAST_ROAD: P[] = [
  [410.7, 100], [409.5, 62], [409, 50], [411, 18], [413, 8], [413.5, -6], [408, -24], [404, -29], [400, -35], [398, -41],
  [396, -48], [388, -55], [382, -61], [376, -66], [365, -74], [360, -78], [352, -95], [315.1, -145.1],
].map(([x, z]) => ({ x, z }));

/** [osm] Gbalave Street as built (layout.ts APPROACH.gbalave), from the east road's corner to the gate, north-west. */
const GBALAVE_NW: P[] = APPROACH.gbalave.slice(0, 8).reverse().map(([x, z]) => ({ x, z }));

/** Poly Road's centreline at z (the same line as approach.ts roadCentreX, from APPROACH.road). */
export function polyCentreX(z: number): number {
  const road = APPROACH.road;
  if (z <= road[0][1]) return road[0][0];
  for (let i = 1; i < road.length; i++) {
    const [x0, z0] = road[i - 1];
    const [x1, z1] = road[i];
    if (z <= z1 || i === road.length - 1) return x0 + ((z - z0) / (z1 - z0)) * (x1 - x0);
  }
  return road[road.length - 1][0];
}

/** Poly Road's centreline from z0 to z1 (either way), a point every 8 m. */
function poly(z0: number, z1: number): P[] {
  const n = Math.max(1, Math.ceil(Math.abs(z1 - z0) / 8));
  return Array.from({ length: n + 1 }, (_, i) => {
    const z = z0 + ((z1 - z0) * i) / n;
    return { x: polyCentreX(z), z };
  });
}

/**
 * [guess] The bus park: three bays side by side on the open earth between Defiat Hostel's compound wall (x ≈ 398) and
 * the east road, noses south (a compound south of x 395 rules out further west). The buses start every run here and
 * are parked back in them afterwards.
 */
export const BAYS: readonly Pose[] = [397.5, 401.5, 405.5].map((x) => ({ x, z: 105, yaw: Math.PI }));

/**
 * The open apron the coaches reverse out into. It is not an OSM road, so the tree planter would otherwise put a
 * trunk in the middle of every bay's departure; keep this ground clear without touching the route itself.
 */
export const BUS_PARK_CLEAR: readonly number[] = [
  Math.min(...BAYS.map((b) => b.x)) - 5, Math.min(...BAYS.map((b) => b.z)) - 20,
  Math.max(...BAYS.map((b) => b.x)) + 6, Math.min(...BAYS.map((b) => b.z)) - 20,
  Math.max(...BAYS.map((b) => b.x)) + 6, Math.max(...BAYS.map((b) => b.z)) + 7,
  Math.min(...BAYS.map((b) => b.x)) - 5, Math.max(...BAYS.map((b) => b.z)) + 7,
];

/** Where the line's stops are. Each `at` is the point the bus stops on; `wait` is where people stand for it. */
export const STOPS = {
  /** [guess] On Gbalave Street just short of the junction outside the main gate, on the gate's side. */
  gateIn: { name: 'HTU Main Gate', at: 0.7 },
  /** [guess] On Poly Road, southbound, opposite the shops, 20 m up from the gate; people wait on the east walkway. */
  gateOut: { name: 'HTU Main Gate', z: 72 },
  /** [guess] The east road, northbound, beside the bus park (just short of its bays): everybody off for Defiat Hostel. */
  hostel: { name: 'Defiat Hostel', z: 98 },
  /**
   * [osm] On Sogakofe Road just short of Mawuli School's way in (TOWN.mawuli.entrance), both ways. The id stays
   * `mirage` (saves, busLine.ts); until 2026-12-17 this stop was "Mirage" on a guessed Poly Road extension, but the
   * real Mirage is behind the campus (layout.ts MIRAGE).
   */
  mirage: { name: 'Mawuli School', x: 201.9, z: 763.7 },
  /**
   * [guess] The last stop on Sogakofe Road before it leaves the map towards Ho town: students for UHAS (Sokode-Lokoe,
   * off the map) change here. The id stays `uhas`.
   */
  uhas: { name: 'Sogakofe Road (for UHAS)', x: 418.3, z: 883.6 },
};

/**
 * [osm] Sogakofe Road (OSM way 519541155, the Ho–Sogakofe highway) north-east from Poly Street's T-junction past Mawuli
 * School, cut where it leaves the walkable world (6 m inside BOUNDS.maxX): the way the bus goes out of town.
 */
export const SOGAKOFE_OUT: readonly P[] = sogakofeOut();

function sogakofeOut(): P[] {
  const road = OSM_ROADS.find((r) => r.id === 519541155);
  if (!road) throw new Error('Sogakofe Road (OSM 519541155) is missing from osmData.ts');
  const pts: P[] = [];
  for (let i = 0; i < road.line.length; i += 2) pts.push({ x: road.line[i], z: road.line[i + 1] });
  // OSM lists it from Ho town south-west; the bus goes the other way, from the T-junction.
  const [jx, jz] = TOWN.sogakofeJunction;
  const j = pts.findIndex((p) => Math.hypot(p.x - jx, p.z - jz) < 0.5);
  if (j < 0) throw new Error('Poly Street does not meet Sogakofe Road at TOWN.sogakofeJunction');
  const ne = pts.slice(0, j + 1).reverse();
  const edge = BOUNDS.maxX - 6;
  const out: P[] = [];
  for (let k = 0; k < ne.length; k++) {
    const p = ne[k];
    if (p.x <= edge) {
      out.push(p);
      continue;
    }
    const q = ne[k - 1];
    const t = (edge - q.x) / (p.x - q.x);
    out.push({ x: edge, z: q.z + t * (p.z - q.z) });
    break;
  }
  return out;
}

// --- paths --------------------------------------------------------------------------------------------------------

/** A line a bus follows: points `step` apart, how far along each is, and the speed it can take there. */
export interface Path {
  pts: P[];
  s: number[];
  v: number[];
  length: number;
}

const unit = (dx: number, dz: number) => {
  const l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
};

/** A line moved `d` m to its right-hand side (a heading (dx, dz) has its right at (-dz, dx)), corners mitred. */
export function offsetRight(line: readonly P[], d: number): P[] {
  if (line.length < 2) return line.map((p) => ({ ...p }));
  const n = line.length;
  const seg = (i: number) => unit(line[i + 1].x - line[i].x, line[i + 1].z - line[i].z);
  return line.map((p, i) => {
    const a = seg(Math.max(0, i - 1));
    const b = seg(Math.min(n - 2, i));
    // the mitre: halfway between the two legs' rights, lengthened so that each leg ends up d off
    const m = unit(-a.z - b.z, a.x + b.x);
    const k = Math.max(0.5, m.x * -a.z + m.z * a.x);
    return { x: p.x + (m.x * d) / k, z: p.z + (m.z * d) / k };
  });
}

/** The line up to where it first reaches z (heading either way), ending exactly there. */
export function cutAtZ(line: readonly P[], z: number): P[] {
  const out: P[] = [{ ...line[0] }];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    if ((a.z - z) * (b.z - z) <= 0 && a.z !== b.z) {
      const t = (z - a.z) / (b.z - a.z);
      out.push({ x: a.x + (b.x - a.x) * t, z });
      return out;
    }
    out.push({ ...b });
  }
  return out;
}

/** The line with each corner rounded to an arc of `radius` (smaller where the legs are too short for it). */
export function roundCorners(line: readonly P[], radius: number): P[] {
  if (line.length < 3) return line.map((p) => ({ ...p }));
  const out: P[] = [{ ...line[0] }];
  // how much of each leg is used up by the arc at its start (so two arcs never overlap)
  let used = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const a = line[i - 1];
    const b = line[i];
    const c = line[i + 1];
    const la = Math.hypot(b.x - a.x, b.z - a.z);
    const lc = Math.hypot(c.x - b.x, c.z - b.z);
    const u = unit(b.x - a.x, b.z - a.z);
    const w = unit(c.x - b.x, c.z - b.z);
    const turn = Math.acos(Math.max(-1, Math.min(1, u.x * w.x + u.z * w.z)));
    if (turn < 0.01 || la < 1e-6 || lc < 1e-6) {
      out.push({ ...b });
      used = 0;
      continue;
    }
    const half = Math.tan(turn / 2);
    const t = Math.min(radius * half, la - used, i + 1 === line.length - 1 ? lc : lc / 2);
    used = t;
    const r = t / half;
    const p1 = { x: b.x - u.x * t, z: b.z - u.z * t };
    const side = u.x * w.z - u.z * w.x > 0 ? 1 : -1;
    const cx = p1.x + -u.z * r * side;
    const cz = p1.z + u.x * r * side;
    const a0 = Math.atan2(p1.z - cz, p1.x - cx);
    const n = Math.max(2, Math.ceil((turn * r) / 1));
    for (let k = 0; k <= n; k++) {
      const ang = a0 + side * turn * (k / n);
      out.push({ x: cx + Math.cos(ang) * r, z: cz + Math.sin(ang) * r });
    }
  }
  out.push({ ...line[line.length - 1] });
  return out;
}

/** Joins lines end to end, dropping a point that repeats the last one. */
function join(...lines: P[][]): P[] {
  const out: P[] = [];
  for (const l of lines) for (const p of l) if (!out.length || Math.hypot(p.x - out[out.length - 1].x, p.z - out[out.length - 1].z) > 0.3) out.push(p);
  return out;
}

/**
 * A path along `line`: resampled every ROUTE.step m, and the speed at each point: no more than `cruise(p)`, slow
 * enough on a bend to keep the sideways pull to ROUTE.sideways, and slowing in time for the next bend.
 */
export function makePath(line: readonly P[], cruise: (p: P) => number = () => ROUTE.cruise): Path {
  const pts: P[] = [];
  const s: number[] = [];
  let along = 0;
  pts.push({ ...line[0] });
  s.push(0);
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    let d = ROUTE.step - carry;
    while (d <= l) {
      pts.push({ x: a.x + ((b.x - a.x) * d) / l, z: a.z + ((b.z - a.z) * d) / l });
      s.push(along + d);
      d += ROUTE.step;
    }
    carry = l - (d - ROUTE.step);
    along += l;
  }
  const last = line[line.length - 1];
  if (Math.hypot(last.x - pts[pts.length - 1].x, last.z - pts[pts.length - 1].z) > 0.05) {
    pts.push({ ...last });
    s.push(along);
  }
  // the bend at each point: the change of heading over a few metres either side
  const v = pts.map((p, i) => {
    // (at the ends, the heading one side is the heading the other: no bend)
    const a = pts[Math.max(0, i - 3)];
    const b = pts[Math.min(pts.length - 1, i + 3)];
    const h1 = b === p ? Math.atan2(p.x - a.x, p.z - a.z) : Math.atan2(b.x - p.x, b.z - p.z);
    const h0 = a === p ? h1 : Math.atan2(p.x - a.x, p.z - a.z);
    // the two chords' headings are those halfway along each: half the span apart
    const span = (s[Math.min(pts.length - 1, i + 3)] - s[Math.max(0, i - 3)]) / 2;
    const k = span > 0.25 ? Math.abs(wrap(h1 - h0)) / span : 0;
    return Math.min(cruise(p), k > 1e-4 ? Math.sqrt(ROUTE.sideways / k) : Infinity);
  });
  for (let i = v.length - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * ROUTE.slowing * (s[i + 1] - s[i])));
  return { pts, s, v, length: s[s.length - 1] };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The point `d` m along a path (clamped to its ends), and the heading there. */
export function pointAt(path: Path, d: number): Pose {
  const i = indexAt(path, d);
  const p = path.pts[i];
  const q = path.pts[Math.min(path.pts.length - 1, i + 1)];
  const o = path.pts[Math.max(0, i - 1)];
  const [ax, az] = i + 1 < path.pts.length ? [q.x - p.x, q.z - p.z] : [p.x - o.x, p.z - o.z];
  return { x: p.x, z: p.z, yaw: Math.atan2(ax, az) };
}

/** The index of the point nearest `d` m along. */
export function indexAt(path: Path, d: number): number {
  return Math.max(0, Math.min(path.pts.length - 1, Math.round(d / ROUTE.step)));
}

/** How far along `path` the point nearest p is, looking from `from` m on, at most `ahead` m further. */
export function progressOn(path: Path, p: P, from = 0, ahead = 40): number {
  let best = indexAt(path, from);
  let bd = Infinity;
  const end = Math.min(path.pts.length - 1, indexAt(path, from + ahead));
  for (let i = Math.max(0, indexAt(path, from) - 2); i <= end; i++) {
    const q = path.pts[i];
    const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
    if (d < bd) [best, bd] = [i, d];
  }
  return path.s[best];
}

/** The two ways the line runs, through the same stops: out to the town and back. */
export interface LinePaths {
  /** From bay `b` down the east road, along Gbalave Street past the gate, up Poly Road and Sogakofe Road, then out. */
  out: Path;
  gateIn:    number;  // how far along `out` the bus stops outside the gate (Gbalave Street)
  mirageOut: number;  // how far along `out` the bus stops at Mawuli School (northbound; id `mirage`)
  uhasOut:   number;  // how far along `out` the bus stops on Sogakofe Road for UHAS (northbound)
  /** From the edge of the world down Sogakofe Road and Poly Road, along Gbalave Street and up the east road to the hostel. */
  back: Path;
  gateOut:   number;  // how far along `back` the bus stops outside the gate (Poly Road)
  mirageBack: number; // how far along `back` the bus stops at Mawuli School (southbound)
  uhasBack:  number;  // how far along `back` the bus stops on Sogakofe Road for UHAS (southbound)
}

const cruiseAt = (p: P) => (p.z > 58 && Math.abs(p.x - polyCentreX(p.z)) < 6 ? ROUTE.polyCruise : ROUTE.cruise);

/** The line's paths from bay `b` (BAYS). */
export function linePaths(b: number): LinePaths {
  const bay = BAYS[b];
  const depart: P[] = [{ x: bay.x, z: bay.z }, { x: bay.x, z: bay.z - 12 }];
  const southbound = offsetRight(join(EAST_ROAD, GBALAVE_NW), ROUTE.lane);
  // The right lane up Poly Road to its end, left onto Sogakofe Road past Mawuli School, and out of the map.
  const [, jz] = TOWN.sogakofeJunction;
  const northPoly = offsetRight(join(poly(62, jz), [...SOGAKOFE_OUT]), ROUTE.polyLane);
  const outLine = roundCorners(join(depart, southbound.filter((p) => p.z < 70), northPoly), ROUTE.radius);
  const out = makePath(outLine, cruiseAt);
  const [g0, g1] = [APPROACH.gbalave[1], APPROACH.gbalave[0]];
  const gate = { x: g0[0] + (g1[0] - g0[0]) * STOPS.gateIn.at, z: g0[1] + (g1[1] - g0[1]) * STOPS.gateIn.at };
  const gateIn = progressOn(out, gate, 0, out.length);
  const mirageOut = progressOn(out, STOPS.mirage, 0, out.length);
  const uhasOut  = progressOn(out, STOPS.uhas, 0, out.length);

  const southPoly = offsetRight(join([...SOGAKOFE_OUT].reverse(), poly(jz, 62)), ROUTE.polyLane);
  const northbound = offsetRight(join([...GBALAVE_NW].reverse(), [...EAST_ROAD].reverse()), ROUTE.lane);
  const backLine = roundCorners(join(southPoly, cutAtZ(northbound, STOPS.hostel.z)), ROUTE.radius);
  const back = makePath(backLine, cruiseAt);
  const gateOut   = progressOn(back, { x: polyCentreX(STOPS.gateOut.z), z: STOPS.gateOut.z }, 0, back.length);
  const mirageBack = progressOn(back, STOPS.mirage, 0, back.length);
  const uhasBack   = progressOn(back, STOPS.uhas, 0, back.length);
  return { out, gateIn, mirageOut, uhasOut, back, gateOut, mirageBack, uhasBack };
}

// --- the AI driver ------------------------------------------------------------------------------------------------

/** What a bus's AI driver needs of its coach (scene/vehicleSpecs.ts CarSpec). */
export interface BusSpec {
  wheelbase: number;
  rearAxle: number;
  steerMax: number;
  length: number;
}

/** Something else on the road: a keke, a car, another bus. */
export interface Mover extends Pose {
  speed: number;
}

/** One AI driver's place on its path, and how long it has been held up. */
export interface Follower {
  /** Metres along the path. */
  at: number;
  /** Seconds stopped behind something. */
  held: number;
  /** Seconds not getting anywhere with nothing in the way: stuck on something. */
  stuck: number;
  /** How far left of its lane it is driving (m): out round something stopped in it. */
  shift: number;
  /** Out round it until this far along. */
  passUntil: number;
}

export const newFollower = (at = 0): Follower => ({ at, held: 0, stuck: 0, shift: 0, passUntil: -1 });

/**
 * [guess] Going round a keke or a car stopped in the lane: how far out (m), after how long stopped behind it (s), how
 * much clear road it wants, how far past it before pulling back in, and how gradually it moves over: `perMetre` of
 * the way for every metre it drives (so it never swings out standing still), at least `rate` m/s.
 */
export const PASS = { out: 2.8, after: 3, clear: 60, past: 8, perMetre: 0.5, rate: 0.15, behind: 7 };

/** The lane `d` m along, moved `shift` m to its left (a heading's left is (cos yaw, -sin yaw)). */
function laneAt(path: Path, d: number, shift: number): Pose {
  const p = pointAt(path, d);
  return { x: p.x + Math.cos(p.yaw) * shift, z: p.z - Math.sin(p.yaw) * shift, yaw: p.yaw };
}

/**
 * One frame of controls for an AI bus on `path`, stopping at `stopAt` m along it (the next stop, or the path's end).
 * Pure pursuit from the rear axle for the steering; for the pedal, the path's speed, slowing for the stop and for
 * anything in the lane ahead. It follows what's moving and doesn't overtake it; something stopped in the lane for a
 * few seconds it goes round, out over the middle, once nothing is coming the other way. People on foot are
 * stepVehicle's business: AI cars stop for them.
 */
export function followPath(
  spec: BusSpec,
  bus: Pose,
  speed: number,
  path: Path,
  f: Follower,
  stopAt: number,
  movers: readonly Mover[] = [],
  dt = 1 / 60,
  fits?: (p: Pose) => boolean,
): { controls: DriveControls; arrived: boolean; holdUp: boolean } {
  f.at = progressOn(path, bus, f.at - 2, 25);
  const i = indexAt(path, f.at);
  const v = Math.max(0, speed);
  const fx = Math.sin(bus.yaw);
  const fz = Math.cos(bus.yaw);

  // how fast: the path's speed, down to a stop at stopAt
  let want = path.v[i];
  const toStop = stopAt - f.at;
  want = Math.min(want, Math.sqrt(2 * ROUTE.slowing * Math.max(0, toStop - 0.5)));

  // what's on the road ahead: the nearest thing in our lane, and whether the other lane is clear to go round it
  let holdUp = false;
  let leader: { there: number; speed: number } | null = null;
  const seen: { there: number; lat: number; speed: number; toward: boolean }[] = [];
  for (const m of movers) {
    const gap = Math.hypot(m.x - bus.x, m.z - bus.z);
    if (gap > PASS.clear + 10 || gap < 0.5) continue;
    if ((m.x - bus.x) * fx + (m.z - bus.z) * fz <= 0) continue;
    const there = progressOn(path, m, f.at, PASS.clear);
    if (there <= f.at) continue;
    const p = pointAt(path, there);
    const lat = (m.x - p.x) * Math.cos(p.yaw) - (m.z - p.z) * Math.sin(p.yaw); // + is left of our lane
    if (Math.hypot(m.x - p.x - Math.cos(p.yaw) * lat, m.z - p.z + Math.sin(p.yaw) * lat) > 3) continue; // off the path's end
    const along = m.speed * Math.cos(wrap(m.yaw - p.yaw));
    seen.push({ there, lat, speed: Math.abs(m.speed), toward: along < -0.5 });
    // in our lane (a bus's half and a keke's): oncoming traffic in the other lane passes 2.6 m off
    if (Math.abs(lat - f.shift) > 1.9 || gap > 45) continue;
    // its back is about 2 m behind its middle, ours half a bus ahead of ours: keep 4 m between, more behind something
    // stopped (room to pull out round it)
    const room = there - f.at - spec.length / 2 - 2 - (Math.abs(m.speed) < 0.3 ? PASS.behind : 4);
    const limit = room > 0 ? Math.max(0, along) + Math.sqrt(2 * ROUTE.slowing * room) : 0;
    if (limit < want) {
      want = limit;
      holdUp = limit < 0.5;
    }
    if (!leader || there < leader.there) leader = { there, speed: Math.abs(m.speed) };
  }
  f.held = holdUp ? f.held + dt : 0;
  // go round something that has stopped in the lane (not near a stop of ours), if the other lane is clear: nothing
  // coming, and nothing standing in it beside or just past what we're going round
  if (leader && leader.speed < 0.3 && f.held > PASS.after && toStop > leader.there - f.at + 15) {
    const L = leader;
    const until = L.there + spec.length / 2 + PASS.past;
    // out there, and room to pull back in after (the shift comes back at PASS.rate, slowly)
    const clearTo = until + spec.length + 10;
    const blocked = seen.some((o) => o.lat > 1.0 && o.lat < PASS.out + 2.5 && (o.toward || (o.there > L.there - 5 && o.there < clearTo)));
    // and a bus fits out there all the way (nothing solid beside the road, and clear of what it's going round)
    let room = !blocked;
    for (let d = L.there - spec.length; room && fits && d <= until + spec.length / 2; d += 2) room = fits(laneAt(path, d, PASS.out));
    if (room) f.passUntil = until;
  }
  const out = f.at < f.passUntil ? PASS.out : 0;
  const step = Math.max(PASS.rate, PASS.perMetre * v) * dt;
  f.shift += Math.max(-step, Math.min(step, out - f.shift));

  // where to aim: a point ahead of the rear axle, further at speed
  const rear = { x: bus.x + fx * spec.rearAxle, z: bus.z + fz * spec.rearAxle };
  // nearer while out round something: it holds the line out there tighter
  const look = f.shift > 0.05 || f.passUntil > f.at ? Math.max(6, 4 + 0.5 * v) : Math.min(14, Math.max(8, 7 + 0.7 * v));
  const aim = laneAt(path, f.at + spec.rearAxle + look, f.shift);
  const dx = aim.x - rear.x;
  const dz = aim.z - rear.z;
  const chord = Math.max(3, Math.hypot(dx, dz));
  const alpha = wrap(Math.atan2(dx, dz) - bus.yaw);
  const wheel = Math.atan((2 * spec.wheelbase * Math.sin(alpha)) / chord);
  const steer = Math.max(-1, Math.min(1, wheel / spec.steerMax));
  if (Math.abs(f.shift - out) > 0.2) want = Math.min(want, 4); // pulling out or back in: slowly

  const arrived = toStop < ROUTE.stopReach && v < ROUTE.stopSpeed;
  const crawling = v < 0.3 && want > 1.5 && !holdUp;
  f.stuck = crawling ? f.stuck + dt : Math.max(0, f.stuck - dt * 2);

  if (want < 0.3 && v < 0.6) return { controls: { pedal: 0, steer, handbrake: true }, arrived, holdUp };
  const err = want - v;
  const pedal = err > 0 ? Math.min(1, 0.25 + err * 0.5) : Math.max(-1, err * 0.6);
  // a stopped bus pressing back would select reverse: hold it on the brake instead
  if (pedal < 0 && v < 0.3) return { controls: { pedal: 0, steer, handbrake: true }, arrived, holdUp };
  return { controls: { pedal, steer, handbrake: false }, arrived, holdUp };
}

/**
 * Where a bus held up for good (a keke parked in each lane, say) can be put instead, out of sight: the first pose
 * along `path` from `from` m on where `clear` says it fits, or null within `within` m.
 */
export function clearAhead(path: Path, from: number, clear: (p: Pose) => boolean, within = 60): Pose | null {
  for (let d = from; d <= Math.min(path.length - 2, from + within); d += 2) {
    const p = pointAt(path, d);
    if (clear(p)) return p;
  }
  return null;
}
