/**
 * Shared places on screen for the fares and the phone: a column down the right under your name badge and the clock
 * (cards: cash, passengers, missions), and a column at the top in the middle (the phone's alert, then short lines
 * that fade: what people say, money, achievements).
 *
 * Also acts as the UI Coordinator for transient notifications:
 * - Priority levels (1 Critical > 2 Interaction > 3 Mission > 4 Routine)
 * - Gameplay-aware deferral (defers routine chatter during driving, talking, phone, or critical states)
 * - Money-toast coalescing (combines repeated positive earnings within 2.5 s into one +GH₵ total)
 * - Lightweight opacity/transform transitions (no backdrop blur)
 */
import type { SoundEngine } from '../audio.ts';
import { cedis } from '../wallet.ts';
import { getUiActivity, onUiStateChange } from './uiState.ts';

/** The game installs its one existing engine here; toasts never create or own an AudioContext. */
let uiSound: Pick<SoundEngine, 'ui'> | null = null;
export function setUiSound(sound: Pick<SoundEngine, 'ui'> | null): void {
  uiSound = sound;
}

const CSS = `
#ho-hud-col { position: fixed; z-index: 88; top: 84px; right: max(8px, env(safe-area-inset-right)); width: min(250px, 46vw);
  display: flex; flex-direction: column; gap: 6px; pointer-events: none; font: 13px/1.35 system-ui, sans-serif; color: #fff; }
#ho-top-col { position: fixed; z-index: 87; left: 50%; top: 56px; transform: translateX(-50%); width: min(440px, 80vw);
  display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: none; }
#ho-top-col .line { font: 14px/1.35 system-ui, sans-serif; color: #fff; background: rgba(0, 0, 0, .68); padding: 6px 12px;
  border-radius: 8px; text-align: center; transition: opacity 180ms ease-out, transform 180ms ease-out;
  animation: ho-line-in 180ms ease-out; will-change: opacity, transform; }
@keyframes ho-line-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
#ho-top-col .line.money { color: #fde68a; font-weight: 600; }
#ho-top-col .line.friend { color: #fbcfe8; }
#ho-top-col .line.class { color: #bfdbfe; }
#ho-top-col .line.big { font-size: 16px; background: rgba(120, 84, 0, .86); border: 1px solid #f6c628; }
#ho-top-col .line.achieve { font-size: 15px; background: rgba(30, 64, 30, .88); border: 1px solid #4ade80; color: #dcfce7; }
`;

function style(): void {
  if (document.getElementById('ho-toast-css')) return;
  const s = document.createElement('style');
  s.id = 'ho-toast-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}

function column(id: string): HTMLDivElement {
  style();
  let el = document.getElementById(id) as HTMLDivElement | null;
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    document.body.appendChild(el);
  }
  return el;
}

/** The column of cards down the right. */
export const hudColumn = (): HTMLDivElement => column('ho-hud-col');
/** The column at the top in the middle: the phone's alert first, then the lines. */
export const topColumn = (): HTMLDivElement => column('ho-top-col');

export type LineKind = 'money' | 'big' | 'friend' | 'class' | 'achieve';
/** 1 Critical, 2 Interaction, 3 Mission, 4 Routine. */
export type UiPriority = 1 | 2 | 3 | 4;

export interface ToastOptions {
  priority?: UiPriority;
}

interface QueuedToast {
  text: string;
  kind?: LineKind;
  priority: UiPriority;
  at: number;
  coalesceMoney?: boolean;
}

const lasting = (kind?: LineKind, priority?: UiPriority) => kind === 'big' || kind === 'achieve' || priority === 1;

export function inferPriority(kind?: LineKind, explicit?: UiPriority): UiPriority {
  if (explicit) return explicit;
  if (kind === 'big' || kind === 'achieve' || kind === 'class') return 3;
  return 4;
}

/**
 * Extracts positive earnings in pesewas from a `money` toast (e.g. "+GH₵ 10.00" or "paid GH₵ 15.00"),
 * ignoring spending/mending/waiting notices so expenses are never merged into earnings.
 */
export function parseEarningPesewas(text: string): number | null {
  if (/\b(bought|mended|waiting|left|caught|costs)\b/i.test(text)) return null;
  const m = /GH₵\s*(\d+(?:\.\d{1,2})?)/.exec(text);
  if (!m) return null;
  const pesewas = Math.round(Number(m[1]) * 100);
  return pesewas > 0 ? pesewas : null;
}

/**
 * On a phone (ui/phoneLayout.ts sets it) the lines take turns: only as many show as fit over the view, the
 * rest wait their turn (a few seconds at most: old news is dropped), and they all wait while a panel covers their
 * place. Elsewhere four show at once and a fifth pushes the oldest out, as before.
 */
const turns = { on: false, room: 4, held: false };
const waiting: QueuedToast[] = [];
/** How long a line may wait for its turn (ms). */
const WAIT = 8000;
const WAIT_LASTING = 20000;
/** How long a line stays when another is waiting for its place (ms); with nobody waiting it stays its full time. */
const MIN_SHOWN = 2500;
const MIN_SHOWN_LASTING = 4000;
/** Repeated positive earnings within this window combine into one +GH₵ total. */
export const MONEY_COALESCE_MS = 2500;

let pumpTimer: ReturnType<typeof setTimeout> | null = null;
const moneyBucket: { pesewas: number; count: number; until: number; el: HTMLDivElement | null } = {
  pesewas: 0,
  count: 0,
  until: 0,
  el: null,
};

let unsubUiState: (() => void) | null = null;
function ensureStateListener(): void {
  if (unsubUiState) return;
  unsubUiState = onUiStateChange(() => {
    if (!turns.held) pump();
  });
}

/** A line out: it fades, then goes. */
function fade(d: HTMLElement): void {
  if (d.classList.contains('out')) return;
  d.classList.add('out');
  d.style.opacity = '0';
  d.style.transform = 'translateY(-4px)';
  if (moneyBucket.el === d) moneyBucket.el = null;
  setTimeout(() => d.remove(), 200);
}

function show(text: string, kind?: LineKind, priority: UiPriority = inferPriority(kind)): HTMLDivElement {
  const col = topColumn();
  const d = document.createElement('div');
  d.className = kind ? `line ${kind}` : 'line';
  d.textContent = text;
  d.dataset.at = String(performance.now());
  d.dataset.pri = String(priority);
  col.appendChild(d);
  setTimeout(() => fade(d), lasting(kind, priority) ? 7000 : 4500);
  if (priority <= 3 || kind === 'achieve') uiSound?.ui('notify');
  return d;
}

/** The lines showing now (not those already fading), oldest first. */
const live = () => Array.from(topColumn().querySelectorAll<HTMLElement>('.line:not(.out)'));

/** Whether a toast should be deferred right now given the player's current gameplay/UI state. */
function isDeferred(item: Pick<QueuedToast, 'kind' | 'priority'>): boolean {
  if (item.priority === 1) return false; // Critical never defers
  if (turns.held && item.priority > 1) return true;
  const activity = getUiActivity();
  if (activity === 'critical' || activity === 'talking' || activity === 'phone') {
    return item.priority === 4;
  }
  if (activity === 'driving') {
    // While driving, defer routine NPC chatter/friend notices; keep money & mission updates.
    return item.priority === 4 && item.kind !== 'money';
  }
  return false;
}

function pump(): void {
  if (pumpTimer !== null) {
    clearTimeout(pumpTimer);
    pumpTimer = null;
  }
  const now = performance.now();
  for (let i = waiting.length - 1; i >= 0; i--) {
    if (now - waiting[i].at > (lasting(waiting[i].kind, waiting[i].priority) ? WAIT_LASTING : WAIT)) {
      waiting.splice(i, 1);
    }
  }

  // Sort waiting by priority (1 highest) while preserving FIFO order within the same priority.
  waiting.sort((a, b) => a.priority - b.priority || a.at - b.at);

  let lines = live();
  const maxLines = turns.on ? turns.room : 4;

  // Immediate critical items (priority 1) never wait for turns.held or routine queues.
  for (let i = 0; i < waiting.length;) {
    const w = waiting[i];
    if (w.priority !== 1) {
      i++;
      continue;
    }
    while (lines.length >= maxLines) {
      const victim = lines.find((l) => Number(l.dataset.pri ?? 4) > 1) ?? lines[0];
      if (!victim) break;
      fade(victim);
      lines = lines.filter((l) => l !== victim);
    }
    waiting.splice(i, 1);
    show(w.text, w.kind, w.priority);
    lines = live();
  }

  if (turns.held) return;

  // Less room than lines (the phone's alert just came in): the oldest make way at once.
  while (lines.length > maxLines) fade(lines.shift()!);

  const nextEligibleIdx = () => waiting.findIndex((w) => !isDeferred(w));

  // Somebody eligible waiting and no room: the oldest line goes once it has had its few seconds.
  let idx = nextEligibleIdx();
  if (idx >= 0 && lines.length >= maxLines) {
    const d = lines[0];
    const pri = Number(d.dataset.pri ?? 4) as UiPriority;
    const minShown = d.classList.contains('big') || d.classList.contains('achieve') || pri === 1 ? MIN_SHOWN_LASTING : MIN_SHOWN;
    const elapsed = now - (Number(d.dataset.at) || 0);
    if (elapsed > minShown || waiting[idx].priority < pri) {
      fade(d);
      lines = lines.slice(1);
    } else {
      pumpTimer = setTimeout(pump, Math.max(50, minShown - elapsed + 16));
    }
  }

  while ((idx = nextEligibleIdx()) >= 0 && lines.length < maxLines) {
    const [w] = waiting.splice(idx, 1);
    const el = show(w.text, w.kind, w.priority);
    if (w.coalesceMoney) moneyBucket.el = el;
    lines = live();
  }

  // If more eligible lines are still waiting after filling available slots, schedule the next check.
  if (nextEligibleIdx() >= 0 && pumpTimer === null && lines.length >= maxLines) {
    const d = lines[0];
    const pri = Number(d.dataset.pri ?? 4) as UiPriority;
    const minShown = d.classList.contains('big') || d.classList.contains('achieve') || pri === 1 ? MIN_SHOWN_LASTING : MIN_SHOWN;
    const elapsed = now - (Number(d.dataset.at) || 0);
    pumpTimer = setTimeout(pump, Math.max(50, minShown - elapsed + 16));
  }
}

/** Phones: how many lines fit at once, and whether a panel covers their place. */
export function lineRoom(room: number, held: boolean): void {
  turns.on = true;
  turns.room = room;
  turns.held = held;
  pump();
}

/** Back to four at once, nothing waiting (the screen is no longer a phone's). */
export function lineRoomReset(): void {
  if (pumpTimer !== null) {
    clearTimeout(pumpTimer);
    pumpTimer = null;
  }
  turns.on = false;
  turns.room = 4;
  turns.held = false;
  pump();
}

/** A line at the top in the middle for a few seconds, coordinated by priority, coalescing, and UI state. */
export function toast(text: string, kind?: LineKind, opts?: ToastOptions): void {
  ensureStateListener();
  const priority = inferPriority(kind, opts?.priority);
  const now = performance.now();

  // Money-toast coalescing: combine repeated positive earnings within MONEY_COALESCE_MS.
  const earned = kind === 'money' ? parseEarningPesewas(text) : null;
  if (earned !== null) {
    if (now <= moneyBucket.until && moneyBucket.count >= 1) {
      moneyBucket.pesewas += earned;
      moneyBucket.count++;
      moneyBucket.until = now + MONEY_COALESCE_MS;
      const combinedText = `💰 Earned +${cedis(moneyBucket.pesewas)}`;
      // Update either the currently visible money toast or a queued coalesced money toast.
      if (moneyBucket.el && !moneyBucket.el.classList.contains('out')) {
        moneyBucket.el.textContent = combinedText;
        moneyBucket.el.dataset.at = String(now);
        return;
      }
      const queued = waiting.find((w) => w.coalesceMoney);
      if (queued) {
        queued.text = combinedText;
        queued.at = now;
        pump();
        return;
      }
      waiting.push({ text: combinedText, kind, priority, at: now, coalesceMoney: true });
      pump();
      return;
    }
    moneyBucket.pesewas = earned;
    moneyBucket.count = 1;
    moneyBucket.until = now + MONEY_COALESCE_MS;
    moneyBucket.el = null;
    waiting.push({ text, kind, priority, at: now, coalesceMoney: true });
    pump();
    return;
  }

  // Deduplicate identical messages already showing or waiting.
  if (waiting.some((w) => w.text === text) || live().some((d) => d.textContent === text)) return;
  waiting.push({ text, kind, priority, at: now });
  pump();
}

/** Clears queued toasts, timers, and coalescing state (for unit tests). */
export function resetToasts(): void {
  if (pumpTimer !== null) {
    clearTimeout(pumpTimer);
    pumpTimer = null;
  }
  waiting.length = 0;
  turns.on = false;
  turns.room = 4;
  turns.held = false;
  moneyBucket.pesewas = 0;
  moneyBucket.count = 0;
  moneyBucket.until = 0;
  moneyBucket.el = null;
  if (typeof document !== 'undefined') {
    const col = document.getElementById('ho-top-col');
    if (col) col.innerHTML = '';
  }
}
