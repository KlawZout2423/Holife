// The land round Ho beyond the walkable world, as it really is: the Ho hills, Mount Adaklu to the south, the low
// plains towards the Volta, out to 24 km. In place of the old ring of green cones.
// [srtm] heights, [sentinel-2] colour: tools/terrain_extract.py resamples both onto the scene's axes
// (terrainData.ts, public/terrain/). The Earth's curve is in it (45 m down at 24 km).
// The walkable world is flat (y = 0 is the ground under the gate, 145.9 m above the sea), so the real land only
// rises out of it from 1.3 km off, reaching its true height by 2.6 km; nearer, it lies just under the ground plane.
//
// Haze: land fades into the sky's horizon colour with distance (late-November haze, about 14 km to hide 63%), and land
// lying low (within ~60 m of the town's level) sits in the haze that fills the valley, so the flat country runs
// into the world's fog without a line and only the hills stand out of it, as from a street in Ho.
import * as THREE from 'three';
import { TERRAIN } from './terrainData.ts';

export const LAND = {
  /** Inside this radius (from the middle of the walkable world) the land lies flat, under the ground plane. */
  flatTo: 1300,
  /** From this radius the real heights are used in full. */
  fullFrom: 2600,
  /** The farthest ring, short of the data's edge. */
  outer: 24000,
  /** Rings outward and segments round: about 28k triangles, one draw call. */
  rings: 72,
  segments: 192,
  /** Haze: distance at which 63% of the land's colour is lost. [guess] late November, before the harmattan thickens */
  hazeDistance: 14000,
  /** Height above the flat world (m) over which land climbs out of the low haze. [guess] */
  lowHaze: [0, 60] as const,
  /** The real Earth's radius, for the curve. */
  earthRadius: 6371000,
};

/** Smoothstep, as in GLSL. */
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Height (m above the flat world) of the real land at scene (x, z), bilinear between the samples. */
export function landHeight(heights: Uint16Array, x: number, z: number): number {
  const n = TERRAIN.size;
  const cell = TERRAIN.extent / (n - 1);
  const gx = Math.min(n - 1.001, Math.max(0, (x - (TERRAIN.centerX - TERRAIN.extent / 2)) / cell));
  const gz = Math.min(n - 1.001, Math.max(0, (z - (TERRAIN.centerZ - TERRAIN.extent / 2)) / cell));
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  const fx = gx - i;
  const fz = gz - j;
  const h = (a: number, b: number) => heights[b * n + a] / 10;
  const top = h(i, j) * (1 - fx) + h(i + 1, j) * fx;
  const bot = h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx;
  return top * (1 - fz) + bot * fz - TERRAIN.base;
}

/** The radii of the rings: a few across the flat middle, then spaced wider and wider out to LAND.outer. */
export function ringRadii(): number[] {
  const r = [0, 450, 900, LAND.flatTo];
  const k = LAND.rings - r.length;
  for (let i = 1; i <= k; i++) r.push(LAND.flatTo * Math.pow(LAND.outer / LAND.flatTo, i / k));
  return r;
}

/**
 * The land as one mesh: a disc of rings round the middle of the walkable world. Each vertex carries `land`, its
 * height above the flat world before the Earth's curve is taken off (for the low haze). A skirt hangs from the
 * edge so the sky never shows under the horizon.
 */
export function landGeometry(heights: Uint16Array): THREE.BufferGeometry {
  const radii = ringRadii();
  const seg = LAND.segments;
  const pos: number[] = [];
  const land: number[] = [];
  const cx = TERRAIN.centerX;
  const cz = TERRAIN.centerZ;
  const ring = (r: number, at: (x: number, z: number, r: number) => number, lift: (h: number) => number) => {
    for (let a = 0; a < seg; a++) {
      const t = (a / seg) * Math.PI * 2;
      const x = cx + r * Math.cos(t);
      const z = cz + r * Math.sin(t);
      const h = at(x, z, r);
      pos.push(x, lift(h) - (r * r) / (2 * LAND.earthRadius), z);
      land.push(h);
    }
  };
  for (const r of radii) {
    ring(
      r,
      (x, z, rr) => landHeight(heights, x, z) * smooth(LAND.flatTo, LAND.fullFrom, rr),
      // Under the ground plane until the land starts to rise.
      (h) => (r <= LAND.flatTo ? -0.4 : h),
    );
  }
  ring(LAND.outer * 1.25, () => -60, (h) => h - 400); // the skirt
  const index: number[] = [];
  const rings = radii.length + 1;
  for (let k = 0; k < rings - 1; k++) {
    for (let a = 0; a < seg; a++) {
      const b = (a + 1) % seg;
      const p = k * seg + a;
      const q = k * seg + b;
      const s = (k + 1) * seg + a;
      const t = (k + 1) * seg + b;
      // Faces up: (q - p) runs round the ring and (s - p) outward, and round × outward points up here.
      index.push(p, q, s, q, t, s);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('land', new THREE.Float32BufferAttribute(land, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const VERTEX = /* glsl */ `
  attribute float land;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vLand;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vLand = land;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D satellite;
  uniform float hasSatellite;
  uniform vec2 origin;
  uniform float extent;
  uniform vec3 sunDir;
  uniform vec3 sunLight;
  uniform vec3 skyLight;
  uniform vec3 haze;
  uniform float hazeDistance;
  uniform vec2 lowHaze;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying float vLand;
  void main() {
    // Savanna green until the picture arrives.
    vec3 albedo = mix(vec3(0.05, 0.08, 0.035), texture2D(satellite, (vWorld.xz - origin) / extent).rgb, hasSatellite);
    float ndl = max(dot(normalize(vNormal), sunDir), 0.0);
    vec3 lit = albedo * (sunLight * ndl + skyLight) * 0.31831; // Lambert: albedo / pi
    float d = distance(vWorld.xz, cameraPosition.xz);
    float aerial = 1.0 - exp(-d / hazeDistance);
    float low = 1.0 - smoothstep(lowHaze.x, lowHaze.y, vLand);
    gl_FragColor = vec4(mix(lit, haze, max(aerial, low)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface LandLight {
  sunDirection: THREE.Vector3;
  sunLight: THREE.Color;
  skyLight: THREE.Color;
  haze: THREE.Color;
}

/** Adds the land to the scene once its heights have arrived; the satellite picture follows when it loads. */
export function buildLand(scene: THREE.Scene, light: LandLight): void {
  if (typeof window === 'undefined') return; // the Node tests have no fetch of public/ files
  const uniforms = {
    satellite: { value: null as THREE.Texture | null },
    hasSatellite: { value: 0 },
    origin: { value: new THREE.Vector2(TERRAIN.centerX - TERRAIN.extent / 2, TERRAIN.centerZ - TERRAIN.extent / 2) },
    extent: { value: TERRAIN.extent },
    sunDir: { value: light.sunDirection.clone().normalize() },
    sunLight: { value: light.sunLight },
    skyLight: { value: light.skyLight },
    haze: { value: light.haze },
    hazeDistance: { value: LAND.hazeDistance },
    lowHaze: { value: new THREE.Vector2(...LAND.lowHaze) },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: false });
  fetch(TERRAIN.heights)
    .then((r) => {
      if (!r.ok) throw new Error(`${r.status}`);
      return r.arrayBuffer();
    })
    .then((buf) => {
      const mesh = new THREE.Mesh(landGeometry(new Uint16Array(buf)), material);
      mesh.name = 'land round Ho';
      mesh.frustumCulled = false; // it surrounds the camera
      mesh.renderOrder = -1; // drawn first, behind everything
      scene.add(mesh);
    })
    .catch((e) => console.warn(`[terrain] ${TERRAIN.heights} did not load (${e}); no hills on the horizon`));
  new THREE.TextureLoader().load(
    TERRAIN.satellite,
    (tex) => {
      tex.flipY = false; // row 0 is the smallest z
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      uniforms.satellite.value = tex;
      uniforms.hasSatellite.value = 1;
    },
    undefined,
    () => console.warn(`[terrain] ${TERRAIN.satellite} did not load; plain green land`),
  );
}
