// Small things that make the street look lived in, shared by market.ts, compounds.ts and street.ts: market
// umbrellas, simple plastic chairs (indoors where the real model can't go), cooking smoke, washing on the line, and
// painted signboards. The real props (Poly Haven and Blender-made) are realProps.ts.
// [guess] every size and colour, from how these things usually look in Ghana. Generic names only; no real brands.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { atlasPlane, canvasTexture, fitText, lambert, single } from './kit.ts';
import { windTime } from './nature.ts';
import { hillUniforms } from './hillShader.ts';

/** A 1 m box with its pivot at the middle of its base, for walls and parts placed at an angle. */
export const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);

/** Turn about y that lines a placed box's local x axis up with the direction (dx, dz). */
export const alongYaw = (dx: number, dz: number): number => Math.atan2(-dz, dx);

/** A flat 1 m square lying on the ground, facing up. */
export const UNIT_FLAT = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

export interface StaticBatchOptions {
  /**
   * Keep each part's own shared corners (an index) instead of three corners for every triangle: a model from a file
   * has about 1.1 corners a triangle, so this holds under half as much. Only for batches that are drawn and never
   * read back as loose triangles (realProps.ts); everything else keeps the old shape.
   */
  indexed?: boolean;
}

/**
 * Bakes many static parts, each placed and coloured, into one mesh with vertex colours: one draw call for a
 * whole street of stalls, walls and poles. Nothing in it is solid; collision comes from invisible boxes.
 *
 * The corners go straight into Float32 storage, half the size of plain number arrays (whose doubles were copied to
 * Float32 at the end anyway, so the mesh is the same), grown by half again as it fills or sized up front by expect().
 * The town's furniture once baked 30 million corners through number arrays: some 4 GB before the first frame.
 */
export class StaticBatch {
  private pos = new Float32Array(0);
  private nor = new Float32Array(0);
  private col = new Float32Array(0);
  private uv = new Float32Array(0);
  private idx = new Uint32Array(0);
  /** Corners and indices written so far, and how many are expected in all (expect()). */
  private count = 0;
  private icount = 0;
  private planned = 0;
  private plannedIdx = 0;
  private readonly indexed: boolean;
  private hasUv = false;
  private readonly flat = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  private readonly m = new THREE.Matrix4();
  private readonly nm = new THREE.Matrix3();
  private readonly v = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly white = new THREE.Color(0xffffff);
  private static readonly UP = new THREE.Vector3(0, 1, 0);
  private static readonly X = new THREE.Vector3(1, 0, 0);
  private static readonly tiltQ = new THREE.Quaternion();

  constructor(options: StaticBatchOptions = {}) {
    this.indexed = options.indexed === true;
  }

  /** The geometry this batch copies for `g`: three corners a triangle unless indexed, and always with normals. */
  private source(g: THREE.BufferGeometry): THREE.BufferGeometry {
    const known = this.flat.get(g);
    if (known) return known;
    if (g.index && (!this.indexed || !g.getAttribute('normal'))) {
      // Normals worked out on loose triangles are flat, as they always were here.
      const src = g.toNonIndexed();
      if (!src.getAttribute('normal')) src.computeVertexNormals();
      this.flat.set(g, src);
      return src;
    }
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    return g;
  }

  /** Says that a copy of `g` is coming, so the storage can be made the right size once instead of grown. */
  expect(g: THREE.BufferGeometry): void {
    const src = this.source(g);
    const corners = src.getAttribute('position').count;
    this.planned += corners;
    if (this.indexed) this.plannedIdx += src.index ? src.index.count : corners;
  }

  /** Makes room for `corners` more corners and `indices` more indices. */
  private room(corners: number, indices: number): void {
    const need = this.count + corners;
    const cap = this.pos.length / 3;
    if (need > cap) {
      const size = Math.max(need, this.planned, Math.ceil(cap * 1.5), 64);
      this.pos = grown(this.pos, size * 3);
      this.nor = grown(this.nor, size * 3);
      this.col = grown(this.col, size * 3);
      this.uv = grown(this.uv, size * 2);
    }
    const needIdx = this.icount + indices;
    if (needIdx > this.idx.length) this.idx = grown(this.idx, Math.max(needIdx, this.plannedIdx, Math.ceil(this.idx.length * 1.5), 64));
  }

  /** A copy of `g` moved by `matrix`, in `color`. Vertices marked by an `aWhite` attribute of 1 stay white. */
  add(g: THREE.BufferGeometry, matrix: THREE.Matrix4, color: number): void {
    const src = this.source(g);
    const p = src.getAttribute('position');
    const n = src.getAttribute('normal');
    const w = src.getAttribute('aWhite');
    const uv = src.getAttribute('uv');
    const index = this.indexed ? src.getIndex() : null;
    const corners = p.count;
    const indices = this.indexed ? (index ? index.count : corners) : 0;
    this.room(corners, indices);
    if (uv) this.hasUv = true;
    this.nm.getNormalMatrix(matrix);
    this.c.setHex(color);
    const base = this.count;
    for (let i = 0; i < corners; i++) {
      const o = base + i;
      this.v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      this.pos[o * 3] = this.v.x;
      this.pos[o * 3 + 1] = this.v.y;
      this.pos[o * 3 + 2] = this.v.z;
      this.v.fromBufferAttribute(n, i).applyMatrix3(this.nm).normalize();
      this.nor[o * 3] = this.v.x;
      this.nor[o * 3 + 1] = this.v.y;
      this.nor[o * 3 + 2] = this.v.z;
      const c = w && w.getX(i) > 0.5 ? this.white : this.c;
      this.col[o * 3] = c.r;
      this.col[o * 3 + 1] = c.g;
      this.col[o * 3 + 2] = c.b;
      this.uv[o * 2] = uv ? uv.getX(i) : 0;
      this.uv[o * 2 + 1] = uv ? uv.getY(i) : 0;
    }
    if (this.indexed) {
      for (let k = 0; k < indices; k++) this.idx[this.icount + k] = base + (index ? index.getX(k) : k);
      this.icount += indices;
    }
    this.count += corners;
  }

  /** An axis-aligned box, as BoxSpec describes it (y is the bottom). */
  box(b: { x: number; z: number; w: number; d: number; h: number; y?: number; color?: number }, color = 0xffffff): void {
    this.m.compose(this.v.set(b.x, b.y ?? 0, b.z), this.q.identity(), this.s.set(b.w, b.h, b.d));
    this.add(UNIT_BOX, this.m.clone(), b.color ?? color);
  }

  /**
   * A copy of `g` placed as a Placement says: moved, turned about y, scaled; `tilt` first turns it about x
   * (a tyre laid flat).
   */
  placed(g: THREE.BufferGeometry, p: { x: number; z: number; y?: number; rotY?: number; tilt?: number; scale?: number | [number, number, number]; color?: number }, color = 0xffffff): void {
    const sc = p.scale ?? 1;
    const [sx, sy, sz] = typeof sc === 'number' ? [sc, sc, sc] : sc;
    this.q.setFromAxisAngle(StaticBatch.UP, p.rotY ?? 0);
    if (p.tilt) this.q.multiply(StaticBatch.tiltQ.setFromAxisAngle(StaticBatch.X, p.tilt));
    this.m.compose(this.v.set(p.x, p.y ?? 0, p.z), this.q, this.s.set(sx, sy, sz));
    this.add(g, this.m.clone(), p.color ?? color);
  }

  /**
   * Triangles given straight in world space ([x, y, z] x 3 per triangle), flat-shaded, in one colour. `litAs` lights
   * them as if they faced that way instead (the winding still decides which side shows): a ceiling faces down, but
   * lit facing down it only gets the red-earth bounce of the sky light and turns brown.
   */
  triangles(points: readonly number[], color: number, litAs?: readonly [number, number, number]): void {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    if (litAs) g.setAttribute('normal', new THREE.Float32BufferAttribute(points.map((_, i) => litAs[i % 3]), 3));
    else g.computeVertexNormals();
    this.add(g, new THREE.Matrix4(), color);
  }

  get empty(): boolean {
    return this.count === 0;
  }

  mesh(name: string, material: THREE.Material): THREE.Mesh {
    const n = this.count;
    const g = new THREE.BufferGeometry();
    // The storage itself when it is exactly full (sized by expect()), else a copy of the part in use.
    g.setAttribute('position', new THREE.BufferAttribute(fit(this.pos, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(fit(this.nor, n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(fit(this.col, n * 3), 3));
    if (this.hasUv) g.setAttribute('uv', new THREE.BufferAttribute(fit(this.uv, n * 2), 2)); // textured parts (realProps.ts)
    if (this.indexed) {
      const used = this.idx.subarray(0, this.icount);
      g.setIndex(new THREE.BufferAttribute(n <= 65535 ? Uint16Array.from(used) : fit(this.idx, this.icount), 1));
    }
    g.computeBoundingSphere();
    return single(name, g, material);
  }
}

/** `a` copied into a bigger array of the same kind. */
function grown<T extends Float32Array | Uint32Array>(a: T, size: number): T {
  const b = new (a.constructor as new (n: number) => T)(size);
  b.set(a);
  return b;
}

/** The first `n` of `a`: `a` itself when that is all of it. */
function fit<T extends Float32Array | Uint32Array>(a: T, n: number): T {
  return (a.length === n ? a : a.slice(0, n)) as T;
}

/**
 * StaticBatches by square of the map, each drawn only while the camera is within `hideBeyond` metres of its
 * square's middle (a THREE.LOD, which the renderer switches by itself). For things seen only from close by,
 * like the insides of buildings: no cost from across town.
 */
export class ChunkedBatch {
  private readonly chunks = new Map<string, { batch: StaticBatch; x: number; z: number }>();
  private readonly size: number;
  private readonly options: StaticBatchOptions;

  constructor(size = 48, options: StaticBatchOptions = {}) {
    this.size = size;
    this.options = options;
  }

  at(x: number, z: number): StaticBatch {
    const [ix, iz] = [Math.floor(x / this.size), Math.floor(z / this.size)];
    const key = `${ix},${iz}`;
    let c = this.chunks.get(key);
    if (!c) {
      c = { batch: new StaticBatch(this.options), x: (ix + 0.5) * this.size, z: (iz + 0.5) * this.size };
      this.chunks.set(key, c);
    }
    return c.batch;
  }

  /** Adds one LOD per square to the scene; returns how many. */
  addTo(scene: THREE.Object3D, name: string, material: THREE.Material, hideBeyond: number): number {
    let n = 0;
    for (const { batch, x, z } of this.chunks.values()) {
      if (batch.empty) continue;
      const lod = new THREE.LOD();
      lod.name = name;
      lod.position.set(x, 0, z);
      const mesh = batch.mesh(name, material);
      mesh.position.set(-x, 0, -z); // the batch is in world coordinates; cancel the LOD's own offset
      lod.addLevel(mesh, 0);
      lod.addLevel(new THREE.Object3D(), hideBeyond);
      scene.add(lod);
      n++;
    }
    return n;
  }
}

/**
 * A big market umbrella, 1 m radius (scaled per stall): eight panels, every other one white (aWhite = 1, which
 * StaticBatch keeps white) and the rest in the umbrella's colour. The apex is at y = 0.42, the rim at y = 0.
 */
export function umbrellaGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const white: number[] = [];
  const sides = 8;
  for (let k = 0; k < sides; k++) {
    const a0 = (k / sides) * Math.PI * 2;
    const a1 = ((k + 1) / sides) * Math.PI * 2;
    pos.push(0, 0.42, 0, Math.cos(a1), 0, Math.sin(a1), Math.cos(a0), 0, Math.sin(a0));
    white.push(k % 2, k % 2, k % 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aWhite', new THREE.Float32BufferAttribute(white, 1));
  g.computeVertexNormals();
  return g;
}

/**
 * A white plastic garden chair, the kind at every drinking spot: seat top 0.45 m up, the sitter facing -z
 * (the player's front), so a placement's rotY is the sitter's yaw.
 */
export function plasticChairGeometry(): THREE.BufferGeometry {
  const parts = [
    new THREE.BoxGeometry(0.46, 0.04, 0.44).translate(0, 0.43, 0), // seat
    new THREE.BoxGeometry(0.46, 0.44, 0.04).translate(0, 0.67, 0.21), // back, behind the sitter
    ...[[-0.2, -0.19], [0.2, -0.19], [-0.2, 0.19], [0.2, 0.19]].map(([x, z]) => new THREE.BoxGeometry(0.04, 0.42, 0.04).translate(x, 0.21, z)),
  ];
  return strip(mergeGeometries(parts.map((p) => p.toNonIndexed())));
}

/** A round pot, basin or table top: unit radius and height, base at y = 0 (scaled per use). */
export const DRUM = strip(new THREE.CylinderGeometry(1, 0.9, 1, 12, 1).translate(0, 0.5, 0).toNonIndexed());

/** One fruit or vegetable in a pile on a table (unit radius, scaled per use). */
export const LUMP = strip(new THREE.IcosahedronGeometry(1, 0));

function strip(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  return g;
}

/** Where smoke rises: from a coal pot or a grill. */
export interface SmokeSpot {
  x: number;
  y: number;
  z: number;
}

/**
 * Thin grey smoke rising from every spot and drifting off with the wind: a few soft puffs each, moved entirely
 * on the GPU from windTime, so it costs one draw call and no work per frame.
 */
export function smoke(spots: readonly SmokeSpot[], puffs = 9): THREE.Points {
  const pos: number[] = [];
  const seed: number[] = [];
  spots.forEach((s, i) => {
    for (let k = 0; k < puffs; k++) {
      pos.push(s.x, s.y, s.z);
      seed.push(k / puffs + i * 0.137);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 420 } }]) as Record<string, THREE.IUniform>;
  uniforms.windTime = windTime; // shared, not copied, so main.ts's clock drives it
  Object.assign(uniforms, hillUniforms); // the same: the ground it is raised by
  const material = new THREE.ShaderMaterial({
    uniforms,
    fog: true,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float windTime;
      uniform float uScale;
      attribute float aSeed;
      varying float vAlpha;
      #include <fog_pars_vertex>
      #include <clipping_planes_pars_vertex>
      void main() {
        float t = fract(windTime * 0.22 + aSeed);
        vec3 p = position;
        p.y += t * 3.2;
        p.x += t * t * 1.6 + sin(windTime * 1.3 + aSeed * 40.0) * 0.12 * t;
        p.z += t * t * 0.7 + cos(windTime * 1.1 + aSeed * 23.0) * 0.12 * t;
        vec3 transformed = p;
        #include <project_vertex>
        gl_PointSize = (0.35 + t * 1.5) * uScale / -mvPosition.z;
        vAlpha = 0.55 * (1.0 - t) * smoothstep(0.0, 0.12, t);
        #include <fog_vertex>
      }`,
    fragmentShader: `
      varying float vAlpha;
      #include <fog_pars_fragment>
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        gl_FragColor = vec4(vec3(0.70, 0.69, 0.67), vAlpha * smoothstep(0.5, 0.15, d));
        #include <fog_fragment>
      }`,
  });
  const points = new THREE.Points(g, material);
  points.name = 'smoke';
  points.frustumCulled = false; // the puffs rise and drift beyond the spots' own bounds
  points.renderOrder = 2;
  return points;
}

/** One piece of washing on a line: hung from (x, y, z), `w` wide along the line's direction (dx, dz), `h` deep. */
export interface Washing {
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  w: number;
  h: number;
  print: number;
}

const PRINT_COLOURS = [0xd35400, 0x1f5fa8, 0xe2b007, 0x2e8b57, 0xb03a2e, 0x6c3483, 0xf4f1e8, 0x117a65];

/**
 * All the washing in town as one mesh. Each piece swings from its top edge in the wind (more at the bottom), on
 * its own beat. Wax-print patterns where there is a canvas, plain colours in the Node tests.
 */
export function washingLines(items: readonly Washing[]): THREE.Mesh {
  const atlas = printAtlas();
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const hang: number[] = [];
  const phase: number[] = [];
  const swing: number[] = [];
  const c = new THREE.Color();
  for (const it of items) {
    const [ux, uz] = [it.dx * it.w / 2, it.dz * it.w / 2];
    const [nx, nz] = [-it.dz, it.dx];
    const top = it.y;
    const bot = it.y - it.h;
    const corners = [
      [it.x - ux, top, it.z - uz, 0, 1, 0], [it.x + ux, top, it.z + uz, 1, 1, 0], [it.x + ux, bot, it.z + uz, 1, 0, 1],
      [it.x - ux, bot, it.z - uz, 0, 0, 1],
    ];
    const slot = it.print % 8;
    const [u0, v0] = [(slot % 4) / 4, Math.floor(slot / 4) / 2];
    c.setHex(atlas ? 0xffffff : PRINT_COLOURS[slot]);
    const ph = it.x * 0.61 + it.z * 0.37;
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const [x, y, z, s, t, hg] = corners[k];
      pos.push(x, y, z);
      uv.push(u0 + s * 0.25, v0 + t * 0.5);
      nor.push(nx, 0, nz);
      col.push(c.r, c.g, c.b);
      hang.push(hg);
      phase.push(ph);
      swing.push(nx, nz);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aHang', new THREE.Float32BufferAttribute(hang, 1));
  g.setAttribute('aPhase', new THREE.Float32BufferAttribute(phase, 1));
  g.setAttribute('aSwing', new THREE.Float32BufferAttribute(swing, 2));
  const m = lambert({ map: atlas, vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = windTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float windTime;\nattribute float aHang;\nattribute float aPhase;\nattribute vec2 aSwing;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float gust = sin(windTime * 2.1 + aPhase) + 0.45 * sin(windTime * 5.3 + aPhase * 2.0);
        transformed.xz += aSwing * aHang * 0.13 * gust;
        transformed.y += aHang * 0.03 * abs(gust);`,
      );
  };
  m.customProgramCacheKey = () => 'washing';
  return single('washing', g, m);
}

/** Eight wax-print patterns in a 4 × 2 grid: bold colours, circles, stripes, diamonds and leaves. */
function printAtlas(): THREE.CanvasTexture | null {
  return canvasTexture(512, 256, (ctx) => {
    const palettes = [
      ['#d35400', '#f6d55c', '#1d3557'], ['#1f5fa8', '#f4f1e8', '#e2b007'], ['#2e8b57', '#f6d55c', '#7b241c'],
      ['#b03a2e', '#f4d03f', '#1b2631'], ['#6c3483', '#f5b041', '#f4f1e8'], ['#f4f1e8', '#1f5fa8', '#c0392b'],
      ['#117a65', '#f0b27a', '#1b2631'], ['#e2b007', '#7b241c', '#1f5fa8'],
    ];
    palettes.forEach(([bg, a, b], k) => {
      const [sx, sy] = [(k % 4) * 128, Math.floor(k / 4) * 128];
      ctx.save();
      ctx.beginPath();
      ctx.rect(sx, sy, 128, 128);
      ctx.clip();
      ctx.fillStyle = bg;
      ctx.fillRect(sx, sy, 128, 128);
      const style = k % 4;
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          const [cx, cy] = [sx + 16 + i * 32, sy + 16 + j * 32];
          ctx.fillStyle = (i + j) % 2 ? a : b;
          ctx.beginPath();
          if (style === 0) ctx.arc(cx, cy, 11, 0, Math.PI * 2);
          else if (style === 1) ctx.rect(cx - 16, cy - 4, 32, 8);
          else if (style === 2) {
            ctx.moveTo(cx, cy - 13);
            ctx.lineTo(cx + 13, cy);
            ctx.lineTo(cx, cy + 13);
            ctx.lineTo(cx - 13, cy);
          } else ctx.ellipse(cx, cy, 13, 6, Math.PI / 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    });
  });
}

/** A painted signboard: centre (x, y, z), w × h, facing the direction (fx, fz), showing `text` from the atlas. */
export interface Signboard {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  fx: number;
  fz: number;
  text: string;
}

const SIGN_COLOURS: [string, string][] = [
  ['#f2c94c', '#1d1d1d'], ['#1f5fa8', '#ffffff'], ['#c0392b', '#ffffff'], ['#f4f1e8', '#c0392b'],
  ['#2e7d32', '#ffffff'], ['#ffffff', '#1f5fa8'], ['#1d1d1d', '#f2c94c'], ['#e67e22', '#ffffff'],
];

/** Every signboard in one draw call: the distinct texts go into one atlas (up to 32 of them). */
export function signboards(name: string, signs: readonly Signboard[]): THREE.Mesh | null {
  const texts = [...new Set(signs.map((s) => s.text))].slice(0, 32);
  const [cols, rows] = [2, 16];
  const atlas = canvasTexture(1024, 1024, (ctx) => {
    texts.forEach((text, k) => {
      const [bg, fg] = SIGN_COLOURS[k % SIGN_COLOURS.length];
      const [sx, sy] = [(k % cols) * 512, Math.floor(k / cols) * 64];
      ctx.fillStyle = bg;
      ctx.fillRect(sx, sy, 512, 64);
      fitText(ctx, text, sx + 256, sy + 34, 470, 42, fg, 1);
    });
  });
  if (!atlas || signs.length === 0) return null; // no canvas in the Node tests; signs are decoration only
  const planes = signs.map((s) => {
    const k = Math.max(0, texts.indexOf(s.text));
    const [col, row] = [k % cols, Math.floor(k / cols)];
    return atlasPlane(s.w, s.h, col / cols, 1 - (row + 1) / rows, (col + 1) / cols, 1 - row / rows)
      .rotateY(Math.atan2(s.fx, s.fz))
      .translate(s.x, s.y, s.z);
  });
  return single(name, mergeGeometries(planes), new THREE.MeshBasicMaterial({ map: atlas }));
}
