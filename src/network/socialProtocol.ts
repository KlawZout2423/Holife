/**
 * Messages for reaching other players: emotes (a wave, a thumbs-up, aimed at someone or at nobody) and the WebRTC
 * signalling that sets up proximity voice. The server only relays these; the cleaners here are what it holds every
 * client to, so one bad client can't break the others' pages.
 */

export interface EmoteDef {
  readonly emoji: string;
  readonly label: string;
  /** Words for "Kofi ___ you". */
  readonly past: string;
  /** A clip in the baked Mixamo bundle (character.ts GESTURE_ORDER) the body acts out, as well as the bubble. */
  readonly gesture?: string;
  /** A clip an avatar may carry of its own (the custom player's Wave, Dance), used instead of `gesture` if it has it. */
  readonly move?: string;
  /** Stays in the clip's last pose until the body moves (playing dead). */
  readonly hold?: boolean;
}

const DEFS = {
  wave: { emoji: '👋', label: 'Wave', past: 'waved at', move: 'Wave' },
  thumbs: { emoji: '👍', label: 'Thumbs up', past: 'gave a thumbs-up to' },
  laugh: { emoji: '😂', label: 'Laugh', past: 'laughed with' },
  clap: { emoji: '👏', label: 'Clap', past: 'clapped for' },
  heart: { emoji: '❤️', label: 'Love', past: 'sent love to' },
  thanks: { emoji: '🙏', label: 'Thanks', past: 'thanked' },
  // Body emotes (bodyEmotes.ts): the bubble, and the whole body acts it out for everyone who can see.
  dance: { emoji: '🕺', label: 'Dance', past: 'danced for', gesture: 'Bboy', move: 'Dance' },
  taunt: { emoji: '😤', label: 'Taunt', past: 'taunted', gesture: 'Taunt' },
  box: { emoji: '🥊', label: 'Shadowbox', past: 'squared up to', gesture: 'Boxing' },
  dead: { emoji: '💀', label: 'Play dead', past: 'played dead for', gesture: 'Dying', hold: true },
} satisfies Record<string, EmoteDef>;

export type EmoteId = keyof typeof DEFS;
export const EMOTES: Readonly<Record<EmoteId, EmoteDef>> = DEFS;
/** In key order: 1 is the first, 0 the tenth. */
export const EMOTE_IDS = Object.keys(EMOTES) as EmoteId[];

/** A session description (offer or answer) for a voice link. */
export interface SdpSignal {
  sdp: { type: 'offer' | 'answer'; sdp: string };
}
/** One ICE candidate (a network route) for a voice link. */
export interface IceSignal {
  candidate: { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null };
}
/** Closes the voice link with whoever receives it. */
export interface ByeSignal {
  bye: true;
}
export type RtcSignal = SdpSignal | IceSignal | ByeSignal;

export type SocialClientMessage =
  | { type: 'emote'; emote: EmoteId; target?: string }
  | { type: 'voice'; on: boolean }
  | { type: 'rtc'; to: string; data: RtcSignal };

export type SocialServerMessage =
  | { type: 'emote'; id: string; emote: EmoteId; target?: string }
  | { type: 'rtc'; from: string; data: RtcSignal };

/** An audio-only offer from Chrome is about 2-3 KB; this leaves room for Safari's longer ones. */
export const MAX_SDP = 12_000;
const MAX_CANDIDATE = 1024;
const MAX_ID = 64;

/** Emote flood limit: a burst of this many, then one more every EMOTE_REFILL_MS. */
export const EMOTE_BURST = 4;
export const EMOTE_REFILL_MS = 800;
/** Signalling limit: setting up a link takes an offer, an answer and a dozen or so candidates each way. */
export const RTC_BURST = 80;
export const RTC_REFILL_MS = 50;

/** An emote name from a client, or null if it isn't one of ours. */
export function cleanEmote(value: unknown): EmoteId | null {
  return typeof value === 'string' && Object.hasOwn(EMOTES, value) ? (value as EmoteId) : null;
}

/** A player id from a client (to aim an emote or a signal at), or null. */
export function cleanId(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= MAX_ID && /^[\w-]+$/.test(value) ? value : null;
}

const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

/**
 * A signal from a client rebuilt from only the fields WebRTC uses, or null if it isn't a well-formed one. Rebuilding
 * (not passing the object on) means nothing else a client tucks in reaches the other player.
 */
export function cleanRtc(value: unknown): RtcSignal | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (v.bye === true) return { bye: true };
  const sdp = v.sdp as Record<string, unknown> | undefined;
  if (sdp && typeof sdp === 'object') {
    if ((sdp.type !== 'offer' && sdp.type !== 'answer') || !str(sdp.sdp, MAX_SDP) || !sdp.sdp) return null;
    return { sdp: { type: sdp.type, sdp: sdp.sdp } };
  }
  const c = v.candidate as Record<string, unknown> | undefined;
  if (c && typeof c === 'object') {
    if (!str(c.candidate, MAX_CANDIDATE)) return null;
    const mid = c.sdpMid === null || c.sdpMid === undefined ? null : str(c.sdpMid, 32) ? c.sdpMid : undefined;
    const line = c.sdpMLineIndex;
    const index = line === null || line === undefined ? null : Number.isInteger(line) && (line as number) >= 0 && (line as number) < 16 ? (line as number) : undefined;
    if (mid === undefined || index === undefined) return null;
    return { candidate: { candidate: c.candidate, sdpMid: mid, sdpMLineIndex: index } };
  }
  return null;
}

/** A flood limit: `burst` actions at once, then one more every `refillMs`. */
export class TokenBucket {
  private readonly burst: number;
  private readonly refillMs: number;
  private tokens: number;
  private refilled: number;

  constructor(burst: number, refillMs: number, now = Date.now()) {
    this.burst = burst;
    this.refillMs = refillMs;
    this.tokens = burst;
    this.refilled = now;
  }

  /** Spends one token; false (and nothing spent) if there are none left. */
  take(now = Date.now()): boolean {
    const refill = Math.floor((now - this.refilled) / this.refillMs);
    if (refill > 0) {
      this.tokens = Math.min(this.burst, this.tokens + refill);
      this.refilled += refill * this.refillMs;
    }
    if (this.tokens <= 0) return false;
    this.tokens--;
    return true;
  }
}
