// Settings and the saved game: defaults, checking what comes back from storage, quality levels, autosave, story.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanSettings, defaultSettings, qualityProfile, SettingsStore, SETTINGS_KEY, LOOK_SPEED_MAX, type StorageLike } from '../src/settings.ts';
import { cleanSave, formatPlayed, GameSave, SAVE_KEY, AUTOSAVE_S } from '../src/save.ts';

function memory(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  };
}

const throwing: StorageLike = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
  removeItem: () => {},
};

test('a phone starts on medium quality, anything else on high', () => {
  assert.equal(defaultSettings(true).quality, 'medium');
  assert.equal(defaultSettings(false).quality, 'high');
});

test('stored settings are checked field by field; bad ones take the default', () => {
  const d = defaultSettings(false);
  assert.deepEqual(cleanSettings(null, d), d);
  assert.deepEqual(cleanSettings('junk', d), d);
  const s = cleanSettings({ quality: 'ultra', volume: 7, voiceVolume: -1, lookSpeed: 99, invertLook: 'yes', showFps: true }, d);
  assert.equal(s.quality, d.quality);
  assert.equal(s.volume, 1);
  assert.equal(s.voiceVolume, 0);
  assert.equal(s.lookSpeed, LOOK_SPEED_MAX);
  assert.equal(s.invertLook, false);
  assert.equal(s.showFps, true);
  assert.equal(cleanSettings({ volume: NaN }, d).volume, d.volume);
});

test('quality levels: lower draws fewer pixels and drops grass and shadows', () => {
  const hi = qualityProfile('high', 3);
  const mid = qualityProfile('medium', 3);
  const lo = qualityProfile('low', 3);
  assert.equal(hi.pixelRatio, 2);
  assert.ok(mid.pixelRatio < hi.pixelRatio && lo.pixelRatio < mid.pixelRatio);
  assert.ok(hi.shadows && !mid.shadows && !lo.shadows);
  assert.ok(hi.grass && mid.grass && !lo.grass);
  // Never more pixels than the screen has.
  assert.equal(qualityProfile('high', 1).pixelRatio, 1);
  assert.equal(qualityProfile('medium', 1).pixelRatio, 1);
  assert.equal(qualityProfile('high', 0).pixelRatio, 1);
});

test('settings survive a reload, and listeners hear every change', () => {
  const store = memory();
  const a = new SettingsStore(store, false);
  const heard: number[] = [];
  a.onChange((s) => heard.push(s.volume));
  a.update({ volume: 0.25, quality: 'low' });
  assert.deepEqual(heard, [0.25]);
  const b = new SettingsStore(store, false);
  assert.equal(b.get().volume, 0.25);
  assert.equal(b.get().quality, 'low');
  assert.equal(b.reset().volume, defaultSettings(false).volume);
  assert.ok(JSON.parse(store.data[SETTINGS_KEY]));
});

test('settings work (for this visit) when storage is blocked or holds rubbish', () => {
  const s = new SettingsStore(throwing, false);
  assert.equal(s.update({ volume: 0.5 }).volume, 0.5);
  const junk = new SettingsStore(memory({ [SETTINGS_KEY]: '{not json' }), true);
  assert.equal(junk.get().quality, 'medium');
});

test('a save is checked when read back', () => {
  assert.equal(cleanSave(null), null);
  assert.equal(cleanSave({ v: 2, x: 1, z: 2 }), null);
  assert.equal(cleanSave({ v: 1, x: 'a', z: 2 }), null);
  assert.equal(cleanSave({ v: 1, x: 1e9, z: 2 }), null);
  const s = cleanSave({ v: 1, x: 3, z: -40, yaw: 7, played: -5, story: [1, 2] })!;
  assert.equal(s.x, 3);
  assert.ok(Math.abs(s.yaw - Math.atan2(Math.sin(7), Math.cos(7))) < 1e-12);
  assert.equal(s.played, 0);
  assert.deepEqual(s.story, {});
});

test('autosave every few seconds while playing, not before the run begins', () => {
  const store = memory();
  let clock = 1000;
  const g = new GameSave(store, () => clock);
  assert.equal(g.previous, null);
  g.track(1, 2, 0, 10);
  assert.equal(store.data[SAVE_KEY], undefined, 'nothing saved on the title screen');
  g.begin(true);
  g.track(5, 6, 0.5, AUTOSAVE_S - 1);
  assert.equal(store.data[SAVE_KEY], undefined);
  clock = 2000;
  g.track(7, 8, 0.5, 1);
  const saved = cleanSave(JSON.parse(store.data[SAVE_KEY]))!;
  assert.deepEqual([saved.x, saved.z, saved.at], [7, 8, 2000]);
  assert.equal(saved.played, AUTOSAVE_S);
  // Next visit: Continue resumes it.
  const next = new GameSave(store);
  assert.equal(next.previous?.x, 7);
  assert.equal(next.played, AUTOSAVE_S);
});

test('story progress is kept, saved at once, and cleared by New game but not by Continue', () => {
  const store = memory();
  const g = new GameSave(store);
  g.begin(true);
  g.storySet('chapter', { id: 2, met: ['Auntie Esi'] });
  assert.deepEqual(JSON.parse(store.data[SAVE_KEY]).story.chapter, { id: 2, met: ['Auntie Esi'] });

  const cont = new GameSave(store);
  assert.deepEqual(cont.storyGet('chapter'), { id: 2, met: ['Auntie Esi'] }, 'readable before the run begins');
  const begun: boolean[] = [];
  cont.onBegin((fresh) => begun.push(fresh));
  cont.begin(false);
  assert.deepEqual(cont.storyGet<{ id: number }>('chapter')?.id, 2);

  const fresh = new GameSave(store);
  fresh.onBegin((f) => begun.push(f));
  fresh.begin(true);
  assert.equal(fresh.storyGet('chapter'), undefined);
  assert.deepEqual(begun, [false, true]);
  fresh.storySet('chapter', undefined);
  assert.equal('chapter' in JSON.parse(store.data[SAVE_KEY]).story, false);
});

test('a blocked or corrupt store means no save, not a crash', () => {
  const g = new GameSave(throwing);
  assert.equal(g.previous, null);
  g.begin(false);
  g.track(1, 1, 0, AUTOSAVE_S + 1);
  assert.equal(new GameSave(memory({ [SAVE_KEY]: '][' })).previous, null);
});

test('time played reads naturally', () => {
  assert.equal(formatPlayed(5), '1 min');
  assert.equal(formatPlayed(12 * 60 + 30), '12 min');
  assert.equal(formatPlayed(3 * 3600 + 5 * 60), '3 h 05 min');
});
