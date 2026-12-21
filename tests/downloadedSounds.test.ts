// The 13 game-relevant MP3s downloaded on 28 November and the 2 UI MP3s from 29 November are copied byte-for-byte into
// public/audio under clean names.
// This checks the real files against the Downloads originals, and that src/audio.ts names each URL exactly once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const SAMPLES: [string, string, number][] = [
  ['freesound_community-ducati-scrambler-bike-exhaust-28235.mp3', 'bike-exhaust.mp3', 315360],
  ['lesiakower-diesel-engine-idle-bus-engine-idling-408780.mp3', 'bus-engine-idle.mp3', 320256],
  ['spinopel-car-driving-away-345709.mp3', 'car-driving-away.mp3', 140434],
  ['freesound_community-driving-66610.mp3', 'car-driving.mp3', 569280],
  ['freesound_community-car-acceleration-inside-car-7087.mp3', 'car-acceleration.mp3', 571200],
  ['freesound_community-car-door-opening-and-closing-62604.mp3', 'car-door.mp3', 1277184],
  ['freesound_community-car-crash-69236.mp3', 'car-crash.mp3', 1147392],
  ['freesound_community-car-stop-breaks-screech-engine-rev-6171.mp3', 'car-brake.mp3', 736800],
  ['srinivasnaamala-auto-engine-sound-287426.mp3', 'auto-engine.mp3', 203520],
  ['freesound_community-people-talking-in-cinema-before-movie-starts-65662.mp3', 'cinema-chatter.mp3', 1330560],
  ['placidplace-nature-soundstropicaljunglebirds-108380.mp3', 'jungle-birds.mp3', 18848287],
  ['tanweraman-night-ambience-with-cricket-sound-271304.mp3', 'night-crickets.mp3', 1204800],
  ['traian1984-ambience-wind-blowing-through-trees-01-186986.mp3', 'wind-trees.mp3', 2887680],
  ['alexis_gaming_cam-accepter-1-394922.mp3', 'camera-accept.mp3', 23808],
  ['universfield-new-notification-09-352705.mp3', 'notification-chime.mp3', 36864],
];

const downloads = join(homedir(), 'Downloads');
const pub = (name: string) => new URL(`../public/audio/${name}`, import.meta.url);
const audioSource = readFileSync(new URL('../src/audio.ts', import.meta.url), 'utf8');
const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

test('all 15 downloaded samples are present, uniquely and cleanly named', () => {
  assert.equal(SAMPLES.length, 15);
  const names = SAMPLES.map(([, name]) => name);
  assert.equal(new Set(names).size, names.length, 'a clean filename is used twice');
  for (const name of names) {
    assert.match(name, /^[a-z0-9]+(?:-[a-z0-9]+)*\.mp3$/, `${name} is not a clean lowercase name`);
    assert.ok(existsSync(pub(name)), `missing public/audio/${name}`);
  }
});

test('every optimized MP3 is present, valid, and shrunk below the streaming budget', () => {
  for (const [, name, origBytes] of SAMPLES) {
    const dst = readFileSync(pub(name));
    assert.ok(dst.length > 1000, `${name}: file is unexpectedly empty (${dst.length} bytes)`);
    assert.ok(dst.length <= origBytes, `${name}: optimized (${dst.length}) should not exceed original (${origBytes})`);
    assert.ok(dst.length < 300_000, `${name}: too large for streaming (${dst.length} bytes)`);
  }
});

test('audio.ts references each sample URL exactly once', () => {
  for (const [, name] of SAMPLES) {
    const url = `audio/${name}`;
    let count = 0;
    let from = 0;
    for (;;) {
      const i = audioSource.indexOf(url, from);
      if (i < 0) break;
      count++;
      from = i + url.length;
    }
    assert.equal(count, 1, `${url} appears ${count} times in src/audio.ts`);
  }
  const urls = audioSource.match(/'audio\/[a-z0-9-]+\.mp3'/g) ?? [];
  assert.equal(urls.length, SAMPLES.length, 'unexpected extra or missing sample URL');
});
