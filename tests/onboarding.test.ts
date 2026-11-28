// A new player's first minutes (onboarding.ts): what the title offers, the controls tutorial ticking off as each
// thing is done, the way to the nearest seat, and remembering it all for next time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Tutorial, tutorialSteps, titleChoices, readOnboard, writeOnboard, ONBOARD_KEY, nearestSeat, arrowTo, stagesFor, CREATOR_AVATARS, type Signals } from '../src/onboarding.ts';
import { AVATAR_OPTIONS } from '../src/network/identity.ts';
import type { StorageLike } from '../src/settings.ts';

function memory(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => void (data[k] = v), removeItem: (k) => void delete data[k] };
}

const still = (o: Partial<Signals> = {}): Signals => ({ yaw: 0, x: 0, z: 0, speed: 0, seated: false, ...o });
const save = { v: 1 as const, x: 3, z: 4, yaw: 0, played: 600, at: 1, story: {} };

test('a first visit offers only Start; a returning player Continue or New game', () => {
  assert.deepEqual(titleChoices(null, readOnboard(memory())), ['start']);
  assert.deepEqual(titleChoices(save, readOnboard(memory())), ['start'], 'a save but no character yet: start over');
  const back = memory();
  writeOnboard(back, { created: true, tutorial: 'done' });
  assert.deepEqual(titleChoices(save, readOnboard(back)), ['continue', 'new']);
  assert.deepEqual(titleChoices(null, readOnboard(back)), ['start'], 'nothing saved to continue');
});

test('onboarding progress survives a reload, and rubbish or blocked storage means a fresh start', () => {
  const s = memory();
  writeOnboard(s, { created: true, tutorial: 'skipped' });
  assert.deepEqual(readOnboard(s), { created: true, tutorial: 'skipped' });
  assert.deepEqual(readOnboard(memory({ [ONBOARD_KEY]: '{not json' })), { created: false, tutorial: 'todo' });
  assert.deepEqual(readOnboard(memory({ [ONBOARD_KEY]: '{"created":"yes","tutorial":"maybe"}' })), { created: false, tutorial: 'todo' });
  const blocked: StorageLike = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => {} };
  assert.deepEqual(readOnboard(blocked), { created: false, tutorial: 'todo' });
  writeOnboard(blocked, { created: true, tutorial: 'done' }); // doesn't throw
});

test('keyboard and touch players get the same steps in the same order, told in their own controls', () => {
  const keys = tutorialSteps(false);
  const touch = tutorialSteps(true);
  assert.deepEqual(keys.map((s) => s.id), ['look', 'move', 'sprint', 'map', 'wave', 'sit']);
  assert.deepEqual(touch.map((s) => s.id), keys.map((s) => s.id));
  assert.match(keys[1].how, /W/);
  assert.match(touch[1].how, /stick/i);
});

test('each step ticks off only when it is done, in order', () => {
  const t = new Tutorial(tutorialSteps(false));
  const done: string[] = [];
  const run = (s: Signals, dt = 1 / 30) => {
    const d = t.update(s, dt);
    if (d) done.push(d);
  };
  run(still());
  assert.equal(t.current?.id, 'look');
  run(still({ x: 50 })); // walking before looking round doesn't count yet (and a jump isn't walking)
  assert.equal(t.current?.id, 'look');
  for (let i = 1; i <= 20; i++) run(still({ yaw: i * 0.1, x: 50 })); // two radians of looking round
  assert.equal(t.current?.id, 'move');
  for (let i = 1; i <= 30; i++) run(still({ yaw: 2, x: 50 + i * 0.4, speed: 3 })); // 12 m on foot
  assert.equal(t.current?.id, 'sprint');
  for (let i = 1; i <= 10; i++) run(still({ x: 62, speed: 6 }), 0.05); // half a second isn't a sprint
  assert.equal(t.current?.id, 'sprint');
  for (let i = 1; i <= 10; i++) run(still({ x: 62, speed: 6 }), 0.05);
  assert.equal(t.current?.id, 'map');
  t.press('wave'); // the wrong thing
  run(still({ x: 62 }));
  assert.equal(t.current?.id, 'map');
  t.press('map');
  run(still({ x: 62 }));
  t.press('wave');
  run(still({ x: 62 }));
  assert.equal(t.current?.id, 'sit');
  run(still({ x: 62, seated: true }));
  assert.equal(t.done, true);
  assert.equal(t.current, null);
  assert.deepEqual(done, ['look', 'move', 'sprint', 'map', 'wave', 'sit']);
});

test('skipping ends the tutorial at once', () => {
  const t = new Tutorial(tutorialSteps(true));
  t.skip();
  assert.equal(t.done, true);
  assert.equal(t.update(still(), 0.1), null);
});

test('the nearest seat, and an arrow pointing at it as the camera looks', () => {
  const seats = [{ x: 10, y: 0, z: 0, yaw: 0 }, { x: -3, y: 0, z: -4, yaw: 0 }, { x: 0, y: 0, z: 30, yaw: 0 }];
  const s = nearestSeat(seats, 0, 0);
  assert.deepEqual([s?.seat.x, s?.seat.z, s?.distance], [-3, -4, 5]);
  assert.equal(nearestSeat([], 0, 0), null);
  // the camera at yaw 0 sits on +Z looking towards -Z: -Z is ahead, +X to the right
  assert.equal(arrowTo(0, -10, 0), '↑');
  assert.equal(arrowTo(10, 0, 0), '→');
  assert.equal(arrowTo(0, 10, 0), '↓');
  assert.equal(arrowTo(-10, -10, 0), '↖');
  // turned half round (yaw π: the camera on -Z looking towards +Z), +Z is ahead
  assert.equal(arrowTo(0, 10, Math.PI), '↑');
});

test('what each title choice leads to: Start and New game make a character; the tutorial only until it is done', () => {
  const fresh = { created: false, tutorial: 'todo' as const };
  assert.deepEqual(stagesFor('start', fresh), ['create', 'welcome', 'tutorial']);
  assert.deepEqual(stagesFor('continue', { created: true, tutorial: 'done' }), []);
  assert.deepEqual(stagesFor('continue', { created: true, tutorial: 'skipped' }), []);
  assert.deepEqual(stagesFor('continue', { created: true, tutorial: 'todo' }), ['tutorial'], 'left mid-tutorial: carry on with it');
  assert.deepEqual(stagesFor('new', { created: true, tutorial: 'done' }), ['create', 'welcome']);
  assert.deepEqual(stagesFor('new', { created: true, tutorial: 'todo' }), ['create', 'welcome', 'tutorial']);
});

test('the character creator offers students, men and women, every one a real avatar', () => {
  assert.ok(CREATOR_AVATARS.length >= 6);
  assert.equal(new Set(CREATOR_AVATARS).size, CREATOR_AVATARS.length, 'no repeats');
  for (const i of CREATOR_AVATARS) assert.ok(AVATAR_OPTIONS[i], `avatar ${i}`);
  const women = CREATOR_AVATARS.filter((i) => AVATAR_OPTIONS[i].female);
  assert.ok(women.length >= 3, `${women.length} women`);
  assert.ok(CREATOR_AVATARS.length - women.length >= 3, 'and men');
  assert.ok(CREATOR_AVATARS.every((i) => /student|athlete/i.test(AVATAR_OPTIONS[i].name)), 'students only');
});

test('the map step says what the map really does', () => {
  assert.match(tutorialSteps(false).find((s) => s.id === 'map')!.how, /click/i);
  assert.match(tutorialSteps(true).find((s) => s.id === 'map')!.how, /tap/i);
});
