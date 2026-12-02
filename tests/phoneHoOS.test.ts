import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupPhoneSections, hoZoneName, type PhoneSection } from '../src/ui/phone.ts';

test('groupPhoneSections routes sections into HoOS 4 apps', () => {
  const sections: PhoneSection[] = [
    { title: 'Today · 09:00', rows: [['CS 101', 'Afeti']] },
    { title: 'Semester', rows: [['Lectures attended', '1 of 5'], { bar: 0.2 }] },
    { title: 'Friends', rows: [['Ama', '❤️❤️🤍']] },
    { title: 'HTU Bus Line', rows: [['Next', '09:30']] },
    { title: 'Money', rows: [['Cash', 'GH₵ 150.00']] },
    { title: 'Achievements · 1 of 4', rows: [['🏆 First Fare', 'Carried one']] },
  ];
  const g = groupPhoneSections(sections);
  assert.deepEqual(g.campus.map((s) => s.title), ['Today · 09:00', 'Semester', 'HTU Bus Line']);
  assert.deepEqual(g.momo.map((s) => s.title), ['Money']);
  assert.deepEqual(g.circle.map((s) => s.title), ['Friends']);
  assert.deepEqual(g.badges.map((s) => s.title), ['Achievements · 1 of 4']);
});

test('hoZoneName identifies key Ho and HTU areas', () => {
  assert.equal(hoZoneName(0, -40), 'HTU Campus');
  assert.equal(hoZoneName(1, 20), 'HTU Main Gate');
  assert.equal(hoZoneName(7.3, 156.9), 'Nogora Junction');
  assert.equal(hoZoneName(12, 320), 'Poly Road');
  assert.equal(hoZoneName(100.1, -1192.4), 'Mirage');
  assert.equal(hoZoneName(258, 1392), 'UHAS');
});
