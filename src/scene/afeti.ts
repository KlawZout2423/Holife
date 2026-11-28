// The G. M. Afeti Auditorium up close: the parts a player walks past and looks at, built in detail from the user's
// photos of 2026-11-25 (the forecourt by day; close shots at night of the porch, a glass-block stair tower and the
// walkways beside it). The user: "very detailed, strokes, curves, bends, colors, so that people see it and feel at
// home"; the other buildings stay simple. buildings.ts lays the shell and calls these for:
//   - aluminium windows, glass fronts and doors (one picture sheet, `Glazing`), many of them lit after dark, some
//     with curtains drawn;
//   - the porch: round columns on square bases with capitals, flat arches with rounded corners on both storeys, a
//     balcony wider than the porch with rounded ends and two rows of rounded slots, a deep raking cornice on its gable;
//   - the glass-block stair towers: a band of glass at every landing (two to a floor), a tall band by the top floor's
//     windows, a plain base, a solid drum over the roof, a lip at every band;
//   - white metal railings along the walkways (`Bars`), and clipped hedges along the foot of the walls.
// [photo] what each part looks like; [guess] most sizes, scaled off the floors (3.6 m) and the doors.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, lambert, single, type BoxSpec, type Placement } from './kit.ts';
import type { LampKind } from './nightLights.ts';
import type { DoorKind, WindowKind } from './openings.ts';

/** [photo] The auditorium's cream frame: columns, arches, bands, cornices. */
export const AFETI_CREAM = 0xe8d7a4;
/** [photo] Its white: the balcony's solid front, the railings. */
export const AFETI_WHITE = 0xf4f1ea;

// ---------------------------------------------------------------------------------------------------------------
// Windows, glass fronts and doors

/** What one glazed opening is: a sliding window (wide), a top-floor window (tall), a small square one, a glass panel
 * of a shopfront, or a glass door. */
export type GlazeKind = 'wide' | 'tall' | 'small' | 'panel' | 'door';

const SHEET = 1024;
/** Cell sizes in the sheet (px) and where each kind's first cell is; the next ones follow (see `cellOf`). */
const CELLS: Record<GlazeKind, { w: number; h: number; x: number; y: number; perRow: number }> = {
  wide: { w: 384, h: 192, x: 0, y: 0, perRow: 2 },
  small: { w: 128, h: 144, x: 768, y: 0, perRow: 2 },
  tall: { w: 256, h: 288, x: 0, y: 384, perRow: 4 },
  panel: { w: 96, h: 240, x: 0, y: 672, perRow: 2 },
  door: { w: 96, h: 240, x: 192, y: 672, perRow: 2 },
};

/** A cell [x, y, w, h] in the sheet: each window kind four times (bare or curtained, dark or lit), panels and doors
 * twice (dark or lit). The lit ones look the same by day: only their glow differs. */
export function cellOf(kind: GlazeKind, curtains: boolean, lit: boolean): [number, number, number, number] {
  const c = CELLS[kind];
  const twoOnly = kind === 'panel' || kind === 'door';
  const v = (twoOnly || !curtains ? 0 : 2) + (lit ? 1 : 0);
  return [c.x + (v % c.perRow) * c.w, c.y + Math.floor(v / c.perRow) * c.h, c.w, c.h];
}

/** A repeatable number in 0..1 from a place (which windows are lit, which have curtains). */
const hash = (x: number, y: number, z: number, salt: number): number => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + salt * 4.581) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * The auditorium's glazing in one draw call: quads on the walls, each a cell of one picture sheet. After dark the lit
 * ones glow (NightLights, through `userData.nightGlow`): warm through the glass, dimmer through curtains.
 */
export class Glazing {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly uv: number[] = [];
  /** How many windows in a hundred are lit after dark, and how many have their curtains drawn. */
  private readonly litShare: number;
  private readonly curtainShare: number;

  constructor(litShare = 0.5, curtainShare = 0.45) {
    this.litShare = litShare;
    this.curtainShare = curtainShare;
  }

  /**
   * One opening `w` wide and `h` tall, its bottom middle at (x, y, z), on a wall facing (nx, nz). `kind` may be one
   * of the openings atlas's (openings.ts) as windowRows passes them: a double door becomes two glass doors, a window
   * a wide, tall or small one by its shape. `lit` and `curtains` default to a repeatable pick by place.
   */
  add(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, kind: GlazeKind | WindowKind | DoorKind, opts: { lit?: boolean; curtains?: boolean } = {}): void {
    if (kind === 'double') {
      const [rx, rz] = [nz * (w / 4), -nx * (w / 4)];
      this.add(x + rx, y, z + rz, nx, nz, w / 2, h, 'door', opts);
      this.add(x - rx, y, z - rz, nx, nz, w / 2, h, 'door', opts);
      return;
    }
    const k: GlazeKind = kind === 'wide' || kind === 'tall' || kind === 'small' || kind === 'panel' || kind === 'door'
      ? kind
      : h >= 1.95 ? 'tall' : w / h >= 1.35 ? 'wide' : 'small';
    const lit = opts.lit ?? hash(x, y, z, 1) < this.litShare;
    const curtains = opts.curtains ?? hash(x, y, z, 2) < this.curtainShare;
    const [cx0, cy0, cw, ch] = cellOf(k, curtains, lit);
    const pad = 0.5;
    const u0 = (cx0 + pad) / SHEET;
    const u1 = (cx0 + cw - pad) / SHEET;
    const vTop = 1 - (cy0 + pad) / SHEET;
    const vBottom = 1 - (cy0 + ch - pad) / SHEET;
    const off = 0.035; // just proud of the wall (and of the openings atlas's 0.03)
    const [px, pz] = [x + nx * off, z + nz * off];
    const [rx, rz] = [nz * (w / 2), -nx * (w / 2)]; // to the right of someone outside facing the wall
    const p = [
      [px + rx, y, pz + rz],
      [px - rx, y, pz - rz],
      [px - rx, y + h, pz - rz],
      [px + rx, y + h, pz + rz],
    ];
    const t = [u1, vBottom, u0, vBottom, u0, vTop, u1, vTop];
    for (const i of [0, 2, 1, 0, 3, 2]) {
      this.pos.push(...p[i]);
      this.nor.push(nx, 0, nz);
      this.uv.push(t[i * 2], t[i * 2 + 1]);
    }
  }

  mesh(name = 'auditorium windows'): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    const sheets = glazingSheets();
    const material = sheets
      ? lambert({ map: sheets.day, emissive: 0xffffff, emissiveMap: sheets.night, emissiveIntensity: 0 })
      : lambert({ color: 0x3d4b5a });
    const mesh = single(name, g, material);
    if (sheets) mesh.userData.nightGlow = { on: 0.4, strength: 0.95 };
    return mesh;
  }
}

const ALU = '#a3a8ab'; // [photo] mill-finish aluminium frames
const ALU_LIGHT = '#d4d8da';
const ALU_DARK = '#6c7174';

let sheetsMade: { day: THREE.CanvasTexture; night: THREE.CanvasTexture } | null | undefined;

/** The picture sheet and its glow: the glass and frames by day, and where light comes through after dark. */
function glazingSheets(): { day: THREE.CanvasTexture; night: THREE.CanvasTexture } | null {
  if (sheetsMade !== undefined) return sheetsMade;
  const cells: { kind: GlazeKind; curtains: boolean; lit: boolean }[] = [];
  for (const kind of ['wide', 'small', 'tall'] as const) {
    for (const curtains of [false, true]) for (const lit of [false, true]) cells.push({ kind, curtains, lit });
  }
  for (const kind of ['panel', 'door'] as const) for (const lit of [false, true]) cells.push({ kind, curtains: false, lit });
  const day = canvasTexture(SHEET, SHEET, (ctx) => {
    ctx.fillStyle = ALU;
    ctx.fillRect(0, 0, SHEET, SHEET);
    for (const c of cells) drawCell(ctx, c.kind, c.curtains, false, cellOf(c.kind, c.curtains, c.lit));
  });
  const night = canvasTexture(SHEET, SHEET, (ctx) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, SHEET, SHEET);
    for (const c of cells) if (c.lit) drawCell(ctx, c.kind, c.curtains, true, cellOf(c.kind, c.curtains, c.lit));
  });
  sheetsMade = day && night ? { day, night } : null;
  return sheetsMade;
}

/** The panes of each kind, as rectangles [x, y, w, h] in 0..1 of the cell, inside its frame. */
function panesOf(kind: GlazeKind): [number, number, number, number][] {
  switch (kind) {
    case 'wide': // two sliding sashes
      return [[0.035, 0.07, 0.445, 0.86], [0.52, 0.07, 0.445, 0.86]];
    case 'small': // two narrow sashes
      return [[0.08, 0.07, 0.4, 0.86], [0.52, 0.07, 0.4, 0.86]];
    case 'tall': // a row of fanlights over three tall panes
      return [[0.04, 0.035, 0.29, 0.2], [0.355, 0.035, 0.29, 0.2], [0.67, 0.035, 0.29, 0.2], [0.04, 0.27, 0.29, 0.695], [0.355, 0.27, 0.29, 0.695], [0.67, 0.27, 0.29, 0.695]];
    case 'panel': // a fanlight over one tall pane
      return [[0.08, 0.03, 0.84, 0.16], [0.08, 0.22, 0.84, 0.75]];
    case 'door': // a fanlight over the door's own glass
      return [[0.08, 0.03, 0.84, 0.16], [0.16, 0.25, 0.68, 0.6]];
  }
}

/** One cell: by day (`glow` false) aluminium and dark glass, curtains behind some; for the glow, light in the panes. */
function drawCell(ctx: CanvasRenderingContext2D, kind: GlazeKind, curtains: boolean, glow: boolean, [x, y, w, h]: [number, number, number, number]): void {
  if (!glow) {
    // The frame: aluminium, lit from above.
    ctx.fillStyle = ALU;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = ALU_LIGHT;
    ctx.fillRect(x, y, w, 2);
    ctx.fillRect(x, y, 2, h);
    ctx.fillStyle = ALU_DARK;
    ctx.fillRect(x, y + h - 2, w, 2);
    ctx.fillRect(x + w - 2, y, 2, h);
  }
  for (const [px, py, pw, ph] of panesOf(kind)) {
    const [gx, gy, gw, gh] = [x + px * w, y + py * h, pw * w, ph * h];
    if (glow) {
      // Light from the room: warmest near the ceiling.
      const g = ctx.createLinearGradient(0, gy, 0, gy + gh);
      g.addColorStop(0, '#ffe7bd');
      g.addColorStop(1, kind === 'panel' || kind === 'door' ? '#fff3dc' : '#f2c27e');
      ctx.fillStyle = g;
      ctx.fillRect(gx, gy, gw, gh);
    } else {
      // Tinted glass: the sky in the top of it, the dark room behind.
      const g = ctx.createLinearGradient(0, gy, 0, gy + gh);
      g.addColorStop(0, '#61788a');
      g.addColorStop(0.45, '#3a4a58');
      g.addColorStop(1, '#283039');
      ctx.fillStyle = g;
      ctx.fillRect(gx, gy, gw, gh);
      // a streak of reflection across it
      ctx.save();
      ctx.beginPath();
      ctx.rect(gx, gy, gw, gh);
      ctx.clip();
      ctx.fillStyle = 'rgba(220, 232, 240, 0.12)';
      ctx.beginPath();
      ctx.moveTo(gx + gw * 0.2, gy);
      ctx.lineTo(gx + gw * 0.45, gy);
      ctx.lineTo(gx + gw * 0.05, gy + gh);
      ctx.lineTo(gx - gw * 0.2, gy + gh);
      ctx.fill();
      ctx.restore();
    }
    if (curtains && gh > h * 0.4) {
      // Curtains drawn to the sides, in folds: brown by day through the tinted glass, glowing orange when lit.
      for (const [c0, c1] of [[0, 0.28], [0.72, 1]] as [number, number][]) {
        const [cx0, cx1] = [gx + gw * c0, gx + gw * c1];
        const fold = Math.max(6, (cx1 - cx0) / 4);
        for (let fx = cx0; fx < cx1 - 0.5; fx += fold) {
          // each fold rounded: shaded at its edges, light down its middle
          const fw = Math.min(fold, cx1 - fx);
          const g = ctx.createLinearGradient(fx, 0, fx + fw, 0);
          const [edge, mid] = glow ? ['#8a4a20', '#c8803e'] : ['rgba(96, 70, 46, 0.8)', 'rgba(150, 116, 82, 0.8)'];
          g.addColorStop(0, edge);
          g.addColorStop(0.5, mid);
          g.addColorStop(1, edge);
          ctx.fillStyle = g;
          ctx.fillRect(fx, gy, fw, gh);
        }
      }
    }
    if (!glow) {
      // the glazing bead round the pane
      ctx.strokeStyle = ALU_DARK;
      ctx.lineWidth = 1;
      ctx.strokeRect(gx + 0.5, gy + 0.5, gw - 1, gh - 1);
    }
  }
  if (kind === 'door' && !glow) {
    // The door: its leaf's frame round the glass, a long pull handle, a kick plate.
    ctx.fillStyle = ALU_DARK;
    ctx.fillRect(x + w * 0.72, y + h * 0.42, 3, h * 0.22);
    ctx.fillStyle = ALU;
    ctx.fillRect(x + w * 0.16, y + h * 0.86, w * 0.68, h * 0.11);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// White metal railings

/** [photo] White metal railings along the walkways: a top rail, a bottom rail, round bars 12 cm apart. One draw call. */
export class Bars {
  readonly pos: number[] = [];
  readonly uv: number[] = [];

  /** A run from (ax, az) to (bx, bz) standing on y, `h` tall. One picture of the bars per 1.2 m, a post at each. */
  add(ax: number, az: number, bx: number, bz: number, y: number, h = 1.0): void {
    const u = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.2));
    const p = [[ax, y, az], [bx, y, bz], [bx, y + h, bz], [ax, y + h, az]];
    const t = [[0, 0], [u, 0], [u, 1], [0, 1]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...p[i]);
      this.uv.push(...t[i]);
    }
  }

  mesh(name = 'walkway railings'): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    const tex = canvasTexture(128, 96, (ctx) => {
      ctx.clearRect(0, 0, 128, 96);
      ctx.fillStyle = '#f4f3ef';
      ctx.fillRect(0, 0, 128, 7); // top rail
      ctx.fillRect(0, 84, 128, 6); // bottom rail
      ctx.fillRect(0, 0, 6, 96); // the post
      for (let k = 1; k < 10; k++) ctx.fillRect(Math.round(k * 12.8) - 1, 7, 3, 77);
      ctx.fillStyle = '#c9c8c2'; // the shaded underside of the top rail
      ctx.fillRect(0, 6, 128, 1);
    });
    if (tex) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.anisotropy = 4;
    }
    return single(name, g, lambert(tex ? { map: tex, alphaTest: 0.5, side: THREE.DoubleSide } : { color: AFETI_WHITE, side: THREE.DoubleSide }));
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Geometry helpers

/** Many shapes into one, whatever they came as (indexed or not, with or without uvs). */
export function mergeAll(list: readonly THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!list.length) return null;
  return mergeGeometries(list.map((g0) => {
    const g = g0.index ? g0.toNonIndexed() : g0;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    return g;
  }));
}

/**
 * [photo] A round column: a square base, a plain shaft, a flared capital under a square abacus. From y0 up to y1.
 */
export function column(x: number, z: number, y0: number, y1: number, r = 0.22): THREE.BufferGeometry[] {
  const base = 0.3;
  const cap = 0.22;
  return [
    new THREE.BoxGeometry(r * 2.8, base, r * 2.8).translate(x, y0 + base / 2, z),
    new THREE.CylinderGeometry(r * 1.25, r * 1.3, 0.1, 16).translate(x, y0 + base + 0.05, z),
    new THREE.CylinderGeometry(r, r * 1.06, y1 - y0 - base - cap - 0.18, 16).translate(x, (y0 + base + 0.1 + y1 - cap - 0.08) / 2, z),
    new THREE.CylinderGeometry(r * 1.4, r, cap, 16).translate(x, y1 - 0.08 - cap / 2, z),
    new THREE.BoxGeometry(r * 3, 0.08, r * 3).translate(x, y1 - 0.04, z),
  ];
}

/**
 * [photo] A flat arch with rounded corners between two columns: the beam over the opening, from `top` (the
 * opening's flat head) up to `y1`, its corners curving down `r` to the columns. Runs from a to b (column centres) on
 * the ground plane, `deep` thick across.
 */
export function flatArch(ax: number, az: number, bx: number, bz: number, top: number, y1: number, r: number, deep: number): THREE.BufferGeometry {
  const w = Math.hypot(bx - ax, bz - az);
  const s = new THREE.Shape();
  s.moveTo(0, top - r);
  s.absarc(r, top - r, r, Math.PI, Math.PI / 2, true);
  s.lineTo(w - r, top);
  s.absarc(w - r, top - r, r, Math.PI / 2, 0, true);
  s.lineTo(w, y1);
  s.lineTo(0, y1);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -deep / 2);
  g.rotateY(-Math.atan2(bz - az, bx - ax));
  return g.translate(ax, 0, az);
}

/** A box from a to b on the ground plane (its length), `h` tall from y, `deep` across, turned to lie along a→b. */
export function beam(ax: number, az: number, bx: number, bz: number, y: number, h: number, deep: number): THREE.BufferGeometry {
  const len = Math.hypot(bx - ax, bz - az);
  return new THREE.BoxGeometry(len, h, deep)
    .rotateY(-Math.atan2(bz - az, bx - ax))
    .translate((ax + bx) / 2, y + h / 2, (az + bz) / 2);
}

/**
 * [photo] The deep cream cornice up both slopes of a gable's front: two beams from the eaves (x0, x1 at `eave`) to
 * the ridge (cx at `top`), their tops on the slope, standing `out` m in front of the tympanum at z (facing -z).
 */
export function rakes(x0: number, x1: number, eave: number, top: number, z: number, h: number, out: number): THREE.BufferGeometry[] {
  const cx = (x0 + x1) / 2;
  return [x0, x1].map((from) => {
    const dx = cx - from;
    const dy = top - eave;
    const len = Math.hypot(dx, dy);
    const [s, c] = [dy / len, Math.abs(dx) / len];
    // the beam's middle: halfway up the slope, half its height below it (across the slope, towards the inside)
    const [mx, my] = [(from + cx) / 2 + Math.sign(dx) * s * (h / 2), (eave + top) / 2 - c * (h / 2)];
    return new THREE.BoxGeometry(len + 0.25, h, out + 0.2).rotateZ(Math.atan2(dy, dx)).translate(mx, my, z - out / 2 + 0.1);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The porch's balcony

/** Points round the balcony's front in plan: from the wall, out, round its rounded corners, along the front, back. */
export function balconyPath(x0: number, x1: number, front: number, wall: number, r: number): [number, number][] {
  const out: [number, number][] = [[x0, wall], [x0, front + r]];
  const arc = (cx: number, cz: number, a0: number, a1: number) => {
    for (let k = 1; k <= 8; k++) {
      const a = a0 + ((a1 - a0) * k) / 8;
      out.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
    }
  };
  arc(x0 + r, front + r, Math.PI, Math.PI * 1.5);
  out.push([x1 - r, front]);
  arc(x1 - r, front + r, Math.PI * 1.5, Math.PI * 2);
  out.push([x1, wall]);
  return out;
}

/** The balcony's solid front along `path`, from y up `h`: one upright strip, its uvs in slot pictures (0.62 m). */
export function parapetStrip(path: readonly [number, number][], y: number, h: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  let s = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const [ax, az] = path[i];
    const [bx, bz] = path[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const [u0, u1] = [s / 0.62, (s + len) / 0.62];
    const p = [[ax, y, az], [bx, y, bz], [bx, y + h, bz], [ax, y + h, az]];
    const t = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(...p[k]);
      uv.push(...t[k]);
    }
    s += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** The balcony's slab: its plan (`path` closed along the wall) from y - thick up to y. */
export function slab(path: readonly [number, number][], y: number, thick: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  path.forEach(([x, z], i) => (i ? shape.lineTo(x, -z) : shape.moveTo(x, -z)));
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2).translate(0, y - thick, 0);
}

/** The balcony slab's underside: the same plan, facing down, just under it. */
export function slabUnder(path: readonly [number, number][], y: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  path.forEach(([x, z], i) => (i ? shape.lineTo(x, z) : shape.moveTo(x, z)));
  shape.closePath();
  // (x, z) laid flat by a quarter turn the other way from slab(): it lands at z and faces down
  return new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(0, y, 0);
}

/** [photo] The balcony's front: plaster, two rows of rounded slots cut through it (0.62 m apart). */
export function parapetMaterial(): THREE.MeshLambertMaterial {
  const tex = canvasTexture(128, 224, (ctx) => {
    ctx.fillStyle = '#f2eee6';
    ctx.fillRect(0, 0, 128, 224);
    ctx.fillStyle = '#e4dccb'; // the coping's shadow line
    ctx.fillRect(0, 8, 128, 3);
    ctx.globalCompositeOperation = 'destination-out';
    for (const cy of [79, 147]) {
      const [len, tall] = [94, 24];
      ctx.beginPath();
      ctx.moveTo(64 - len / 2 + tall / 2, cy - tall / 2);
      ctx.lineTo(64 + len / 2 - tall / 2, cy - tall / 2);
      ctx.arc(64 + len / 2 - tall / 2, cy, tall / 2, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(64 - len / 2 + tall / 2, cy + tall / 2);
      ctx.arc(64 - len / 2 + tall / 2, cy, tall / 2, Math.PI / 2, Math.PI * 1.5);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  });
  if (tex) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.anisotropy = 4;
  }
  return lambert(tex ? { map: tex, alphaTest: 0.5, side: THREE.DoubleSide } : { color: AFETI_WHITE, side: THREE.DoubleSide });
}

// ---------------------------------------------------------------------------------------------------------------
// Glass-block stair towers

/** A drum of glass block: a full circle, or `arc` radians of one from `start` (three.js theta). */
export interface Tower {
  x: number;
  z: number;
  radius: number;
  height: number;
  start?: number;
  arc?: number;
}

/**
 * [photo] Where the glass is up a stair tower, as [bottom, top] bands: one at every landing (two to a floor, 1.2 m
 * of glass under 0.6 m of solid), the first over a plain base, and a tall one by the top floor's windows; solid above
 * to the top. For a tower `height` m high next to a block whose top floor's windows reach `topGlass`.
 */
export function towerBands(height: number, topGlass = 14): [number, number][] {
  const out: [number, number][] = [];
  let y = 1.5;
  // [photo] five landings' bands under the tall one, which is about 3.5 m
  while (y + 1.8 + 3.0 <= topGlass) {
    out.push([y, y + 1.2]);
    y += 1.8;
  }
  out.push([y, Math.min(topGlass, height - 1)]);
  return out;
}

/**
 * The towers in two draw calls: the glass bands (which glow after dark, the stairs being lit), and the solid cream
 * between them, the base, the drum over the roof, a lip at every band and a cap on top.
 */
export function towers(list: readonly Tower[], topGlass = 14): THREE.Mesh[] {
  const PANEL = 2.6; // m of glass and pier one picture covers across
  const glass: THREE.BufferGeometry[] = [];
  const solid: THREE.BufferGeometry[] = [];
  for (const t of list) {
    const arc = t.arc ?? Math.PI * 2;
    const start = t.start ?? 0;
    const seg = Math.max(8, Math.round((arc / (Math.PI * 2)) * 40));
    const bands = towerBands(t.height, topGlass);
    const ru = Math.max(1, Math.round((arc * t.radius) / PANEL));
    const drum = (r: number, y0: number, y1: number, open = true) => new THREE.CylinderGeometry(r, r, y1 - y0, seg, 1, open, start, arc).translate(t.x, (y0 + y1) / 2, t.z);
    let y = 0;
    for (const [b0, b1] of bands) {
      solid.push(drum(t.radius + 0.01, y, b0));
      const g = drum(t.radius, b0, b1);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ru, uv.getY(i) * ((b1 - b0) / 1.2));
      glass.push(g);
      // a lip under and over the glass
      solid.push(drum(t.radius + 0.07, b0 - 0.08, b0, false), drum(t.radius + 0.07, b1, b1 + 0.08, false));
      y = b1;
    }
    solid.push(drum(t.radius + 0.01, y, t.height));
    solid.push(drum(t.radius + 0.12, t.height, t.height + 0.22, false)); // the cap
  }
  const tex = glassBlockSheets();
  const glassMat = tex
    ? lambert({ map: tex.day, emissive: 0xc8dcff, emissiveMap: tex.night, emissiveIntensity: 0 })
    : lambert({ color: 0x9fb8cb });
  const out: THREE.Mesh[] = [];
  const gm = mergeAll(glass);
  if (gm) {
    const m = single('stair towers', gm, glassMat);
    if (tex) m.userData.nightGlow = { on: 0.35, strength: 0.42 };
    out.push(m);
  }
  const sm = mergeAll(solid);
  if (sm) out.push(single('stair tower bands', sm, lambert({ color: 0xece2c8 })));
  return out;
}

/**
 * [photo] One picture of glass block, 2.6 m across and 1.2 m up: a panel of blocks about 0.29 m square, pale blue
 * with a ripple and white joints, then a cream pier; and its glow (the blocks, not the joints or the pier).
 */
function glassBlockSheets(): { day: THREE.CanvasTexture; night: THREE.CanvasTexture } | null {
  const [W, H] = [256, 128];
  const panel = Math.round((W * 2.3) / 2.6);
  const [cols, rows] = [8, 4];
  const [bw, bh] = [panel / cols, H / rows];
  const draw = (glow: boolean) => (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = glow ? '#000' : '#e9dfc4'; // the pier
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = glow ? '#000' : '#d9dcdc'; // the joints
    ctx.fillRect(0, 0, panel, H);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const [x, y] = [c * bw + 1.5, r * bh + 1.5];
        const [w, h] = [bw - 3, bh - 3];
        const k = ((r * 5 + c * 3) % 7) / 7;
        if (glow) {
          ctx.fillStyle = `rgb(${200 + k * 40}, ${210 + k * 35}, 245)`;
          ctx.fillRect(x, y, w, h);
          continue;
        }
        const g = ctx.createLinearGradient(x, y, x + w, y + h);
        g.addColorStop(0, `rgb(${178 + k * 30}, ${200 + k * 24}, ${214 + k * 16})`);
        g.addColorStop(1, `rgb(${112 + k * 26}, ${140 + k * 24}, ${162 + k * 20})`);
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        // the ripple pressed into the glass
        ctx.strokeStyle = 'rgba(235, 244, 250, 0.35)';
        ctx.lineWidth = 1;
        for (let s = 0; s < 3; s++) {
          ctx.beginPath();
          ctx.moveTo(x + 2, y + h * (0.25 + s * 0.25));
          ctx.quadraticCurveTo(x + w / 2, y + h * (0.1 + s * 0.25), x + w - 2, y + h * (0.3 + s * 0.25));
          ctx.stroke();
        }
      }
    }
    if (!glow) {
      ctx.fillStyle = 'rgba(120, 104, 70, 0.25)'; // the pier's shaded edges
      ctx.fillRect(panel, 0, 2, H);
      ctx.fillRect(W - 2, 0, 2, H);
    }
  };
  const day = canvasTexture(W, H, draw(false));
  const night = canvasTexture(W, H, draw(true));
  if (!day || !night) return null;
  for (const t of [day, night]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
  }
  return { day, night };
}

// ---------------------------------------------------------------------------------------------------------------
// Hedges, lamps

/**
 * [photo] A clipped hedge from a to b: leafy shrubs (nature.ts, a ball of radius 1) every 0.7 m, squashed into a
 * hedge `h` tall and `deep` across, standing on y.
 */
export function hedgeRow(ax: number, az: number, bx: number, bz: number, h = 0.9, deep = 0.9, y = 0): Placement[] {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.round(len / 0.7));
  const rotY = -Math.atan2(bz - az, bx - ax);
  return Array.from({ length: n }, (_, i) => {
    const f = (i + 0.5) / n;
    const k = hash(ax + i, az, bx, 3);
    const tall = (h / 2) * (0.92 + k * 0.16);
    return { x: ax + (bx - ax) * f, y: y + tall, z: az + (bz - az) * f, rotY: rotY + (k - 0.5) * 0.3, scale: [0.45 + k * 0.1, tall, deep / 2] as [number, number, number] };
  });
}

/** The solid outline of a hedge along x or z (they all are, round the auditorium). */
export function hedgeBlock(ax: number, az: number, bx: number, bz: number, deep = 0.9): BoxSpec {
  return { x: (ax + bx) / 2, z: (az + bz) / 2, w: Math.abs(bx - ax) || deep, d: Math.abs(bz - az) || deep, h: 1 };
}

/** A lamp a building fixes in place (world.ts collects these from `userData.fixtures`). */
export interface Fixture {
  kind: LampKind;
  x: number;
  y: number;
  z: number;
  px: number;
  pz: number;
}

// ---------------------------------------------------------------------------------------------------------------
// The university's board, the Norfolk pine, the drapes

/**
 * [photo] The words on the university's board, as far as the user's close shot (2026-11-25, at night) reads them.
 */
export const BOARD_TEXT = {
  vision: ['To become a hub of practical education and innovation', 'advancing sustainable global development.'],
  mission: [
    'To develop highly competent human capital through career',
    'focused education, skills training, research and innovation',
    'in partnership with stakeholders.',
  ],
  values: [['Integrity', 'Quality'], ['Social Inclusiveness', 'Innovativeness'], ['Environmental Sustainability', '']],
};

/**
 * [photo] The university's board on the wall by the gate-side door: a plate with its crest and name in navy on a
 * silver strip across the top, the rest navy, the vision, the mission and the core values in white, each heading on
 * a pale blue bar. `w` × `h` m, facing (nx, nz), its middle at (x, y, z).
 */
export function htuBoard(x: number, y: number, z: number, nx: number, nz: number, w = 1.6, h = 1.05): THREE.Mesh {
  const W = 1024;
  const H = Math.round((W * h) / w);
  const NAVY = '#1b2160';
  const tex = canvasTexture(W, H, (ctx) => {
    ctx.fillStyle = NAVY;
    ctx.fillRect(0, 0, W, H);
    const strip = ctx.createLinearGradient(0, 0, 0, 112);
    strip.addColorStop(0, '#eef1f4');
    strip.addColorStop(1, '#b8c1cb');
    ctx.fillStyle = strip;
    ctx.fillRect(0, 0, W, 112);
    // the crest: a ring round a boss
    ctx.strokeStyle = NAVY;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(70, 56, 32, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = NAVY;
    ctx.beginPath();
    ctx.arc(70, 56, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 66px Arial, Helvetica, sans-serif';
    ctx.fillText('HO TECHNICAL UNIVERSITY', 124, 60, W - 150);
    let yy = 146;
    const head = (t: string) => {
      const bar = ctx.createLinearGradient(W * 0.35, 0, W * 0.97, 0);
      bar.addColorStop(0, 'rgba(70, 110, 220, 0)');
      bar.addColorStop(1, 'rgba(110, 150, 245, 1)');
      ctx.fillStyle = bar;
      ctx.fillRect(W * 0.35, yy - 13, W * 0.62, 26);
      ctx.fillStyle = '#dfe6ff';
      ctx.font = 'bold 30px Arial, Helvetica, sans-serif';
      ctx.fillText(t, 52, yy);
      yy += 44;
    };
    const line = (t: string, x = 40) => {
      ctx.fillStyle = '#ffffff';
      ctx.font = '28px Arial, Helvetica, sans-serif';
      ctx.fillText(t, x, yy, W - x - 40);
    };
    head('Vision');
    for (const t of BOARD_TEXT.vision) (line(t), (yy += 36));
    yy += 14;
    head('Mission');
    for (const t of BOARD_TEXT.mission) (line(t), (yy += 36));
    yy += 14;
    head('Core Values');
    for (const [a, b] of BOARD_TEXT.values) {
      line('•  ' + a, 60);
      if (b) line('•  ' + b, 560);
      yy += 36;
    }
    // a screw head in each corner
    ctx.fillStyle = '#c9ced6';
    for (const [cx, cy] of [[18, 128], [W - 18, 128], [18, H - 18], [W - 18, H - 18]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  if (tex) tex.anisotropy = 4;
  const plate = new THREE.PlaneGeometry(w, h).rotateY(Math.atan2(nx, nz)).translate(x + nx * 0.05, y, z + nz * 0.05);
  return single('university board', plate, lambert(tex ? { map: tex } : { color: 0x1b2160 }));
}

/**
 * [photo] The Norfolk Island pine before the gate-side walkways (the user's close shot at night; the photo from the
 * boulevard, where it stands about as high as the second floor's walkway): a straight trunk, and whorls of five to
 * seven branches standing straight out from it all the way up, gaps between the whorls, the branches longest low
 * down and shorter to a spike at the top, each a flat spray of needles drooping a little at its tip. Its trunk, and
 * its branches as flattened spikes (seen from below too), each whorl turned and a little ragged.
 */
export function norfolkPine(x: number, z: number, height: number): { trunk: THREE.BufferGeometry; tiers: THREE.BufferGeometry } {
  const trunk = new THREE.CylinderGeometry(0.08, 0.24, height, 8, 1, true).translate(x, height / 2, z).deleteAttribute('uv');
  const parts: THREE.BufferGeometry[] = [];
  const foot = 1.9; // the lowest whorl
  const n = Math.max(4, Math.round((height - foot) / 0.75));
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1); // 0 at the lowest whorl, 1 at the top
    const y = foot + (height - 0.5 - foot) * t;
    const len = 0.35 + 2.2 * (1 - t) ** 0.8;
    const count = t > 0.85 ? 4 : 5 + Math.floor(hash(x, z + k, 3, 5) * 3);
    for (let b = 0; b < count; b++) {
      const k1 = hash(x + b, z + k, 9, 2);
      const l = len * (0.8 + 0.35 * k1);
      // a spray: a five-sided spike pointing along +x from the trunk, flattened, its tip drooping
      const spike = new THREE.ConeGeometry(0.22 + 0.2 * (1 - t), l, 5, 1, true).rotateZ(-Math.PI / 2).translate(l / 2, 0, 0);
      spike.scale(1, 0.35, 1);
      const pos = spike.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const along = pos.getX(i) / l;
        pos.setY(i, pos.getY(i) - 0.35 * along * along * l * 0.4);
      }
      spike.computeVertexNormals();
      parts.push(spike.rotateY(k * 1.1 + ((b + 0.3 * k1) * Math.PI * 2) / count).translate(x, y, z).deleteAttribute('uv'));
    }
  }
  parts.push(new THREE.ConeGeometry(0.12, 0.9, 5, 1, true).translate(x, height + 0.2, z).deleteAttribute('uv')); // the leader
  return { trunk, tiers: mergeGeometries(parts) };
}

/** [photo] The university's blue and white, as the drapes and the cloth round the columns show them. */
export const DRAPE_BLUE = 0x2a47a8;
export const DRAPE_WHITE = 0xf1f2f2;

/**
 * [photo] A drape hung from a walkway's railing for a ceremony (the user's close shots at night, 2026-11-25): a long
 * cloth from `top` down to `bottom`, as wide as a to b at the top, narrowing in its lower part to a point, bellied out
 * a little from the railing. Its colour in its vertices, so every drape is one draw call.
 */
export function drape(ax: number, az: number, bx: number, bz: number, nx: number, nz: number, top: number, bottom: number, color: number): THREE.BufferGeometry {
  const [cx, cz] = [(ax + bx) / 2, (az + bz) / 2];
  const half = Math.hypot(bx - ax, bz - az) / 2;
  const [tx, tz] = [(bx - ax) / (2 * half), (bz - az) / (2 * half)];
  const len = top - bottom;
  // [across from the middle, height, out from the railing]: the top edge, the belly, the narrowing, the point
  const rows: [number, number, number][] = [[half, top, 0], [half * 0.9, top - len * 0.35, 0.12], [half * 0.55, top - len * 0.75, 0.08], [half * 0.06, bottom, 0.03]];
  const pt = (k: number, side: number): number[] => {
    const [a, y, o] = rows[k];
    return [cx + tx * a * side + nx * o, y, cz + tz * a * side + nz * o];
  };
  const pos: number[] = [];
  for (let k = 0; k + 1 < rows.length; k++) {
    const [l0, r0, l1, r1] = [pt(k, -1), pt(k, 1), pt(k + 1, -1), pt(k + 1, 1)];
    pos.push(...l0, ...l1, ...r0, ...r0, ...l1, ...r1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const c = new THREE.Color(color);
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, () => [c.r, c.g, c.b]).flat(), 3));
  return g;
}
