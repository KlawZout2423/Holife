// The server's side of emotes and voice: relaying waves to everyone, voice signals to one player only, the voice
// flag in snapshots, and refusing anything malformed or flooding.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createMultiplayerServer } from '../server/server.ts';
import type { ServerMessage } from '../src/network/protocol.ts';
import { RTC_BURST } from '../src/network/socialProtocol.ts';

type Msg = ServerMessage;

/** A test client that keeps every message from the start, so none is missed before a test waits for it. */
function client(port: number) {
  const ws = new WebSocket(`ws://localhost:${port}`);
  const seen: Msg[] = [];
  const waiters: { match: (m: Msg) => boolean; resolve: (m: Msg) => void }[] = [];
  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString()) as Msg;
    seen.push(msg);
    for (let i = waiters.length - 1; i >= 0; i--) if (waiters[i].match(msg)) waiters.splice(i, 1)[0].resolve(msg);
  });
  return {
    seen,
    next(match: (m: Msg) => boolean, what: string, ms = 2000): Promise<Msg> {
      const had = seen.find(match);
      if (had) return Promise.resolve(had);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out waiting for ${what}`)), ms);
        waiters.push({ match, resolve: (m) => (clearTimeout(timer), resolve(m)) });
      });
    },
    send(msg: unknown) {
      ws.send(JSON.stringify(msg));
    },
    close: () =>
      new Promise<void>((resolve) => {
        if (ws.readyState === WebSocket.CLOSED) return resolve();
        ws.once('close', () => resolve());
        ws.close();
      }),
  };
}

const STATE = { type: 'state', x: 1, y: 0, z: -20, yaw: 0, speed: 0, gait: 'idle', seated: false };
const is = (type: string, extra: (m: any) => boolean = () => true) => (m: Msg) => m.type === type && extra(m);

/** Two players who have both sent a position (so each is announced to the other). */
async function pair() {
  const server = createMultiplayerServer({ port: 0, tickRate: 30 });
  const port = (server.wss.address() as { port: number }).port;
  const a = client(port);
  const b = client(port);
  const idA = ((await a.next(is('welcome'), 'welcome A')) as any).id as string;
  const idB = ((await b.next(is('welcome'), 'welcome B')) as any).id as string;
  a.send(STATE);
  b.send({ ...STATE, x: 3 });
  await a.next(is('player_joined', (m) => m.id === idB), 'B announced to A');
  await b.next(is('player_joined', (m) => m.id === idA), 'A announced to B');
  const done = async () => {
    await Promise.all([a.close(), b.close()]);
    server.close();
  };
  return { a, b, idA, idB, done };
}

test('an emote reaches the others (not the sender), aimed at whoever it names', async () => {
  const { a, b, idA, idB, done } = await pair();
  try {
    a.send({ type: 'emote', emote: 'wave', target: idB });
    const got = (await b.next(is('emote'), 'the wave at B')) as any;
    assert.deepEqual(got, { type: 'emote', id: idA, emote: 'wave', target: idB });
    b.send({ type: 'emote', emote: 'clap' });
    const plain = (await a.next(is('emote'), 'the clap at A')) as any;
    assert.equal(plain.emote, 'clap');
    assert.equal('target' in plain, false);
    // A never got its own wave back (the clap from B was A's first emote).
    assert.equal(a.seen.filter((m) => m.type === 'emote').length, 1);
  } finally {
    await done();
  }
});

test('unknown emotes, bad targets and emote floods are dropped', async () => {
  const { a, b, done } = await pair();
  try {
    a.send({ type: 'emote', emote: 'moonwalk' });
    a.send({ type: 'emote', emote: 'toString' });
    a.send({ type: 'emote', emote: 'heart', target: '<b>x</b>' });
    for (let i = 0; i < 10; i++) a.send({ type: 'emote', emote: 'laugh' });
    a.send({ type: 'chat', text: 'fence' }); // arrives at B after everything above
    await b.next(is('chat', (m) => m.text === 'fence'), 'the fence');
    const emotes = b.seen.filter((m) => m.type === 'emote') as any[];
    assert.ok(emotes.every((m) => m.emote === 'heart' || m.emote === 'laugh'));
    const heart = emotes.find((m) => m.emote === 'heart');
    assert.ok(heart && !('target' in heart), 'a bad target is dropped, not the emote');
    assert.ok(emotes.length <= 5, `flood limit: got ${emotes.length}`);
  } finally {
    await done();
  }
});

test('joining voice shows in the snapshots the others get', async () => {
  const { a, b, idA, done } = await pair();
  try {
    a.send({ type: 'voice', on: true });
    await b.next(is('snapshot', (m) => m.players[idA]?.voice === true), 'A in voice');
    a.send({ type: 'voice', on: false });
    await b.next(is('snapshot', (m) => m.players[idA]?.voice === false), 'A out of voice');
  } finally {
    await done();
  }
});

test('a voice signal goes to the one player it names, stamped with who sent it, rebuilt clean', async () => {
  const { a, b, idA, idB, done } = await pair();
  try {
    // A real Chrome offer is 2-3 KB; this one is bigger, to be sure the size limit leaves room.
    const sdp = 'v=0\r\n' + 'a=x\r\n'.repeat(1200);
    a.send({ type: 'rtc', to: idB, data: { sdp: { type: 'offer', sdp }, junk: 1 } });
    const got = (await b.next(is('rtc'), 'the offer at B')) as any;
    assert.deepEqual(got, { type: 'rtc', from: idA, data: { sdp: { type: 'offer', sdp } } });
    b.send({ type: 'rtc', to: idA, data: { candidate: { candidate: 'candidate:1 1 udp 2 10.0.0.2 5000 typ host', sdpMid: '0', sdpMLineIndex: 0 } } });
    const cand = (await a.next(is('rtc'), 'the candidate at A')) as any;
    assert.equal(cand.from, idB);
    assert.equal(cand.data.candidate.sdpMid, '0');
  } finally {
    await done();
  }
});

test('voice signals that are malformed, aimed at nobody or at yourself, or flooding are dropped', async () => {
  const { a, b, idA, idB, done } = await pair();
  try {
    a.send({ type: 'rtc', to: idB, data: { sdp: { type: 'rollback', sdp: 'x' } } });
    a.send({ type: 'rtc', to: 'p_999_nobody', data: { bye: true } });
    a.send({ type: 'rtc', to: idA, data: { bye: true } });
    a.send({ type: 'rtc', data: { bye: true } });
    const flood = RTC_BURST + 60;
    for (let i = 0; i < flood; i++) a.send({ type: 'rtc', to: idB, data: { candidate: { candidate: `c${i}` } } });
    a.send({ type: 'chat', text: 'fence' });
    await b.next(is('chat', (m) => m.text === 'fence'), 'the fence');
    await a.next(is('chat', (m) => m.text === 'fence'), 'the fence at A');
    const atB = b.seen.filter((m) => m.type === 'rtc') as any[];
    assert.ok(atB.every((m) => 'candidate' in m.data), 'only the well-formed candidates got through');
    assert.ok(atB.length >= RTC_BURST && atB.length < flood, `flood limit: got ${atB.length} of ${flood}`);
    assert.equal(a.seen.filter((m) => m.type === 'rtc').length, 0, 'nothing bounced back to the sender');
  } finally {
    await done();
  }
});
