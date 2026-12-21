// Client helper for live NPC replies routed through Ho Life's server (/api/npc-reply -> RadoxAI).
import { resolveServerUrl } from './client.ts';

export interface NpcReplyRequest {
  npcId?: string;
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

export interface NpcReplyOutcome {
  reply: string | null;
  reason?: 'unconfigured' | 'offline';
}

/** Resolves the HTTP endpoint for /api/npc-reply matching the active dev or Render server. */
export function resolveAiUrl(): string {
  const envAi = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_AI_URL : undefined;
  if (envAi) return envAi;
  const isDev = typeof import.meta !== 'undefined' ? Boolean(import.meta.env?.DEV) : false;
  if (isDev) return '/api/npc-reply';
  const wsUrl = resolveServerUrl();
  try {
    const u = new URL(wsUrl);
    u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
    u.pathname = '/api/npc-reply';
    u.search = '';
    return u.toString();
  } catch {
    return '/api/npc-reply';
  }
}

/** Sends a player's message to the NPC reply endpoint; returns null cleanly when offline or unconfigured. */
export async function askNpcReply(
  req: NpcReplyRequest,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<NpcReplyOutcome> {
  try {
    const res = await fetchImpl(resolveAiUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
      signal,
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; reply?: string } | null;
    if (res.ok && json?.ok && typeof json.reply === 'string' && json.reply.trim()) {
      return { reply: json.reply.trim() };
    }
    return { reply: null, reason: res.status === 503 ? 'unconfigured' : 'offline' };
  } catch {
    return { reply: null, reason: 'offline' };
  }
}
