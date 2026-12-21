// Server-side integration with RadoxAI (OpenAI-compatible REST API at https://radoxai.com/v1).
// Keeps RADOXAI_API_KEY strictly on the server (never bundled into client JavaScript).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { TokenBucket } from '../src/network/socialProtocol.ts';

export const DEFAULT_RADOXAI_BASE_URL = 'https://radoxai.com/v1';
export const DEFAULT_RADOXAI_MODEL = 'gpt-4o-mini';

const MAX_MESSAGE = 280;
const MAX_BODY_BYTES = 8 * 1024;
const TIMEOUT_MS = 8000;
const IP_BURST = 10;
const IP_REFILL_MS = 4000;
const ipLimits = new Map<string, TokenBucket>();

// Authoritative personas for the 7 Ho Life cast members (kept dependency-free so server/ never pulls Three.js).
const CAST_PERSONAS: Record<string, { full: string; about: string }> = {
  kofi: { full: 'Kofi Mensah', about: 'HND Mechanical Engineering, fresher. Quietly practical, funny when comfortable.' },
  abena: { full: 'Abena Owusu', about: 'Level 200 Accounting. One of the best in her class, working hard to cover fees.' },
  selorm: { full: 'Selorm Adjei', about: 'Level 200 Marketing. Runs a small phone-accessories hustle around campus.' },
  bright: { full: 'Bright Kumi', about: 'Level 200 Civil Engineering, forward on the HTU football team.' },
  esi: { full: 'Esi Boateng', about: 'Level 100 Fashion Design. Creative, observant, takes time to open up.' },
  nii: { full: 'Nii Armah', about: 'Level 200 Computer Science. Smooth talker, always has a scheme or deal.' },
  mawuli: { full: 'Mawuli Agbemenya', about: 'Level 200 IT, class rep. Organised, knows every campus room and timetable.' },
};

export function isAllowedAiOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // non-browser / same-origin server calls
  const extra = (process.env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (extra.includes(origin)) return true;
  try {
    const { hostname } = new URL(origin);
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === 'holife.onrender.com' ||
      (hostname.startsWith('holife') && hostname.endsWith('.vercel.app'))
    );
  } catch {
    return false;
  }
}

export function takeAiRateToken(ip: string): boolean {
  let bucket = ipLimits.get(ip);
  if (!bucket) {
    if (ipLimits.size > 2000) ipLimits.clear();
    bucket = new TokenBucket(IP_BURST, IP_REFILL_MS);
    ipLimits.set(ip, bucket);
  }
  return bucket.take();
}

export interface NpcReplyInput {
  npcName: string;
  npcAbout?: string;
  npcStatus?: string;
  place?: string;
  doing?: string;
  trust?: number;
  worldContext?: string;
  message: string;
  history?: readonly { role: 'user' | 'assistant'; content: string }[];
}

export interface NpcReplyResult {
  ok: boolean;
  status: number;
  reply?: string;
  model?: string;
  error?: string;
}

function cleanLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

/** Builds an in-character Ghanaian / HTU campus system prompt from the NPC's live state. */
export function buildNpcSystemPrompt(input: NpcReplyInput): string {
  const trust = typeof input.trust === 'number' && Number.isFinite(input.trust) ? Math.max(-3, Math.min(5, input.trust)) : 0;
  const warmth =
    trust >= 3
      ? 'You trust the player like a close friend and speak warmly.'
      : trust <= -1
        ? 'You are guarded and slightly skeptical toward the player.'
        : 'You are polite, natural, and casual like a fellow student or townsperson in Ho, Ghana.';
  const parts = [
    `You are roleplaying as ${input.npcName}, a character in Ho Life set around Ho Technical University (HTU) and Ho, Volta Region, Ghana.`,
    input.npcAbout ? `Background: ${input.npcAbout}` : '',
    input.npcStatus ? `Current situation: ${input.npcStatus}` : '',
    input.place || input.doing ? `Right now you are at ${input.place || 'campus'} (${input.doing || 'hanging out'}).` : '',
    input.worldContext ? `Live Ho world context: ${input.worldContext}` : '',
    warmth,
    'Reply in character in 1-2 short natural sentences (under 45 words). Reference the live Ho situation naturally if relevant. Never mention being an AI or language model.',
  ];
  return parts.filter(Boolean).join(' ');
}

/** Calls the RadoxAI /v1/chat/completions endpoint with the configured API key. */
export async function requestNpcReply(
  raw: unknown,
  opts: {
    apiKey?: string;
    baseUrl?: string;
    model?: string;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<NpcReplyResult> {
  const apiKey = (opts.apiKey ?? process.env.RADOXAI_API_KEY ?? '').trim();
  if (!apiKey) {
    return { ok: false, status: 503, error: 'RADOXAI_API_KEY is not configured on the server' };
  }
  if (!raw || typeof raw !== 'object') {
    return { ok: false, status: 400, error: 'Invalid JSON request body' };
  }
  const body = raw as Record<string, unknown>;
  const npcId = cleanLine(body.npcId, 32);
  const castPerson = npcId ? CAST_PERSONAS[npcId] : undefined;
  if (npcId && !castPerson) {
    return { ok: false, status: 400, error: 'Unknown npcId' };
  }
  const npcName = castPerson ? castPerson.full : cleanLine(body.npcName, 60);
  const message = cleanLine(body.message, MAX_MESSAGE);
  if (!npcName || !message) {
    return { ok: false, status: 400, error: 'npcName and message are required' };
  }

  const input: NpcReplyInput = {
    npcName,
    npcAbout: castPerson ? castPerson.about : (cleanLine(body.npcAbout, 220) || undefined),
    npcStatus: cleanLine(body.npcStatus, 140) || undefined,
    place: cleanLine(body.place, 80) || undefined,
    doing: cleanLine(body.doing, 80) || undefined,
    trust: typeof body.trust === 'number' ? body.trust : 0,
    worldContext: cleanLine(body.worldContext, 260) || undefined,
    message,
  };

  const history: { role: 'user' | 'assistant'; content: string }[] = [];
  if (Array.isArray(body.history)) {
    for (const h of body.history.slice(-4)) {
      if (!h || typeof h !== 'object') continue;
      const role = (h as Record<string, unknown>).role;
      const content = cleanLine((h as Record<string, unknown>).content, MAX_MESSAGE);
      if ((role === 'user' || role === 'assistant') && content) history.push({ role, content });
    }
  }

  const baseUrl = (opts.baseUrl ?? process.env.RADOXAI_BASE_URL ?? DEFAULT_RADOXAI_BASE_URL).replace(/\/+$/, '');
  const model = (opts.model ?? process.env.RADOXAI_MODEL ?? DEFAULT_RADOXAI_MODEL).trim();
  const fetchFn = opts.fetchImpl ?? fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetchFn(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.75,
        max_tokens: 140,
        messages: [
          { role: 'system', content: buildNpcSystemPrompt(input) },
          ...history,
          { role: 'user', content: message },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, status: 502, error: `Upstream AI returned HTTP ${res.status}` };
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: unknown } }[];
      model?: string;
    };
    const reply = cleanLine(json.choices?.[0]?.message?.content, 360);
    if (!reply) {
      return { ok: false, status: 502, error: 'Upstream AI returned an empty reply' };
    }
    return { ok: true, status: 200, reply, model: json.model ?? model };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Request failed';
    return { ok: false, status: 502, error: msg };
  } finally {
    clearTimeout(timer);
  }
}

function corsHeaders(origin: string | undefined): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
  if (origin && isAllowedAiOrigin(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

function sendJson(res: ServerResponse, status: number, payload: unknown, origin?: string): void {
  res.writeHead(status, corsHeaders(origin));
  res.end(JSON.stringify(payload));
}

/** Node HTTP handler / Vite middleware for POST /api/npc-reply. */
export function handleNpcReplyRequest(req: IncomingMessage, res: ServerResponse): void {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  if (!isAllowedAiOrigin(origin)) {
    sendJson(res, 403, { ok: false, error: 'Origin not allowed' }, origin);
    return;
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(origin));
    res.end();
    return;
  }
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' }, origin);
    return;
  }
  const forwarded = process.env.RENDER && typeof req.headers['x-forwarded-for'] === 'string'
    ? req.headers['x-forwarded-for'].split(',')[0].trim()
    : '';
  const ip = forwarded || req.socket?.remoteAddress || 'unknown';
  if (!takeAiRateToken(ip)) {
    sendJson(res, 429, { ok: false, error: 'Too many requests — please wait a moment' }, origin);
    return;
  }
  const contentLen = Number(req.headers['content-length']);
  if (Number.isFinite(contentLen) && contentLen > MAX_BODY_BYTES) {
    sendJson(res, 413, { ok: false, error: 'Request body too large' }, origin);
    return;
  }
  const chunks: Buffer[] = [];
  let bytes = 0;
  let aborted = false;
  req.on('data', (chunk: Buffer) => {
    if (aborted) return;
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) {
      aborted = true;
      res.once('finish', () => req.destroy());
      sendJson(res, 413, { ok: false, error: 'Request body too large' }, origin);
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => {
    if (aborted) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON' }, origin);
      return;
    }
    void requestNpcReply(parsed).then((result) => {
      sendJson(res, result.status, result.ok ? { ok: true, reply: result.reply, model: result.model } : { ok: false, error: result.error }, origin);
    });
  });
}
