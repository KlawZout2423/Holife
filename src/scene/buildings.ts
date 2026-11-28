// The big buildings at the front of the campus, modelled by hand from photos and the campus map. Every other
// building comes from its OpenStreetMap outline (footprints.ts); OSM has no outline for the Asogli Complex, and
// its outline of the auditorium and the F. O. Kwami Block overlaps these, so these win (layout.ts, FOOTPRINTS.margin).
// [photo] the user's Public Affairs Office photos (2021: from the walk to the porch, from outside the gate, from Poly
//   Road by the F. O. Kwami Block), a drone shot over the porch, and Street View photospheres (Dec 2022, Jan 2023):
//   G. M. Afeti Auditorium (and the user's photos of 2026-11-25, which settle its front: auditorium() below): white
//   walls in a cream frame; a big gable over each end, set back behind
//   a roof terrace with air conditioners and fat black ducts on it; a two-storey porch on the face into the campus
//   (columns, a balcony with white balusters, a small gable of its own, the name across it), a round tower of glass
//   block between the hall and its west wing. The corner towards the gate is cut on a slant: a curved bay of glass
//   block, then the face with the name in blue capitals over two floors of balconies, then a taller round tower of
//   glass block; balconies on every upper floor down the boulevard face beyond it. Separate windows, not bands of
//   glass; a pale green roof.
//   F. O. Kwami Block: a long three-storey block with open verandas facing the car park, and at the road end its head,
//   four cream storeys with a black water tank on the flat roof and the name on its east face.
//   Asogli Complex: salmon pink now (it was white), a long balcony with white balusters on every floor.
// [osm] where the auditorium's slanted corner and the F. O. Kwami Block stand; [map] the Asogli Complex.
// [guess] heights, every size, how many windows.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { areaBox, blockers, boxes, canvasTexture, fitText, lambert, roundFootprint, single, type BoxSpec, type Placement } from './kit.ts';
import { EAST, WEST, type Area, type Point2 } from './layout.ts';
import { buildAuditorium, HALL, HALL_RING } from './auditorium.ts';
import { leafyShrubs, plasterMaterial } from './nature.ts';
import {
  AFETI_CREAM, Bars, DRAPE_BLUE, DRAPE_WHITE, Glazing, balconyPath, beam, column, drape, flatArch, hedgeBlock, hedgeRow, htuBoard, mergeAll, norfolkPine,
  parapetMaterial, parapetStrip, rakes, slab, slabUnder, towers, type Fixture, type GlazeKind,
} from './afeti.ts';
import { openingsMaterial, openingUv, type DoorKind, type WindowKind } from './openings.ts';

const CREAM = 0xf3ecdc; // [photo] auditorium, F. O. Kwami Block: cream paint, a little warmer than the white trim
const PINK = 0xe4b6a4; // [photo] Asogli Complex, 2021: salmon pink
/**
 * [photo] The auditorium (the user's photos from the forecourt, 2026-11-25): white walls in a cream frame. The plaster
 * photo under plasterMaterial is a warm beige, so even with PLASTER_LIFT these came out tan; their own paint (a little
 * blue, brighter) cancels that cast. The F. O. Kwami Block keeps its warm cream.
 */
const AUD_WHITE = 0xf5f3ee;
const AUD_PAINT = 0xe6eef6;
const AUD_LIFT = 1.58;
const AUD_BAND = 0xe8d7a4;
/**
 * [photo] The cream strips up the face into the campus, measured on the straight-on photo against the floors: the
 * west block's end, two bays of wide windows, the porch, three bays of small ones, the east block's end.
 */
const AUD_STRIPS = [WEST.auditoriumWest.minX, -50.1, WEST.porch.minX, WEST.porch.maxX, -31.6, -27.3, WEST.auditoriumEast.maxX];
/**
 * plasterMaterial multiplies every paint by its plaster's own colour (about 0.7 bright), which left these walls tan;
 * the photos have them nearly as light as the white trim. This gives that back.
 */
export const PLASTER_LIFT = 1.3;
const TRIM = 0xf6f3ec; // [photo] white slabs, cornices and balusters
const GREEN_ROOF = 0x8fcaa6; // [photo]
const LETTER_BLUE = '#1d5fb4'; // [photo]
const HEDGE_GREEN = 0x3f6a2e; // [photo] the clipped hedges along the auditorium's walls: dark green
const TOP_GLASS = 14; // [photo] where the glass block stops up the stair towers: by the top of the top floor's windows
const FLOOR = 3.6; // [guess] floor to floor in the big blocks
/**
 * [photo, from the boulevard, 2026-11-25] How much of the boulevard block's side is panelled, from its front corner:
 * measured on that photo, taken square to it (its floor bands as far apart at both ends), against the 3.6 m floors.
 * North of it, walkways set back `WALK_DEEP` on the floors above, to the end with the university's board.
 */
const PANELLED = 12.2;
const WALK_DEEP = 2.2;
/** [photo, from the boulevard] The radius the fascia curves round the boulevard block's front corner on. */
const FASCIA_R = 1.0;
const ROOF_GREY = 0xaaa59b; // flat concrete roofs and terraces

/** Windows and doors laid on the openings atlas (openings.ts): one draw call for every building here. */
class Openings {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];

  /** One opening `w` wide and `h` tall, its bottom middle at (x, y, z), on a wall facing (nx, nz). */
  add(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, kind: WindowKind | DoorKind): void {
    const off = 0.03; // just proud of the wall
    const [cx, cz] = [x + nx * off, z + nz * off];
    const [rx, rz] = [nz * (w / 2), -nx * (w / 2)]; // to the right of someone outside facing the wall
    const p = [
      [cx + rx, y, cz + rz], // bottom right
      [cx - rx, y, cz - rz], // bottom left
      [cx - rx, y + h, cz - rz], // top left
      [cx + rx, y + h, cz + rz], // top right
    ];
    const t = openingUv(kind);
    // (p2 - p0) × (p1 - p0) points along n, so these two triangles face out.
    for (const i of [0, 2, 1, 0, 3, 2]) {
      this.pos.push(...p[i]);
      this.nor.push(nx, 0, nz);
      this.uv.push(t[i * 2], t[i * 2 + 1]);
    }
  }

  mesh(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(this.pos.length).fill(1), 3));
    return single('front campus windows', g, openingsMaterial());
  }
}

/** Upright planes of balusters along the balconies, porch and verandas: one draw call, the gaps cut out. */
class Balustrades {
  readonly pos: number[] = [];
  readonly uv: number[] = [];
  /** A run from (ax, az) to (bx, bz) standing on y, `h` tall. One picture of the balusters per 1.2 m. */
  add(ax: number, az: number, bx: number, bz: number, y: number, h = 1.0): void {
    const u = Math.hypot(bx - ax, bz - az) / 1.2;
    const p = [[ax, y, az], [bx, y, bz], [bx, y + h, bz], [ax, y + h, az]];
    const t = [[0, 0], [u, 0], [u, 1], [0, 1]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...p[i]);
      this.uv.push(...t[i]);
    }
  }

  mesh(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    const tex = canvasTexture(128, 96, (ctx) => {
      ctx.clearRect(0, 0, 128, 96);
      ctx.fillStyle = '#f6f3ec';
      ctx.fillRect(0, 0, 128, 12); // handrail
      ctx.fillRect(0, 86, 128, 10); // bottom rail
      for (let k = 0; k < 6; k++) {
        // a turned baluster: narrow neck, round belly
        const x = 10 + k * 21.6;
        ctx.fillRect(x - 3, 12, 6, 74);
        ctx.beginPath();
        ctx.ellipse(x, 58, 6.5, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(x - 5.5, 12, 11, 7);
        ctx.fillRect(x - 5.5, 79, 11, 7);
      }
    });
    if (tex) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.anisotropy = 4;
    }
    const material = tex ? lambert({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide }) : lambert({ color: TRIM, side: THREE.DoubleSide });
    return single('balustrades', g, material);
  }
}

/** A round tower or a bay of glass block: a full circle, or `arc` radians of one from `start` (three.js theta). */
interface Drum {
  x: number;
  z: number;
  radius: number;
  height: number;
  start?: number;
  arc?: number;
}

/** Anything that lays windows and doors on a wall: the openings atlas (Openings), or the auditorium's glazing. */
interface Paner {
  add(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, kind: WindowKind | DoorKind): void;
}

/** Collected parts, so each kind is one draw call. */
interface Parts {
  walls: BoxSpec[]; // plaster walls that reach the ground (solid), each its own paint
  audWalls: BoxSpec[]; // the auditorium's, in its white paint (solid)
  // The auditorium in detail (afeti.ts): its windows and glass fronts, the walkways' railings, the porch's cream
  // columns, arches and cornices and its balcony's front, the hedges along its walls, the lamps fixed to it.
  glazing: Glazing;
  bars: Bars;
  cream: THREE.BufferGeometry[];
  parapets: THREE.BufferGeometry[];
  hedges: Placement[];
  blocks: BoxSpec[]; // invisible solid outlines: the hedges, the round columns
  fixtures: Fixture[];
  upper: BoxSpec[]; // plaster up on the roofs: parapets, the walls under the pediments (not solid)
  glass: BoxSpec[]; // the auditorium's ground-floor glazing (auditorium.ts)
  trim: BoxSpec[]; // white slabs, cornices, bands: overhead, not solid
  posts: BoxSpec[]; // white columns and piers that reach the ground: solid
  plaster: THREE.BufferGeometry[]; // the auditorium's gable ends, white
  roofs: THREE.BufferGeometry[]; // green
  flatRoofs: THREE.BufferGeometry[]; // grey concrete
  openings: Openings;
  rails: Balustrades;
  slanted: THREE.BufferGeometry[]; // plaster walls at an angle (auditorium.ts), kept solid by `rings`
  rings: number[][];
  turned: THREE.BufferGeometry[]; // white slabs at an angle: the name face's balconies and fascia
  turnedUnder: THREE.BufferGeometry[]; // their undersides
  drums: Drum[];
  units: BoxSpec[]; // air conditioners
  ducts: THREE.BufferGeometry[]; // their black ducts
  drapes: THREE.BufferGeometry[]; // the ceremony drapes, coloured in their vertices
  wraps: BoxSpec[]; // blue cloth round the columns
}

export function buildCampusBuildings(scene: THREE.Scene): void {
  const p: Parts = {
    walls: [], audWalls: [], glazing: new Glazing(), bars: new Bars(), cream: [], parapets: [], hedges: [], blocks: [], fixtures: [],
    upper: [], glass: [], trim: [], posts: [], plaster: [], roofs: [], flatRoofs: [], openings: new Openings(), rails: new Balustrades(),
    slanted: [], rings: [], turned: [], turnedUnder: [], drums: [], units: [], ducts: [], drapes: [], wraps: [],
  };
  auditorium(scene, p);
  kwami(scene, p);
  // The ground-floor glass auditorium.ts puts on the boulevard face: aluminium windows on the wall, like the rest.
  for (const b of p.glass) p.glazing.add(b.x + b.w / 2, b.y ?? 0, b.z, 1, 0, b.d, b.h, 'wide', { lit: true, curtains: false });
  const walls = plasterMaterial(0xffffff, PLASTER_LIFT);
  const audWhite = plasterMaterial(AUD_PAINT, AUD_LIFT);
  scene.add(boxes('campus buildings', p.walls, CREAM, { solid: true, material: walls }));
  scene.add(boxes('auditorium walls', p.audWalls, AUD_WHITE, { solid: true, material: audWhite }));
  const glazing = p.glazing.mesh();
  glazing.userData.fixtures = p.fixtures; // world.ts lights them after dark
  scene.add(glazing);
  scene.add(p.bars.mesh());
  const cream = mergeAll(p.cream);
  if (cream) scene.add(single('auditorium cream trim', cream, lambert({ color: AFETI_CREAM })));
  const parapets = mergeAll(p.parapets);
  if (parapets) scene.add(single('porch balcony front', parapets, parapetMaterial()));
  scene.add(leafyShrubs('auditorium hedges', p.hedges, HEDGE_GREEN));
  scene.add(blockers('auditorium outlines', p.blocks));
  scene.add(boxes('campus buildings: on the roofs', p.upper, CREAM, { material: walls }));
  const slanted = single('campus buildings: slanted walls', mergeGeometries(p.slanted), audWhite); // (only the auditorium's)
  slanted.userData.solidRings = p.rings;
  scene.add(slanted);
  scene.add(boxes('balconies', p.trim, TRIM));
  scene.add(soffits('soffits', p.trim.filter((b) => (b.y ?? 0) >= 2.5 && b.w > 0.5 && b.d > 0.5)));
  scene.add(single('turned balconies', mergeGeometries(p.turned), lambert({ color: TRIM })));
  const under = lambert({ color: 0xe6e1d6 });
  const turnedUnder = single('turned soffits', mergeGeometries(p.turnedUnder), under);
  shadeFill(turnedUnder, under, 0.24);
  scene.add(turnedUnder);
  scene.add(boxes('porch columns', p.posts, TRIM, { solid: true }));
  scene.add(single('gables', mergeGeometries(p.plaster), audWhite)); // (only the auditorium's)
  scene.add(single('green roofs', mergeGeometries(p.roofs), lambert({ color: GREEN_ROOF, flatShading: true })));
  scene.add(single('flat roofs', mergeGeometries(p.flatRoofs), lambert({ color: ROOF_GREY })));
  scene.add(boxes('air conditioners', p.units, 0xdcdedb));
  scene.add(single('air conditioner ducts', mergeGeometries(p.ducts), lambert({ color: 0x1c1d1f })));
  for (const m of towers(p.drums, TOP_GLASS)) scene.add(m);
  scene.add(p.openings.mesh());
  scene.add(p.rails.mesh());
  scene.add(single('ceremony drapes', mergeGeometries(p.drapes), lambert({ vertexColors: true, side: THREE.DoubleSide })));
  scene.add(boxes('cloth round the columns', p.wraps, DRAPE_BLUE));
}

/**
 * Lights a mesh's downward faces the way daylight bounced off the paving and walls does. The hemisphere light gives
 * anything facing down only its laterite-brown ground colour, which reads orange under a white slab; so each frame the
 * material also glows `amount` of the sky light's own colour and strength, and fades with it at night.
 */
export function shadeFill(mesh: THREE.Mesh, material: THREE.MeshLambertMaterial, amount: number): void {
  let sky: THREE.HemisphereLight | null | undefined;
  mesh.onBeforeRender = (_renderer, scene) => {
    if (sky === undefined) {
      sky = null;
      scene.traverse((o) => {
        if ((o as THREE.HemisphereLight).isHemisphereLight) sky = o as THREE.HemisphereLight;
      });
    }
    if (sky) material.emissive.copy(sky.color).multiplyScalar(sky.intensity * amount);
  };
}

/** The undersides of overhead slabs: a pale ceiling just under each box, facing down, lit by shadeFill. */
function soffits(name: string, specs: readonly BoxSpec[]): THREE.Mesh {
  const parts = specs.map((b) => new THREE.PlaneGeometry(b.w, b.d).rotateX(Math.PI / 2).translate(b.x, (b.y ?? 0) - 0.02, b.z));
  const material = lambert({ color: 0xe6e1d6 });
  const mesh = single(name, mergeGeometries(parts), material);
  shadeFill(mesh, material, 0.24);
  return mesh;
}

/** The bottom of each floor's windows, for `n` floors. */
const floors = (n: number, first = 1.1, every = FLOOR) => Array.from({ length: n }, (_, k) => first + k * every);

/** A face of a building: from (ax, az) to (bx, bz), facing out along (nx, nz). */
interface Face {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  nx: number;
  nz: number;
}

/** The four faces of an axis-aligned block. */
function faces(a: Area): Record<'n' | 's' | 'e' | 'w', Face> {
  return {
    n: { ax: a.minX, az: a.minZ, bx: a.maxX, bz: a.minZ, nx: 0, nz: -1 }, // towards -z: into the campus
    s: { ax: a.minX, az: a.maxZ, bx: a.maxX, bz: a.maxZ, nx: 0, nz: 1 }, // towards +z: the road
    w: { ax: a.minX, az: a.minZ, bx: a.minX, bz: a.maxZ, nx: -1, nz: 0 },
    e: { ax: a.maxX, az: a.minZ, bx: a.maxX, bz: a.maxZ, nx: 1, nz: 0 },
  };
}

/** The face from a to b, facing to the right as you go (the way HALL_RING goes round). */
function faceOf(a: Point2, b: Point2): Face {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { ax: a[0], az: a[1], bx: b[0], bz: b[1], nx: -(b[1] - a[1]) / len, nz: (b[0] - a[0]) / len };
}

/** The point `s` m along a face from its start, `out` m in front of it. */
function along(f: Face, s: number, out = 0): Point2 {
  const len = Math.hypot(f.bx - f.ax, f.bz - f.az);
  return [f.ax + ((f.bx - f.ax) * s) / len + f.nx * out, f.az + ((f.bz - f.az) * s) / len + f.nz * out];
}

/**
 * A window every `bay` m along a face on each floor in `ys`, 1.3 m tall and 1.4 m wide [guess], leaving out any
 * where `skip(along, y)` says (along: metres from the face's start). Returns where each one went.
 */
function windowRows(o: Paner, f: Face, ys: readonly number[], skip: (along: number, y: number) => boolean = () => false, bay = 3, kind: WindowKind = 'campus'): { x: number; y: number; z: number }[] {
  const len = Math.hypot(f.bx - f.ax, f.bz - f.az);
  const n = Math.floor((len - 1) / bay);
  const out: { x: number; y: number; z: number }[] = [];
  if (n < 1) return out;
  for (const y of ys) {
    for (let k = 0; k < n; k++) {
      const t = ((k + 0.5) / n) * len;
      if (skip(t, y)) continue;
      const [x, z] = along(f, t);
      o.add(x, y, z, f.nx, f.nz, 1.4, 1.3, kind);
      out.push({ x, y, z });
    }
  }
  return out;
}

/**
 * A balcony along a face at height y: a white slab `deep` m out from the wall with balusters along its edge and ends.
 * Overhead, so not solid. `inset` keeps it short of the face's corners. Faces along an axis only.
 */
function balcony(p: Parts, f: Face, y: number, deep = 1.4, inset = 0.6): void {
  const len = Math.hypot(f.bx - f.ax, f.bz - f.az);
  const [tx, tz] = [(f.bx - f.ax) / len, (f.bz - f.az) / len];
  const [a0x, a0z] = [f.ax + tx * inset, f.az + tz * inset];
  const [b0x, b0z] = [f.bx - tx * inset, f.bz - tz * inset];
  const [ox, oz] = [f.nx * deep, f.nz * deep];
  const xs = [a0x, b0x, a0x + ox, b0x + ox];
  const zs = [a0z, b0z, a0z + oz, b0z + oz];
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  p.trim.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h: 0.22, y: y - 0.22 });
  p.rails.add(a0x + ox, a0z + oz, b0x + ox, b0z + oz, y);
  p.rails.add(a0x, a0z, a0x + ox, a0z + oz, y);
  p.rails.add(b0x, b0z, b0x + ox, b0z + oz, y);
}

/**
 * A white slab along a face at any angle, from `s0` to `s1` m along it, `deep` m out, its top at y, `thick` thick;
 * with its underside. Overhead, so not solid.
 */
function turnedSlab(p: Parts, f: Face, s0: number, s1: number, deep: number, y: number, thick: number): void {
  const [ax, az] = along(f, s0, deep / 2);
  const [bx, bz] = along(f, s1, deep / 2);
  const yaw = Math.atan2(-(bz - az), bx - ax);
  const [cx, cz] = [(ax + bx) / 2, (az + bz) / 2];
  p.turned.push(new THREE.BoxGeometry(s1 - s0, thick, deep).rotateY(yaw).translate(cx, y - thick / 2, cz));
  p.turnedUnder.push(new THREE.PlaneGeometry(s1 - s0, deep).rotateX(Math.PI / 2).rotateY(yaw).translate(cx, y - thick - 0.02, cz));
}

/**
 * A band along a face that runs along an axis, from y to y + h: it stands `out` m proud of the wall and reaches
 * `deep` m back from its front. A cornice, a tan floor band, a parapet on the wall's top (out 0).
 */
function band(list: BoxSpec[], f: Face, y: number, h: number, out: number, color?: number, deep = out + 0.05): void {
  const alongX = f.nz !== 0;
  const [x0, x1, z0, z1] = [Math.min(f.ax, f.bx), Math.max(f.ax, f.bx), Math.min(f.az, f.bz), Math.max(f.az, f.bz)];
  const mid = out - deep / 2; // the band's middle, measured out from the wall
  list.push(alongX
    ? { x: (x0 + x1) / 2, z: f.az + f.nz * mid, w: x1 - x0 + 2 * out, d: deep, h, y, color }
    : { x: f.ax + f.nx * mid, z: (z0 + z1) / 2, w: deep, d: z1 - z0 + 2 * out, h, y, color });
}

/** A white cornice band round the top of a block, standing proud of its walls. */
function cornice(p: Parts, a: Area, y: number, h = 0.45, out = 0.25): void {
  p.trim.push({ x: (a.minX + a.maxX) / 2, z: (a.minZ + a.maxZ) / 2, w: a.maxX - a.minX + 2 * out, d: a.maxZ - a.minZ + 2 * out, h, y });
}

/**
 * A gabled roof over an area, ridge along z, eaves `over` m out on the long sides: the two green slopes, and the
 * upright triangle at each end (in plaster) that makes the pediments. `ends` picks which ends get a triangle.
 */
function gableRoof(p: Parts, a: Area, eave: number, rise: number, over: number, ends: { n: boolean; s: boolean } = { n: true, s: true }, endOver = 0.4): void {
  const cx = (a.minX + a.maxX) / 2;
  const half = (a.maxX - a.minX) / 2;
  const drop = (rise * over) / half; // the slope carried on past the wall
  const [z0, z1] = [a.minZ - endOver, a.maxZ + endOver];
  const top = eave + rise;
  const v = (x: number, y: number, z: number) => [x, y, z];
  const slopes: number[][][] = [
    [v(a.minX - over, eave - drop, z0), v(a.minX - over, eave - drop, z1), v(cx, top, z1), v(cx, top, z0)],
    [v(a.maxX + over, eave - drop, z1), v(a.maxX + over, eave - drop, z0), v(cx, top, z0), v(cx, top, z1)],
  ];
  const pos: number[] = [];
  for (const q of slopes) for (const i of [0, 1, 2, 0, 2, 3]) pos.push(...q[i]);
  // Underside of each slope too, so the overhang reads from below.
  for (const q of slopes) for (const i of [0, 2, 1, 0, 3, 2]) pos.push(...q[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  p.roofs.push(g);
  for (const [on, z, s] of [[ends.n, a.minZ, -1], [ends.s, a.maxZ, 1]] as const) {
    if (!on) continue;
    const tri = s < 0 ? [a.maxX, eave, z, a.minX, eave, z, cx, top, z] : [a.minX, eave, z, a.maxX, eave, z, cx, top, z];
    const t = new THREE.BufferGeometry();
    t.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
    t.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, s, 0, 0, s, 0, 0, s], 3));
    p.plaster.push(t);
  }
}

/** A flat roof over a ring [x0, z0, x1, z1, ...] at y, facing up. */
function flatRoof(p: Parts, ring: readonly number[], y: number): void {
  const shape = new THREE.Shape();
  for (let i = 0; i < ring.length; i += 2) (i ? shape.lineTo(ring[i], -ring[i + 1]) : shape.moveTo(ring[i], -ring[i + 1]));
  p.flatRoofs.push(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0).deleteAttribute('uv'));
}

/** A sign: a plate of `bg` with the text in blue, w × h m, facing (nx, nz), its middle at (x, y, z). */
function sign(scene: THREE.Scene, name: string, text: string, x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, bg = '#f6f3ec'): void {
  const px = Math.round((1024 * h) / w);
  const tex = canvasTexture(1024, Math.max(48, px), (ctx) => {
    const H = Math.max(48, px);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, H);
    fitText(ctx, text, 512, H / 2 + 2, 980, H * 0.8, LETTER_BLUE, 4);
  });
  const plate = new THREE.PlaneGeometry(w, h).rotateY(Math.atan2(nx, nz)).translate(x + nx * 0.04, y, z + nz * 0.04);
  scene.add(single(name, plate, lambert(tex ? { map: tex } : { color: 0xf6f3ec })));
}

/**
 * [photo] On a roof terrace in front of a pediment: air conditioners along the parapet, each with a fat black duct
 * running back into the attic under the pediment. `face` is the terrace's outer edge z, `attic` the pediment's.
 */
function terrace(p: Parts, xs: readonly number[], face: number, attic: number, y: number): void {
  const dir = Math.sign(attic - face);
  for (const x of xs) {
    const uz = face + dir * 0.9;
    p.units.push({ x, z: uz, w: 1.1, d: 0.75, h: 0.95, y });
    const len = Math.abs(attic - uz) - 0.3;
    const mid = uz + dir * (0.3 + len / 2);
    p.ducts.push(new THREE.CylinderGeometry(0.34, 0.34, len, 12, 1, true).rotateX(Math.PI / 2).translate(x, y + 0.62, mid));
  }
}

/**
 * G. M. Afeti Auditorium (map no. 3): its outside. The walls and everything inside are auditorium.ts.
 * [photo] the user's photos from the forecourt and from the boulevard (2026-11-25): a wide, low front of four
 * storeys, white walls in a cream frame (a band at every floor, an upright strip between the bays); three bays east
 * of the porch, carried on by a block added on the boulevard side (WEST.auditoriumEast), small windows in pairs on
 * the lower floors there and wide ones on the west side, a band of wide windows right across the top floor; over it
 * all a broad, low gable set back behind the top floor.
 */
function auditorium(scene: THREE.Scene, p: Parts): void {
  const a = WEST.auditorium;
  const h = WEST.auditoriumHeight;
  const ext = WEST.auditoriumEast;
  const wb = WEST.auditoriumWest;
  const { bay, turn, end } = WEST.corner;
  buildAuditorium(scene, { ...p, walls: p.audWalls }, h);

  // The blocks either side of the hall's front half: their walls (solid), flat roofs, parapets. The boulevard block's
  // walkway bay (boulevardFace) is set back over its ground floor; at the ground its outline is the block's as before.
  const bay0 = ext.minZ + PANELLED;
  const recess = ext.maxX - WALK_DEEP;
  p.audWalls.push(
    areaBox({ ...ext, maxZ: bay0 }, h, 0, AUD_WHITE),
    areaBox({ ...ext, minZ: bay0, maxX: recess }, h, 0, AUD_WHITE),
    areaBox({ ...ext, minZ: bay0, minX: recess }, FLOOR, 0, AUD_WHITE),
    areaBox(wb, h, 0, AUD_WHITE),
  );
  for (const b of [ext, wb]) flatRoof(p, [b.minX, b.minZ, b.maxX, b.minZ, b.maxX, b.maxZ, b.minX, b.maxZ], h + 0.01);

  // The roof: flat over the whole outline, a parapet round it; on it the big gable, set back from the front behind a
  // terrace, over the front half of the hall and the blocks beside it, its back end over the hall's flat roof.
  flatRoof(p, HALL_RING, h + 0.01);
  const attic = 1.0; // [photo] a strip of dark louvres along the foot of each pediment
  const g: Area = { minX: wb.minX, maxX: ext.maxX - 4, minZ: a.minZ + 2.5, maxZ: ext.maxZ };
  gableRoof(p, g, h + attic, WEST.gableRise.main, 0.4);
  const por = WEST.porch;
  const pcx = (por.minX + por.maxX) / 2;
  for (const z of [g.minZ, g.maxZ]) {
    const nz = z < (a.minZ + a.maxZ) / 2 ? -1 : 1;
    p.upper.push({ x: (g.minX + g.maxX) / 2, z: z - nz * 0.15, w: g.maxX - g.minX, d: 0.3, h: attic, y: h });
    for (let x = g.minX + 1.6; x < g.maxX - 1; x += 2.2) p.openings.add(x, h + 0.15, z, 0, nz, 1.5, 0.7, 'louvre');
    // [photo] a dark vent high in each pediment.
    p.trim.push({ x: (g.minX + g.maxX) / 2, z: z + nz * 0.03, w: 2.4, d: 0.08, h: 0.35, y: h + attic + 1.5, color: 0x5a5e62 });
    // [photo] at the front, a pair either side of the porch's gable; at the back, clear of the round tower.
    terrace(p, nz < 0 ? [ext.maxX - 9, ext.maxX - 11, pcx - 3.5, pcx - 6] : [g.minX + 3, g.minX + 6.5, g.minX + 10], nz < 0 ? a.minZ : z + 5, z, h);
  }

  // Faces, round from the porch: the face into the campus (the hall's and the blocks'), the boulevard face, the
  // slanted corner, the road end, the west, and the west block's above the wing.
  const f = faces(a);
  const fe = faces(ext);
  const fw = faces(wb);
  const front: Face = { ...f.n, ax: wb.minX, bx: ext.maxX };
  const east: Face = { ax: a.maxX, az: ext.maxZ, bx: a.maxX, bz: end[1], nx: 1, nz: 0 };
  const road: Face = { ax: a.minX, az: a.maxZ, bx: bay[0], bz: a.maxZ, nx: 0, nz: 1 };
  const west: Face = { ...f.w, az: wb.maxZ };
  for (const face of [front, east, road, west, fe.e, fe.s, fw.w, fw.s]) {
    // [photo] a deep cream fascia round the top from just over the top floor's tall windows, no parapet over it; [photo,
    // from the boulevard] it turns the boulevard block's front corner on a curve (the quarter round below).
    const fascia = face === front ? { ...face, bx: ext.maxX - FASCIA_R - 0.35 } : face === fe.e ? { ...face, az: ext.minZ + FASCIA_R + 0.35 } : face;
    band(p.trim, fascia, h - 1.8, 2.1, 0.35, AUD_BAND, 0.6);
    if (face === fe.e) continue; // its floor bands are the frame boulevardFace() builds
    for (let k = 1; k <= 3; k++) band(p.trim, face, k * FLOOR - 0.35, 0.32, 0.05, AUD_BAND); // [photo] cream floor bands
  }
  p.cream.push(new THREE.CylinderGeometry(FASCIA_R + 0.35, FASCIA_R + 0.35, 2.1, 10, 1, false, Math.PI / 2, Math.PI / 2).translate(ext.maxX - FASCIA_R, h - 1.8 + 1.05, ext.minZ + FASCIA_R));

  // [photo] The face into the campus, bay by bay between the cream strips: west of the porch two bays of wide windows
  // on every floor; east of it three bays of small windows (four in the one by the porch, a pair in the others);
  // across the top floor wide windows in every bay but the last at the east end.
  const ys = floors(4);
  // (the one on the boulevard corner stops under the fascia, which curves round that corner)
  for (const x of AUD_STRIPS) p.trim.push({ x, z: a.minZ - 0.06, w: 0.45, d: 0.14, h: x === ext.maxX ? h - 1.8 : h - 0.55, y: 0, color: AUD_BAND });
  for (let i = 0; i + 1 < AUD_STRIPS.length; i++) {
    const [b0, b1] = [AUD_STRIPS[i], AUD_STRIPS[i + 1]];
    const m = (b0 + b1) / 2;
    const panes = (y: number, n: number, w: number, hh: number) => {
      for (let k = 0; k < n; k++) p.glazing.add(m + (k - (n - 1) / 2) * (w + 0.1), y, a.minZ, 0, -1, w, hh, hh >= 1.95 ? 'tall' : 'wide');
    };
    const small = (y: number, n: number) => {
      for (let k = 0; k < n; k++) p.glazing.add(m + (k - (n - 1) / 2) * 1.1, y + 0.15, a.minZ, 0, -1, 0.9, 1.0, 'small');
    };
    const n = Math.max(2, Math.round((b1 - b0) / 1.8));
    const wide = (y: number, hh: number) => panes(y, n, (b1 - b0 - 0.6) / n - 0.1, hh);
    const eastEnd = b1 === ext.maxX;
    if (eastEnd) small(ys[3], 2);
    else wide(ys[3] - 0.15, 2.2); // the top floor's band of tall wide windows, up to the fascia
    if (b0 === por.minX) continue; // the porch's bay: its glass fronts are the porch's, its gable over the next floor
    for (const y of ys.slice(0, 3)) {
      if (b1 <= por.minX) wide(y, 1.5);
      else small(y, b0 === por.maxX ? 4 : 2);
    }
  }
  // [photo] Clipped hedges along the foot of the front either side of the porch; a drainpipe down each side of the
  // porch and at both ends; an air conditioner under a window here and there.
  const hz = a.minZ - 0.5;
  for (const [x0, x1] of [[wb.minX + 0.4, por.minX - 0.9], [por.maxX + 0.9, ext.maxX - 0.4]]) {
    p.hedges.push(...hedgeRow(x0, hz, x1, hz, 0.85, 0.8));
    p.blocks.push({ ...hedgeBlock(x0, hz, x1, hz, 0.8), h: 1.5 }); // (too tall to climb onto)
  }
  for (const x of [por.minX - 0.35, por.maxX + 0.35, wb.minX + 0.35, ext.maxX - 0.35]) {
    p.cream.push(new THREE.CylinderGeometry(0.055, 0.055, h - 1.85, 8).translate(x, (h - 1.85) / 2 + 0.05, a.minZ - 0.12));
    p.cream.push(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 8).translate(x, 0.15, a.minZ - 0.12)); // the shoe at its foot
  }
  for (const [x, y] of [[-50.6, ys[2] - 0.8], [-35.3, ys[1] - 0.75]]) p.units.push({ x, z: a.minZ - 0.22, w: 0.85, d: 0.4, h: 0.6, y });

  // [photo, from the boulevard] The block's side on the boulevard: boulevardFace(). Its end towards the gate, with the
  // walkways, is sides().
  boulevardFace(p);

  // The road end [photo, from Poly Road]: plain rows of windows, an air conditioner under every other one.
  const roadWindows = windowRows(p.glazing, road, ys);
  roadWindows.forEach((w, i) => {
    if (w.y > 2 && i % 2 === 0) p.units.push({ x: w.x + 0.2, z: w.z + 0.25, w: 0.85, d: 0.4, h: 0.6, y: w.y - 0.75 });
  });

  // The boulevard face between the block and the round tower: windows on the floors above (auditorium.ts glazes the
  // ground floor).
  const t = WEST.tower;
  const towerSouth = t.z - t.radius - 0.4;
  windowRows(p.glazing, { ...east, bz: towerSouth }, ys.slice(1), () => false, 2.2);

  // West: windows along the hall north of the west block, an air conditioner under some [guess]; and in that block's
  // own end towards the car park.
  windowRows(p.glazing, west, ys).forEach((w, i) => {
    if (w.y > 2 && i % 3 === 1) p.units.push({ x: w.x - 0.22, z: w.z + 0.25, w: 0.4, d: 0.85, h: 0.6, y: w.y - 0.75 });
  });
  windowRows(p.glazing, fw.s, ys);

  nameFace(scene, p, faceOf(turn, end), h);
  // The curved bay of glass block between the road end and the name face: half a drum on the line between them.
  const r = Math.hypot(turn[0] - bay[0], turn[1] - bay[1]) / 2;
  const [mx, mz] = [(bay[0] + turn[0]) / 2, (bay[1] + turn[1]) / 2];
  const start = Math.atan2(bay[0] - mx, bay[1] - mz); // three.js theta: x = r sin, z = r cos
  p.drums.push({ x: mx, z: mz, radius: r, height: h, start, arc: Math.PI });
  const arc: number[] = [];
  for (let k = 0; k <= 12; k++) {
    const th = start + (Math.PI * k) / 12;
    arc.push(mx + r * Math.sin(th), mz + r * Math.cos(th));
  }
  p.rings.push(arc);
  flatRoof(p, arc, h + 0.01);
  p.drums.push({ x: t.x, z: t.z, radius: t.radius, height: t.height });
  p.drums.push({ x: WEST.cornerTower.x, z: WEST.cornerTower.z, radius: WEST.cornerTower.radius, height: WEST.cornerTower.height });
  // (as tall as the tower, so nobody climbs onto it: the player climbs solids 0.35 to 1.3 m high)
  scene.add(blockers('stair tower footprints', [t, WEST.cornerTower].flatMap((d) => roundFootprint(d.x, d.z, d.radius).map((b) => ({ ...b, h: d.height })))));

  porch(scene, p);
  wing(p);
  sides(scene, p);
}

/**
 * [photo, from the boulevard, 2026-11-25] The boulevard block's side, as the photo taken square to it shows it. From
 * the front corner, `PANELLED` m of it in three bays inside a thick cream frame, the panels set back behind it (the
 * frame stands 0.2 m proud, inside the 0.35 m a person keeps from a wall, so nothing new is solid):
 *   - a panel with one small window at its top, beside the middle strip, on every floor;
 *   - the middle strip: a tall four-light window on each floor above, a glass door in a cream surround below;
 *   - a blank panel.
 * Then, to the end with the university's board (sides()), the walkways the photo shows between the panels and the
 * round tower: on the three floors above the ground floor's wall, set back `WALK_DEEP`, a cream slab edge and a white
 * metal railing along each, a square column in the middle, a window and a glass door behind each; the fascia runs on
 * over them. [guess] the walkway bay's depth, the ground floor's window under it.
 */
function boulevardFace(p: Parts): void {
  const ext = WEST.auditoriumEast;
  const h = WEST.auditoriumHeight;
  const x = ext.maxX;
  const out = 0.2;
  const top = h - 1.8; // the fascia's foot
  // The frame's uprights from the corner [from z, to z], and the bays between them.
  const z0 = ext.minZ;
  const corner: [number, number] = [z0 - 0.13, z0 + 0.7]; // (flush with the front's strip round the corner)
  const p1: [number, number] = [z0 + 4.45, z0 + 4.9];
  const p2: [number, number] = [z0 + 7.5, z0 + 7.95];
  const end: [number, number] = [z0 + PANELLED - 0.5, z0 + PANELLED];
  for (const [a, b] of [corner, p1, p2, end]) p.trim.push({ x: x + out / 2, z: (a + b) / 2, w: out, d: b - a, h: top, y: 0, color: AUD_BAND });
  for (let k = 1; k <= 3; k++) p.trim.push({ x: x + out / 2, z: (corner[0] + end[1]) / 2, w: out, d: end[1] - corner[0], h: 0.45, y: k * FLOOR - 0.42, color: AUD_BAND });
  // The panel by the corner: a small window at the top of each floor, beside the strip.
  const smallZ = p1[0] - 0.25 - 0.43;
  for (let k = 0; k < 4; k++) p.glazing.add(x, k * FLOOR + 2.0, smallZ, 1, 0, 0.86, 0.86, 'small');
  // The strip: tall windows above, a glass door in a cream surround below.
  const sz = (p1[1] + p2[0]) / 2;
  for (let k = 1; k <= 3; k++) p.glazing.add(x, k * FLOOR + 0.95, sz, 1, 0, 1.5, 2.05, 'tall');
  p.glazing.add(x, 0.05, sz, 1, 0, 1.6, 2.5, 'double');
  for (const dz of [-0.92, 0.92]) p.trim.push({ x: x + 0.08, z: sz + dz, w: 0.16, d: 0.22, h: 2.75, y: 0, color: AUD_BAND });
  p.trim.push({ x: x + 0.08, z: sz, w: 0.16, d: 2.06, h: 0.3, y: 2.6, color: AUD_BAND });

  // The walkway bay, from the frame's end to the end with the board.
  const [b0, b1] = [end[1], ext.maxZ];
  const bm = (b0 + b1) / 2;
  const bw = b1 - b0;
  const back = x - WALK_DEEP;
  p.glazing.add(x, 1.0, bm, 1, 0, 2.2, 1.5, 'wide'); // the ground floor's wall under it
  for (let k = 1; k <= 3; k++) {
    const y = k * FLOOR;
    if (k > 1) p.trim.push({ x: x - WALK_DEEP / 2, z: bm, w: WALK_DEEP, d: bw, h: 0.25, y: y - 0.25 }); // (the first is the ground floor's top)
    p.trim.push({ x: x - 0.1, z: bm, w: 0.2, d: bw, h: 0.45, y: y - 0.45, color: AUD_BAND });
    p.bars.add(x - 0.1, b0, x - 0.1, b1, y);
    p.glazing.add(back, y + 0.25, b0 + 1.2, 1, 0, 1.5, 2.2, 'sliding');
    p.glazing.add(back, y + 0.05, b1 - 1.0, 1, 0, 1.0, 2.35, 'door');
  }
  p.trim.push({ x: x - WALK_DEEP / 2, z: bm, w: WALK_DEEP, d: bw, h: h - top, y: top }); // over the top one, behind the fascia
  p.trim.push({ x: x - 0.3, z: bm, w: 0.36, d: 0.36, h: top - FLOOR, y: FLOOR, color: AFETI_CREAM }); // the column, on the ground floor's top
}

/**
 * [photo] The auditorium's sides (the user, 2026-11-26: "the part facing the automobile department is almost the
 * same, but the right and left sides").
 * Left, by the gate (the user's close shots at night, 2026-11-25, and the 2021 photo from the boulevard): the
 * boulevard block's end towards the gate, beside the round tower, has walkways on every floor like the name face's,
 * white metal railings along them and square cream columns; the ground floor's walkway a step up and railed, glass
 * doors and windows into lit classrooms behind it. At the boulevard end the block comes forward to the walkways'
 * front, plain but for the university's board on the ground floor and a glass door beside it. A Norfolk pine and
 * clipped shrubs before them; drapes in the university's blue and white hung from the walkways, cloth round the columns.
 * The road end (the close shot from the car park): drainpipes, a floodlight over the car park, a hedge along its foot.
 * Right: the wing's ground floor railed like the walkways over it; on the hall's west wall the drainpipes and the
 * hedge the other faces have, an air conditioner under some windows [guess: no photo of that wall].
 */
function sides(scene: THREE.Scene, p: Parts): void {
  const a = WEST.auditorium;
  const h = WEST.auditoriumHeight;
  const ext = WEST.auditoriumEast;
  const floors: BoxSpec[] = [];
  const lit = { lit: true };

  // --- left: the walkways on the boulevard block's end towards the gate (+z), from the hall's wall by the round tower
  const deep = 2.2;
  const [z0, z1] = [ext.maxZ, ext.maxZ + deep]; // the wall, the walkways' front
  const end: Area = { minX: -27, maxX: ext.maxX, minZ: z0, maxZ: z1 }; // [guess] the end that comes forward
  const [x0, x1] = [ext.minX + 0.05, end.minX];
  const mid = (x0 + x1) / 2;
  const bays = 3;
  const bay = (x1 - x0) / bays;
  const posts = Array.from({ length: bays }, (_, k) => x0 + 0.25 + k * bay); // the end carries the walkways' far end
  for (const y of [FLOOR, 2 * FLOOR, 3 * FLOOR]) {
    p.trim.push({ x: mid, z: (z0 + z1) / 2, w: x1 - x0, d: deep, h: 0.25, y: y - 0.25 });
    p.trim.push({ x: mid, z: z1 - 0.1, w: x1 - x0, d: 0.2, h: 0.45, y: y - 0.45, color: AUD_BAND });
    p.bars.add(x0, z1 - 0.1, x1, z1 - 0.1, y);
  }
  // the roof over the top walkway, the deep fascia carried along its front
  p.trim.push({ x: mid, z: (z0 + z1) / 2, w: x1 - x0, d: deep, h: 0.3, y: h - 1.8 });
  p.trim.push({ x: mid, z: z1 + 0.1, w: x1 - x0, d: 0.5, h: 2.1, y: h - 1.8, color: AUD_BAND });
  for (const x of posts) p.posts.push({ x, z: z1 - 0.3, w: 0.38, d: 0.38, h: h - 1.8, color: AFETI_CREAM });
  // The ground floor's walkway, a step up, railed but for the step in the middle bay.
  const step = posts[1] + bay / 2;
  floors.push({ x: mid, z: (z0 + z1) / 2, w: x1 - x0, d: deep, h: 0.3 }, { x: step, z: z1 + 0.3, w: 1.5, d: 0.6, h: 0.15 });
  for (const [r0, r1] of [[x0, step - 0.75], [step + 0.75, x1]]) p.bars.add(r0, z1 - 0.1, r1, z1 - 0.1, 0.3, 0.9);
  // Behind it the classrooms: a wide window either side of the glass doors, lit after dark; on the floors above, a
  // window in every bay behind the walkway.
  for (let k = 0; k < bays; k++) {
    const x = x0 + (k + 0.5) * bay;
    if (k === 1) p.glazing.add(x, 0.3, z0, 0, 1, 1.5, 2.4, 'double', lit);
    else p.glazing.add(x, 1.2, z0, 0, 1, bay - 0.7, 1.5, 'wide', lit);
    for (let f = 1; f <= 3; f++) p.glazing.add(x, f * FLOOR + 0.25, z0, 0, 1, 1.5, 2.2, 'sliding');
  }
  // The end: plain walls to the walkways' front in the white paint, the cream bands and fascia round it, a window
  // on each floor above; on the ground floor the board, and a glass door in a cream frame.
  p.audWalls.push(areaBox(end, h, 0, AUD_WHITE));
  flatRoof(p, [end.minX, end.minZ, end.maxX, end.minZ, end.maxX, end.maxZ, end.minX, end.maxZ], h + 0.01);
  const fEnd = faces(end);
  for (const face of [fEnd.s, fEnd.e, fEnd.w]) {
    band(p.trim, face, h - 1.8, 2.1, 0.35, AUD_BAND, 0.6);
    for (let k = 1; k <= 3; k++) band(p.trim, face, k * FLOOR - 0.35, 0.32, 0.05, AUD_BAND);
  }
  for (let f = 1; f <= 3; f++) p.glazing.add(end.maxX - 1.3, f * FLOOR + 0.3, z1, 0, 1, 1.4, 1.3, 'small');
  const boardX = end.minX + 1.1;
  scene.add(htuBoard(boardX, 1.75, z1, 0, 1, 1.5, 0.98));
  p.trim.push({ x: boardX, z: z1 + 0.02, w: 1.58, d: 0.05, h: 1.06, y: 1.75 - 0.53, color: 0x9da3aa }); // its steel edge
  const doorX = end.maxX - 1.2;
  p.glazing.add(doorX, 0.05, z1, 0, 1, 1.5, 2.5, 'double', lit);
  for (const dx of [-0.87, 0.87]) p.trim.push({ x: doorX + dx, z: z1 + 0.08, w: 0.22, d: 0.16, h: 2.75, y: 0, color: AUD_BAND });
  p.trim.push({ x: doorX, z: z1 + 0.08, w: 1.96, d: 0.16, h: 0.3, y: 2.6, color: AUD_BAND });
  floors.push({ x: doorX, z: z1 + 0.6, w: 2.2, d: 1.2, h: 0.05 }); // the threshold slab
  // Shrubs along the walkway's front and the end's foot, open at the step and the door; the Norfolk pine.
  const hz = z1 + 0.85;
  for (const [h0, h1] of [[x0 + 0.3, step - 1.1], [step + 1.1, x1 - 0.2], [end.minX + 0.2, doorX - 1.4]]) {
    p.hedges.push(...hedgeRow(h0, hz, h1, hz, 0.85, 0.8));
    p.blocks.push({ ...hedgeBlock(h0, hz, h1, hz, 0.8), h: 1.5 });
  }
  const pine = norfolkPine(posts[2] + 0.6, z1 + 3.2, 11);
  scene.add(single('norfolk pine trunk', pine.trunk, lambert({ color: 0x5b4a3c })));
  scene.add(single('norfolk pine', pine.tiers, lambert({ color: 0x2f5426, emissive: 0x0e1a0b, side: THREE.DoubleSide })));
  p.blocks.push({ x: posts[2] + 0.6, z: z1 + 3.2, w: 0.5, d: 0.5, h: 3 });
  // [photo] The drapes: a blue and a white from the second floor's railing; blue cloth round the columns.
  const top = 2 * FLOOR + 1.0;
  for (const [k, color] of [[0, DRAPE_BLUE], [2, DRAPE_WHITE]] as [number, number][]) {
    const x = x0 + (k + 0.5) * bay;
    p.drapes.push(drape(x - 0.55, z1 - 0.02, x + 0.55, z1 - 0.02, 0, 1, top, 1.5, color));
  }
  for (const x of posts) p.wraps.push({ x, z: z1 - 0.3, w: 0.46, d: 0.46, h: 1.9, y: 1.3 });

  // --- the road end, over the car park: drainpipes, a floodlight on the wall, a hedge along its foot ---
  const [r0, r1] = [a.minX + 0.4, WEST.corner.bay[0] - 1];
  for (const x of [a.minX + 0.35, (r0 + r1) / 2 - 1.4]) {
    p.cream.push(new THREE.CylinderGeometry(0.055, 0.055, h - 1.85, 8).translate(x, (h - 1.85) / 2 + 0.05, a.maxZ + 0.12));
    p.cream.push(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 8).translate(x, 0.15, a.maxZ + 0.12));
  }
  const lampX = a.minX + 3.2;
  p.trim.push({ x: lampX, z: a.maxZ + 0.13, w: 0.4, d: 0.26, h: 0.28, y: 5.0, color: 0x3a3d40 });
  p.fixtures.push({ kind: 'campus', x: lampX, y: 5.25, z: a.maxZ + 0.35, px: lampX, pz: a.maxZ + 2.2 });
  p.hedges.push(...hedgeRow(r0, a.maxZ + 0.45, r1, a.maxZ + 0.45, 0.85, 0.7));
  p.blocks.push({ ...hedgeBlock(r0, a.maxZ + 0.45, r1, a.maxZ + 0.45, 0.7), h: 1.5 });

  // --- right: the wing's ground floor, a step up, behind a low slotted wall like the parapets over it (the
  // straight-on photo); open at the step, and through the far bay's back like the floors above ---
  const w = WEST.wing;
  const { x0: wx0, x1: wx1, cols: wCols } = wingPlan(); // wing() stands its columns at wCols
  const wStep = (wCols[0] + wCols[1]) / 2;
  floors.push({ x: (wx0 + wx1) / 2, z: w.minZ + 1.5, w: wx1 - wx0, d: 3, h: 0.3 }, { x: wStep, z: w.minZ - 0.3, w: 1.6, d: 0.6, h: 0.15 });
  const wFront = w.minZ + 0.1;
  p.parapets.push(parapetStrip([[wx1, wFront], [wStep + 0.8, wFront]], 0.3, 0.9), parapetStrip([[wStep - 0.8, wFront], [wx0 + 0.1, wFront], [wx0 + 0.1, w.minZ + 3]], 0.3, 0.9));
  // --- and the hall's west wall, towards the F. O. Kwami Block: drainpipes, a hedge along its foot ---
  const wz = [WEST.auditoriumWest.maxZ + 0.5, a.maxZ - 0.5];
  for (const z of [wz[0], -18.8, wz[1]]) { // (between the windows)
    p.cream.push(new THREE.CylinderGeometry(0.055, 0.055, h - 1.85, 8).translate(a.minX - 0.12, (h - 1.85) / 2 + 0.05, z));
    p.cream.push(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 8).translate(a.minX - 0.12, 0.15, z));
  }
  p.hedges.push(...hedgeRow(a.minX - 0.5, wz[0] + 0.4, a.minX - 0.5, wz[1] - 0.4, 0.85, 0.8));
  p.blocks.push({ ...hedgeBlock(a.minX - 0.5, wz[0] + 0.4, a.minX - 0.5, wz[1] - 0.4, 0.8), h: 1.5 });

  scene.add(boxes('walkway floors', floors, 0xffffff, { material: plasterMaterial(0xe8e2d6) }));
}

/**
 * [photo] The face that looks at the gate (2021, from the gate and from Poly Road; Jan 2023 photosphere; the user's
 * close shots at night, 2026-11-25): glass doors in aluminium on the ground floor behind a walkway with a white metal
 * railing along its edge; square cream columns carrying walkways on the first and second floors, white metal railings
 * along them; the name in blue capitals on the third floor's solid front; windows behind them all, many lit after
 * dark; a fascia on top.
 */
function nameFace(scene: THREE.Scene, p: Parts, f: Face, h: number): void {
  const len = Math.hypot(f.bx - f.ax, f.bz - f.az);
  const [s0, s1] = [1.6, len - 2.7]; // clear of the curved bay and the round tower
  const deep = 1.6;
  const yaw = -Math.atan2(f.bz - f.az, f.bx - f.ax); // turns a box's length along the face
  // Where the door is along the face (auditorium.ts cuts it at HALL.door's z0..z1).
  const sAt = (z: number) => ((z - f.az) / (f.bz - f.az)) * len;
  const [d0, d1] = [sAt(HALL.door.z1), sAt(HALL.door.z0)];
  // Ground floor: glass doors either side of the doorway.
  for (let s = s0 + 0.9; s < s1; s += 2.1) {
    if (s > d0 - 1.1 && s < d1 + 1.1) continue;
    const [x, z] = along(f, s);
    p.glazing.add(x, 0.15, z, f.nx, f.nz, 1.9, 2.6, 'double');
  }
  // Upper floors: a window every 2.4 m behind the walkways.
  for (let k = 1; k <= 3; k++) {
    for (let s = s0 + 0.8; s < s1 - 0.4; s += 2.4) {
      const [x, z] = along(f, s);
      p.glazing.add(x, k * FLOOR + 0.25, z, f.nx, f.nz, 1.5, 2.2, 'sliding');
    }
  }
  for (let k = 1; k <= 3; k++) turnedSlab(p, f, s0, s1, deep, k * FLOOR, 0.25);
  // The walkways' railings, and the ground floor's along a low cream kerb, open at the door.
  for (const y of [FLOOR, 2 * FLOOR]) {
    const [ax, az] = along(f, s0, deep - 0.05);
    const [bx, bz] = along(f, s1, deep - 0.05);
    p.bars.add(ax, az, bx, bz, y);
  }
  for (const [r0, r1] of [[s0, d0 - 1.2], [d1 + 1.2, s1]]) {
    if (r1 - r0 < 0.5) continue;
    const [ax, az] = along(f, r0, deep - 0.05);
    const [bx, bz] = along(f, r1, deep - 0.05);
    p.cream.push(beam(ax, az, bx, bz, 0, 0.3, 0.2));
    p.bars.add(ax, az, bx, bz, 0.3, 0.9);
  }
  // The third floor's walkway has a solid front, and the name on it.
  const y3 = 3 * FLOOR;
  const [fx0, fz0] = along(f, s0, deep - 0.1);
  const [fx1, fz1] = along(f, s1, deep - 0.1);
  const wall = new THREE.BoxGeometry(s1 - s0, 1.15, 0.18).rotateY(Math.atan2(-(fz1 - fz0), fx1 - fx0)).translate((fx0 + fx1) / 2, y3 + 0.575, (fz0 + fz1) / 2);
  p.turned.push(wall);
  const [nx, nz] = along(f, (s0 + s1) / 2, deep);
  sign(scene, 'auditorium name', 'G. M. AFETI AUDITORIUM', nx, y3 + 0.6, nz, f.nx, f.nz, Math.min(10.5, s1 - s0 - 0.6), 0.85, '#f3ecdc');
  // The fascia over it all, standing out a little further, and the square columns from the ground to it.
  turnedSlab(p, f, s0 - 0.3, s1 + 0.3, deep + 0.3, h - 0.4, 0.5);
  for (const s of [s0 + 0.2, (s0 + d0) / 2, d0 - 0.6, s1 - 0.2]) {
    if (s > d0 - 0.5 && s < d1 + 1.2) continue;
    const [x, z] = along(f, s, deep - 0.25);
    p.cream.push(new THREE.BoxGeometry(0.36, h - 0.6, 0.36).rotateY(yaw).translate(x, (h - 0.6) / 2, z));
    p.blocks.push({ x, z, w: 0.42, d: 0.42, h: h - 0.6 });
  }
  // [photo] Drapes hung from the second floor's railing between the columns, a white and a blue.
  for (const [s, color] of [[(s0 + d0) / 2 - 1.4, DRAPE_WHITE], [(s0 + d0) / 2 + 1.3, DRAPE_BLUE]]) {
    const [ax, az] = along(f, s - 0.55, deep);
    const [bx, bz] = along(f, s + 0.55, deep);
    p.drapes.push(drape(ax, az, bx, bz, f.nx, f.nz, 2 * FLOOR + 1.0, 1.5, color));
  }
}

/** Where the wing's walkways run and stand: their front, how deep, the columns, and where the far bay opens. */
function wingPlan(): { x0: number; x1: number; split: number; back: number; colZ: number; backZ: number; cols: number[] } {
  const w = WEST.wing;
  const ct = WEST.cornerTower;
  const x0 = w.minX;
  const x1 = ct.x - ct.radius + 0.2; // to the tower
  const back = 3; // how deep the walkways are
  const split = (x0 + x1) / 2; // the middle column: west of it the far bay is open right through
  return { x0, x1, split, back, colZ: w.minZ + 0.3, backZ: w.minZ + back, cols: [x0 + 0.3, split] };
}

/**
 * [photo] The wing past the round glass tower (the user's straight-on photo from the forecourt, 2026-11-25): four
 * storeys of open walkways along the front, each behind a solid white parapet cut with two rows of slots like the porch
 * balcony's, on a cream slab edge; round columns carrying them, a flat arch with rounded corners between the columns
 * under every slab and under the roof; a flat roof over it all just below the hall's. In the bay by the tower a wall
 * stands behind the walkways; past the middle column the photo shows sky through the walkways, so the far bay is open
 * right through, its back as railed and arched as its front, and nothing behind it. The rest of the block meets the
 * F. O. Kwami Block's link, and `wingJoin` closes the corner between them and the west block. [guess] the walkways'
 * depth, the block behind the near bay (no photo of the back).
 */
function wing(p: Parts): void {
  const w = WEST.wing;
  const h = WEST.wingHeight;
  const { x0, x1, split, back, colZ, backZ, cols } = wingPlan();
  const walk: Area = { ...w, maxZ: backZ };
  const wall: Area = { ...w, minX: split, minZ: backZ };
  const join = WEST.wingJoin;
  p.audWalls.push(areaBox(wall, h, 0, AUD_WHITE), areaBox(join, h, 0, AUD_WHITE));
  for (const b of [walk, wall, join]) flatRoof(p, [b.minX, b.minZ, b.maxX, b.minZ, b.maxX, b.maxZ, b.minX, b.maxZ], h + 0.01);
  cornice(p, walk, h - 0.1, 0.55, 0.2);
  cornice(p, wall, h - 0.1, 0.55, 0.2);
  const f = faces(wall);
  const ys = floors(4);
  const ct = WEST.cornerTower;
  windowRows(p.glazing, f.n, ys, (t) => Math.abs(wall.minX + t - ct.x) < ct.radius + 0.8);
  windowRows(p.glazing, f.w, ys);
  windowRows(p.glazing, faces(join).s, ys);
  // The walkways: a slab on each floor, a cream edge along its front, round the end and along the far bay's back, the
  // slotted parapet on it; the roof over the top one.
  const mid = (x0 + x1) / 2;
  const farMid = (x0 + split) / 2;
  p.trim.push({ x: mid, z: w.minZ + back / 2, w: x1 - x0, d: back, h: 0.3, y: h - 0.3 });
  const edge: [number, number][] = [[x1, w.minZ + 0.1], [x0 + 0.1, w.minZ + 0.1], [x0 + 0.1, backZ - 0.1], [split, backZ - 0.1]];
  for (const y of [FLOOR, 2 * FLOOR, 3 * FLOOR]) {
    p.trim.push({ x: mid, z: w.minZ + back / 2, w: x1 - x0, d: back, h: 0.25, y: y - 0.25 });
    p.trim.push({ x: mid, z: w.minZ + 0.1, w: x1 - x0, d: 0.2, h: 0.45, y: y - 0.45, color: AUD_BAND });
    p.trim.push({ x: x0 + 0.1, z: w.minZ + back / 2, w: 0.2, d: back, h: 0.45, y: y - 0.45, color: AUD_BAND });
    p.trim.push({ x: farMid, z: backZ - 0.1, w: split - x0, d: 0.2, h: 0.45, y: y - 0.45, color: AUD_BAND });
    p.parapets.push(parapetStrip(edge, y, 1.05));
  }
  // The round columns, a storey each on the slab under it, the front's and the far bay's back corner; and the arches
  // under every slab: along the front (on to the tower), round the open end, along the far bay's back (to the wall).
  // The columns are solid where the square posts were, as tall as the walkways (nobody climbs them).
  const backCol: Point2 = [x0 + 0.3, backZ - 0.3];
  const stands: Point2[] = [...cols.map((x): Point2 => [x, colZ]), backCol];
  for (let s = 0; s < 4; s++) {
    const y0 = s === 0 ? 0.3 : s * FLOOR;
    const under = s === 3 ? h - 0.3 : (s + 1) * FLOOR - 0.25;
    for (const [x, z] of stands) p.cream.push(...column(x, z, y0, under, 0.2));
    const arch = (ax: number, az: number, bx: number, bz: number) => p.cream.push(flatArch(ax, az, bx, bz, under - 0.4, under, 0.6, 0.34));
    arch(x1, colZ, cols[1], colZ);
    arch(cols[1], colZ, cols[0], colZ);
    arch(cols[0], colZ, backCol[0], backCol[1]);
    arch(backCol[0], backCol[1], split, backCol[1]);
  }
  for (const [x, z] of stands) p.blocks.push({ x, z, w: 0.38, d: 0.38, h: h - 0.3 });
  for (let k = 1; k <= 3; k++) band(p.trim, f.n, k * FLOOR - 0.35, 0.32, 0.05, AUD_BAND);
}

/**
 * [photo] The porch on the face into the campus (the user's photos from the forecourt, by day and close at night):
 * two storeys, each of two wide bays between three round columns, under flat arches with rounded corners that run
 * down its sides to the wall too; glass fronts in aluminium on both storeys behind them, lit after dark (the foyer,
 * the room over it); a balcony on the first floor, wider than the porch and rounded at its ends, its solid white front
 * cut through with two rows of rounded slots, a floodlight on it; a cream frieze; and a small, steep gable with a
 * deep cream raking cornice and the name in blue on two lines. Its middle door is the main way in (auditorium.ts
 * HALL.entrance), behind the middle column.
 */
function porch(scene: THREE.Scene, p: Parts): void {
  const q = WEST.porch;
  const ph = WEST.porchHeight;
  const cx = (q.minX + q.maxX) / 2;
  const w = q.maxX - q.minX;
  const face = q.maxZ; // the hall's front wall
  // The floor and the step up to it are ground people stand on (ground.ts reads their tops), so not solid.
  scene.add(boxes('porch floor', [
    { x: cx, z: (q.minZ + q.maxZ) / 2, w, d: q.maxZ - q.minZ, h: 0.3 },
    { x: cx, z: q.minZ - 0.35, w: w - 1, d: 0.7, h: 0.15 },
  ], 0xffffff, { material: plasterMaterial(0xe8e2d6) }));
  const colZ = q.minZ + 0.45;
  const top = ph - 0.8; // the frieze's foot
  const slabDeep = 0.45; // [photo] the cream band along the balcony's edge
  const under = FLOOR - slabDeep; // the balcony's underside: the ground floor's ceiling
  const xs = [q.minX + 0.55, cx, q.maxX - 0.55];
  // The columns: round, on square bases, a storey each (the balcony's slab between); solid on the ground floor.
  for (const x of xs) {
    p.cream.push(...column(x, colZ, 0.3, under), ...column(x, colZ, FLOOR, top));
    // (as tall as the column, so nobody climbs onto it: the player climbs solids 0.35 to 1.3 m high)
    p.blocks.push(...roundFootprint(x, colZ, 0.32).map((b) => ({ ...b, h: under })));
  }
  // The arches over both storeys' bays, and down both sides from the corner columns to the wall.
  const arch = (ax: number, az: number, bx: number, bz: number) => {
    p.cream.push(flatArch(ax, az, bx, bz, 2.75, under, 0.8, 0.4));
    p.cream.push(flatArch(ax, az, bx, bz, top - 0.45, top, 0.7, 0.4));
  };
  for (let k = 0; k + 1 < xs.length; k++) arch(xs[k], colZ, xs[k + 1], colZ);
  for (const x of [xs[0], xs[2]]) arch(x, colZ, x, face);
  // The balcony: a slab with a cream edge, its pale underside, and its solid white front, rounded at the ends.
  const path = balconyPath(q.minX - 0.35, q.maxX + 0.35, q.minZ - 0.15, face, 0.9);
  p.cream.push(slab(path, FLOOR, slabDeep));
  p.turnedUnder.push(slabUnder(path, under - 0.01));
  p.parapets.push(parapetStrip(path, FLOOR, 1.1));
  // [photo] A floodlight on the middle of its front, lighting the forecourt after dark.
  p.trim.push({ x: cx, z: q.minZ - 0.1, w: 0.4, d: 0.26, h: 0.28, y: FLOOR + 1.1, color: 0x3a3d40 });
  p.fixtures.push({ kind: 'campus', x: cx, y: FLOOR + 1.35, z: q.minZ - 0.35, px: cx, pz: q.minZ - 2.2 }); // (its pool reaches 10 m)
  // The glass fronts on the wall behind: on the ground floor glass panels and doors either side of the main way in
  // (which stands open), a fanlight over it; on the first floor four tall windows. Lit after dark.
  const { x0: e0, x1: e1, height: eh } = HALL.entrance;
  const lit = { lit: true, curtains: false };
  const run = (from: number, to: number, kinds: GlazeKind[], y: number, h: number, z = face) => {
    const pw = (to - from) / kinds.length;
    kinds.forEach((k, i) => p.glazing.add(from + (i + 0.5) * pw, y, z, 0, -1, pw, h, k, lit));
  };
  run(q.minX + 0.25, e0 - 0.08, ['panel', 'door', 'panel'], 0.3, under - 0.3);
  run(e1 + 0.08, q.maxX - 0.25, ['panel', 'door', 'panel'], 0.3, under - 0.3);
  p.glazing.add((e0 + e1) / 2, eh + 0.05, face, 0, -1, e1 - e0, under - eh - 0.05, 'wide', lit);
  // [photo, at night] Their aluminium, standing a little proud of the glass so the fronts have depth: a sill under each
  // run of glass, a mullion between every two panes and at the ends, and right across the porch, the main way in too,
  // a transom at the doors' heads with the row of fanlights over it, and a head under the balcony.
  const fz = face - 0.07;
  const alu = (x0: number, x1: number, y: number, hh: number, w = x1 - x0) => p.trim.push({ x: (x0 + x1) / 2, z: fz, w, d: 0.1, h: hh, y, color: 0xa3a8ab });
  for (const [from, to] of [[q.minX + 0.25, e0 - 0.08], [e1 + 0.08, q.maxX - 0.25]]) {
    alu(from, to, 0.3, 0.08);
    for (let k = 0; k <= 3; k++) alu(from + ((to - from) * k) / 3, from + ((to - from) * k) / 3, 0.3, under - 0.3, 0.07);
  }
  alu(q.minX + 0.25, q.maxX - 0.25, eh - 0.02, 0.08);
  alu(q.minX + 0.25, q.maxX - 0.25, under - 0.08, 0.08);
  // The main way in stands open: its two glass doors swung most of the way in from the frame auditorium.ts puts round
  // the doorway, glass both sides, lit after dark like the rest. Not solid, and clear of the way through.
  const leaf = (e1 - e0) / 2 - 0.06;
  const swing = (70 * Math.PI) / 180;
  const hz = face + 0.3; // the wall's inner face (auditorium.ts: 0.3 thick)
  for (const [hx, s] of [[e0 + 0.06, 1], [e1 - 0.06, -1]] as [number, number][]) {
    const [dx, dz] = [s * Math.cos(swing), Math.sin(swing)];
    const [cx, cz] = [hx + (dx * leaf) / 2, hz + (dz * leaf) / 2];
    // its two faces: out towards the forecourt (side 1) and in towards the foyer
    for (const side of [1, -1]) p.glazing.add(cx, HALL.floor, cz, side * s * dz, -side * s * dx, leaf, eh - 0.1, 'door', lit);
  }
  // [photo] The first floor is a glass room just behind the upper columns, the balcony before it: glass across its
  // front and down its sides to the wall.
  const glassZ = colZ + 0.6;
  run(xs[0] + 0.3, xs[2] - 0.3, ['tall', 'tall', 'tall', 'tall'], FLOOR, top - FLOOR - 0.05, glassZ);
  for (const [x, nx] of [[xs[0] + 0.3, -1], [xs[2] - 0.3, 1]] as [number, number][]) {
    const pw = (face - glassZ) / 2;
    for (let k = 0; k < 2; k++) p.glazing.add(x, FLOOR, glassZ + (k + 0.5) * pw, nx, 0, pw, top - FLOOR - 0.05, 'tall', lit);
  }
  // The frieze over the upper columns, along the front and down the sides, and the flat roof over it all.
  p.trim.push({ x: cx, z: colZ, w: w + 0.4, d: 1.2, h: 0.8, y: top, color: AUD_BAND });
  for (const x of [xs[0], xs[2]]) p.trim.push({ x, z: (colZ + face) / 2, w: 0.5, d: face - colZ, h: 0.8, y: top, color: AUD_BAND });
  p.trim.push({ x: cx, z: (q.minZ + q.maxZ) / 2 - 0.15, w: w + 0.6, d: q.maxZ - q.minZ + 0.3, h: 0.3, y: ph });
  // The gable, its raking cornice up both slopes, and the cornice along its foot.
  const g: Area = { minX: q.minX - 0.2, maxX: q.maxX + 0.2, minZ: q.minZ - 0.15, maxZ: q.maxZ };
  const eave = ph + 0.3;
  const rise = WEST.gableRise.porch;
  gableRoof(p, g, eave, rise, 0.3, { n: true, s: false }, 0.15);
  p.cream.push(...rakes(g.minX - 0.25, g.maxX + 0.25, eave - 0.05, eave + rise + 0.12, g.minZ, 0.5, 0.35));
  p.cream.push(beam(g.minX - 0.3, g.minZ - 0.15, g.maxX + 0.3, g.minZ - 0.15, eave - 0.4, 0.4, 0.55));
  // [photo] The name: big blue capitals standing off the pediment (their shadow on it), on two lines.
  const tex = canvasTexture(1024, 384, (ctx) => {
    ctx.clearRect(0, 0, 1024, 384);
    ctx.shadowColor = 'rgba(20, 30, 60, 0.5)';
    ctx.shadowOffsetX = 5;
    ctx.shadowOffsetY = 8;
    ctx.shadowBlur = 4;
    fitText(ctx, 'G. M. AFETI', 512, 105, 760, 150, LETTER_BLUE, 6);
    fitText(ctx, 'AUDITORIUM', 512, 285, 980, 150, LETTER_BLUE, 6);
  });
  const name = new THREE.PlaneGeometry(4.6, 1.72).rotateY(Math.PI).translate(cx, eave + 1.0, g.minZ - 0.04);
  scene.add(single('porch name', name, lambert(tex ? { map: tex, alphaTest: 0.3 } : { color: 0x1d5fb4 })));
}

/**
 * F. O. Kwami Block (map no. 2): the long three-storey block from the auditorium's wing to the road end, its rooms
 * opening onto verandas along the east side, a rail along each upper floor and square columns down the edge; the link
 * to the wing; and the head of the block, four storeys, flat roof, a water tank, its name over the door in its east
 * face.
 */
function kwami(scene: THREE.Scene, p: Parts): void {
  const k = WEST.kwami;
  const l = k.long;
  const v = k.veranda;
  // The long block: rooms west of the verandas, the verandas' floors and the roof overhead.
  const rooms: Area = { ...l, maxX: l.maxX - v };
  p.walls.push(areaBox(rooms, k.longHeight, 0, CREAM));
  p.trim.push({ x: (l.minX + l.maxX) / 2, z: (l.minZ + l.maxZ) / 2, w: l.maxX - l.minX + 0.4, d: l.maxZ - l.minZ, h: 0.5, y: k.longHeight - 0.4 });
  for (const y of [FLOOR, 2 * FLOOR]) {
    p.trim.push({ x: l.maxX - v / 2, z: (l.minZ + l.maxZ) / 2, w: v, d: l.maxZ - l.minZ, h: 0.25, y: y - 0.25 });
    p.rails.add(l.maxX - 0.1, l.minZ + 0.3, l.maxX - 0.1, l.maxZ - 0.3, y);
  }
  for (let z = l.minZ + 0.3; z <= l.maxZ - 0.2; z += 3.6) p.posts.push({ x: l.maxX - 0.2, z, w: 0.3, d: 0.3, h: k.longHeight - 0.4, color: CREAM });
  const f = faces(rooms);
  for (let y = 0; y < 3; y++) {
    for (let z = l.minZ + 1.8; z < l.maxZ - 5; z += 7.2) {
      p.openings.add(rooms.maxX, y * FLOOR + 0.15, z, 1, 0, 1.0, 2.2, 'wood');
      p.openings.add(rooms.maxX, y * FLOOR + 1.0, z + 2.6, 1, 0, 1.4, 1.3, 'louvre');
      p.openings.add(rooms.maxX, y * FLOOR + 1.0, z + 4.6, 1, 0, 1.4, 1.3, 'louvre');
    }
  }
  windowRows(p.openings, f.w, floors(3), undefined, 3.6, 'louvre');
  // The link to the auditorium's wing.
  const link = k.link;
  p.walls.push(areaBox(link, k.longHeight, 0, CREAM));
  cornice(p, link, k.longHeight - 0.1, 0.5, 0.2);
  const lf = faces(link);
  windowRows(p.openings, lf.n, floors(3));
  windowRows(p.openings, lf.s, floors(3));
  // The head of the block.
  const hd = k.head;
  const H = k.headHeight;
  p.walls.push(areaBox(hd, H, 0, CREAM));
  cornice(p, hd, H - 0.1, 0.6, 0.2);
  const hf = faces(hd);
  const cz = (hd.minZ + hd.maxZ) / 2;
  windowRows(p.openings, hf.n, floors(4));
  windowRows(p.openings, hf.s, floors(4), (t) => hd.minX + t > l.minX - 0.8 && hd.minX + t < l.maxX + 0.8);
  windowRows(p.openings, hf.w, floors(4));
  windowRows(p.openings, hf.e, floors(4), (t, y) => y < 2 && Math.abs(hd.minZ + t - cz) < 2.2);
  p.openings.add(hd.maxX, 0, cz, 1, 0, 1.9, 2.4, 'double');
  sign(scene, 'admin name', 'F. O. KWAMI BLOCK', hd.maxX, 3.05, cz, 1, 0, 7, 0.6);
  // [photo] a black plastic water tank on the roof.
  const tank = new THREE.CylinderGeometry(0.95, 0.95, 1.9, 16).translate(hd.maxX - 3, H + 0.95, hd.minZ + 3.5);
  scene.add(single('admin water tank', tank, lambert({ color: 0x1d1f22 })));
}
