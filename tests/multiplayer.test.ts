import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createMultiplayerServer } from '../server/server.ts';
import { cleanName, cleanState, cleanText, cleanModelIndex, cleanLook, MAX_MESSAGE_BYTES, MAX_NAME, type ServerMessage } from '../src/network/protocol.ts';
import { resolveServerUrl, DEFAULT_PRODUCTION_SERVER } from '../src/network/client.ts';

/**
 * A test client that records every message from the moment it is created, so nothing sent before a test starts
 * waiting is lost (the server's welcome can arrive before the test gets round to listening for it).
 */
function client(port: number) {
  const ws = new WebSocket(`ws://localhost:${port}`);
  const seen: ServerMessage[] = [];
  const waiters: { match: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] = [];
  ws.on('message', (data) => {
    const msg = JSON.parse(data.toString()) as ServerMessage;
    seen.push(msg);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].match(msg)) waiters.splice(i, 1)[0].resolve(msg);
    }
  });
  const opened = new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  return {
    ws,
    seen,
    opened,
    /** The first message (already received or still to come) that matches, or a rejection after `ms`. */
    next<T extends ServerMessage>(match: (m: ServerMessage) => m is T, what: string, ms = 2000): Promise<T> {
      const had = seen.find(match);
      if (had) return Promise.resolve(had as T);
      return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out waiting for ${what}`)), ms);
        waiters.push({ match, resolve: (m) => { clearTimeout(timer); resolve(m as T); } });
      });
    },
    send(msg: unknown) {
      ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
    },
    close() {
      return new Promise<void>((resolve) => {
        if (ws.readyState === WebSocket.CLOSED) return resolve();
        ws.once('close', () => resolve());
        ws.close();
      });
    },
  };
}

const isWelcome = (m: ServerMessage): m is Extract<ServerMessage, { type: 'welcome' }> => m.type === 'welcome';
const isSnapshot = (m: ServerMessage): m is Extract<ServerMessage, { type: 'snapshot' }> => m.type === 'snapshot';
const isChat = (m: ServerMessage): m is Extract<ServerMessage, { type: 'chat' }> => m.type === 'chat';
const isJoined = (m: ServerMessage): m is Extract<ServerMessage, { type: 'player_joined' }> => m.type === 'player_joined';
const isLeft = (m: ServerMessage): m is Extract<ServerMessage, { type: 'player_left' }> => m.type === 'player_left';

const STATE = { type: 'state', x: 10.5, y: 0, z: -25.2, yaw: 1.57, speed: 3.8, gait: 'jog', seated: false };

test('multiplayer server: connects, assigns ID, and exchanges state snapshots and chat', async () => {
  const server = createMultiplayerServer({ port: 0, tickRate: 30 });
  const port = (server.wss.address() as { port: number }).port;
  const a = client(port);
  const b = client(port);
  try {
    const welcomeA = await a.next(isWelcome, 'welcome to A');
    const welcomeB = await b.next(isWelcome, 'welcome to B');
    assert.ok(welcomeA.id.startsWith('p_'));
    assert.notEqual(welcomeA.id, welcomeB.id);

    a.send(STATE);
    const snap = await b.next(
      (m): m is Extract<ServerMessage, { type: 'snapshot' }> => isSnapshot(m) && m.players[welcomeA.id]?.x === 10.5,
      "a snapshot with A's position",
    );
    assert.equal(snap.players[welcomeA.id].gait, 'jog');

    a.send({ type: 'chat', text: 'Hello HTU campus!' });
    const chat = await b.next((m): m is Extract<ServerMessage, { type: 'chat' }> => isChat(m) && m.text === 'Hello HTU campus!', 'chat at B');
    assert.equal(chat.id, welcomeA.id);
    await a.next(isChat, 'the chat echoed back to A'); // the sender sees their own line too
  } finally {
    await Promise.all([a.close(), b.close()]);
    server.close();
  }
});

test('multiplayer server: a player is announced only once they have a position, and leaves cleanly', async () => {
  const server = createMultiplayerServer({ port: 0, tickRate: 30 });
  const port = (server.wss.address() as { port: number }).port;
  const a = client(port);
  const b = client(port);
  try {
    const welcomeA = await a.next(isWelcome, 'welcome to A');
    await b.next(isWelcome, 'welcome to B');
    // Before A sends a position, B's snapshots must not contain A (it would stand at the gate, 0,0).
    const early = await b.next(isSnapshot, 'a snapshot');
    assert.equal(early.players[welcomeA.id], undefined);
    a.send({ type: 'join', name: 'Kofi', modelIndex: 2 });
    a.send(STATE);
    const joined = await b.next(isJoined, 'player_joined for A');
    assert.equal(joined.id, welcomeA.id);
    assert.equal(joined.player.x, 10.5);
    assert.equal(joined.player.name, 'Kofi');
    assert.equal(joined.player.modelIndex, 2);
    await a.close();
    const left = await b.next(isLeft, 'player_left for A');
    assert.equal(left.id, welcomeA.id);
  } finally {
    await Promise.all([a.close(), b.close()]);
    server.close();
  }
});

test('multiplayer server: bad input is ignored instead of reaching other players', async () => {
  const server = createMultiplayerServer({ port: 0, tickRate: 30 });
  const port = (server.wss.address() as { port: number }).port;
  const a = client(port);
  const b = client(port);
  try {
    const welcomeA = await a.next(isWelcome, 'welcome to A');
    await b.next(isWelcome, 'welcome to B');
    a.send(STATE);
    await b.next(isJoined, 'player_joined for A');
    a.send('not json');
    a.send('null');
    a.send({ type: 'state', x: 'boom', y: 0, z: 0, yaw: 0, speed: 1, gait: 'jog' }); // dropped
    a.send({ type: 'state', x: 1e9, y: 0, z: 0, yaw: 0, speed: 1, gait: 'jog' }); // dropped: off the map
    a.send({ type: 'join', name: 'A\nB'.repeat(40), modelIndex: 1.5 }); // name cleaned, index refused
    a.send({ type: 'state', x: 3, y: 0, z: 4, yaw: 100, speed: 999, gait: 'teleport' });
    const snap = await b.next(
      (m): m is Extract<ServerMessage, { type: 'snapshot' }> => isSnapshot(m) && m.players[welcomeA.id]?.x === 3,
      'a snapshot with the cleaned state',
    );
    const p = snap.players[welcomeA.id];
    assert.equal(p.z, 4);
    assert.ok(Math.abs(p.yaw) <= Math.PI);
    assert.ok(p.speed <= 12);
    assert.equal(p.gait, 'idle');
    assert.equal(p.modelIndex, 0);
    assert.ok(p.name.length <= MAX_NAME && !p.name.includes('\n'), `name ${JSON.stringify(p.name)}`);
    assert.ok(a.ws.readyState === WebSocket.OPEN, 'the server keeps the connection');

    // Chat is limited to a burst of five lines.
    for (let i = 0; i < 12; i++) a.send({ type: 'chat', text: `line ${i}` });
    // A's pong means the server has handled all twelve; B's pong (asked for after that) comes down B's socket after
    // every chat line the server passed on to B.
    const isPong = (m: ServerMessage): m is Extract<ServerMessage, { type: 'pong' }> => m.type === 'pong';
    a.send({ type: 'ping', clientTime: 1 });
    await a.next(isPong, 'pong to A after the flood');
    b.send({ type: 'ping', clientTime: 2 });
    await b.next(isPong, 'pong to B');
    assert.equal(b.seen.filter(isChat).length, 5);
  } finally {
    await Promise.all([a.close(), b.close()]);
    server.close();
  }
});

test('multiplayer server: a message over the size limit closes that connection', async () => {
  const server = createMultiplayerServer({ port: 0, tickRate: 30 });
  const port = (server.wss.address() as { port: number }).port;
  const a = client(port);
  try {
    await a.next(isWelcome, 'welcome to A');
    const closed = new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('the server kept a connection that sent an oversized message')), 3000);
      a.ws.once('close', (code) => { clearTimeout(timer); resolve(code); });
    });
    a.send({ type: 'chat', text: 'x'.repeat(MAX_MESSAGE_BYTES + 100) });
    assert.equal(await closed, 1009); // "message too big"
  } finally {
    await a.close();
    server.close();
  }
});

test('protocol: cleaning names, avatar indices and states', () => {
  assert.equal(cleanName('  Ama\tSerwaa  '), 'Ama Serwaa');
  assert.equal(cleanName('‮evil'), 'evil');
  assert.equal(cleanName('   '), null);
  assert.equal(cleanName(42), null);
  assert.equal(cleanText('x'.repeat(500), 200).length, 200);
  assert.equal(cleanModelIndex(3), 3);
  assert.equal(cleanModelIndex(-1), null);
  assert.equal(cleanModelIndex(2.5), null);
  assert.equal(cleanModelIndex('2'), null);
  assert.equal(cleanState({ x: NaN, y: 0, z: 0, yaw: 0 }), null);
  assert.equal(cleanState({ x: 0, y: 0, z: 0 }), null);
  assert.deepEqual(cleanState({ x: 1, y: 0, z: 2, yaw: 0, speed: -3, gait: 'walk', seated: 'yes' }), {
    x: 1, y: 0, z: 2, yaw: 0, speed: 0, gait: 'walk', seated: false, ride: null,
  });

  // The lifestyle tag is optional: valid values pass, bad ones are dropped without adding a key.
  assert.equal(cleanState({ x: 0, y: 0, z: 0, yaw: 0, lifestyle: 'luxury' })?.lifestyle, 'luxury');
  assert.equal(cleanState({ x: 0, y: 0, z: 0, yaw: 0, lifestyle: 'royal' })?.lifestyle, undefined);
  assert.equal('lifestyle' in cleanState({ x: 0, y: 0, z: 0, yaw: 0, lifestyle: 'royal' })!, false);
  assert.equal('lifestyle' in cleanState({ x: 0, y: 0, z: 0, yaw: 0 })!, false);
});

test('a ride (the vehicle somebody drives) is checked like a position, and anything malformed is dropped', () => {
  const ride = { fleet: 'car', index: 1, x: 5, y: 0.1, z: 40, yaw: 7, pitch: 2, roll: -0.01, speed: 999, steer: 0.2, horn: true };
  const clean = cleanState({ x: 5, y: 0.4, z: 40, yaw: 0, seated: true, ride })!.ride!;
  assert.equal(clean.fleet, 'car');
  assert.equal(clean.index, 1);
  assert.ok(Math.abs(clean.yaw) <= Math.PI, 'the heading wrapped');
  assert.equal(clean.pitch, 0.5, 'tilts clamped');
  assert.equal(clean.speed, 80, 'speed clamped');
  assert.equal(clean.horn, true);

  const bike = cleanState({ x: 5, y: 0, z: 40, yaw: 0, ride: { ...ride, fleet: 'bike', index: 0, speed: -999, roll: -2 } })!.ride!;
  assert.equal(bike.fleet, 'bike', 'a motor ride passes the same validation');
  assert.equal(bike.index, 0);
  assert.equal(bike.speed, -80, 'still clamped');
  assert.equal(bike.roll, -0.5, 'still clamped');

  for (const bad of [{ ...ride, fleet: 'tank' }, { ...ride, index: -1 }, { ...ride, index: 1.5 }, { ...ride, index: 999 }, { ...ride, x: NaN }, { ...ride, z: 1e7 }, 'car', null]) {
    assert.equal(cleanState({ x: 5, y: 0, z: 40, yaw: 0, ride: bad })!.ride, null, JSON.stringify(bad));
  }
});

test("a player's look (outfits.ts code) passes the server only in its own short form", () => {
  assert.equal(cleanLook('1.11.1.1'), '1.11.1.1');
  assert.equal(cleanLook('0.0.7.0'), '0.0.7.0');
  for (const bad of [null, 7, '', 'red', '1.2.3', '1.2.3.4', '100.1.1.1', '1.1.1.1<script>', ' 1.1.1.1', {}]) {
    assert.equal(cleanLook(bad), null, String(bad));
  }
});

test('server URL selection priority: explicit url, env var, or production fallback', () => {
  // Explicit URL takes highest precedence
  assert.equal(resolveServerUrl('ws://my-custom-server:8080/ws'), 'ws://my-custom-server:8080/ws');
  assert.equal(resolveServerUrl('wss://custom.domain.com/ws'), 'wss://custom.domain.com/ws');

  // Without explicit URL or env, falls back to default Render production URL in non-dev environment
  assert.equal(DEFAULT_PRODUCTION_SERVER, 'wss://holife.onrender.com/ws');
  assert.equal(resolveServerUrl(), 'wss://holife.onrender.com/ws');
  assert.equal(resolveServerUrl(undefined), 'wss://holife.onrender.com/ws');
});
