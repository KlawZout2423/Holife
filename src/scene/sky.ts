// The sky and the daylight: a real photographed sky, and the sun where the real sun stands over Ho at one moment.
//
// [Poly Haven] "Kloofendal 48d Partly Cloudy (Pure Sky)" by Greg Zaal, CC0: a partly cloudy sky with fair-weather
// cumulus, as Ho has between the rains and the harmattan. 2K Radiance HDR, public/sky/ (CREDITS.md there).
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
  url: 'sky/kloofendal_48d_partly_cloudy_puresky_2k.hdr',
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
 * The light, balanced from the photo: the sky's own mean colour lights everything from above, and the sun is
 * about 2.5 times the sky on level ground, as on a clear tropical morning with a little haze. The ground colour
 * is sunlight bounced off red laterite and grass. Fog is the colour of the photo's horizon, so the haze in the
 * distance runs into the sky without a seam.
 */
export const DAYLIGHT = {
  sunColor: 0xfff4e3,
  sunIntensity: 3.0,
  skyIntensity: 1.25,
  groundColor: 0x9a6a4a,
  backgroundIntensity: 1.0,
};

const linearHex = (c: readonly [number, number, number], scale = 1): THREE.Color => new THREE.Color(c[0] * scale, c[1] * scale, c[2] * scale);

/** The haze colour, linear: the photo's horizon as the background shows it. */
export function hazeColor(): THREE.Color {
  return linearHex(SKY_PHOTO.horizon, DAYLIGHT.backgroundIntensity);
}

export interface Daylight {
  sun: THREE.DirectionalLight;
  sky: THREE.HemisphereLight;
}

/** Puts the lights in the scene and starts the sky photo loading (the haze colour shows until it arrives). */
export function addDaylight(scene: THREE.Scene): Daylight {
  const d = DAYLIGHT;
  const dome = SKY_PHOTO.dome;
  const top = Math.max(...dome);
  const sky = new THREE.HemisphereLight(linearHex(dome, 1 / top), new THREE.Color(d.groundColor), d.skyIntensity);
  scene.add(sky);
  const sun = new THREE.DirectionalLight(d.sunColor, d.sunIntensity);
  sun.position.copy(sunDirection().multiplyScalar(100));
  scene.add(sun);
  scene.background = hazeColor();
  if (typeof window !== 'undefined') {
    loadScopedEnvironments(); // the workshop and garden HDRIs: opt-in materials only, never scene.environment
    new HDRLoader().load(
      SKY_PHOTO.url,
      (tex) => {
        tex.mapping = THREE.EquirectangularReflectionMapping;
        scene.background = tex;
        scene.backgroundIntensity = d.backgroundIntensity;
        scene.backgroundRotation.set(0, skyTurn(), 0);
        // The renderer builds a PMREM from this equirectangular photo. It is handed only to the stage-1 PBR
        // surfaces, never to scene.environment, which would also light every Lambert surface in the town.
        setStage1Environment(tex, skyTurn());
      },
      undefined,
      () => console.warn(`[sky] ${SKY_PHOTO.url} did not load; keeping a plain sky`),
    );
  }
  return { sun, sky };
}
