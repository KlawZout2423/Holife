// The sky and the daylight: a real photographed sky, and the sun where the real sun stands over Ho at one moment.
//
// [Poly Haven] "Kloofendal 48d Partly Cloudy (Pure Sky)" by Greg Zaal, CC0: a partly cloudy sky with fair-weather
// cumulus, as Ho has between the rains and the harmattan. The 2K Radiance HDR is in source-assets/sky/;
// tools/build_assets.mjs packs it for public/sky/ (CREDITS.md there).
// [measured] tools/hdr_sun.py: its sun is at u = 0.5950 across the picture and 47.9° up; its sky's mean colours.
// [real] The moment is 23 November, 09:33 GMT (Ghana keeps GMT all year), when the real sun over the HTU gate is
// also 47.9° up: bearing 130.6°, south-east. The photo is turned so its sun stands there, and the sunlight comes
// from it, so shadows, shading and the bright patch of sky all agree, and agree with Ho.
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { bearingToScene, GEO_ANCHOR } from './geo.ts';
import { loadScopedEnvironments } from './scopedEnvironments.ts';
import { setStage1Environment } from './stage1Materials.ts';

/** The moment the world shows. Ghana is on GMT, so this is also the clock time in Ho. */
export const MOMENT = new Date(Date.UTC(2026, 10, 23, 9, 33));

export const SKY_PHOTO = {
  /** The whole photo, its light packed into a JPG (decodeSky unpacks it). */
  url: 'sky/kloofendal_2k.jpg',
  /** The same sky, small, as a true HDR: what the PBR surfaces reflect. */
  envUrl: 'sky/kloofendal_env_256.hdr',
  /** Where its sun is: across the picture (three.js equirect u) and up (degrees). [measured] tools/hdr_sun.py */
  sunU: 0.595,
  sunElevation: 47.9,
  /** Mean colour (linear) of the sky between 0° and 3° up, without the sun: the haze at the horizon. [measured] */
  horizon: [0.425, 0.458, 0.554] as const,
  /** Mean colour (linear) of the whole sky above the horizon, without the sun. [measured] */
  dome: [0.424, 0.487, 0.687] as const,
};

/**
 * Where the sun is: elevation above the horizon and azimuth as a compass bearing, both in degrees. The NOAA short
 * form (about 0.01° over this century), plenty for lighting.
 */
export function solarPosition(date: Date, lat: number, lon: number): { elevation: number; azimuth: number } {
  const d2r = Math.PI / 180;
  const n = date.getTime() / 86400000 + 2440587.5 - 2451545.0; // days since J2000.0
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * d2r;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * d2r;
  const eps = (23.439 - 0.0000004 * n) * d2r;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) / d2r;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = (((18.697374558 + 24.06570982441908 * n) % 24) + 24) % 24;
  const H = ((((gmst * 15 + lon - ra + 540) % 360) + 360) % 360 - 180) * d2r;
  const phi = lat * d2r;
  const el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(H));
  return { elevation: el / d2r, azimuth: ((az / d2r) % 360 + 360) % 360 };
}

/** The sun over the gate at MOMENT. */
export const SUN = solarPosition(MOMENT, GEO_ANCHOR.lat, GEO_ANCHOR.lon);

/** Unit vector from the ground towards the sun (at MOMENT, or at another position: dayclock.ts), in scene axes. */
export function sunDirection(at: { elevation: number; azimuth: number } = SUN): THREE.Vector3 {
  const flat = bearingToScene(at.azimuth);
  const e = (at.elevation * Math.PI) / 180;
  return new THREE.Vector3(flat.x * Math.cos(e), Math.sin(e), flat.z * Math.cos(e));
}

/**
 * The turn (about the vertical) to give scene.backgroundRotation so the photo's sun stands at the real sun's
 * bearing (at MOMENT, or for the sun direction `s`). three.js reads an equirect photo at u = atan2(dir.z, dir.x) /
 * 2π + 0.5.
 */
export function skyTurn(s: THREE.Vector3 = sunDirection()): number {
  const photoAngle = (SKY_PHOTO.sunU - 0.5) * 2 * Math.PI;
  return photoAngle - Math.atan2(s.z, s.x);
}

/**
 * The light: a strong, warm sun and a cooler, weaker sky, so a wall in the sun is cream and the one round the corner is
 * blue-grey, not two greys. (It was balanced nearer the photo's own means, with the sky filling every shadow: pale
 * walls looked chalky on both sides.) The ground colour is sunlight bounced off red laterite and grass. How bright all
 * this is taken, and its colours on the screen, is look.ts.
 */
export const DAYLIGHT = {
  sunColor: 0xfff0d8,
  sunIntensity: 4.2,
  /** The light from above, linear: bluer than the photo's mean sky, as open shade is. */
  skyColor: [0.64, 0.77, 1] as const,
  skyIntensity: 1.25,
  groundColor: 0xa8907b,
  backgroundIntensity: 1.0,
};

/**
 * The haze is the colour of the photo's horizon, but bluer: as photographed it is a pale lilac grey that washed out
 * everything past the first houses. The photo's own sky is tinted the same towards the horizon (decodeSky), so the
 * distance still runs into it without a seam.
 */
const HAZE_TINT = [0.7, 0.86, 1.02] as const;
/** The sky is tinted fully at the horizon, and half as much this many degrees above or below it. */
const HAZE_HEIGHT = 9;

const linearHex = (c: readonly [number, number, number], scale = 1): THREE.Color => new THREE.Color(c[0] * scale, c[1] * scale, c[2] * scale);

/** The haze colour, linear: the horizon as the background shows it. */
export function hazeColor(): THREE.Color {
  const [r, g, b] = SKY_PHOTO.horizon;
  return linearHex([r * HAZE_TINT[0], g * HAZE_TINT[1], b * HAZE_TINT[2]], DAYLIGHT.backgroundIntensity);
}

/**
 * Unpacks the sky JPG's RGBA bytes into linear light, as half floats. The photo's light v is stored as v / (1 + v)
 * with the sRGB curve (tools/build_assets.mjs), so a JPG can hold both the blue and the sun. Shown as it is, an sRGB
 * picture skips the renderer's tone mapping and the sky comes out dimmer than the haze and the town under it.
 * Given the picture's `width`, the sky near the horizon gets the haze's tint too.
 */
export function decodeSky(rgba: ArrayLike<number>, width = 0): Uint16Array<ArrayBuffer> {
  const bright = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    const s = Math.min(c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4, 0.992); // white is the sun, not infinity
    bright[i] = s / (1 - s);
  }
  const table = (by: number) => Uint16Array.from(bright, (v) => THREE.DataUtils.toHalfFloat(v * by));
  const plain = table(1);
  let light = [plain, plain, plain];
  const rows = width ? rgba.length / 4 / width : 0;
  const out = new Uint16Array(rgba.length);
  const one = THREE.DataUtils.toHalfFloat(1);
  for (let i = 0; i < rgba.length; i += 4) {
    if (width && i % (width * 4) === 0) {
      const up = (0.5 - (i / 4 / width + 0.5) / rows) * 180; // degrees above the horizon
      const part = 0.5 ** ((up / HAZE_HEIGHT) ** 2);
      light = part < 0.004 ? [plain, plain, plain] : HAZE_TINT.map((t) => table(1 + (t - 1) * part));
    }
    out[i] = light[0][rgba[i]];
    out[i + 1] = light[1][rgba[i + 1]];
    out[i + 2] = light[2][rgba[i + 2]];
    out[i + 3] = one;
  }
  return out;
}

/** The loaded sky JPG as the linear HDR texture the renderer tone-maps with everything else. */
function skyTexture(image: HTMLImageElement): THREE.DataTexture {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  const pixels = g.getImageData(0, 0, canvas.width, canvas.height).data;
  const tex = new THREE.DataTexture(decodeSky(pixels, canvas.width), canvas.width, canvas.height, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

export interface Daylight {
  sun: THREE.DirectionalLight;
  sky: THREE.HemisphereLight;
}

/** Puts the lights in the scene and starts the sky photo loading (the haze colour shows until it arrives). */
export function addDaylight(scene: THREE.Scene): Daylight {
  const d = DAYLIGHT;
  const sky = new THREE.HemisphereLight(linearHex(d.skyColor), new THREE.Color(d.groundColor), d.skyIntensity);
  scene.add(sky);
  const sun = new THREE.DirectionalLight(d.sunColor, d.sunIntensity);
  sun.position.copy(sunDirection().multiplyScalar(100));
  scene.add(sun);
  scene.background = hazeColor();
  if (typeof window !== 'undefined') {
    loadScopedEnvironments(); // the workshop and garden HDRIs: opt-in materials only, never scene.environment
    new THREE.ImageLoader().load(
      SKY_PHOTO.url,
      (image) => {
        scene.background = skyTexture(image);
        scene.backgroundIntensity = d.backgroundIntensity;
        scene.backgroundRotation.set(0, skyTurn(), 0);
      },
      undefined,
      () => console.warn(`[sky] ${SKY_PHOTO.url} did not load; keeping a plain sky`),
    );
    new HDRLoader().load(
      SKY_PHOTO.envUrl,
      (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        // The renderer builds a PMREM from this small HDR photo. It is handed only to the stage-1 PBR
        // surfaces, never to scene.environment, which would also light every Lambert surface in the town.
        setStage1Environment(tex, skyTurn());
      },
      undefined,
      () => console.warn(`[sky] ${SKY_PHOTO.envUrl} did not load; PBR surfaces keep flat reflections`),
    );
  }
  return { sun, sky };
}
