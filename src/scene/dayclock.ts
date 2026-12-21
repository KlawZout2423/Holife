// The time of day in Ho, and the light that goes with it. The world opens at the moment the sky was matched to
// (sky.ts MOMENT: 09:33 on 23 November, the sun 48° up in the south-east) and the day goes on from there, faster than
// real time: the sun climbs, crosses and sets where it really does over Ho, the light warms and fades through dusk,
// and night falls. 23 November 2026 is the night before a full moon, so as the sun sets in the west the moon rises
// in the east, opposite it, and lights the town all night; the street lamps, shops and porches light up too
// (nightLights.ts), and kekes running after dark have their lamps on (keke.ts).
//
// The sky is a photo of one morning, so its sun can't climb or set: it's turned to keep its sun on the real sun's
// bearing, and darkened as the light goes.
//
// /?time=18:00   start the day at that time instead (Ho is on GMT).  /?timerate=0  stop the clock (any rate: game
// seconds per real second).
import * as THREE from 'three';
import { GEO_ANCHOR } from './geo.ts';
import { rise } from './hills.ts';
import { DAYLIGHT, hazeColor, MOMENT, skyTurn, solarPosition, sunDirection, type Daylight } from './sky.ts';
import { setScopedEnvironmentLevel, setScopedEnvironmentRotation } from './scopedEnvironments.ts';
import { setStage1EnvironmentLevel, setStage1EnvironmentRotation } from './stage1Materials.ts';

export const CLOCK = {
  /** Game seconds per real second: a day in 48 minutes, dusk about 16 minutes after the morning start. [guess] */
  rate: 30,
  /**
   * The darkest the sky light gets (a share of the day's): the moonlit sky and the town's own glow. Far brighter than
   * a real night, as games' nights are, so you can still see your way. [guess]
   */
  night: 0.26,
  /** Bluish moonlight. [guess] */
  moon: new THREE.Color(0.62, 0.72, 1.0),
  /** The full moon's light at its height, as a share of the sun's (DAYLIGHT.sunIntensity). [guess, game-bright] */
  moonlight: 0.22,
  /** How much bigger than life the moon's disc is drawn (it is 0.53 degrees across; at that size it looks tiny). */
  moonSize: 2.6,
  /** The sun low over the horizon: through more air, orange. [guess] */
  low: new THREE.Color(1.0, 0.62, 0.34),
} as const;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * How dark it is with the sun `elevation` degrees up: 0 by day, 0.5 as the sun sets, 1 once civil twilight ends (the
 * sun 6° under the horizon), when you can no longer see by the sky.
 */
export function darknessAt(elevation: number): number {
  return 1 - smooth(-6, 6, elevation);
}

/**
 * The share of the day's light for a sun `elevation` degrees up. `sun`: the direct sunlight, gone as it sinks into
 * the haze on the horizon. `sky`: the light off the whole sky, fading through twilight to moonlight. `photo`: how bright
 * the sky photo (and the haze it sets the colour of) is drawn. `warm`: how far the sunlight has turned orange.
 * All 1 (and warm 0) for a sun 22° and more up, so the morning the world opens on looks just as it was made to.
 */
export function lightAt(elevation: number): { sun: number; sky: number; photo: number; warm: number; moon: number } {
  return {
    sun: smooth(-3, 12, elevation),
    sky: CLOCK.night + (1 - CLOCK.night) * smooth(-10, 12, elevation),
    photo: 0.1 + 0.9 * smooth(-10, 9, elevation),
    warm: 1 - smooth(3, 22, elevation),
    // the full moon, opposite the sun: as high in the sky as the sun is under the horizon
    moon: smooth(0, 14, -elevation),
  };
}

/** Hours since midnight (Ho time, GMT) from "HH:MM", or null if it isn't one. */
export function parseTime(text: string | null): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text ?? '');
  if (!m) return null;
  const h = Number(m[1]) + Number(m[2]) / 60;
  return h >= 0 && h < 24 ? h : null;
}

/** The time as "HH:MM". */
/**
 * Where the day / night button sends the clock: by day (6 am to 7 pm) on to 9 pm that evening; by night on to 8 am
 * the next morning. Hours keep counting up across days, so the clock never runs backwards.
 */
export function dayNightToggle(hours: number): number {
  const base = Math.floor(hours / 24) * 24;
  const t = hours - base;
  if (t >= 6 && t < 19) return base + 21;
  return t >= 19 ? base + 32 : base + 8;
}

export function formatTime(hours: number): string {
  const m = Math.floor((((hours % 24) + 24) % 24) * 60 + 1e-6) % 1440; // (9.55 h is 572.99999 minutes in floats)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/**
 * The clock, and the scene's light following it: the sun's light (direction, strength, colour), the sky's, the sky
 * photo, the fog and the distant land (terrain.ts, which bakes its light into uniforms).
 */
export class DayClock {
  /** Hours since midnight, Ho time; runs on past 24 into the next day. */
  hours: number;
  /** Game seconds per real second (0: stopped). */
  rate: number;
  /** How dark it is now, 0..1 (darknessAt). */
  darkness = 0;
  /** The sun's height now, degrees. */
  elevation = 0;
  private readonly scene: THREE.Scene;
  private readonly daylight: Daylight;
  private readonly base: { sun: THREE.Color; sky: THREE.Color; haze: THREE.Color; background: number };
  private readonly land: { sunLight: THREE.IUniform<THREE.Color>; skyLight: THREE.IUniform<THREE.Color>; haze: THREE.IUniform<THREE.Color> }[] = [];
  private last = -1;
  /** The moon's disc in the sky, kept far off in its direction from wherever the camera is (follow). */
  readonly moon: THREE.Sprite;
  private readonly moonDir = new THREE.Vector3(0, -1, 0);
  /**
   * Materials that reflect a painted daytime sky (cars.ts skyReflection: the kekes' paint and chrome), and how
   * strongly they did by day: after dark the reflection is of a dark sky.
   */
  private readonly reflecting = new Map<THREE.MeshStandardMaterial, number>();
  /** The background the light was last set for: the sky photo arriving (sky.ts) resets its brightness. */
  private background: unknown = null;

  constructor(scene: THREE.Scene, daylight: Daylight, start: number | null = null, rate: number = CLOCK.rate) {
    this.scene = scene;
    this.daylight = daylight;
    this.hours = start ?? MOMENT.getUTCHours() + MOMENT.getUTCMinutes() / 60;
    this.rate = rate;
    this.base = {
      sun: daylight.sun.color.clone(),
      sky: daylight.sky.color.clone(),
      haze: hazeColor(),
      background: DAYLIGHT.backgroundIntensity,
    };
    // the land's light is baked into its shader's uniforms (terrain.ts buildLand)
    scene.traverse((o) => {
      const u = ((o as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms;
      if (u?.sunLight && u.skyLight && u.haze) this.land.push(u as unknown as DayClock['land'][number]);
    });
    this.moon = moonDisc();
    scene.add(this.moon);
    this.apply();
  }

  /** Keeps the moon's disc in its place in the sky, as seen from the camera (call each frame). */
  follow(camera: THREE.Camera): void {
    const far = 8000;
    const m = this.moon.position.copy(camera.position).addScaledVector(this.moonDir, far);
    m.y += rise(camera.position.x, camera.position.z) - rise(m.x, m.z); // everything is drawn raised by the ground under it; the moon isn't on any
    this.moon.scale.setScalar(far * 0.0093 * CLOCK.moonSize);
  }

  /** Runs the clock on by dt real seconds and sets the light to match (a few times a second is plenty). */
  update(dt: number): void {
    this.hours += (dt * this.rate) / 3600;
    // every half a game minute, and when the sky photo arrives
    if (Math.abs(this.hours - this.last) * 60 >= 0.5 || this.scene.background !== this.background) this.apply();
  }

  /** The light for the time now. */
  apply(): void {
    this.last = this.hours;
    const day = Date.UTC(MOMENT.getUTCFullYear(), MOMENT.getUTCMonth(), MOMENT.getUTCDate());
    const sun = solarPosition(new Date(day + this.hours * 3600e3), GEO_ANCHOR.lat, GEO_ANCHOR.lon);
    this.elevation = sun.elevation;
    this.darkness = darknessAt(sun.elevation);
    const l = lightAt(sun.elevation);
    const d = this.daylight;
    const dir = sunDirection(sun);
    this.moonDir.copy(dir).negate();
    // By day the direct light is the sun's; once it's down, the moon's (the same light, turned round, blue and dim).
    if (sun.elevation > -1) {
      d.sun.position.copy(dir).setY(Math.max(dir.y, 0.05)).normalize().multiplyScalar(100);
      d.sun.intensity = DAYLIGHT.sunIntensity * l.sun;
      d.sun.color.copy(this.base.sun).lerp(CLOCK.low, l.warm);
    } else {
      d.sun.position.copy(this.moonDir).setY(Math.max(this.moonDir.y, 0.05)).normalize().multiplyScalar(100);
      d.sun.intensity = DAYLIGHT.sunIntensity * CLOCK.moonlight * l.moon;
      d.sun.color.copy(CLOCK.moon);
    }
    (this.moon.material as THREE.SpriteMaterial).opacity = smooth(-2, 3, -sun.elevation);
    this.moon.visible = sun.elevation < 2;
    d.sky.intensity = DAYLIGHT.skyIntensity * l.sky;
    d.sky.color.copy(this.base.sky).lerp(CLOCK.moon, 1 - smooth(-8, 8, sun.elevation));
    this.scene.backgroundIntensity = this.base.background * l.photo;
    this.scene.backgroundRotation.set(0, skyTurn(dir), 0);
    // The stage-1 PBR surfaces take their reflections from the same photograph, so turn them with the sky.
    setStage1EnvironmentRotation(skyTurn(dir));
    setStage1EnvironmentLevel(l.photo); // and fade them (and the fill on faces) with the daylight
    setScopedEnvironmentRotation(skyTurn(dir)); // the two opt-in HDRIs follow the same sky, never scene.environment
    setScopedEnvironmentLevel(l.photo);
    // Dusk haze catches the low sun, then gives way to the moon's blue as full night comes on.
    const warmHaze = l.warm * (1 - this.darkness);
    const haze = this.base.haze.clone().lerp(CLOCK.low, 0.55 * warmHaze).multiplyScalar(l.photo);
    if (this.scene.fog) (this.scene.fog as THREE.Fog).color.copy(haze);
    if (!(this.scene.background as THREE.Texture | null)?.isTexture) this.scene.background = haze; // before the photo loads
    this.background = this.scene.background;
    // reflections of the sky dim with it (looked for each time: the kekes' materials come with their model, later)
    const reflect = Math.max(l.photo, 0.5 * l.sky);
    this.scene.traverse((o) => {
      const list = (o as THREE.Mesh).material;
      if (!list) return;
      for (const m of Array.isArray(list) ? list : [list]) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std.envMap || std.envMapIntensity === undefined || std.userData.scopedEnvironment !== undefined) continue;
        if (!this.reflecting.has(std)) this.reflecting.set(std, std.envMapIntensity);
        std.envMapIntensity = this.reflecting.get(std)! * reflect;
      }
    });
    for (const u of this.land) {
      u.sunLight.value.copy(d.sun.color).multiplyScalar(d.sun.intensity);
      u.skyLight.value.copy(d.sky.color).multiplyScalar(d.sky.intensity);
      u.haze.value.copy(haze);
    }
  }
}

/** The full moon's disc: pale, with its darker seas, soft at the edge. */
function moonDisc(): THREE.Sprite {
  let map: THREE.Texture | null = null;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const glow = g.createRadialGradient(64, 64, 30, 64, 64, 64);
    glow.addColorStop(0, 'rgba(230,236,255,0.35)');
    glow.addColorStop(1, 'rgba(230,236,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#f4f1e6';
    g.beginPath();
    g.arc(64, 64, 30, 0, Math.PI * 2);
    g.fill();
    // the seas (maria), roughly where they are on the full moon seen from the tropics
    g.fillStyle = 'rgba(150,150,160,0.45)';
    for (const [x, y, r] of [[56, 52, 9], [70, 50, 7], [74, 63, 6], [60, 66, 8], [50, 72, 5], [68, 76, 4]]) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xffffff, fog: false, depthWrite: false, transparent: true }));
  sprite.name = 'moon';
  sprite.renderOrder = -1;
  sprite.frustumCulled = false;
  sprite.visible = false;
  return sprite;
}
