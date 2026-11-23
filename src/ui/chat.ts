/**
 * In-game chat overlay for Ho Life.
 * Press Enter to open input, type message, Enter again to send, Escape to cancel.
 * Messages appear above the input box and auto-dismiss after 8 s.
 * On mobile an on-screen chat button opens the input.
 */

import { MAX_CHAT } from '../network/protocol.ts';
import { isTyping } from '../network/identity.ts';

export interface ChatUI {
  /** Add a message received from the network (or echo local). */
  receive(name: string, text: string, isOwn?: boolean): void;
  /** Whether the chat input is currently focused (suppress game input while typing). */
  readonly isOpen: boolean;
  /** Destroy DOM elements. */
  destroy(): void;
}

/** Sends a line; returns false if it couldn't (no connection). */
type SendFn = (text: string) => boolean;

export interface ChatOptions {
  /** True while something else (the profile customiser) owns the keyboard: Enter then doesn't open chat. */
  blocked?: () => boolean;
}

const MAX_MESSAGES = 40;
const FADE_AFTER_MS = 8000;

export function createChatUI(onSend: SendFn, options: ChatOptions = {}): ChatUI {
  if (typeof document === 'undefined') {
    return { receive: () => {}, get isOpen() { return false; }, destroy: () => {} };
  }

  /* ---- container ---- */
  const wrap = document.createElement('div');
  wrap.id = 'ho-chat';
  wrap.style.cssText = `
    position: fixed; bottom: 60px; left: 12px;
    width: min(380px, calc(100vw - 24px));
    display: flex; flex-direction: column; gap: 2px;
    pointer-events: none; z-index: 80;
  `;

  /* ---- message log ---- */
  const log = document.createElement('div');
  log.style.cssText = `
    display: flex; flex-direction: column; gap: 3px;
    max-height: 180px; overflow: hidden;
    justify-content: flex-end;
  `;

  /* ---- input row ---- */
  const inputRow = document.createElement('div');
  inputRow.style.cssText = `
    display: none; pointer-events: auto;
    background: rgba(0,0,0,0.72); border-radius: 8px;
    padding: 6px 10px; margin-top: 4px;
    border: 1px solid rgba(255,255,255,0.18);
    backdrop-filter: blur(4px);
  `;

  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = MAX_CHAT;
  input.placeholder = 'Say something… (Enter to send, Esc to cancel)';
  input.style.cssText = `
    width: 100%; background: none; border: none; outline: none;
    color: #fff; font: 14px system-ui, sans-serif;
    caret-color: #5c9ce6;
  `;
  inputRow.appendChild(input);

  /* ---- mobile chat button ---- */
  const chatBtn = document.createElement('button');
  chatBtn.textContent = '💬';
  chatBtn.title = 'Chat (Enter)';
  chatBtn.style.cssText = `
    position: fixed; bottom: 14px; left: 14px; z-index: 80;
    width: 44px; height: 44px; border-radius: 50%;
    background: rgba(0,0,0,0.6); border: 1px solid rgba(255,255,255,0.25);
    color: #fff; font-size: 20px; cursor: pointer;
    display: none; align-items: center; justify-content: center;
    backdrop-filter: blur(4px);
  `;

  // Show chat button only on touch devices
  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
    chatBtn.style.display = 'flex';
  }

  wrap.append(log, inputRow);
  document.body.append(wrap, chatBtn);

  /* ---- state ---- */
  let isOpen = false;
  const timers: ReturnType<typeof setTimeout>[] = [];

  function open() {
    isOpen = true;
    inputRow.style.display = '';
    wrap.style.pointerEvents = 'auto';
    input.focus();
    // Make all hidden messages visible while composing
    for (const el of Array.from(log.children) as HTMLElement[]) {
      el.style.opacity = '1';
    }
  }

  function close() {
    isOpen = false;
    input.value = '';
    input.blur();
    inputRow.style.display = 'none';
    wrap.style.pointerEvents = 'none';
    // Restart fade timers
    scheduleLogFade();
  }

  function send() {
    const text = input.value.trim();
    if (text && !onSend(text)) note('Not connected: message not sent.');
    close();
  }

  /** A line from the game itself, not a player. */
  function note(text: string) {
    const el = document.createElement('div');
    el.style.cssText = `
      font: italic 12px/1.4 system-ui, sans-serif; color: #fbbf24;
      background: rgba(0,0,0,0.58); padding: 3px 10px; border-radius: 6px; pointer-events: none;
    `;
    el.textContent = text;
    addMessage(el);
    scheduleLogFade();
  }

  /* ---- message rendering ---- */
  function addMessage(el: HTMLElement) {
    log.appendChild(el);
    // Keep max messages
    while (log.children.length > MAX_MESSAGES) {
      log.removeChild(log.firstChild!);
    }
  }

  function scheduleLogFade() {
    // Clear existing timers
    for (const t of timers) clearTimeout(t);
    timers.length = 0;
    if (isOpen) return;
    // Fade each message based on age: oldest fades first
    const els = Array.from(log.children) as HTMLElement[];
    els.forEach((el, i) => {
      const delay = Math.max(0, FADE_AFTER_MS - (els.length - i) * 500);
      const t = setTimeout(() => {
        el.style.transition = 'opacity 1.2s';
        el.style.opacity = '0';
      }, delay);
      timers.push(t);
    });
  }

  /* ---- keyboard handlers ---- */
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !isOpen && !isTyping() && !options.blocked?.()) {
      open();
      e.preventDefault();
    }
  });

  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { send(); e.preventDefault(); }
    if (e.key === 'Escape') { close(); e.preventDefault(); }
  });

  // Clicking back into the game (or another window) takes the keyboard away: without this the box stayed open,
  // Enter no longer reached it and the player couldn't move. A half-typed line is kept for next time.
  input.addEventListener('blur', () => {
    if (!isOpen) return;
    const draft = input.value;
    close();
    input.value = draft;
  });

  // Tapping the button must not blur the input first (that would close it and the tap would reopen it).
  chatBtn.addEventListener('pointerdown', (e) => e.preventDefault());
  chatBtn.addEventListener('click', () => {
    if (isOpen) send(); else open();
  });

  return {
    receive(name: string, text: string, isOwn = false) {
      const msg = document.createElement('div');
      msg.style.cssText = `
        font: 13px/1.4 system-ui, sans-serif;
        background: rgba(0,0,0,0.58); padding: 4px 10px; border-radius: 6px;
        color: #eee; word-break: break-word; max-width: 100%;
        border-left: 2px solid ${isOwn ? '#5c9ce6' : '#aaa'};
        pointer-events: none;
      `;
      const nameSpan = document.createElement('strong');
      nameSpan.style.color = isOwn ? '#7ab8f5' : '#ccc';
      nameSpan.textContent = name + ': ';
      const textNode = document.createTextNode(text);
      msg.append(nameSpan, textNode);
      addMessage(msg);
      scheduleLogFade();
    },
    get isOpen() { return isOpen; },
    destroy() {
      wrap.remove();
      chatBtn.remove();
      for (const t of timers) clearTimeout(t);
    },
  };
}
