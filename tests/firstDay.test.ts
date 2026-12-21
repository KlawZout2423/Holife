import test from 'node:test';
import assert from 'node:assert/strict';
import { FirstDayStory, LEAD_HOLD_DURATION, TITLE_DURATION } from '../src/firstDay.ts';
import { DUES } from '../src/lifestyle.ts';
import type { StorageLike } from '../src/settings.ts';

function memStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
  };
}

test('FirstDayStory runs bus -> student directions -> office dues -> room -> class notice -> done', () => {
  const store = memStorage();
  const story = new FirstDayStory(store, () => 'Kojo');

  assert.equal(story.active, false);
  story.start('Octagon (IT)');
  assert.equal(story.state.stage, 'title');
  assert.equal(story.active, true);
  assert.equal(story.readyForLife, false);

  // Title fades into the first job: the bus run, before any campus errand.
  assert.equal(story.update(TITLE_DURATION, 20), 'bus_run');
  assert.equal(story.objective()?.title, 'First job · HTU bus run');

  // A rough run keeps the objective open; a safe one hands us to the student.
  assert.equal(story.onBusRunResult(false), null);
  assert.equal(story.state.busAttempts, 1);
  assert.equal(story.state.stage, 'bus_run');
  assert.equal(story.onBusRunResult(true, 3), 'senior_gate');
  assert.equal(story.state.busPassed, true);
  assert.equal(story.objective()?.title, 'Ask a student for directions');

  // Senior Kwame gives directions to the department.
  const gateDlg = story.dialogueFor('senior');
  assert.ok(gateDlg);
  assert.equal(gateDlg.choices.length, 2);
  const { nextStage: s1 } = story.pickChoice('senior', 'dept');
  assert.equal(s1, 'find_dept');
  assert.equal(story.objective()?.title, 'Find your department office');

  // Arriving at the office and confirming moves to the dues step, not straight to housing.
  assert.equal(story.onReachedDept(), 'confirm_reg');
  const clerkDlg = story.dialogueFor('clerk');
  assert.ok(clerkDlg);
  assert.match(clerkDlg.line, /Kojo/);
  const { nextStage: s2 } = story.pickChoice('clerk', 'confirm');
  assert.equal(s2, 'dues');
  assert.equal(story.state.duesPaid, false);
  assert.equal(story.payDues(DUES - 1).ok, false, 'short cash cannot pay the dues');
  assert.equal(story.state.stage, 'dues');
  assert.deepEqual(story.payDues(DUES), { ok: true, nextStage: 'housing_choice' });
  assert.equal(story.state.duesPaid, true);

  // The room modal's choice sets the trait and unlocks the next-day notice.
  assert.equal(story.pickChoice('senior', 'rooms').nextStage, null, 'talking about rooms does not skip paying');
  assert.equal(story.recordRoom('studio', 'comfortable'), 'lead_received');
  assert.equal(story.state.lifestyle, 'comfortable');
  assert.equal(story.state.leadUnlocked, true);
  assert.equal(story.objective()?.locked, true);
  assert.match(story.objective()?.sub ?? '', /studio/);
  assert.equal(story.readyForLife, true);

  // After LEAD_HOLD_DURATION, Chapter 01 finishes cleanly.
  assert.equal(story.update(LEAD_HOLD_DURATION, 50), 'done');
  assert.equal(story.active, false);

  // All of it persists across reload.
  const reloaded = new FirstDayStory(store, () => 'Kojo');
  assert.equal(reloaded.state.stage, 'done');
  assert.equal(reloaded.state.leadUnlocked, true);
  assert.equal(reloaded.state.duesPaid, true);
  assert.equal(reloaded.state.roomId, 'studio');
  assert.equal(reloaded.state.lifestyle, 'comfortable');
  assert.equal(reloaded.state.busPassed, true);
  assert.equal(reloaded.state.busAttempts, 2);
});

test('opening the phone before a room is chosen cannot skip the room choice', () => {
  const store = memStorage();
  const story = new FirstDayStory(store, () => 'Ama');
  story.start('Asogli Complex');
  story.update(0.1, 4); // close to the senior skips the title wait
  assert.equal(story.state.stage, 'bus_run');
  story.onBusRunResult(true);
  story.pickChoice('senior', 'where');
  story.onReachedDept();
  story.pickChoice('clerk', 'confirm');
  story.payDues(DUES + 12_000);
  assert.equal(story.state.stage, 'housing_choice');

  assert.equal(story.onPhoneOpened(), null, 'no room chosen yet');
  assert.equal(story.recordRoom('shared', 'plain'), 'lead_received');
  assert.equal(story.state.lifestyle, 'plain');
});

test('skip() and reset() manage Chapter 01 lifecycle', () => {
  const store = memStorage();
  const story = new FirstDayStory(store);
  story.start('Octagon (IT)');
  story.skip();
  assert.equal(story.state.stage, 'done');
  assert.equal(story.readyForLife, true);

  story.reset();
  assert.equal(story.state.stage, 'idle');
  assert.equal(story.state.leadUnlocked, false);
  assert.equal(story.state.duesPaid, false);
  assert.equal(story.state.lifestyle, 'plain');
});

test('Senior Kwame talks about the first job from the start, and how to get to the bus park', () => {
  const story = new FirstDayStory(memStorage(), () => 'Kofi');
  story.start('Ho Living office');
  const hello = story.dialogueFor('senior');
  assert.ok(hello, 'the first person you meet has something to say');
  assert.match(hello.line, /bus/i);
  assert.equal(story.update(TITLE_DURATION, 20), 'bus_run');
  const job = story.dialogueFor('senior');
  assert.ok(job);
  const how = job.choices.find((c) => c.id === 'how');
  assert.ok(how, 'you can ask how to get there');
  const { reply, nextStage } = story.pickChoice('senior', 'how');
  assert.match(reply, /keke/i);
  assert.match(reply, /\bH\b/);
  assert.equal(nextStage, null, 'asking the way does not skip the job');
  assert.equal(story.state.stage, 'bus_run');
});

test('Senior Kwame gives the real way to the desk when the game tells him where it is', () => {
  const way = 'up Poly Road past Nogora Junction, on your left';
  const story = new FirstDayStory(memStorage(), () => 'Kofi', { way });
  story.start('Ho Living office');
  story.update(TITLE_DURATION, 20);
  story.onBusRunResult(true, 3);
  assert.doesNotMatch(story.objective()?.sub ?? '', /HTU entrance/, 'Kwame waits on Poly Road, not at the gate');
  const { reply } = story.pickChoice('senior', 'where');
  assert.match(reply, /up Poly Road past Nogora Junction/);
  assert.doesNotMatch(reply, /through the gate/);
  assert.match(story.objective()?.sub ?? '', /Poly Road/);
});

test('an old save naming the desk the old way reads as the Ho Living office', () => {
  const store = memStorage();
  store.setItem('holife.firstday.v1', JSON.stringify({ stage: 'find_dept', deptName: 'HTU Admissions Desk · Ho Living' }));
  assert.equal(new FirstDayStory(store).state.deptName, 'Ho Living office');
});
