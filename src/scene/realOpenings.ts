// Windows, doors and burglar bars as built things, for walls people stand right in front of (shops.ts, and the houses
// nearest to the eye, nearOpenings.ts): set back in the thickness of the wall, with frames, louvre blades, bars that
// stand clear of the glass, and glass that reflects the real sky. Everywhere else openings.ts lays a picture of the
// same windows on the wall, which is enough from afar.
import * as THREE from 'three';
import type { QuadBatch } from './quadBatch.ts';
import { registerStage1Material } from './stage1Materials.ts';
import type { WallLook } from './wallKit.ts';

/** A hole in a wall: from u0 to u1 along it and from y0 to y1 up it, in metres. */
export interface Hole {
  u0: number;
  u1: number;
  y0: number;
  y1: number;
}

type Face = 'out' | 'back' | 'up' | 'down' | 'left' | 'right';
type Corner = readonly [u: number, y: number, d: number];

/** Draws on a wall in its own measure: u along it, y up, d out of it. */
export class WallFrame {
  private readonly o: readonly [number, number];
  private readonly t: readonly [number, number];
  private readonly n: readonly [number, number];

  /** `o` is where u and d are 0; `t` the way u grows and `n` the way the wall faces, both of length 1, as (x, z). */
  constructor(o: readonly [number, number], t: readonly [number, number], n: readonly [number, number]) {
    this.o = o;
    this.t = t;
    this.n = n;
  }

  /** A flat quad through four corners (in order round its edge), facing along `n` (u, y, d). */
  quad(b: QuadBatch, c: readonly [Corner, Corner, Corner, Corner], n: Corner, color: number): void {
    const { o, t, n: f } = this;
    const l = Math.hypot(n[0], n[1], n[2]);
    b.quad(
      c.flatMap(([u, y, d]) => [o[0] + t[0] * u + f[0] * d, y, o[1] + t[1] * u + f[1] * d]),
      [(t[0] * n[0] + f[0] * n[2]) / l, n[1] / l, (t[1] * n[0] + f[1] * n[2]) / l],
      color,
    );
  }

  /** A box, without the faces nobody can see. */
  box(b: QuadBatch, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, color: number, skip: readonly Face[] = ['back']): void {
    const face = (name: Face, n: Corner, c: readonly [Corner, Corner, Corner, Corner]) => {
      if (!skip.includes(name)) this.quad(b, c, n, color);
    };
    face('out', [0, 0, 1], [[u0, y0, d1], [u1, y0, d1], [u1, y1, d1], [u0, y1, d1]]);
    face('back', [0, 0, -1], [[u0, y0, d0], [u1, y0, d0], [u1, y1, d0], [u0, y1, d0]]);
    face('up', [0, 1, 0], [[u0, y1, d0], [u1, y1, d0], [u1, y1, d1], [u0, y1, d1]]);
    face('down', [0, -1, 0], [[u0, y0, d0], [u1, y0, d0], [u1, y0, d1], [u0, y0, d1]]);
    face('left', [-1, 0, 0], [[u0, y0, d0], [u0, y0, d1], [u0, y1, d1], [u0, y1, d0]]);
    face('right', [1, 0, 0], [[u1, y0, d0], [u1, y0, d1], [u1, y1, d1], [u1, y1, d0]]);
  }

  /** The wall's face at `d`, round its holes. */
  sheet(b: QuadBatch, u0: number, u1: number, y0: number, y1: number, d: number, holes: readonly Hole[], color: number): void {
    const cuts = (lo: number, hi: number, at: readonly number[]) => [...new Set([lo, ...at.filter((v) => v > lo + 1e-4 && v < hi - 1e-4), hi])].sort((p, q) => p - q);
    const us = cuts(u0, u1, holes.flatMap((h) => [h.u0, h.u1]));
    const ys = cuts(y0, y1, holes.flatMap((h) => [h.y0, h.y1]));
    for (let i = 0; i < us.length - 1; i++) {
      const u = (us[i] + us[i + 1]) / 2;
      // One tall piece between holes rather than a tile for every height any hole starts at.
      let from = -1;
      for (let j = 0; j < ys.length; j++) {
        const y = j < ys.length - 1 ? (ys[j] + ys[j + 1]) / 2 : NaN;
        const solid = j < ys.length - 1 && !holes.some((h) => u > h.u0 && u < h.u1 && y > h.y0 && y < h.y1);
        if (solid && from < 0) from = ys[j];
        if (!solid && from >= 0) {
          this.quad(b, [[us[i], from, d], [us[i + 1], from, d], [us[i + 1], ys[j], d], [us[i], ys[j], d]], [0, 0, 1], color);
          from = -1;
        }
      }
    }
  }

  /** The thickness of the wall, seen round a hole: its two sides, its head and (unless it is a doorway) its sill. */
  reveal(b: QuadBatch, h: Hole, back: number, face: number, color: number, sill = true): void {
    const { u0, u1, y0, y1 } = h;
    this.quad(b, [[u0, y0, back], [u0, y0, face], [u0, y1, face], [u0, y1, back]], [1, 0, 0], color);
    this.quad(b, [[u1, y0, back], [u1, y0, face], [u1, y1, face], [u1, y1, back]], [-1, 0, 0], color);
    this.quad(b, [[u0, y1, back], [u1, y1, back], [u1, y1, face], [u0, y1, face]], [0, -1, 0], color);
    if (sill) this.quad(b, [[u0, y0, back], [u1, y0, back], [u1, y0, face], [u0, y0, face]], [0, 1, 0], color);
  }
}

/** The kinds of window people in Ho fit, by age of the house (openings.ts windowFor). */
export type BuiltWindow = 'louvre' | 'sliding' | 'shutter';

/** Paint on metal and timber: what wallKit.ts leaves alone (no rain, no dust, no dado). */
const metal = (seed: number): WallLook => ({ kind: 'paint', base: -20, top: 60, seed });
const BRONZE = 0x6a553d;
const ALUMINIUM = 0xc3c8cb;
const BEHIND = 0x2a2e31;
/** What people paint their burglar bars. */
export const BARS = { dark: 0x34373a, white: 0xe6e3da, green: 0x3d5a48 } as const;
const GLASS = { sliding: 0x8f877a, louvre: 0x8e9593 } as const;
/** What people paint their timber shutters. */
export const TIMBER = { green: 0x4f8a63, brown: 0x8a5a38 } as const;

/** A colour made lighter or darker: 1 leaves it. */
export function shade(color: number, by: number): number {
  const c = [16, 8, 0].map((k) => Math.min(255, Math.round(((color >> k) & 255) * by)));
  return (c[0] << 16) | (c[1] << 8) | c[2];
}

/**
 * A window in the hole `h`, whose wall is as thick as from `back` to `face`. About 150 triangles: `solid` takes the
 * frame and the bars (wallKit.ts's material), `glass` the panes (glazingMaterial). `paint` is for what is painted: the
 * bars, or the shutters.
 */
export function buildWindow(w: WallFrame, solid: QuadBatch, glass: QuadBatch, h: Hole, back: number, face: number, kind: BuiltWindow, seed: number, paint: number = kind === 'shutter' ? TIMBER.green : BARS.dark): void {
  solid.wear(metal(seed));
  const { u0, u1, y0, y1 } = h;
  const mid = (u0 + u1) / 2;
  const s = 0.045;
  if (kind === 'shutter') {
    for (const [a, b] of [[u0 + 0.012, mid - 0.004], [mid + 0.004, u1 - 0.012]]) leaf(w, solid, { u0: a, u1: b, y0: y0 + 0.012, y1: y1 - 0.012 }, back, paint);
    return;
  }
  const frame = kind === 'sliding' ? BRONZE : ALUMINIUM;
  w.box(solid, u0, u0 + s, y0, y1, back, back + 0.06, frame, ['back', 'left', 'up', 'down']);
  w.box(solid, u1 - s, u1, y0, y1, back, back + 0.06, frame, ['back', 'right', 'up', 'down']);
  w.box(solid, u0 + s, u1 - s, y0, y0 + s, back, back + 0.06, frame, ['back', 'left', 'right', 'down']);
  w.box(solid, u0 + s, u1 - s, y1 - s, y1, back, back + 0.06, frame, ['back', 'left', 'right', 'up']);
  if (kind === 'sliding') {
    // Two sashes on their tracks, one in front of the other.
    const sash = 0.04;
    const pane = (a: number, b: number, d: number) => {
      w.quad(glass, [[a, y0 + s, d], [b, y0 + s, d], [b, y1 - s, d], [a, y1 - s, d]], [0, 0, 1], GLASS.sliding);
    };
    pane(u0 + s, mid, back + 0.014);
    pane(mid, u1 - s, back + 0.034);
    w.box(solid, mid - sash, mid + sash / 2, y0 + s, y1 - s, back + 0.014, back + 0.05, frame, ['back', 'up', 'down']);
    w.box(solid, mid + sash * 1.4, mid + sash * 1.4 + 0.012, (y0 + y1) / 2 - 0.06, (y0 + y1) / 2 + 0.06, back + 0.034, back + 0.052, BARS.dark); // its catch
  } else {
    w.box(solid, mid - s / 2, mid + s / 2, y0 + s, y1 - s, back, back + 0.06, frame, ['back', 'up', 'down']);
    w.quad(solid, [[u0 + s, y0 + s, back + 0.004], [u1 - s, y0 + s, back + 0.004], [u1 - s, y1 - s, back + 0.004], [u0 + s, y1 - s, back + 0.004]], [0, 0, 1], BEHIND);
    const n = Math.max(4, Math.round((y1 - y0 - 2 * s) / 0.13));
    const pitch = (y1 - y0 - 2 * s) / n;
    for (const [a, b] of [[u0 + s + 0.006, mid - s / 2 - 0.006], [mid + s / 2 + 0.006, u1 - s - 0.006]]) {
      for (let k = 0; k < n; k++) {
        // A blade leans: its foot out over the head of the one below, as they hang when nearly shut.
        const [q0, q1] = [y0 + s + k * pitch, y0 + s + (k + 1) * pitch + 0.01];
        const [out, inn] = [back + 0.056, back + 0.016];
        // No two blades catch the light alike, and the low ones have the yard on them rather than the sky.
        const light = 0.66 + 0.36 * ((k + 0.5) / n) + 0.18 * (((seed * 7 + k * 0.618 + (a < mid ? 0 : 0.37)) % 1) - 0.5);
        w.quad(glass, [[a, q0, out], [b, q0, out], [b, q1, inn], [a, q1, inn]], [0, out - inn, q1 - q0], shade(GLASS.louvre, light));
        w.quad(solid, [[a, q0 - 0.007, out], [b, q0 - 0.007, out], [b, q0, out], [a, q0, out]], [0, 0, 1], 0x86a59c); // its ground edge
      }
    }
  }
  burglarBars(w, solid, h, face - 0.035, paint);
}

/**
 * The same louvre window from inside the room, its foot's middle at u = 0, y = 0 on the wall's inner face: the plaster
 * round it, the blades with daylight on them, the bars showing dark through them, and a curtain rail over it.
 */
export function buildInsideWindow(w: WallFrame, solid: QuadBatch, glass: QuadBatch, wide: number, high: number): void {
  const [u0, u1, s] = [-wide / 2, wide / 2, 0.045];
  w.box(solid, u0 - 0.06, u0, -0.06, high + 0.06, 0, 0.07, 0xe9e4da, ['back']);
  w.box(solid, u1, u1 + 0.06, -0.06, high + 0.06, 0, 0.07, 0xe9e4da, ['back']);
  w.box(solid, u0, u1, high, high + 0.06, 0, 0.07, 0xe9e4da, ['back', 'left', 'right']);
  w.box(solid, u0 - 0.1, u1 + 0.1, -0.1, -0.06, 0, 0.12, 0xe9e4da, ['back']);
  w.box(solid, u0, u1, -0.06, 0, 0, 0.07, 0xe9e4da, ['back', 'left', 'right']);
  for (const [a, b] of [[u0, u0 + s], [-s / 2, s / 2], [u1 - s, u1]]) w.box(solid, a, b, 0, high, 0.03, 0.065, ALUMINIUM, ['back', 'up', 'down']);
  const n = Math.round(high / 0.13);
  for (const [a, b] of [[u0 + s, -s / 2], [s / 2, u1 - s]]) {
    for (let k = 0; k < n; k++) {
      const [q0, q1] = [(k * high) / n + 0.006, ((k + 1) * high) / n];
      // Turned a little up, so the sky is on it whatever the hour: daylight by day, dark after dusk.
      w.quad(glass, [[a, q0, 0.055], [b, q0, 0.055], [b, q1, 0.05], [a, q1, 0.05]], [0, 0.3, 1], shade(0xeaf2f4, 0.86 + 0.14 * ((k * 0.618) % 1)));
    }
    const bars = Math.round((b - a) / 0.125);
    for (let k = 1; k < bars; k++) {
      const u = a + ((b - a) * k) / bars;
      w.quad(solid, [[u - 0.008, 0, 0.0565], [u + 0.008, 0, 0.0565], [u + 0.008, high, 0.0565], [u - 0.008, high, 0.0565]], [0, 0, 1], 0x6e767a);
    }
  }
  w.box(solid, u0 - 0.28, u1 + 0.28, high + 0.15, high + 0.175, 0.145, 0.17, 0x8d8478, ['back']);
}

/** A pair of curtains drawn back to the sides of such a window, hanging in folds from its rail. Pale: each takes its colour. */
export function buildCurtains(w: WallFrame, solid: QuadBatch, wide: number, high: number): void {
  const [y0, y1] = [-0.22, high + 0.17];
  for (const side of [-1, 1]) {
    const [from, to, folds] = [wide / 2 + 0.24, wide / 2 - 0.16, 8];
    for (let k = 0; k < folds; k++) {
      const [a, b] = [from + ((to - from) * k) / folds, from + ((to - from) * (k + 1)) / folds];
      const [da, db] = k % 2 === 0 ? [0.128, 0.188] : [0.188, 0.128];
      const n: Corner = [(side * (da - db)) / (b - a), 0, 1];
      w.quad(solid, [[side * a, y0, da], [side * b, y0, db], [side * b, y1, db], [side * a, y1, da]], n, shade(0xffffff, k % 2 === 0 ? 1 : 0.8));
    }
  }
}

/** Steel bars welded across an opening: uprights about a hand apart, flats across them. */
export function burglarBars(w: WallFrame, solid: QuadBatch, { u0, u1, y0, y1 }: Hole, d: number, color: number): void {
  const n = Math.max(3, Math.round((u1 - u0) / 0.125));
  for (let k = 1; k < n; k++) {
    const u = u0 + ((u1 - u0) * k) / n;
    w.box(solid, u - 0.007, u + 0.007, y0, y1, d, d + 0.014, color, ['back', 'up', 'down']);
  }
  for (const t of [0.14, 0.5, 0.86]) {
    const y = y0 + (y1 - y0) * t;
    w.box(solid, u0, u1, y - 0.011, y + 0.011, d + 0.014, d + 0.02, color, ['back', 'left', 'right']);
  }
}

/** One leaf of a pair of timber shutters: a frame, a middle rail and slats between. */
function leaf(w: WallFrame, b: QuadBatch, { u0, u1, y0, y1 }: Hole, back: number, color: number): void {
  const s = 0.055;
  const [d0, d1] = [back + 0.01, back + 0.055];
  w.box(b, u0, u0 + s, y0, y1, d0, d1, color, ['back']);
  w.box(b, u1 - s, u1, y0, y1, d0, d1, color, ['back']);
  const mid = (y0 + y1) / 2;
  for (const y of [y0, mid - s / 2, y1 - s]) w.box(b, u0 + s, u1 - s, y, y + s, d0, d1, color, ['back', 'left', 'right']);
  for (const [a, c] of [[y0 + s, mid - s / 2], [mid + s / 2, y1 - s]]) {
    const n = Math.max(3, Math.round((c - a) / 0.055));
    const pitch = (c - a) / n;
    for (let k = 0; k < n; k++) {
      const q = a + k * pitch;
      w.quad(b, [[u0 + s, q, d1 - 0.006], [u1 - s, q, d1 - 0.006], [u1 - s, q + pitch * 1.15, d0], [u0 + s, q + pitch * 1.15, d0]], [0, d1 - 0.006 - d0, pitch * 1.15], color);
    }
  }
}

/**
 * A painted steel security door: pressed panels standing out of the leaf, a barred grille at eye level, hinges, a pull.
 * A timber one has a third pair of panels where the grille is.
 */
export function buildDoor(w: WallFrame, solid: QuadBatch, h: Hole, back: number, color: number, seed: number, timber = false): void {
  solid.wear(metal(seed));
  const { u0, u1, y0, y1 } = h;
  const s = 0.05;
  const [d, out] = [back + 0.035, back + 0.052];
  // The frame it hangs in, then the leaf.
  w.box(solid, u0, u0 + s, y0, y1, back, back + 0.075, color, ['back', 'left', 'up', 'down']);
  w.box(solid, u1 - s, u1, y0, y1, back, back + 0.075, color, ['back', 'right', 'up', 'down']);
  w.box(solid, u0 + s, u1 - s, y1 - s, y1, back, back + 0.075, color, ['back', 'left', 'right', 'up']);
  const [a, b, foot, head] = [u0 + s, u1 - s, y0 + 0.01, y1 - s];
  const grille: Hole = { u0: a + 0.14, u1: b - 0.14, y0: head - 0.62, y1: head - 0.16 };
  w.sheet(solid, a, b, foot, head, d, timber ? [] : [grille], color);
  if (!timber) {
    w.quad(solid, [[grille.u0, grille.y0, back + 0.004], [grille.u1, grille.y0, back + 0.004], [grille.u1, grille.y1, back + 0.004], [grille.u0, grille.y1, back + 0.004]], [0, 0, 1], BEHIND);
    w.reveal(solid, grille, back + 0.004, d, color);
    burglarBars(w, solid, grille, d - 0.012, color);
  }
  const mid = (a + b) / 2;
  const top = grille.y0 - 0.1;
  const rows = [[foot + 0.1, foot + (top - foot) * 0.47], [foot + (top - foot) * 0.53, top]];
  if (timber) rows.push([top + 0.1, head - 0.1]);
  for (const [p0, p1] of rows) {
    for (const [q0, q1] of [[a + 0.07, mid - 0.035], [mid + 0.035, b - 0.07]]) w.box(solid, q0, q1, p0, p1, d, out, color);
  }
  w.box(solid, b - 0.055, b - 0.03, y0 + 0.92, y0 + 1.16, d, d + 0.05, 0xb9a15a); // the pull
  for (const y of [y0 + 0.25, y1 - 0.4]) w.box(solid, a - 0.012, a + 0.012, y, y + 0.12, back + 0.075, back + 0.09, 0x5a5d60); // hinges
}

/**
 * Window glass, coloured by vertex: a dark room behind it and a little of the sky on it. More of a mirror than this and
 * a shaded front looks as if you see the sky through the shop.
 */
export function glazingMaterial(): THREE.MeshStandardMaterial {
  return registerStage1Material(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 0.42, envMapIntensity: 1 }));
}
