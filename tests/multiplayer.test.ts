import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createMultiplayerServer } from '../server/server.ts';
import type { ServerMessage, ClientMessage } from '../src/network/protocol.ts';

test('multiplayer server: connects, assigns ID, and exchanges state snapshots', async () => {
  const server = createMultiplayerServer({ port: 0, tickRate: 30 });
  const port = (server.wss.address() as { port: number }).port;

  try {
    const ws1 = new WebSocket(`ws://localhost:${port}`);
    const ws2 = new WebSocket(`ws://localhost:${port}`);

    // Wait for ws1 open and welcome
    const welcome1 = await new Promise<ServerMessage>((resolve) => {
      ws1.on('message', function onMsg(data) {
        const msg = JSON.parse(data.toString()) as ServerMessage;
        if (msg.type === 'welcome') {
          ws1.off('message', onMsg);
          resolve(msg);
        }
      });
    });
    assert.equal(welcome1.type, 'welcome');
    if (welcome1.type !== 'welcome') throw new Error('Expected welcome');
    assert.ok(welcome1.id.startsWith('p_'));

    // Wait for ws2 open and welcome
    const welcome2 = await new Promise<ServerMessage>((resolve) => {
      ws2.on('message', function onMsg(data) {
        const msg = JSON.parse(data.toString()) as ServerMessage;
        if (msg.type === 'welcome') {
          ws2.off('message', onMsg);
          resolve(msg);
        }
      });
    });
    assert.equal(welcome2.type, 'welcome');
    if (welcome2.type !== 'welcome') throw new Error('Expected welcome');

    // ws1 sends state
    const stateMsg: ClientMessage = {
      type: 'state',
      x: 10.5,
      y: 0,
      z: -25.2,
      yaw: 1.57,
      speed: 3.8,
      gait: 'jog',
      seated: false,
    };
    ws1.send(JSON.stringify(stateMsg));

    // Wait for ws2 to receive snapshot containing ws1's state
    const receivedSnapshot = await new Promise<boolean>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for snapshot')), 2000);
      ws2.on('message', (data) => {
        const msg = JSON.parse(data.toString()) as ServerMessage;
        if (msg.type === 'snapshot' && msg.players[welcome1.id]) {
          const p1 = msg.players[welcome1.id];
          if (p1.x === 10.5 && p1.gait === 'jog') {
            clearTimeout(timeout);
            resolve(true);
          }
        }
      });
    });

    assert.ok(receivedSnapshot, 'Client 2 received synchronized state from Client 1');

    // ws1 sends a chat message
    ws1.send(JSON.stringify({ type: 'chat', text: 'Hello HTU campus!' }));

    // ws2 receives the chat broadcast
    const receivedChat = await new Promise<boolean>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for chat')), 2000);
      ws2.on('message', (data) => {
        const msg = JSON.parse(data.toString()) as ServerMessage;
        if (msg.type === 'chat' && msg.id === welcome1.id && msg.text === 'Hello HTU campus!') {
          clearTimeout(timeout);
          resolve(true);
        }
      });
    });

    assert.ok(receivedChat, 'Client 2 received chat message broadcast');

    await Promise.all([
      new Promise((res) => {
        ws1.once('close', res);
        ws1.close();
      }),
      new Promise((res) => {
        ws2.once('close', res);
        ws2.close();
      }),
    ]);
  } finally {
    server.close();
  }
});
