// What the vendors sell (trade.ts): every kind of stall has goods priced in cedis, buying pays exactly once, stock runs
// out and comes back the next day, and a closed stall or an empty pocket sells nothing.
// Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GOODS, Stock, isOpen } from '../src/trade.ts';
import { STALL_NAMES } from '../src/tradeGame.ts';

const KINDS = ['kiosk', 'umbrella', 'produce', 'food', 'grill', 'chop bar', 'drinking spot'] as const;

function wallet(pesewas: number) {
  return { pesewas, spend(p: number) { if (p > this.pesewas) return false; this.pesewas -= p; return true; } };
}

test('every kind of stall sells something, each thing once, at a price in pesewas', () => {
  for (const k of KINDS) {
    const list = GOODS[k];
    assert.ok(list.length >= 2, k);
    assert.equal(new Set(list.map((g) => g.id)).size, list.length, `${k}: one of each`);
    for (const g of list) assert.ok(Number.isInteger(g.price) && g.price > 0 && g.price <= 10000, `${g.name}: ${g.price}`);
  }
});

test('buying pays once, takes one off the stock, and says no when it is gone, shut, or you cannot pay', () => {
  const s = new Stock('kiosk', 1, () => 0);
  const item = GOODS.kiosk[0];
  const w = wallet(item.price * 10);
  const left = s.left(item.id);
  assert.equal(s.buy(item.id, w, 10), 'bought');
  assert.equal(w.pesewas, item.price * 9);
  assert.equal(s.left(item.id), left - 1);
  while (s.left(item.id) > 0) s.buy(item.id, w, 10);
  const before = w.pesewas;
  assert.equal(s.buy(item.id, w, 10), 'sold out');
  assert.equal(w.pesewas, before, 'nothing paid for nothing');
  assert.equal(new Stock('kiosk', 1, () => 0).buy(item.id, w, 3), 'closed', 'at 3 am');
  assert.equal(new Stock('kiosk', 1, () => 0).buy(item.id, wallet(item.price - 1), 10), 'short');
  s.restock(2);
  assert.ok(s.left(item.id) > 0, 'restocked the next day');
});

test('the produce shop sells local produce under its own shop name', () => {
  const ids = GOODS.produce.map((g) => g.id);
  for (const id of ['tomatoes', 'onions', 'peppers', 'plantains']) assert.ok(ids.includes(id), `no ${id} in the produce shop`);
  assert.match(STALL_NAMES.produce, /produce/i);
  assert.ok(isOpen('produce', 12) && !isOpen('produce', 2), 'produce shop hours');
});

test('the chop bar and the drinking spot keep their own hours', () => {
  assert.ok(isOpen('chop bar', 12) && !isOpen('chop bar', 23));
  assert.ok(isOpen('drinking spot', 21) && !isOpen('drinking spot', 8));
});
