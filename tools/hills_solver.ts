// The earthworks: given the bare ground, finds the smoothest ground close to it on which roads are level from side to
// side and climb evenly, and every building stands on a level plot (hills_bake.ts says where those are).
//
// It is one least-squares problem over the heights h of a square grid, added up from:
//   keep     how much a point wants to stay at the bare ground's height
//   bend     how much the ground resists bending anywhere: this is what turns a step into a bank
//   tilt     how much a square resists sloping, in one direction (across a road) or all round (a paved yard)
//   run      how much a road resists bending along its length
// Each plot is a single unknown (its height), or three (a pitch: its height and two slopes), so it comes out exactly flat.
// Solved by conjugate gradients.

/** A plot: grid points that stay one flat surface; level, or free to lean as a whole (`leans`). */
export interface Plot {
  points: Int32Array;
  leans?: boolean;
}

export interface Earthworks {
  cols: number;
  rows: number;
  /** The bare ground (m), and how much each point keeps to it. */
  base: Float64Array;
  keep: Float32Array;
  bend: number;
  /** For each square (its smallest corner's index): a·gx² + 2b·gx·gz + c·gz², gx and gz the rise across it in x and z. */
  tilt: { a: Float32Array; b: Float32Array; c: Float32Array };
  /** For road points: how much they resist bending along the road, and its direction. */
  run: { points: Int32Array; weight: Float32Array; tx: Float32Array; tz: Float32Array };
  plots: readonly Plot[];
}

export interface Solved {
  h: Float64Array;
  steps: number;
  /** The largest change in height still being made when it stopped (m). */
  settling: number;
}

export function solveEarthworks(e: Earthworks, options: { maxSteps?: number; settle?: number; start?: Float64Array; log?: (s: string) => void } = {}): Solved {
  const { cols, rows, base, keep, bend, tilt, run, plots } = e;
  const n = cols * rows;
  const { maxSteps = 1500, settle = 2e-4 } = options;

  // Which plot each point is on, and where it lies on it (for those that lean).
  const plotOf = new Int32Array(n).fill(-1);
  const u = new Float32Array(n);
  const w = new Float32Array(n);
  plots.forEach((p, k) => {
    let [x, z] = [0, 0];
    for (const i of p.points) {
      plotOf[i] = k;
      x += i % cols;
      z += Math.floor(i / cols);
    }
    if (!p.leans) return;
    [x, z] = [x / p.points.length, z / p.points.length];
    const half = Math.sqrt(p.points.length) / 2; // so that all three unknowns count about the same
    for (const i of p.points) {
      u[i] = ((i % cols) - x) / half;
      w[i] = (Math.floor(i / cols) - z) / half;
    }
  });

  /** out = A·h, A the matrix of the sum above. */
  const apply = (h: Float64Array, out: Float64Array): void => {
    for (let i = 0; i < n; i++) out[i] = keep[i] * h[i];
    for (let j = 0; j < rows; j++) {
      const o = j * cols;
      for (let i = 1; i < cols - 1; i++) {
        const v = o + i;
        const d = bend * (h[v - 1] - 2 * h[v] + h[v + 1]);
        out[v - 1] += d;
        out[v] -= 2 * d;
        out[v + 1] += d;
      }
    }
    for (let v = cols; v < n - cols; v++) {
      const d = bend * (h[v - cols] - 2 * h[v] + h[v + cols]);
      out[v - cols] += d;
      out[v] -= 2 * d;
      out[v + cols] += d;
    }
    const { a, b, c } = tilt;
    for (let j = 0; j < rows - 1; j++) {
      const o = j * cols;
      for (let i = 0; i < cols - 1; i++) {
        const v = o + i;
        const h00 = h[v];
        const h10 = h[v + 1];
        const h01 = h[v + cols];
        const h11 = h[v + cols + 1];
        const t = 2 * bend * (h00 - h10 - h01 + h11);
        let p = 0;
        let q = 0;
        if (a[v] !== 0 || c[v] !== 0) {
          const gx = (h10 + h11 - h00 - h01) / 2;
          const gz = (h01 + h11 - h00 - h10) / 2;
          p = (a[v] * gx + b[v] * gz) / 2;
          q = (b[v] * gx + c[v] * gz) / 2;
        }
        out[v] += t - p - q;
        out[v + 1] += p - q - t;
        out[v + cols] += q - p - t;
        out[v + cols + 1] += t + p + q;
      }
    }
    const { points, weight, tx, tz } = run;
    for (let k = 0; k < points.length; k++) {
      const v = points[k];
      const xx = tx[k] * tx[k];
      const zz = tz[k] * tz[k];
      const xz = (tx[k] * tz[k]) / 2;
      const d = weight[k] * (xx * (h[v - 1] + h[v + 1]) + zz * (h[v - cols] + h[v + cols]) - 2 * h[v] + xz * (h[v + cols + 1] + h[v - cols - 1] - h[v + cols - 1] - h[v - cols + 1]));
      out[v] -= 2 * d;
      out[v - 1] += xx * d;
      out[v + 1] += xx * d;
      out[v - cols] += zz * d;
      out[v + cols] += zz * d;
      out[v + cols + 1] += xz * d;
      out[v - cols - 1] += xz * d;
      out[v + cols - 1] -= xz * d;
      out[v - cols + 1] -= xz * d;
    }
  };

  // The unknowns: every point off the plots by itself, then three numbers a plot (the last two stay 0 on level ones).
  const m = n + 3 * plots.length;
  const spread = (y: Float64Array, h: Float64Array): void => {
    for (let i = 0; i < n; i++) {
      const k = plotOf[i];
      h[i] = k < 0 ? y[i] : y[n + 3 * k] + (plots[k].leans ? u[i] * y[n + 3 * k + 1] + w[i] * y[n + 3 * k + 2] : 0);
    }
  };
  const gather = (g: Float64Array, y: Float64Array): void => {
    y.fill(0, n);
    for (let i = 0; i < n; i++) {
      const k = plotOf[i];
      if (k < 0) {
        y[i] = g[i];
        continue;
      }
      y[i] = 0;
      y[n + 3 * k] += g[i];
      if (plots[k].leans) {
        y[n + 3 * k + 1] += u[i] * g[i];
        y[n + 3 * k + 2] += w[i] * g[i];
      }
    }
  };

  // The size of each unknown's own term, to scale the steps by.
  const own = new Float64Array(n);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const v = j * cols + i;
      let d = keep[v] + 20 * bend;
      const cell = (c: number, sign: number) => {
        d += (tilt.a[c] + 2 * sign * tilt.b[c] + tilt.c[c]) / 4;
      };
      if (i < cols - 1 && j < rows - 1) cell(v, 1);
      if (i > 0 && j < rows - 1) cell(v - 1, -1);
      if (i < cols - 1 && j > 0) cell(v - cols, -1);
      if (i > 0 && j > 0) cell(v - cols - 1, 1);
      own[v] = d;
    }
  }
  for (let k = 0; k < run.points.length; k++) {
    const v = run.points[k];
    own[v] += 4 * run.weight[k];
    own[v - 1] += run.weight[k] * run.tx[k] ** 4;
    own[v + 1] += run.weight[k] * run.tx[k] ** 4;
    own[v - cols] += run.weight[k] * run.tz[k] ** 4;
    own[v + cols] += run.weight[k] * run.tz[k] ** 4;
  }
  const scale = new Float64Array(m).fill(1);
  for (let i = 0; i < n; i++) if (plotOf[i] < 0) scale[i] = 1 / own[i];
  // A plot moves as one, so only what ties its edge to the ground outside resists it, not what holds it together.
  plots.forEach((p, k) => {
    let [s, su, sw] = [0, 0, 0];
    for (const i of p.points) {
      const edge = [i - 1, i + 1, i - cols, i + cols].filter((q) => plotOf[q] !== k).length;
      const t = keep[i] + (edge ? 6 * bend + (own[i] - keep[i] - 20 * bend) / 4 : 0);
      s += t;
      su += t * u[i] * u[i];
      sw += t * w[i] * w[i];
    }
    scale[n + 3 * k] = 1 / s;
    scale[n + 3 * k + 1] = p.leans ? 1 / su : 0;
    scale[n + 3 * k + 2] = p.leans ? 1 / sw : 0;
  });

  // Conjugate gradients from the bare ground, each plot at its average.
  const y = new Float64Array(m);
  const first = options.start ?? base;
  for (let i = 0; i < n; i++) if (plotOf[i] < 0) y[i] = first[i];
  plots.forEach((p, k) => {
    let s = 0;
    for (const i of p.points) s += first[i];
    y[n + 3 * k] = s / p.points.length;
  });
  const h = new Float64Array(n);
  const g = new Float64Array(n);
  const r = new Float64Array(m);
  const z = new Float64Array(m);
  const d = new Float64Array(m);
  const q = new Float64Array(m);
  spread(y, h);
  apply(h, g);
  for (let i = 0; i < n; i++) g[i] = keep[i] * base[i] - g[i];
  gather(g, r);
  let rz = 0;
  for (let i = 0; i < m; i++) {
    z[i] = d[i] = scale[i] * r[i];
    rz += r[i] * z[i];
  }
  let [steps, settling, calm] = [0, Infinity, 0];
  while (steps < maxSteps) {
    spread(d, h);
    apply(h, g);
    gather(g, q);
    let dq = 0;
    for (let i = 0; i < m; i++) dq += d[i] * q[i];
    if (!(dq > 0)) break;
    const alpha = rz / dq;
    settling = 0;
    let next = 0;
    for (let i = 0; i < m; i++) {
      const s = alpha * d[i];
      y[i] += s;
      if (s > settling) settling = s;
      else if (-s > settling) settling = -s;
      r[i] -= alpha * q[i];
      z[i] = scale[i] * r[i];
      next += r[i] * z[i];
    }
    steps++;
    const beta = next / rz;
    rz = next;
    for (let i = 0; i < m; i++) d[i] = z[i] + beta * d[i];
    if (steps % 100 === 0) options.log?.(`  step ${steps}: still moving ${(settling * 1000).toFixed(2)} mm`);
    // the steps shrink unevenly: stop once twenty in a row were small
    calm = settling < settle ? calm + 1 : 0;
    if (calm >= 20) break;
  }
  spread(y, h);
  return { h, steps, settling };
}
