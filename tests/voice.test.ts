// Proximity voice: which links to open and close, who calls whom, the microphone messages, and the signal rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planLinks, isCaller, describeMicError, VOICE_RANGE, VOICE_DROP, MAX_LINKS, type VoicePeer } from '../src/network/voice.ts';
import { cleanRtc, MAX_SDP } from '../src/network/socialProtocol.ts';

const peer = (id: string, x: number, voice = true): VoicePeer => ({ id, x, y: 0, z: 0, voice });
const me = { x: 0, z: 0 };

test('links open to voice users in range, and not to those out of it or not in voice', () => {
  const plan = planLinks(me, [peer('near', 10), peer('edge', VOICE_RANGE), peer('far', VOICE_RANGE + 1), peer('quiet', 5, false)], new Set());
  assert.deepEqual(plan.open.sort(), ['edge', 'near']);
  assert.deepEqual(plan.close, []);
});

test('a link stays open past the opening range until the drop range (no flapping at the edge)', () => {
  const between = (VOICE_RANGE + VOICE_DROP) / 2;
  assert.deepEqual(planLinks(me, [peer('a', between)], new Set()).open, []);
  assert.deepEqual(planLinks(me, [peer('a', between)], new Set(['a'])), { open: [], close: [] });
  assert.deepEqual(planLinks(me, [peer('a', VOICE_DROP + 0.5)], new Set(['a'])).close, ['a']);
});

test('links close for people who left the game or left voice', () => {
  const plan = planLinks(me, [peer('stays', 3), peer('muted-out', 3, false)], new Set(['stays', 'gone', 'muted-out']));
  assert.deepEqual(plan.close.sort(), ['gone', 'muted-out']);
});

test('at most MAX_LINKS, the nearest ones', () => {
  const crowd = Array.from({ length: MAX_LINKS + 4 }, (_, i) => peer(`p${i}`, 2 + i));
  const plan = planLinks(me, crowd, new Set());
  assert.equal(plan.open.length, MAX_LINKS);
  assert.ok(!plan.open.includes(`p${MAX_LINKS}`));
  // Somebody walking up closer than the furthest link takes its place.
  const linked = new Set(plan.open);
  const swap = planLinks(me, [...crowd, peer('newcomer', 1)], linked);
  assert.deepEqual(swap.open, ['newcomer']);
  assert.deepEqual(swap.close, [`p${MAX_LINKS - 1}`]);
});

test('of any two players exactly one calls the other', () => {
  const ids = ['p_1_aaaaa', 'p_2_zzzzz', 'p_10_bbbbb', 'p_9_c'];
  for (const a of ids) for (const b of ids) if (a !== b) assert.notEqual(isCaller(a, b), isCaller(b, a), `${a} / ${b}`);
});

test('microphone problems are explained, and http is named as the cause when it is', () => {
  assert.match(describeMicError({ name: 'NotAllowedError' }, false), /https/);
  assert.match(describeMicError({ name: 'NotAllowedError' }, true), /blocked/i);
  assert.match(describeMicError({ name: 'NotFoundError' }, true), /No microphone/);
  assert.match(describeMicError(new Error('x'), true), /hear people/);
  assert.match(describeMicError(null, true), /hear people/);
});

test('signals are rebuilt from only the fields WebRTC uses', () => {
  assert.deepEqual(cleanRtc({ bye: true, extra: 1 }), { bye: true });
  assert.deepEqual(cleanRtc({ sdp: { type: 'offer', sdp: 'v=0', evil: 1 }, more: 2 }), { sdp: { type: 'offer', sdp: 'v=0' } });
  assert.deepEqual(cleanRtc({ candidate: { candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host', sdpMid: '0', sdpMLineIndex: 0, usernameFragment: 'x' } }), {
    candidate: { candidate: 'candidate:1 1 udp 1 1.2.3.4 5 typ host', sdpMid: '0', sdpMLineIndex: 0 },
  });
  assert.deepEqual(cleanRtc({ candidate: { candidate: 'c' } }), { candidate: { candidate: 'c', sdpMid: null, sdpMLineIndex: null } });
});

test('malformed or oversized signals are refused', () => {
  assert.equal(cleanRtc(null), null);
  assert.equal(cleanRtc('bye'), null);
  assert.equal(cleanRtc({ bye: 'yes' }), null);
  assert.equal(cleanRtc({ sdp: { type: 'pranswer', sdp: 'v=0' } }), null);
  assert.equal(cleanRtc({ sdp: { type: 'offer', sdp: '' } }), null);
  assert.equal(cleanRtc({ sdp: { type: 'offer', sdp: 'x'.repeat(MAX_SDP + 1) } }), null);
  assert.equal(cleanRtc({ candidate: { candidate: 5 } }), null);
  assert.equal(cleanRtc({ candidate: { candidate: 'c', sdpMLineIndex: -1 } }), null);
  assert.equal(cleanRtc({ candidate: { candidate: 'c', sdpMLineIndex: 1.5 } }), null);
  assert.equal(cleanRtc({ candidate: { candidate: 'c', sdpMid: 7 } }), null);
  assert.equal(cleanRtc({}), null);
});
