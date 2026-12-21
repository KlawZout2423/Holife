// The driver's money (wallet.ts): cedis kept in pesewas, the owner's share of each fare under "work and pay" until
// the keke is paid off, and what survives a reload.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cedis, cleanWallet, START_CASH, Wallet, WALLET_KEY, WORK_AND_PAY } from '../src/wallet.ts';
import type { StorageLike } from '../src/settings.ts';

function memory(): StorageLike & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => void items.set(k, v),
    removeItem: (k) => void items.delete(k),
  };
}

test('cedis are written the Ghanaian way, to the pesewa', () => {
  assert.equal(cedis(0), 'GH₵ 0.00');
  assert.equal(cedis(450), 'GH₵ 4.50');
  assert.equal(cedis(12305), 'GH₵ 123.05');
});

test('work and pay: the owner takes a share of each fare, the tip is all yours', () => {
  const w = new Wallet(null);
  const r = w.takeFare(500, 100);
  const owner = Math.round(500 * WORK_AND_PAY.share);
  assert.equal(r.owner, owner);
  assert.equal(r.kept, 500 - owner + 100);
  assert.equal(w.pesewas, 500 - owner + 100);
  assert.equal(w.paidOwner, owner);
  assert.equal(w.trips, 1);
  assert.equal(w.owned, false);
});

test('the fare that pays the keke off pays only what is left, and after that every fare is all yours', () => {
  const w = new Wallet(null);
  // Pay it down to 50 pesewas short.
  let guard = 0;
  while (WORK_AND_PAY.price - w.paidOwner > 200 && guard++ < 10_000) w.takeFare(400, 0);
  const left = WORK_AND_PAY.price - w.paidOwner;
  assert.ok(left > 0 && left <= 200);
  const before = w.pesewas;
  const r = w.takeFare(1000, 0);
  assert.equal(r.owner, left, 'only what was still owed');
  assert.equal(r.nowOwned, true);
  assert.equal(w.owned, true);
  assert.equal(w.pesewas, before + 1000 - left);
  const again = w.takeFare(600, 50);
  assert.deepEqual([again.owner, again.kept, again.nowOwned], [0, 650, false]);
});

test('spending: only what you have', () => {
  const w = new Wallet(null);
  w.takeFare(1000, 0);
  const have = w.pesewas;
  assert.equal(w.spend(have + 1), false);
  assert.equal(w.pesewas, have);
  assert.equal(w.spend(100), true);
  assert.equal(w.pesewas, have - 100);
});

test('the wallet is saved and read back; a reset starts again from nothing', () => {
  const store = memory();
  const w = new Wallet(store);
  w.takeFare(700, 100);
  assert.ok(store.items.has(WALLET_KEY));
  const back = new Wallet(store);
  assert.deepEqual([back.pesewas, back.paidOwner, back.trips, back.owned], [w.pesewas, w.paidOwner, 1, false]);
  back.reset();
  const fresh = new Wallet(store);
  assert.deepEqual([fresh.pesewas, fresh.paidOwner, fresh.trips, fresh.owned], [0, 0, 0, false]);
});

test('anything odd in storage gives an empty wallet, never NaN or a negative balance', () => {
  for (const raw of [null, 'x', 42, { v: 2, pesewas: 5 }, { v: 1, pesewas: -5 }, { v: 1, pesewas: 'lots' }, { v: 1, pesewas: Infinity }]) {
    const w = cleanWallet(raw);
    assert.equal(w.pesewas, 0, JSON.stringify(raw));
    assert.equal(w.paidOwner, 0);
  }
  const ok = cleanWallet({ v: 1, pesewas: 1234.6, paidOwner: 99999999, trips: 3, tips: 2, owned: false });
  assert.equal(ok.pesewas, 1235, 'whole pesewas');
  assert.equal(ok.paidOwner, WORK_AND_PAY.price, 'never more than the price');
  assert.equal(ok.owned, true, 'paid in full means owned');
  const store = memory();
  store.setItem(WALLET_KEY, '{not json');
  assert.equal(new Wallet(store).pesewas, 0);
});

test('money from other than fares (a loan paid back, a delivery) comes in whole; a new game starts with GH₵ 150', () => {
  const w = new Wallet(null);
  w.receive(1234.4);
  w.receive(-50);
  w.receive(NaN);
  assert.equal(w.pesewas, 1234);
  w.reset(START_CASH);
  assert.deepEqual([w.pesewas, w.paidOwner, w.trips, w.owned], [15000, 0, 0, false]);
  assert.equal(START_CASH, 15000);
});

test('the wallet says when the money changes, so the cash card never shows an old amount', () => {
  const w = new Wallet(null);
  w.reset(START_CASH);
  let calls = 0;
  w.onChange = () => calls++;
  assert.equal(w.spend(2_000), true);
  assert.equal(calls, 1, 'paying dues');
  w.receive(500);
  assert.equal(calls, 2, 'pay received');
  w.takeFare(500, 0);
  assert.equal(calls, 3, 'a fare');
  assert.equal(w.spend(10_000_000), false);
  assert.equal(calls, 3, 'a payment that fails changes nothing');
  w.reset(0);
  assert.equal(calls, 4, 'a new game');
});
