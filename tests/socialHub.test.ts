// The social hub hands every emote, ours and other players', to whoever acts it out on a body (main.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SocialHub, type SocialNet } from '../src/socialHub.ts';
import { SELF } from '../src/ui/social.ts';
import type { SocialClientMessage, SocialServerMessage } from '../src/network/socialProtocol.ts';

function fakeNet(): SocialNet & { sent: SocialClientMessage[] } {
  const sent: SocialClientMessage[] = [];
  const group = new THREE.Group();
  return {
    myId: 'me',
    connected: true,
    remotePlayers: new Map([['p2', { id: 'p2', name: 'Kofi', group }]]),
    sent,
    sendSocial(msg) {
      sent.push(msg);
      return true;
    },
    onSocial: null as ((msg: SocialServerMessage) => void) | null,
  };
}

test('our own emote goes to the others and is acted out on our own body', () => {
  const net = fakeNet();
  const acted: [string, string][] = [];
  const hub = new SocialHub(net, false, { onAct: (who, e) => acted.push([who, e]) });
  hub.emote('dance');
  assert.deepEqual(acted, [[SELF, 'dance']]);
  assert.deepEqual(net.sent, [{ type: 'emote', emote: 'dance' }]);
  hub.dispose();
});

test("somebody else's emote is acted out on their body", () => {
  const net = fakeNet();
  const acted: [string, string][] = [];
  const hub = new SocialHub(net, false, { onAct: (who, e) => acted.push([who, e]) });
  net.onSocial!({ type: 'emote', id: 'p2', emote: 'box' });
  assert.deepEqual(acted, [['p2', 'box']]);
  hub.dispose();
});

test('offline, an emote is still acted out here', () => {
  const acted: [string, string][] = [];
  const hub = new SocialHub(null, false, { onAct: (who, e) => acted.push([who, e]) });
  hub.emote('taunt');
  assert.deepEqual(acted, [[SELF, 'taunt']]);
  hub.dispose();
});
