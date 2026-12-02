// The time of day and its light (src/scene/dayclock.ts): the morning the world opens on is left as it was made, the
// sun sets when it really does over Ho, and night is dark but not black.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CLOCK, darknessAt, DayClock, dayNightToggle, formatTime, lightAt, parseTime } from '../src/scene/dayclock.ts';
import { DAYLIGHT, MOMENT, hazeColor, skyTurn, solarPosition, sunDirection, type Daylight } from '../src/scene/sky.ts';
import { GEO_ANCHOR } from '../src/scene/geo.ts';

function scene(): { scene: THREE.Scene; daylight: Daylight } {
  const s = new THREE.Scene();
  const sky = new THREE.HemisphereLight(0x8899aa, 0x9a6a4a, DAYLIGHT.skyIntensity);
  const sun = new THREE.DirectionalLight(DAYLIGHT.sunColor, DAYLIGHT.sunIntensity);
  sun.position.copy(sunDirection().multiplyScalar(100));
  s.add(sky, sun);
  s.fog = new THREE.Fog(0xaabbcc, 85, 280);
  return { scene: s, daylight: { sun, sky } };
}

test('times read and print as HH:MM, Ho time', () => {
  assert.equal(parseTime('18:30'), 18.5);
  assert.equal(parseTime('7:05'), 7 + 5 / 60);
  assert.equal(parseTime('25:00'), null);
  assert.equal(parseTime('dusk'), null);
  assert.equal(parseTime(null), null);
  assert.equal(formatTime(9.55), '09:33');
  assert.equal(formatTime(24 + 6.25), '06:15');
});

test('it gets dark as the sun goes down: day, half dark as it sets, night once twilight is over', () => {
  assert.equal(darknessAt(30), 0);
  assert.equal(darknessAt(6), 0);
  assert.ok(Math.abs(darknessAt(0) - 0.5) < 1e-9);
  assert.equal(darknessAt(-6), 1);
  assert.equal(darknessAt(-40), 1);
  for (let e = -10; e < 10; e += 0.5) assert.ok(darknessAt(e + 0.5) <= darknessAt(e), 'darker as the sun sinks');
});

test('by day the light is the light the world was made with; by night a dim moonlight', () => {
  const day = lightAt(48);
  assert.deepEqual(day, { sun: 1, sky: 1, photo: 1, warm: 0, moon: 0 });
  const night = lightAt(-30);
  assert.equal(night.sun, 0);
  assert.ok(Math.abs(night.sky - CLOCK.night) < 1e-9 && night.sky > 0, 'moonlight, not black');
  assert.ok(night.photo <= 0.1 + 1e-9 && night.photo > 0, 'a dark sky, but a sky');
  assert.equal(night.moon, 1, 'the full moon high');
  const setting = lightAt(1);
  assert.ok(setting.warm > 0.9 && setting.sun > 0 && setting.sun < 0.3, 'a low, orange, weak sun');
});

test('dusk keeps the low sun warm and the haze amber before full night', () => {
  const warmLowSun = lightAt(12);
  assert.ok(warmLowSun.warm > 0.45, `12 degrees up is already warm (${warmLowSun.warm})`);
  assert.equal(lightAt(22).warm, 0, 'warmth is gone by 22 degrees up');
  const horizon = lightAt(0);
  assert.ok(horizon.sun > 0.08, `a low sun still gives light (${horizon.sun})`);
  const twilight = lightAt(-4);
  assert.ok(twilight.photo > 0.28, `twilight sky still shows (${twilight.photo})`);

  const { scene: s, daylight } = scene();
  const clock = new DayClock(s, daylight, 17.5, 0);
  clock.apply();
  assert.ok(s.fog, 'the test scene has haze');
  const fog = (s.fog as THREE.Fog).color;
  assert.ok(fog.r > fog.b, `dusk haze is amber (r=${fog.r.toFixed(3)}, b=${fog.b.toFixed(3)})`);
});

test('the clock opens on the sky photo\'s morning and leaves its light exactly as sky.ts set it', () => {
  const { scene: s, daylight } = scene();
  const before = { sun: daylight.sun.position.clone(), color: daylight.sun.color.clone() };
  const clock = new DayClock(s, daylight);
  assert.equal(formatTime(clock.hours), `${String(MOMENT.getUTCHours()).padStart(2, '0')}:${MOMENT.getUTCMinutes()}`);
  assert.equal(clock.darkness, 0);
  assert.ok(Math.abs(daylight.sun.intensity - DAYLIGHT.sunIntensity) < 1e-9);
  assert.ok(Math.abs(daylight.sky.intensity - DAYLIGHT.skyIntensity) < 1e-9);
  assert.ok(daylight.sun.position.distanceTo(before.sun) < 1e-6, 'the sun where it was');
  assert.ok(daylight.sun.color.equals(before.color));
  assert.ok((s.fog as THREE.Fog).color.equals(hazeColor()), 'the morning haze is the sky photo\'s, untinted');
  assert.ok(Math.abs(s.backgroundRotation.y - skyTurn()) < 1e-9, 'the sky photo turned as before');
});

test('the sun sets over Ho at about 17:36 on 23 November; the headlamps come on just before', () => {
  const { scene: s, daylight } = scene();
  const clock = new DayClock(s, daylight, 17, 0);
  assert.ok(clock.elevation > 5 && clock.darkness < 0.35, `17:00: sun ${clock.elevation.toFixed(1)} degrees up, lamps off`);
  clock.hours = 17.5;
  clock.apply();
  assert.ok(clock.elevation > 0 && clock.darkness >= 0.35, `17:30: sun ${clock.elevation.toFixed(1)} degrees up, lamps on`);
  clock.hours = 17.75;
  clock.apply();
  assert.ok(clock.elevation < 0 && clock.darkness > 0.5, `17:45: sun ${clock.elevation.toFixed(1)} degrees`);
  clock.hours = 19;
  clock.apply();
  assert.equal(clock.darkness, 1);
  // the direct light is now the moon's: dim, blue, from the east, opposite where the sun went down
  const sunDir = sunDirection(solarPosition(new Date(Date.UTC(2026, 10, 23, 19)), GEO_ANCHOR.lat, GEO_ANCHOR.lon));
  const light = daylight.sun.position.clone().normalize();
  assert.ok(light.y > 0 && light.x * sunDir.x + light.z * sunDir.z < 0, 'moonlight from the other side of the sky');
  assert.ok(daylight.sun.intensity > 0 && daylight.sun.intensity < 0.3 * DAYLIGHT.sunIntensity, `moonlight ${daylight.sun.intensity}`);
  assert.ok(daylight.sun.color.b > daylight.sun.color.r, 'blue');
  assert.ok(daylight.sky.intensity > 0.2 * DAYLIGHT.skyIntensity && daylight.sky.intensity < 0.4 * DAYLIGHT.skyIntensity, 'dim, not black');
  assert.ok(s.backgroundIntensity < 0.15);
  const nightFog = (s.fog as THREE.Fog).color;
  assert.ok(nightFog.b > nightFog.r, `night haze is cool again (r=${nightFog.r.toFixed(3)}, b=${nightFog.b.toFixed(3)})`);
  assert.ok(clock.moon.visible, 'the moon is up');
});

test('the clock runs at its rate, stops at rate 0, and goes on into the next morning', () => {
  const { scene: s, daylight } = scene();
  const clock = new DayClock(s, daylight, 23.5, 3600); // an hour a second
  clock.update(1);
  assert.ok(Math.abs(clock.hours - 24.5) < 1e-9);
  assert.equal(formatTime(clock.hours), '00:30');
  assert.equal(clock.darkness, 1);
  clock.update(6);
  assert.equal(formatTime(clock.hours), '06:30');
  assert.ok(clock.darkness < 1, 'dawn');
  clock.rate = 0;
  clock.update(100);
  assert.equal(formatTime(clock.hours), '06:30');
});

test('the day / night button: by day it jumps to 9 pm that evening; by night on to 8 am the next morning', () => {
  assert.equal(dayNightToggle(12), 21);
  assert.equal(dayNightToggle(6.5), 21);
  assert.equal(dayNightToggle(21), 32, 'evening: the next morning');
  assert.equal(dayNightToggle(23.5), 32);
  assert.equal(dayNightToggle(26), 32, 'small hours of a later day: that morning');
  assert.equal(dayNightToggle(36), 45, 'midday on day two: that evening');
});
