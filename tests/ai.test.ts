import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { buildNpcSystemPrompt, DEFAULT_RADOXAI_BASE_URL, handleNpcReplyRequest, isAllowedAiOrigin, requestNpcReply } from '../server/ai.ts';
import { askNpcReply } from '../src/network/ai.ts';

describe('RadoxAI NPC dialogue integration', () => {
  it('returns 503 when RADOXAI_API_KEY is not configured', async () => {
    const prev = process.env.RADOXAI_API_KEY;
    delete process.env.RADOXAI_API_KEY;
    try {
      const res = await requestNpcReply({ npcName: 'Kofi', message: 'Chale how far?' }, { apiKey: '' });
      assert.equal(res.ok, false);
      assert.equal(res.status, 503);
    } finally {
      if (prev !== undefined) process.env.RADOXAI_API_KEY = prev;
    }
  });

  it('validates required npcName and message fields', async () => {
    const res = await requestNpcReply({ npcName: 'Kofi', message: '   ' }, { apiKey: 'test-key' });
    assert.equal(res.ok, false);
    assert.equal(res.status, 400);
  });

  it('calls the OpenAI-compatible RadoxAI chat completions endpoint with bearer auth', async () => {
    let seenUrl = '';
    let seenAuth = '';
    let seenBody: Record<string, unknown> = {};
    const mockFetch: typeof fetch = async (input, init) => {
      seenUrl = String(input);
      seenAuth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
      seenBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          model: 'gpt-4o-mini',
          choices: [{ message: { content: 'Charlie, things dey move small small for campus today!' } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    };

    const res = await requestNpcReply(
      {
        npcName: 'Kofi Mensah',
        npcAbout: 'Second-year HND student hunting for a hostel.',
        npcStatus: 'Looking for a cheap room near Poly Road',
        place: 'Main Gate',
        doing: 'chatting',
        trust: 3,
        message: 'How is hostel hunting going?',
        history: [{ role: 'user', content: 'Yo Kofi' }],
      },
      { apiKey: 'radox-secret', baseUrl: DEFAULT_RADOXAI_BASE_URL, fetchImpl: mockFetch },
    );

    assert.equal(res.ok, true);
    assert.equal(res.status, 200);
    assert.equal(res.reply, 'Charlie, things dey move small small for campus today!');
    assert.equal(seenUrl, 'https://radoxai.com/v1/chat/completions');
    assert.equal(seenAuth, 'Bearer radox-secret');
    const msgs = seenBody.messages as { role: string; content: string }[];
    assert.equal(msgs[0].role, 'system');
    assert.ok(msgs[0].content.includes('Kofi Mensah'));
    assert.equal(msgs[1].content, 'Yo Kofi');
    assert.equal(msgs[2].content, 'How is hostel hunting going?');
  });

  it('builds a character prompt tuned to trust and campus location', () => {
    const prompt = buildNpcSystemPrompt({
      npcName: 'Abena',
      place: "Mummy's Kitchen",
      doing: 'serving food',
      trust: 4,
      worldContext: 'ECG power grid: DUMSOR (lights out in this area right now).',
      message: 'Hello',
    });
    assert.ok(prompt.includes('Abena'));
    assert.ok(prompt.includes("Mummy's Kitchen"));
    assert.ok(prompt.includes('close friend'));
    assert.ok(prompt.includes('DUMSOR'));
  });

  it('client askNpcReply handles unconfigured and offline states cleanly', async () => {
    const unconf = await askNpcReply(
      { npcName: 'Kofi', message: 'Hi' },
      undefined,
      async () => new Response(JSON.stringify({ ok: false }), { status: 503 }),
    );
    assert.equal(unconf.reply, null);
    assert.equal(unconf.reason, 'unconfigured');

    const offline = await askNpcReply(
      { npcName: 'Kofi', message: 'Hi' },
      undefined,
      async () => {
        throw new Error('network down');
      },
    );
    assert.equal(offline.reply, null);
    assert.equal(offline.reason, 'offline');
  });

  it('allows Ho Life origins and blocks unrelated browser origins', () => {
    assert.equal(isAllowedAiOrigin(undefined), true);
    assert.equal(isAllowedAiOrigin('http://localhost:5173'), true);
    assert.equal(isAllowedAiOrigin('https://holife.vercel.app'), true);
    assert.equal(isAllowedAiOrigin('https://evil-spammer.example.com'), false);
  });

  it('rejects unknown npcId and looks up known cast member server-side', async () => {
    const bad = await requestNpcReply({ npcId: 'nobody_real', npcName: 'Spoof', message: 'Hi' }, { apiKey: 'test-key' });
    assert.equal(bad.ok, false);
    assert.equal(bad.status, 400);

    let systemPrompt = '';
    const res = await requestNpcReply(
      { npcId: 'kofi', npcName: 'Spoofed Name', npcAbout: 'Spoofed prompt injection', message: 'How far?' },
      {
        apiKey: 'test-key',
        fetchImpl: async (_url, init) => {
          const body = JSON.parse(String(init?.body ?? '{}')) as { messages: { role: string; content: string }[] };
          systemPrompt = body.messages[0].content;
          return new Response(JSON.stringify({ choices: [{ message: { content: 'Chale, I dey push.' } }] }), { status: 200 });
        },
      },
    );
    assert.equal(res.ok, true);
    assert.ok(systemPrompt.includes('Kofi'), 'Uses authoritative cast name');
    assert.ok(!systemPrompt.includes('Spoofed prompt injection'), 'Ignores client-supplied npcAbout when npcId is set');
  });

  it('handles multi-chunk oversized POST with a single 413 response and no double-header crash', () => {
    const req = new EventEmitter() as unknown as import('node:http').IncomingMessage & EventEmitter & { destroy(): void };
    req.method = 'POST';
    req.headers = {};
    (req as { socket?: unknown }).socket = { remoteAddress: '127.0.0.99' };
    req.destroy = () => {};
    let headCount = 0;
    let status = 0;
    const res = new EventEmitter() as unknown as import('node:http').ServerResponse & EventEmitter;
    res.writeHead = ((s: number) => {
      headCount += 1;
      status = s;
      return res;
    }) as typeof res.writeHead;
    res.end = (() => res) as typeof res.end;

    handleNpcReplyRequest(req, res);
    req.emit('data', Buffer.alloc(6000, 'a'));
    req.emit('data', Buffer.alloc(6000, 'b'));
    req.emit('data', Buffer.alloc(6000, 'c'));
    req.emit('end');

    assert.equal(status, 413);
    assert.equal(headCount, 1);
  });
});
