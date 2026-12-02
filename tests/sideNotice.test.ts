import test from 'node:test';
import assert from 'node:assert/strict';
import { SIDE_NOTICE_GAP_MS, sideNoticeAllowed } from '../src/ui/sideNotice.ts';
import { roomRows } from '../src/ui/roomModal.ts';

test('side notices keep a gap so they never fill the edge of the screen', () => {
  assert.equal(sideNoticeAllowed(10_000, null), true);
  assert.equal(sideNoticeAllowed(10_000 + SIDE_NOTICE_GAP_MS - 1, 10_000), false);
  assert.equal(sideNoticeAllowed(10_000 + SIDE_NOTICE_GAP_MS, 10_000), true);
  assert.equal(sideNoticeAllowed(Number.NaN, null), false);
});

test('room rows show monthly prices and lock what the wallet cannot pay', () => {
  const poor = roomRows(0);
  assert.equal(poor.length, 3);
  assert.ok(poor.every((r) => !r.affordable));
  assert.match(poor[0].priceLabel, /GH₵/);

  const rich = roomRows(55_000);
  assert.deepEqual(rich.map((r) => r.affordable), [true, true, true]);
  assert.equal(rich[1].lifestyle, 'comfortable');
});
