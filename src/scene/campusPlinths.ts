// Concrete foundation plinths and retaining walls for HTU Campus buildings standing on sloped ground.
//
// In Ho Life the world is built flat and raised on the GPU by hillAt(x, z) (hillShader.ts). On steep campus
// slopes (F. O. Kwami Head, Auditorium Wing, Asogli Complex terrace, Reading Room / Student Loan / Zenith Bank),
// the terrain drops sharply outside level building pads. Rather than leaving bare stretched grass embankments
// pinned against building walls, this module generates engineered Ghanaian concrete foundation aprons, vertical
// retaining walls, concrete coping kerbs, buttress pilasters, drainage weep-holes, and tall-drop safety parapets.
//
// Each vertex stores `y_local = targetWorldY - hills.at(x, z)` (the same pattern as hillFit.ts `hangWires`) so
// when hillShader.ts adds `+ hillAt(x, z)` the concrete aprons and coping stay dead-level with the building
// floor while the retaining wall footings bury cleanly below the sloped ground contour.
import * as THREE from 'three';
import { distanceToRing, pointInRing, shoelace, type Ring } from '../walls.ts';
import type { Footprint } from './footprints.ts';
import { roadDistance, type RoadLine } from './grounds.ts';
import type { Hills } from './hills.ts';
import { EAST, WEST } from './layout.ts';
import { pavementMaterial } from './nature.ts';

/** Colours multiplied onto the triplanar concrete texture (nature.ts pavementMaterial('concrete')). */
const COLOR = {
  apron: 0xd0cac0, // warm sun-baked concrete terrace top
  coping: 0xe2ddd2, // lighter cast-concrete edge coping
  wall: 0xbcb5a8, // rendered sandcrete / concrete retaining face
  base: 0x999183, // darker rain-weathered footing band near ground
  pilaster: 0xc9c2b5, // concrete buttress pilaster
  weep: 0x3a3733, // recessed PVC drainage weep-hole
  parapet: 0xeee8da, // HTU cream-white painted safety parapet on tall drops
  parapetCap: 0xdad4c8, // coping strip atop the parapet
};

/** Geometry constants (metres). */
const CFG = {
  segStep: 1.0, // max horizontal spacing between height samples so edges stay level over the 2 m hill grid
  bury: 0.45, // how deep wall footings sink below the sloped ground so they never float
  topLip: 0.06, // concrete apron height above the building floor line
  copingH: 0.12, // raised kerb along the outer rim of the terrace
  copingW: 0.26,
  pilasterEvery: 4.4, // spacing of concrete buttress pilasters along tall runs
  pilasterW: 0.36,
  pilasterOut: 0.18,
  pilasterMinDrop: 0.65,
  parapetMinDrop: 1.15, // add a painted concrete safety parapet wherever the drop exceeds this
  parapetH: 0.85,
  parapetW: 0.22,
  weepMinDrop: 0.8,
  weepSize: 0.14,
  osmMinDrop: 0.35, // minimum drop outside an OSM campus building wall to warrant a retaining plinth
  osmOut: 1.2,
  osmRoadClear: 0.9, // stay clear of roads and paved paths
  osmDoorClear: 2.0, // stay clear of building doors, porches, and corridors
};

interface SegmentRun {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  nx: number;
  nz: number;
  out: number;
  topH: number;
  /** Optional wall-following top height (for OSM walls whose own corners follow hills.at). */
  topAt?: (x: number, z: number) => number;
  allowParapet: boolean;
  capStart?: boolean;
  capEnd?: boolean;
}

interface CornerJoin {
  x: number;
  z: number;
  nx1: number;
  nz1: number;
  out1: number;
  nx2: number;
  nz2: number;
  out2: number;
  topH: number;
  allowParapet: boolean;
}

/** Collects vertex-coloured, outward-wound triangles into a single BufferGeometry. */
class PlinthBuilder {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  readonly rings: Ring[] = [];
  private readonly c = new THREE.Color();

  /** Adds a quad (a, b, c, d) automatically wound so its face normal agrees with `n`. */
  quad(
    a: readonly [number, number, number],
    b: readonly [number, number, number],
    c: readonly [number, number, number],
    d: readonly [number, number, number],
    n: readonly [number, number, number],
    hex: number,
  ): void {
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    const cx = aby * acz - abz * acy;
    const cy = abz * acx - abx * acz;
    const cz = abx * acy - aby * acx;
    const flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
    const tris = flip
      ? [a, d, c, a, c, b]
      : [a, b, c, a, c, d];
    this.c.setHex(hex);
    for (const v of tris) {
      this.pos.push(v[0], v[1], v[2]);
      this.nor.push(n[0], n[1], n[2]);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }

  /** Local y needed so hillShader renders this point at `worldY`. */
  localY(hills: Hills, x: number, z: number, worldY: number): number {
    return worldY - hills.at(x, z);
  }

  /** Upward normal counter-tilted by the local hill slope so hillShader renders top slabs flat-lit. */
  flatUp(hills: Hills, x: number, z: number): [number, number, number] {
    const s = hills.slope(x, z);
    const len = Math.hypot(s.x, 1, s.z);
    return [s.x / len, 1 / len, s.z / len];
  }

  /** Adds a subdivided vertical concrete wall face from (ax, az) to (bx, bz) facing (nx, nz). */
  wallFace(
    hills: Hills,
    ax: number,
    az: number,
    bx: number,
    bz: number,
    nx: number,
    nz: number,
    topWorld: (t: number, x: number, z: number) => number,
    botWorld: (t: number, x: number, z: number) => number,
    hex: number,
    weatherBand = false,
  ): void {
    const len = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(len / CFG.segStep));
    const n: [number, number, number] = [nx, 0, nz];
    for (let k = 0; k < steps; k++) {
      const t0 = k / steps;
      const t1 = (k + 1) / steps;
      const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0;
      const x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
      const h0 = hills.at(x0, z0), h1 = hills.at(x1, z1);
      const top0 = topWorld(t0, x0, z0), top1 = topWorld(t1, x1, z1);
      const bot0 = botWorld(t0, x0, z0), bot1 = botWorld(t1, x1, z1);
      if (top0 <= bot0 + 0.01 && top1 <= bot1 + 0.01) continue;
      if (weatherBand) {
        // Darker splash-weathered concrete footing along the lowest 0.45 m above ground.
        const mid0 = Math.min(top0, Math.max(bot0, h0 + 0.45));
        const mid1 = Math.min(top1, Math.max(bot1, h1 + 0.45));
        if (mid0 > bot0 + 0.01 || mid1 > bot1 + 0.01) {
          this.quad(
            [x0, bot0 - h0, z0],
            [x1, bot1 - h1, z1],
            [x1, mid1 - h1, z1],
            [x0, mid0 - h0, z0],
            n,
            COLOR.base,
          );
        }
        if (top0 > mid0 + 0.01 || top1 > mid1 + 0.01) {
          this.quad(
            [x0, mid0 - h0, z0],
            [x1, mid1 - h1, z1],
            [x1, top1 - h1, z1],
            [x0, top0 - h0, z0],
            n,
            hex,
          );
        }
      } else {
        this.quad(
          [x0, bot0 - h0, z0],
          [x1, bot1 - h1, z1],
          [x1, top1 - h1, z1],
          [x0, top0 - h0, z0],
          n,
          hex,
        );
      }
    }
  }

  /** Adds a subdivided horizontal concrete strip between line A and line B at world height `topWorld`. */
  topStrip(
    hills: Hills,
    a0x: number,
    a0z: number,
    a1x: number,
    a1z: number,
    b0x: number,
    b0z: number,
    b1x: number,
    b1z: number,
    topWorld: (t: number, s: number, x: number, z: number) => number,
    hex: number,
    acrossSteps = 2,
  ): void {
    const len = Math.max(Math.hypot(a1x - a0x, a1z - a0z), Math.hypot(b1x - b0x, b1z - b0z));
    const alongSteps = Math.max(1, Math.ceil(len / CFG.segStep));
    const pt = (t: number, s: number): [number, number] => [
      (a0x + (a1x - a0x) * t) * (1 - s) + (b0x + (b1x - b0x) * t) * s,
      (a0z + (a1z - a0z) * t) * (1 - s) + (b0z + (b1z - b0z) * t) * s,
    ];
    for (let k = 0; k < alongSteps; k++) {
      const t0 = k / alongSteps;
      const t1 = (k + 1) / alongSteps;
      for (let j = 0; j < acrossSteps; j++) {
        const s0 = j / acrossSteps;
        const s1 = (j + 1) / acrossSteps;
        const [x00, z00] = pt(t0, s0);
        const [x10, z10] = pt(t1, s0);
        const [x11, z11] = pt(t1, s1);
        const [x01, z01] = pt(t0, s1);
        const mx = (x00 + x10 + x11 + x01) / 4;
        const mz = (z00 + z10 + z11 + z01) / 4;
        const n = this.flatUp(hills, mx, mz);
        this.quad(
          [x00, this.localY(hills, x00, z00, topWorld(t0, s0, x00, z00)), z00],
          [x10, this.localY(hills, x10, z10, topWorld(t1, s0, x10, z10)), z10],
          [x11, this.localY(hills, x11, z11, topWorld(t1, s1, x11, z11)), z11],
          [x01, this.localY(hills, x01, z01, topWorld(t0, s1, x01, z01)), z01],
          n,
          hex,
        );
      }
    }
  }

  /** Adds a projecting concrete buttress pilaster centred at (px, pz) facing (nx, nz), tangent (tx, tz). */
  pilaster(
    hills: Hills,
    px: number,
    pz: number,
    tx: number,
    tz: number,
    nx: number,
    nz: number,
    topY: number,
    width: number,
    proj: number,
  ): void {
    const hw = width / 2;
    const x0 = px - tx * hw, z0 = pz - tz * hw;
    const x1 = px + tx * hw, z1 = pz + tz * hw;
    const ox0 = x0 + nx * proj, oz0 = z0 + nz * proj;
    const ox1 = x1 + nx * proj, oz1 = z1 + nz * proj;
    const capY = topY;
    const bot = (_t: number, x: number, z: number) => hills.at(x, z) - CFG.bury;
    const top = () => capY;
    // Front face
    this.wallFace(hills, ox0, oz0, ox1, oz1, nx, nz, top, bot, COLOR.pilaster, true);
    // Left & right returns
    this.wallFace(hills, x0, z0, ox0, oz0, -tx, -tz, top, bot, COLOR.pilaster, true);
    this.wallFace(hills, x1, z1, ox1, oz1, tx, tz, top, bot, COLOR.pilaster, true);
    // Sloped concrete cap
    this.topStrip(hills, x0, z0, x1, z1, ox0, oz0, ox1, oz1, (_t, s) => capY - s * 0.04, COLOR.coping, 1);
  }

  /** Adds a recessed dark PVC drainage weep-hole flush just proud of the retaining face. */
  weepHole(hills: Hills, px: number, pz: number, tx: number, tz: number, nx: number, nz: number, worldY: number): void {
    const hs = CFG.weepSize / 2;
    const off = 0.015;
    const cx = px + nx * off, cz = pz + nz * off;
    const x0 = cx - tx * hs, z0 = cz - tz * hs;
    const x1 = cx + tx * hs, z1 = cz + tz * hs;
    const h0 = hills.at(x0, z0), h1 = hills.at(x1, z1);
    this.quad(
      [x0, worldY - hs - h0, z0],
      [x1, worldY - hs - h1, z1],
      [x1, worldY + hs - h1, z1],
      [x0, worldY + hs - h0, z0],
      [nx, 0, nz],
      COLOR.weep,
    );
  }

  /** Builds a complete retaining terrace run along a building wall. */
  addRun(hills: Hills, run: SegmentRun): void {
    const { ax, az, bx, bz, nx, nz, out } = run;
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.8) return;
    const tx = (bx - ax) / len;
    const tz = (bz - az) / len;
    // Slight inset (-0.08 m) under the building wall so the apron never leaves a hairline gap against the facade.
    const inOff = -0.08;
    const iAx = ax + nx * inOff, iAz = az + nz * inOff;
    const iBx = bx + nx * inOff, iBz = bz + nz * inOff;
    const oAx = ax + nx * out, oAz = az + nz * out;
    const oBx = bx + nx * out, oBz = bz + nz * out;
    const topAt = (t: number): number => {
      const wx = ax + (bx - ax) * t;
      const wz = az + (bz - az) * t;
      return run.topAt ? run.topAt(wx, wz) : run.topH;
    };

    // Measure drop along the outer edge to decide pilasters, weep-holes, and tall-drop safety parapet.
    let maxDrop = 0;
    const probeN = Math.max(2, Math.ceil(len / 1.5));
    for (let k = 0; k <= probeN; k++) {
      const t = k / probeN;
      const ox = oAx + (oBx - oAx) * t;
      const oz = oAz + (oBz - oAz) * t;
      maxDrop = Math.max(maxDrop, topAt(t) - hills.at(ox, oz));
    }
    if (maxDrop < 0.25) return;

    const hasParapet = run.allowParapet && maxDrop >= CFG.parapetMinDrop;
    const rimW = hasParapet ? CFG.parapetW : CFG.copingW;
    const rimH = hasParapet ? CFG.parapetH : CFG.copingH;
    const cIn = Math.max(0.15, out - rimW);
    const cAx = ax + nx * cIn, cAz = az + nz * cIn;
    const cBx = bx + nx * cIn, cBz = bz + nz * cIn;

    // 1. Level concrete apron slab from the building wall to the inside of the coping/parapet.
    this.topStrip(hills, iAx, iAz, iBx, iBz, cAx, cAz, cBx, cBz, (t) => topAt(t), COLOR.apron, 2);

    // 2. Coping kerb or tall-drop painted concrete parapet along the outer edge.
    const rimTop = (t: number) => topAt(t) + rimH;
    const rimColor = hasParapet ? COLOR.parapet : COLOR.coping;
    const rimTopColor = hasParapet ? COLOR.parapetCap : COLOR.coping;
    this.topStrip(hills, cAx, cAz, cBx, cBz, oAx, oAz, oBx, oBz, (t) => rimTop(t), rimTopColor, 1);
    // Inside face of coping / parapet facing back toward the building.
    this.wallFace(hills, cAx, cAz, cBx, cBz, -nx, -nz, (t) => rimTop(t), (t) => topAt(t), rimColor, false);

    // 3. Outer vertical concrete retaining wall (from coping/parapet down to buried footing).
    const bot = (_t: number, x: number, z: number) => hills.at(x, z) - CFG.bury;
    if (hasParapet) {
      // Painted HTU parapet upper face + raw concrete coping divider + concrete retaining wall below floor line.
      this.wallFace(hills, oAx, oAz, oBx, oBz, nx, nz, (t) => rimTop(t), (t) => topAt(t) + 0.06, COLOR.parapet, false);
      this.wallFace(hills, oAx, oAz, oBx, oBz, nx, nz, (t) => topAt(t) + 0.06, (t) => topAt(t) - 0.08, COLOR.coping, false);
      this.wallFace(hills, oAx, oAz, oBx, oBz, nx, nz, (t) => topAt(t) - 0.08, bot, COLOR.wall, true);
    } else {
      this.wallFace(hills, oAx, oAz, oBx, oBz, nx, nz, (t) => rimTop(t), (t) => topAt(t) - 0.04, COLOR.coping, false);
      this.wallFace(hills, oAx, oAz, oBx, oBz, nx, nz, (t) => topAt(t) - 0.04, bot, COLOR.wall, true);
    }

    // 4. End-cap return walls where a run terminates (e.g. beside an entrance walkway or driveway).
    if (run.capStart !== false) {
      this.wallFace(hills, iAx, iAz, cAx, cAz, -tx, -tz, () => topAt(0), bot, COLOR.wall, true);
      this.wallFace(hills, cAx, cAz, oAx, oAz, -tx, -tz, () => rimTop(0), bot, hasParapet ? COLOR.parapet : COLOR.coping, false);
    }
    if (run.capEnd !== false) {
      this.wallFace(hills, iBx, iBz, cBx, cBz, tx, tz, () => topAt(1), bot, COLOR.wall, true);
      this.wallFace(hills, cBx, cBz, oBx, oBz, tx, tz, () => rimTop(1), bot, hasParapet ? COLOR.parapet : COLOR.coping, false);
    }

    // 5. Concrete buttress pilasters + drainage weep-holes on taller runs.
    if (maxDrop >= CFG.pilasterMinDrop && len >= 3.2) {
      const bays = Math.max(1, Math.round(len / CFG.pilasterEvery));
      for (let k = 1; k < bays; k++) {
        const t = k / bays;
        const px = oAx + (oBx - oAx) * t;
        const pz = oAz + (oBz - oAz) * t;
        const yTop = topAt(t);
        const drop = yTop - hills.at(px, pz);
        if (drop >= CFG.pilasterMinDrop) {
          this.pilaster(hills, px, pz, tx, tz, nx, nz, yTop - 0.06, CFG.pilasterW, CFG.pilasterOut);
        }
      }
      if (maxDrop >= CFG.weepMinDrop) {
        for (let k = 0; k < bays; k++) {
          const t = (k + 0.5) / bays;
          const px = oAx + (oBx - oAx) * t;
          const pz = oAz + (oBz - oAz) * t;
          const g = hills.at(px, pz);
          const yTop = topAt(t);
          if (yTop - g >= CFG.weepMinDrop) {
            this.weepHole(hills, px, pz, tx, tz, nx, nz, g + 0.35);
          }
        }
      }
    }

    // 6. Solid collision ring covering the terrace block so players never clip through the vertical face.
    this.rings.push([ax, az, bx, bz, oBx, oBz, oAx, oAz]);
  }

  /** Closes an outer 90° corner where two retaining terrace runs meet. */
  addCorner(hills: Hills, c: CornerJoin): void {
    const p0x = c.x, p0z = c.z;
    const p1x = c.x + c.nx1 * c.out1, p1z = c.z + c.nz1 * c.out1;
    const p2x = c.x + c.nx2 * c.out2, p2z = c.z + c.nz2 * c.out2;
    const p3x = p1x + c.nx2 * c.out2, p3z = p1z + c.nz2 * c.out2;
    const drop = c.topH - Math.min(hills.at(p1x, p1z), hills.at(p2x, p2z), hills.at(p3x, p3z));
    if (drop < 0.25) return;

    const hasParapet = c.allowParapet && drop >= CFG.parapetMinDrop;
    const rimW = hasParapet ? CFG.parapetW : CFG.copingW;
    const rimH = hasParapet ? CFG.parapetH : CFG.copingH;
    const bot = (_t: number, x: number, z: number) => hills.at(x, z) - CFG.bury;
    const top = () => c.topH;
    const rimTop = () => c.topH + rimH;
    const rimColor = hasParapet ? COLOR.parapet : COLOR.coping;
    const rimTopColor = hasParapet ? COLOR.parapetCap : COLOR.coping;

    // Inner corner apron square
    const i1 = Math.max(0.15, c.out1 - rimW);
    const i2 = Math.max(0.15, c.out2 - rimW);
    const q1x = p0x + c.nx1 * i1, q1z = p0z + c.nz1 * i1;
    const q2x = p0x + c.nx2 * i2, q2z = p0z + c.nz2 * i2;
    const q3x = q1x + c.nx2 * i2, q3z = q1z + c.nz2 * i2;
    this.topStrip(hills, p0x, p0z, q1x, q1z, q2x, q2z, q3x, q3z, top, COLOR.apron, 2);

    // L-shaped coping / parapet along the two outer edges of the corner
    this.topStrip(hills, q1x, q1z, p1x, p1z, q3x, q3z, p3x, p3z, rimTop, rimTopColor, 1);
    this.topStrip(hills, q2x, q2z, q3x, q3z, p2x, p2z, p3x, p3z, rimTop, rimTopColor, 1);
    this.wallFace(hills, q1x, q1z, q3x, q3z, -c.nx1, -c.nz1, rimTop, top, rimColor, false);
    this.wallFace(hills, q2x, q2z, q3x, q3z, -c.nx2, -c.nz2, rimTop, top, rimColor, false);

    // Two outer vertical faces of the corner
    const outerFace = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => {
      if (hasParapet) {
        this.wallFace(hills, ax, az, bx, bz, nx, nz, rimTop, () => c.topH + 0.06, COLOR.parapet, false);
        this.wallFace(hills, ax, az, bx, bz, nx, nz, () => c.topH + 0.06, () => c.topH - 0.08, COLOR.coping, false);
        this.wallFace(hills, ax, az, bx, bz, nx, nz, () => c.topH - 0.08, bot, COLOR.wall, true);
      } else {
        this.wallFace(hills, ax, az, bx, bz, nx, nz, rimTop, () => c.topH - 0.04, COLOR.coping, false);
        this.wallFace(hills, ax, az, bx, bz, nx, nz, () => c.topH - 0.04, bot, COLOR.wall, true);
      }
    };
    outerFace(p1x, p1z, p3x, p3z, c.nx1, c.nz1);
    outerFace(p2x, p2z, p3x, p3z, c.nx2, c.nz2);

    this.rings.push([p0x, p0z, p1x, p1z, p3x, p3z, p2x, p2z]);
  }

  geometry(): THREE.BufferGeometry | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Whether a point along an OSM campus building edge is clear of doors, porches, corridors, and roads. */
function osmPointClear(f: Footprint, x: number, z: number, roads: readonly RoadLine[]): boolean {
  if (roadDistance(roads, x, z) < CFG.osmRoadClear) return false;
  const inn = f.interior;
  if (!inn) return true;
  if (pointInRing(x, z, inn.apron) || distanceToRing(x, z, inn.apron) < 0.8) return false;
  const dmx = (inn.door.ax + inn.door.bx) / 2;
  const dmz = (inn.door.az + inn.door.bz) / 2;
  if (Math.hypot(x - dmx, z - dmz) < CFG.osmDoorClear + inn.door.width / 2) return false;
  return true;
}

/** Adds hand-built front-campus concrete terraces & retaining walls (Kwami Head, Auditorium Wing, Asogli Complex). */
function addHandCampusPlinths(b: PlinthBuilder, hills: Hills): void {
  // 1. F. O. Kwami Head — sits on a steep western/southern lawn drop-off.
  const kh = WEST.kwami.head;
  const khTop = hills.at((kh.minX + kh.maxX) / 2, (kh.minZ + kh.maxZ) / 2) + CFG.topLip;
  b.addRun(hills, { ax: kh.minX, az: kh.minZ, bx: kh.minX, bz: kh.maxZ, nx: -1, nz: 0, out: 2.0, topH: khTop, allowParapet: true, capEnd: false });
  b.addRun(hills, { ax: kh.minX, az: kh.maxZ, bx: kh.maxX, bz: kh.maxZ, nx: 0, nz: 1, out: 2.0, topH: khTop, allowParapet: true, capStart: false, capEnd: false });
  // East lawn south of the paved car park (carPark ends at z = 17.5).
  b.addRun(hills, { ax: kh.maxX, az: 18.5, bx: kh.maxX, bz: kh.maxZ, nx: 1, nz: 0, out: 1.6, topH: khTop, allowParapet: false, capEnd: false });
  b.addCorner(hills, { x: kh.minX, z: kh.maxZ, nx1: -1, nz1: 0, out1: 2.0, nx2: 0, nz2: 1, out2: 2.0, topH: khTop, allowParapet: true });
  b.addCorner(hills, { x: kh.maxX, z: kh.maxZ, nx1: 1, nz1: 0, out1: 1.6, nx2: 0, nz2: 1, out2: 2.0, topH: khTop, allowParapet: true });

  // 2. Auditorium West Wing — steep drop on the west & north-west lawns, clear of the corner stair tower.
  const aw = WEST.wing;
  const awTop = hills.at((aw.minX + aw.maxX) / 2, (aw.minZ + aw.maxZ) / 2) + CFG.topLip;
  b.addRun(hills, { ax: aw.minX, az: aw.minZ, bx: aw.minX, bz: aw.maxZ, nx: -1, nz: 0, out: 1.6, topH: awTop, allowParapet: true, capStart: false });
  b.addRun(hills, { ax: aw.minX, az: aw.minZ, bx: -60.4, bz: aw.minZ, nx: 0, nz: -1, out: 1.5, topH: awTop, allowParapet: false, capStart: false });
  b.addCorner(hills, { x: aw.minX, z: aw.minZ, nx1: -1, nz1: 0, out1: 1.6, nx2: 0, nz2: -1, out2: 1.5, topH: awTop, allowParapet: false });

  // 3. Asogli Complex — raised concrete terrace overlooking the boulevard drive, NW lawn, and front car park.
  //    Leaves clean openings at every paved entrance walk (ASOGLI_PAVING) and stops 1.6–1.8 m clear of tarmac.
  const as = EAST.asogli;
  const asTop = hills.at((as.minX + as.maxX) / 2, (as.minZ + as.maxZ) / 2) + CFG.topLip;
  // Boulevard-facing (-x) terrace in three stretches around the tower apron [-52.55..-42.6] and passage [-36.5..-33.5].
  b.addRun(hills, { ax: as.minX, az: as.minZ, bx: as.minX, bz: -52.7, nx: -1, nz: 0, out: 1.8, topH: asTop, allowParapet: false, capStart: false });
  b.addRun(hills, { ax: as.minX, az: -42.4, bx: as.minX, bz: -36.7, nx: -1, nz: 0, out: 1.8, topH: asTop, allowParapet: false });
  b.addRun(hills, { ax: as.minX, az: -33.3, bx: as.minX, bz: as.maxZ, nx: -1, nz: 0, out: 1.8, topH: asTop, allowParapet: false, capEnd: false });
  // Campus-facing (-z) NW lawn before the south passage walk [28.8..31.8] and Asogli car park [33.2..56].
  b.addRun(hills, { ax: as.minX, az: as.minZ, bx: 28.5, bz: as.minZ, nx: 0, nz: -1, out: 1.6, topH: asTop, allowParapet: false, capStart: false });
  b.addCorner(hills, { x: as.minX, z: as.minZ, nx1: -1, nz1: 0, out1: 1.8, nx2: 0, nz2: -1, out2: 1.6, topH: asTop, allowParapet: false });
  // Car-park-facing (+z) terrace either side of the car-park entrance walk [34..41.6].
  b.addRun(hills, { ax: as.minX, az: as.maxZ, bx: 33.7, bz: as.maxZ, nx: 0, nz: 1, out: 1.4, topH: asTop, allowParapet: false, capStart: false });
  b.addRun(hills, { ax: 41.9, az: as.maxZ, bx: as.maxX, bz: as.maxZ, nx: 0, nz: 1, out: 1.4, topH: asTop, allowParapet: false });
  b.addCorner(hills, { x: as.minX, z: as.maxZ, nx1: -1, nz1: 0, out1: 1.8, nx2: 0, nz2: 1, out2: 1.4, topH: asTop, allowParapet: false });
}

/** Adds concrete retaining plinths along raised downhill sides of HTU Campus OSM buildings (Reading Room, Zenith, etc.). */
function addOsmCampusPlinths(b: PlinthBuilder, hills: Hills, footprints: readonly Footprint[], roads: readonly RoadLine[]): void {
  for (const f of footprints) {
    if (!f.campus) continue;
    const r = f.ring;
    if (r.length < 6) continue;
    // Positive shoelace => counter-clockwise in (x, z); outward normal for side a->b is [-(bz-az), bx-ax] or [bz-az, -(bx-ax)].
    const sign = shoelace(r) >= 0 ? 1 : -1;
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      const ax = r[i], az = r[i + 1], bx = r[j], bz = r[j + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 2.2) continue;
      const nx = (sign * (bz - az)) / len;
      const nz = (-sign * (bx - ax)) / len;
      // Split the edge into sub-spans that are both clear of doors/roads and genuinely raised over the outside slope.
      const n = Math.max(2, Math.ceil(len / 1.5));
      let start = -1;
      const flush = (endIdx: number) => {
        if (start < 0) return;
        const t0 = start / n;
        const t1 = endIdx / n;
        start = -1;
        if ((t1 - t0) * len < 1.8) return;
        const sx = ax + (bx - ax) * t0, sz = az + (bz - az) * t0;
        const ex = ax + (bx - ax) * t1, ez = az + (bz - az) * t1;
        b.addRun(hills, {
          ax: sx,
          az: sz,
          bx: ex,
          bz: ez,
          nx,
          nz,
          out: CFG.osmOut,
          topH: 0,
          // Follow the building's own wall base elevation + 8 cm so we never bury doors/windows on slightly sloped pads.
          topAt: (wx, wz) => hills.at(wx, wz) + 0.08,
          allowParapet: false,
        });
      };
      for (let k = 0; k < n; k++) {
        const tm = (k + 0.5) / n;
        const wx = ax + (bx - ax) * tm;
        const wz = az + (bz - az) * tm;
        const ox = wx + nx * CFG.osmOut;
        const oz = wz + nz * CFG.osmOut;
        const drop = hills.at(wx, wz) - hills.at(ox, oz);
        const ok = drop >= CFG.osmMinDrop && osmPointClear(f, ox, oz, roads) && osmPointClear(f, wx + nx * 0.4, wz + nz * 0.4, roads);
        if (ok) {
          if (start < 0) start = k;
        } else {
          flush(k);
        }
      }
      flush(n);
    }
  }
}

export interface CampusPlinthReport {
  mesh: THREE.Mesh | null;
  triangles: number;
  rings: Ring[];
}

/**
 * Builds one batched concrete foundation plinth & retaining-wall mesh for all raised HTU Campus buildings.
 * Marks `userData.hillFitted = true` (already compensated for `hills.at`) and `userData.paint = true` (ignored by
 * flat GroundHeights) while exposing `userData.solidRings` so players and grass stay clear of the vertical drops.
 */
export function buildCampusPlinths(
  scene: THREE.Scene,
  hills: Hills,
  footprints: readonly Footprint[],
  roads: readonly RoadLine[],
): CampusPlinthReport {
  const builder = new PlinthBuilder();
  addHandCampusPlinths(builder, hills);
  addOsmCampusPlinths(builder, hills, footprints, roads);
  const g = builder.geometry();
  if (!g) return { mesh: null, triangles: 0, rings: [] };

  const mat = pavementMaterial('concrete', 0xffffff, 1.12, true);
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'campus foundation plinths';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.hillFitted = true;
  mesh.userData.paint = true;
  mesh.userData.solidRings = builder.rings;
  scene.add(mesh);
  return { mesh, triangles: g.getAttribute('position').count / 3, rings: builder.rings };
}
