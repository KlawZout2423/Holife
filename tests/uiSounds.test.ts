// The two 29 November UI MP3s are wired as lazy one-shots through the existing sound engine. Node has no browser
// audio, so this checks the source contracts and the two gameplay entry points without importing the app or making
// an AudioContext.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const audio = source('src/audio.ts');
const toast = source('src/ui/toast.ts');
const main = source('src/main.ts');
const count = (text: string, needle: string): number => {
  let n = 0;
  let from = 0;
  for (;;) {
    const i = text.indexOf(needle, from);
    if (i < 0) return n;
    n++;
    from = i + needle.length;
  }
};
const check = (text: string, pattern: RegExp, message: string): void => {
  assert.ok(pattern.test(text), message);
};

test('audio.ts exposes a typed UI one-shot and exactly the two new sample URLs', () => {
  check(audio, /export type UiSoundKind = 'accept' \| 'notify';/, 'missing UiSoundKind');
  check(audio, /ui\(kind: UiSoundKind, level\??: number\): void;/, 'SoundEngine has no typed ui one-shot');
  check(audio, /ui\(kind: UiSoundKind, level = 1\) \{/, 'ui() has no default level');
  assert.equal(count(audio, `'audio/camera-accept.mp3'`), 1);
  assert.equal(count(audio, `'audio/notification-chime.mp3'`), 1);
  const urls = audio.match(/'audio\/[a-z0-9-]+\.mp3'/g) ?? [];
  assert.equal(urls.length, 15, 'UI sounds must join, not replace, the 28 November samples');
});

test('toast.ts installs a minimal sound sink and chimes only important notices', () => {
  check(toast, /import type \{ SoundEngine \} from '\.\.\/audio\.ts';/, 'toast.ts does not import the engine type');
  check(toast, /export function setUiSound\(sound: Pick<SoundEngine, 'ui'> \| null\): void/, 'missing setUiSound');
  check(toast, /uiSound\?\.ui\('notify'\)/, 'important toasts do not chime');
  check(toast, /priority <= 3 \|\| kind === 'achieve'/, 'routine toasts must stay silent');
  assert.ok(!/new AudioContext/.test(toast), 'toasts must reuse the game engine, not open another context');
});

test('main.ts installs the same engine and plays accept on F and touch interact', () => {
  check(main, /import \{[^}]*\bsetUiSound\b[^}]*\} from '\.\/ui\/toast\.ts';/, 'setUiSound is not imported');
  assert.equal(count(main, 'setUiSound(audio)'), 1, 'the app must install its one existing engine');
  assert.equal(count(main, "audio?.ui('accept')"), 2, 'F and touch prompts share the same accept cue');
  assert.equal(count(main, 'controller.triggerInteract()'), 2, 'unexpected extra interact entry point');
  assert.equal((main.match(/audio\?\.ui\('accept'\);\s*controller\.triggerInteract\(\);/g) ?? []).length, 2,
    'both interact entry points must play the cue before acting');
});
