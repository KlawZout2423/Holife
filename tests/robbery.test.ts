// The Kwasahey boy and the campus guards (robbery.ts): when a robbery may start, the ways it can end, the money taken
// exactly once (never more than you have), and what reporting it to the guards does.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Robbery, ROBBERY, type Purse } from '../src/robbery.ts';

function purse(pesewas: number): Purse & { pesewas: number } {
  return {
    pesewas,
    spend(p) {
      if (p > this.pesewas) return false;
      this.pesewas -= p;
      return true;
    },
    receive(p) {
      this.pesewas += p;
    },
  };
}
const me = { x: 0, z: 0 };
const far = { x: 30, z: 0 };
const NIGHT = 22;

/** A robbery that has started at night in a quiet spot, him already up to you. */
function face(cash = 4000) {
  const r = new Robbery();
  const p = purse(cash);
  assert.ok(r.tryStart(NIGHT, me, far, 0, () => 0));
  r.step(0.1, NIGHT, me, { x: 1.5, z: 0 }, p);
  assert.equal(r.phase, 'demand');
  return { r, p };
}

test('he only tries it at night, out of sight of others, never beside you, and not again for a while', () => {
  const r = new Robbery();
  assert.equal(r.tryStart(12, me, far, 0, () => 0), false, 'by day');
  assert.equal(r.tryStart(NIGHT, me, far, ROBBERY.witnesses + 1, () => 0), false, 'people about');
  assert.equal(r.tryStart(NIGHT, me, { x: 10, z: 0 }, 0, () => 0), false, 'too near you to appear');
  assert.equal(r.tryStart(NIGHT, me, far, 0, () => 0.99), false, 'not every night');
  assert.equal(r.tryStart(NIGHT, me, far, 0, () => 0), true);
  assert.equal(r.phase, 'approach');
  assert.equal(r.tryStart(NIGHT, me, far, 0, () => 0), false, 'one at a time');
});

test('hand it over (Y): he takes half your cash, at most GH₵30, once, and runs', () => {
  const { r, p } = face(4000);
  r.answer('comply', p);
  r.answer('comply', p);
  for (let k = 0; k < 10; k++) r.step(0.1, NIGHT, me, { x: 1.5, z: 0 }, p);
  assert.equal(p.pesewas, 4000 - 2000, 'half of GH₵40, taken once');
  assert.equal(r.phase, 'fleeing');
  const rich = face(20000);
  rich.r.answer('comply', rich.p);
  assert.equal(rich.p.pesewas, 20000 - ROBBERY.most);
  const broke = face(0);
  broke.r.answer('comply', broke.p);
  assert.equal(broke.p.pesewas, 0, 'never below nothing');
  assert.equal(broke.r.incidents[0].taken, 0);
});

test('push him off (X) or get away and he gets nothing; stall too long and he takes it', () => {
  const pushed = face();
  pushed.r.answer('push', pushed.p);
  assert.equal(pushed.p.pesewas, 4000);
  assert.equal(pushed.r.incidents[0].outcome, 'fought off');
  const ran = face();
  ran.r.step(0.1, NIGHT, { x: -ROBBERY.escape - 1, z: 0 }, { x: 1.5, z: 0 }, ran.p);
  assert.equal(ran.r.incidents[0].outcome, 'escaped');
  assert.equal(ran.p.pesewas, 4000);
  const slow = face();
  for (let t = 0; t < ROBBERY.demand + 1; t += 0.5) slow.r.step(0.5, NIGHT, me, { x: 1.5, z: 0 }, slow.p);
  assert.equal(slow.r.incidents[0].outcome, 'robbed');
  assert.equal(slow.p.pesewas, 2000);
});

test('after it, he is gone for good once out of sight, and the next one waits the cooldown', () => {
  const { r, p } = face();
  r.answer('push', p);
  r.step(0.1, NIGHT, me, { x: ROBBERY.gone + 1, z: 0 }, p);
  assert.equal(r.phase, 'none');
  assert.equal(r.tryStart(NIGHT + ROBBERY.cooldown / 2, me, far, 0, () => 0), false, 'too soon');
  assert.equal(r.tryStart(NIGHT + ROBBERY.cooldown + 0.1, me, far, 0, () => 0), true);
});

test('reported to the guards in time, a robber somebody saw is caught and the money comes back once; else he is lost', () => {
  const { r, p } = face(4000);
  r.incidents; // the record
  r.answer('comply', p);
  r.witnessed(1);
  assert.equal(r.report(NIGHT + 0.5, p), 'caught');
  assert.equal(r.report(NIGHT + 0.5, p), null, 'nothing left to report');
  assert.equal(p.pesewas, 4000, 'returned');
  const unseen = face(4000);
  unseen.r.answer('comply', unseen.p);
  assert.equal(unseen.r.report(NIGHT + 0.5, unseen.p), 'lost', 'nobody saw him');
  const late = face(4000);
  late.r.witnessed(2);
  late.r.answer('comply', late.p);
  assert.equal(late.r.report(NIGHT + ROBBERY.report + 0.5, late.p), 'lost', 'too late');
  assert.equal(late.p.pesewas, 2000);
  const ids = [r, unseen.r, late.r].map((x) => x.incidents[0].id);
  assert.equal(new Set(ids).size, 3, 'every incident has its own id');
});
