// Waving at people, emote keys, how overhead bubbles size and last, and the emote message rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { greetTarget, emoteForKey, overheadScale, sayDuration, formatDistance, GREET_RANGE } from '../src/ui/social.ts';
import { EMOTE_IDS, EMOTES, cleanEmote, cleanId, TokenBucket } from '../src/network/socialProtocol.ts';
import { GESTURE_ORDER } from '../src/character.ts';

const person = (id: string, x: number, z: number) => ({ id, x, z });

test('waves at the nearest person in front within reach', () => {
  // yaw 0 faces -Z.
  const me = { x: 0, z: 0, yaw: 0 };
  const ahead = person('ahead', 0, -2);
  const nearer = person('nearer', 0.5, -1.2);
  assert.equal(greetTarget(me, [ahead, nearer]), nearer);
  assert.equal(greetTarget(me, [ahead]), ahead);
});

test('nobody behind you, beside-and-behind, or out of reach gets waved at', () => {
  const me = { x: 0, z: 0, yaw: 0 };
  assert.equal(greetTarget(me, [person('behind', 0, 2)]), null);
  assert.equal(greetTarget(me, [person('back-left', -1.5, 1)]), null);
  assert.equal(greetTarget(me, [person('far', 0, -(GREET_RANGE + 0.1))]), null);
  // About 60 degrees to the side still counts as in front.
  assert.equal(greetTarget(me, [person('side', 1.7, -1)])?.id, 'side');
});

test('the wave follows the way you face', () => {
  // yaw PI/2 faces -X.
  const me = { x: 10, z: 5, yaw: Math.PI / 2 };
  assert.equal(greetTarget(me, [person('west', 8, 5), person('east', 12, 5)])?.id, 'west');
});

test('somebody standing right on you can be waved at whichever way you face', () => {
  assert.equal(greetTarget({ x: 0, z: 0, yaw: 0 }, [person('close', 0.1, 0.2)])?.id, 'close');
});

test('number keys pick the emotes in order, 0 the tenth; other keys pick none', () => {
  assert.equal(emoteForKey('Digit1'), EMOTE_IDS[0]);
  assert.equal(emoteForKey('Numpad3'), EMOTE_IDS[2]);
  assert.equal(emoteForKey('Digit9'), EMOTE_IDS[8]);
  assert.equal(emoteForKey('Digit0'), EMOTE_IDS[9]);
  assert.equal(emoteForKey('Numpad0'), EMOTE_IDS[9]);
  assert.ok(EMOTE_IDS.length <= 10, `every emote needs a key: ${EMOTE_IDS.length}`);
  assert.equal(emoteForKey('KeyW'), null);
});

test('every emote has an emoji, a label and words for "X ___ you"', () => {
  for (const id of EMOTE_IDS) {
    const e = EMOTES[id];
    assert.ok(e.emoji && e.label && e.past, id);
  }
});

test('dance, taunt, shadowbox and play dead move the body: each names a clip in the Mixamo bundle', () => {
  for (const id of ['dance', 'taunt', 'box', 'dead'] as const) {
    const g = EMOTES[id].gesture;
    assert.ok(g && (GESTURE_ORDER as readonly string[]).includes(g), `${id}: ${g}`);
  }
  assert.equal(EMOTES.dead.hold, true, 'play dead stays down until you move');
  assert.equal(EMOTES.wave.move, 'Wave', "an avatar with its own wave uses it");
  assert.equal(EMOTES.dance.move, 'Dance', 'and its own dance');
  assert.equal(EMOTES.thumbs.gesture, undefined, 'the face emotes stay bubbles');
});

test('overhead things are full size up close and never vanish into a dot', () => {
  assert.equal(overheadScale(2), 1);
  assert.equal(overheadScale(8), 1);
  assert.ok(overheadScale(12) < 1 && overheadScale(12) > 0.55);
  assert.equal(overheadScale(200), 0.55);
  assert.equal(overheadScale(0), 1);
});

test('a longer line stays up longer, within 4 to 12 seconds', () => {
  assert.equal(sayDuration(''), 4000);
  assert.ok(sayDuration('hello there') > sayDuration('hi'));
  assert.equal(sayDuration('x'.repeat(500)), 12_000);
});

test('distances read as whole metres', () => {
  assert.equal(formatDistance(3.4), '3 m');
  assert.equal(formatDistance(119.6), '120 m');
});

test('only known emotes get through; prototype names do not', () => {
  assert.equal(cleanEmote('wave'), 'wave');
  assert.equal(cleanEmote('dance'), 'dance');
  assert.equal(cleanEmote('moonwalk'), null);
  assert.equal(cleanEmote('toString'), null);
  assert.equal(cleanEmote('__proto__'), null);
  assert.equal(cleanEmote(3), null);
});

test('player ids are short plain words', () => {
  assert.equal(cleanId('p_12_ab3cd'), 'p_12_ab3cd');
  assert.equal(cleanId(''), null);
  assert.equal(cleanId('a b'), null);
  assert.equal(cleanId('<script>'), null);
  assert.equal(cleanId('x'.repeat(65)), null);
  assert.equal(cleanId(null), null);
});

test('a token bucket allows a burst, then refills one at a time', () => {
  const b = new TokenBucket(3, 1000, 0);
  assert.ok(b.take(0) && b.take(0) && b.take(0));
  assert.equal(b.take(10), false);
  assert.equal(b.take(999), false);
  assert.equal(b.take(1000), true);
  assert.equal(b.take(1001), false);
  // A long rest refills to the burst, not beyond it.
  assert.ok(b.take(60_000) && b.take(60_000) && b.take(60_000));
  assert.equal(b.take(60_000), false);
});
