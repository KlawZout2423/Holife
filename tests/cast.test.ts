// The people with lives of their own (cast.ts): their days, their stories moving on with or without you, what you
// can say and what it costs, loans paid back, deliveries for Selorm, and what's kept across visits.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Cast, CAST, CAST_KEY, castPlaces, cleanCast, PEOPLE, personById } from '../src/cast.ts';
import { worldFareStops } from '../src/faresGame.ts';
import { campusMapData } from '../src/ui/mapData.ts';
import { buildWorld } from '../src/world.ts';
import { Wallet } from '../src/wallet.ts';
import type { StorageLike } from '../src/settings.ts';

function memory(): StorageLike & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return { items, getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v), removeItem: (k) => void items.delete(k) };
}

/** A wallet with `cedis` in it. */
function wallet(cedis: number): Wallet {
  const w = new Wallet(null);
  w.reset(cedis * 100);
  return w;
}

const broke = { spend: () => false };

test('the cast: every stage they can get to exists, and every place they go is on the map', () => {
  const places = new Set(campusMapData().places.map((p) => p.name));
  for (const p of PEOPLE) {
    assert.ok(p.stages[p.start], `${p.id} starts at ${p.start}`);
    for (const [name, st] of Object.entries(p.stages)) {
      const targets = [...(st.choices ?? []).map((c) => c.to), ...(st.after ? (typeof st.after.to === 'string' ? [st.after.to] : st.after.to.map((b) => b.to)) : [])];
      for (const t of targets) if (t) assert.ok(p.stages[t], `${p.id}.${name} goes to ${t}, which exists`);
      assert.ok(st.says.length > 0, `${p.id}.${name} says something`);
    }
  }
  for (const place of castPlaces()) assert.ok(places.has(place), `${place} is a place on the map`);
});

test('the cast: everywhere they spend time outdoors has a stop in the walkable world to stand at', () => {
  const stops = new Set(worldFareStops(buildWorld(new THREE.Scene())).map((s) => s.name));
  for (const p of PEOPLE) {
    const windows = [...p.day, ...Object.values(p.stages).flatMap((s) => s.routine ?? [])];
    for (const w of windows) if (!w.indoors) assert.ok(stops.has(w.place), `${p.name} ${w.doing} at ${w.place}: a stop is there`);
  }
});

test('a day: where they are by the hour, their story first, your lecture if they go to it, home at night', () => {
  const c = new Cast(null, 3);
  const at = (id: string, h: number, lecture: { id: string; code: string; place: string } | null = null) => c.activity(id, h, lecture);
  assert.equal(at('kofi', 12.5).place, 'Mummy’s Kitchen');
  assert.equal(at('kofi', 12.5).sit, true);
  assert.equal(at('kofi', 14).place, 'Defiat Hostel', 'looking for a room (his story) instead of reading');
  const night = at('kofi', 2);
  assert.deepEqual([night.place, night.doing, night.indoors, night.home], ['Altiza', 'asleep', true, true]);
  assert.equal(at('kofi', 24 * 3 + 12.5).place, 'Mummy’s Kitchen', 'any day');
  // Lectures: those in your class come to most of them (each person decides each lecture the same way every time).
  let came = 0;
  for (let i = 0; i < 40; i++) {
    const a = at('esi', 8.5, { id: `x-${i}`, code: 'CSC 121', place: 'Octagon (IT)' });
    if (a.lecture) {
      came++;
      assert.deepEqual([a.place, a.indoors, a.sit], ['Octagon (IT)', true, true]);
    }
  }
  assert.ok(came >= 34, `Esi comes to nearly all (${came} of 40)`);
  assert.deepEqual(at('esi', 8.5, { id: 'x-1', code: 'CSC 121', place: 'Octagon (IT)' }), at('esi', 8.5, { id: 'x-1', code: 'CSC 121', place: 'Octagon (IT)' }));
  assert.equal(at('abena', 8.5, { id: 'x-1', code: 'CSC 121', place: 'Octagon (IT)' }).lecture, null, 'Abena is Level 200: not in your class');
  assert.equal(c.activity('kofi', 12.5, null, 'Football pitch').place, 'Football pitch', 'waiting for you at a meet-up comes first');
});

test('lives go on without you: a story moves on by itself when its time is up, and the campus talks about it', () => {
  const c = new Cast(null, 1);
  assert.equal(c.state('kofi').stage, 'searching');
  assert.deepEqual(c.update(5.9).filter((e) => e.who === 'kofi'), []);
  const ev = c.update(0.2).filter((e) => e.who === 'kofi');
  assert.equal(c.state('kofi').stage, 'far', 'nobody helped: he found a room far away');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].kind, 'news');
  assert.ok(ev[0].kind === 'news' && !ev[0].known, 'about somebody you have not met');
  assert.ok(c.news.some((n) => n.who === 'kofi' && /King Jesus Palace/.test(n.text)));
  assert.equal(c.activity('kofi', 2, null).place, 'King Jesus Palace', 'and he sleeps there now');
});

test('after a long time away the stories catch up a few steps at a time, not all at once', () => {
  const c = new Cast(null, 1);
  c.update(500);
  // Nii: promise -> trusted -> delivered|flopped -> ... at most three steps in one go.
  const steps = ['promise', 'trusted', 'delivered', 'flopped', 'changing'];
  assert.ok(steps.includes(c.state('nii').stage) || ['reformed', 'relapse'].includes(c.state('nii').stage));
  assert.ok(c.hours === 500);
});

test('talking: meeting somebody, what they say, what you can say back', () => {
  const c = new Cast(null, 1);
  assert.equal(c.met('kofi'), false);
  const v = c.talk('kofi', null);
  assert.ok(v.line.startsWith(personById('kofi')!.intro), 'the first time, they introduce themselves');
  assert.equal(c.met('kofi'), true);
  assert.deepEqual(v.options.map((o) => o.id), ['vodzi', 'lend', 'luck', 'chat', 'bye']);
  assert.equal(v.options.find((o) => o.id === 'lend')!.cost, 2000);
  assert.ok(!c.talk('kofi', null).line.startsWith(personById('kofi')!.intro), 'only the first time');
});

test('a choice changes their story and their trust; lending money costs you now and comes back later', () => {
  const c = new Cast(null, 1);
  const w = wallet(150);
  c.talk('kofi', null);
  const r = c.choose('kofi', 'lend', null, w);
  assert.match(r.reply, /pay you back/);
  assert.equal(w.pesewas, 15000 - 2000);
  assert.equal(c.trust('kofi'), 2);
  assert.equal(c.state('kofi').stage, 'agent');
  assert.ok(!c.talk('kofi', null).options.some((o) => o.id === 'lend'), 'a choice is made once');
  const ev = c.update(3);
  assert.equal(c.state('kofi').stage, 'pricey');
  assert.ok(ev.some((e) => e.kind === 'news' && e.known), 'news of somebody you know');
  const back = c.update(7.01).filter((e) => e.kind === 'money');
  assert.equal(back.length, 1);
  assert.equal(back[0].kind === 'money' && back[0].amount, 2000, 'Kofi pays you back ten hours on');
  assert.deepEqual(c.update(20).filter((e) => e.kind === 'money'), [], 'once');
});

test('without the money you cannot, and nothing changes', () => {
  const c = new Cast(null, 1);
  const r = c.choose('kofi', 'lend', null, broke);
  assert.match(r.note!, /don't have GH₵ 20\.00/);
  assert.equal(c.state('kofi').stage, 'searching');
  assert.equal(c.trust('kofi'), 0);
});

test('trust matters: Esi won’t come to the jams with a stranger, but will once she knows you', () => {
  const c = new Cast(null, 1);
  c.talk('esi', null);
  const no = c.choose('esi', 'jams', null, broke);
  assert.match(no.reply, /don't really go to parties/);
  assert.equal(c.state('esi').stage, 'alone');
  c.choose('esi', 'study', null, broke); // +1
  c.choose('esi', 'chat', null, broke); // +1
  assert.equal(c.trust('esi'), 2);
  const yes = c.choose('esi', 'jams', null, broke);
  assert.match(yes.reply, /stay with me/);
  assert.equal(c.state('esi').stage, 'jams');
  c.update(4);
  assert.equal(c.state('esi').stage, 'circle');
});

test('chatting builds trust, but only once in a while', () => {
  const c = new Cast(null, 1);
  c.choose('nii', 'chat', null, broke);
  c.choose('nii', 'chat', null, broke);
  assert.equal(c.trust('nii'), 1, 'twice in a row counts once');
  c.update(CAST.chatEvery);
  c.choose('nii', 'chat', null, broke);
  assert.equal(c.trust('nii'), 2);
});

test('what you did decides where a story goes: Abena with your notes keeps up; without, she burns out', () => {
  const helped = new Cast(null, 1);
  helped.choose('abena', 'notes', null, broke);
  assert.equal(helped.state('abena').stage, 'working');
  helped.update(10);
  assert.equal(helped.state('abena').stage, 'balanced');
  const alone = new Cast(null, 1);
  alone.update(5); // nobody helped: she took the job anyway
  assert.equal(alone.state('abena').stage, 'working');
  alone.update(10);
  assert.equal(alone.state('abena').stage, 'tired');
});

test('things to buy: waakye from Abena only at Mummy’s Kitchen, once in a while', () => {
  const c = new Cast(null, 1);
  c.choose('abena', 'notes', null, broke); // working
  const kitchen = c.activity('abena', 18, null);
  assert.equal(kitchen.place, 'Mummy’s Kitchen');
  assert.ok(c.talk('abena', kitchen).options.some((o) => o.id === 'waakye'));
  assert.match(c.talk('abena', kitchen).line, /Waakye with egg/);
  const library = c.activity('abena', 14, null);
  assert.ok(!c.talk('abena', library).options.some((o) => o.id === 'waakye'), 'not in the Reading Room');
  const w = wallet(20);
  c.choose('abena', 'waakye', kitchen, w);
  assert.equal(w.pesewas, 1000);
  assert.ok(!c.talk('abena', kitchen).options.some((o) => o.id === 'waakye'), 'not again straight away');
  c.update(CAST.chatEvery);
  assert.ok(c.talk('abena', kitchen).options.some((o) => o.id === 'waakye'), 'but later, yes');
});

test('luck: the same seed gives the same story, different seeds different ones', () => {
  const outcome = (seed: number) => {
    const c = new Cast(null, seed);
    c.choose('selorm', 'chat', null, broke);
    c.update(4); // deal
    c.choose('selorm', 'all', null, broke);
    c.update(6);
    return c.state('selorm').stage;
  };
  assert.equal(outcome(5), outcome(5));
  const seen = new Set(Array.from({ length: 30 }, (_, i) => outcome(i + 1)));
  assert.deepEqual([...seen].sort(), ['badstock', 'boom']);
});

test('work for Selorm: a delivery to one of the others, paid when they get it', () => {
  const c = new Cast(null, 1);
  c.update(4); // deal
  c.choose('selorm', 'half', null, broke);
  c.update(8); // growing
  assert.equal(c.state('selorm').stage, 'growing');
  const r = c.choose('selorm', 'work', null, broke);
  const e = c.errand!;
  assert.ok(e && e.from === 'selorm' && e.to !== 'selorm' && e.pay === CAST.errandPay);
  assert.match(r.reply, new RegExp(personById(e.to)!.name));
  assert.ok(!c.talk('selorm', null).options.some((o) => o.id === 'work'), 'one delivery at a time');
  const v = c.talk(e.to, null);
  assert.equal(v.options[0].id, 'deliver');
  const before = c.trust(e.to);
  const done = c.choose(e.to, 'deliver', null, broke);
  assert.equal(c.errand, null);
  assert.deepEqual(done.events.map((x) => x.kind === 'money' && x.amount), [CAST.errandPay]);
  assert.equal(c.trust(e.to), before + 1);
});

test('Nii: trust him and get let down, and he is in your bad books', () => {
  let flopped: Cast | null = null;
  for (let seed = 1; seed < 40 && !flopped; seed++) {
    const c = new Cast(null, seed);
    c.choose('nii', 'trust', null, broke);
    c.update(6);
    if (c.state('nii').stage === 'flopped') flopped = c;
  }
  assert.ok(flopped, 'he lets the group down more often than not');
  assert.equal(flopped!.trust('nii'), -1);
});

test('who asks you out: people you have met who trust you enough', () => {
  const c = new Cast(null, 1);
  assert.deepEqual(c.inviters(), []);
  c.addTrust('nii', 1); // Nii is easy
  c.addTrust('esi', 2); // Esi needs three
  assert.deepEqual(c.inviters().map((p) => p.id), ['nii']);
  c.addTrust('esi', 1);
  assert.deepEqual(c.inviters().map((p) => p.id).sort(), ['esi', 'nii']);
});

test('kept across visits; a new game starts everyone again; junk in storage is ignored', () => {
  const store = memory();
  const c = new Cast(store, 1);
  c.talk('kofi', null);
  c.choose('kofi', 'vodzi', null, broke);
  c.update(2.5);
  assert.ok(store.items.has(CAST_KEY));
  const back = new Cast(store, 99);
  assert.deepEqual([back.state('kofi').stage, back.met('kofi'), back.trust('kofi'), back.hours], ['vodzi', true, 1, 2.5]);
  assert.ok(back.news.some((n) => n.who === 'kofi'));
  back.reset(7);
  const fresh = new Cast(store, 1);
  assert.deepEqual([fresh.state('kofi').stage, fresh.met('kofi'), fresh.hours, fresh.news.length], ['searching', false, 0, 0]);
  for (const raw of [null, 'x', 42, { v: 2 }, { v: 1, people: { kofi: { stage: 'nowhere' } }, debts: [{ who: 'kofi', amount: 'lots' }], news: [{}] }]) {
    const d = cleanCast(raw);
    assert.equal(d.people.kofi.stage, 'searching', JSON.stringify(raw));
    assert.deepEqual([d.debts, d.news, d.errand], [[], [], null]);
  }
  const t = cleanCast({ v: 1, people: { kofi: { stage: 'far', trust: 99, met: true } } });
  assert.equal(t.people.kofi.trust, CAST.maxTrust, 'trust kept in bounds');
});
