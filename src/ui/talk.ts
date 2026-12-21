/**
 * Talking to somebody (castGame.ts): a prompt when you're next to them ("T Talk to Kofi", a button to tap on a phone),
 * and the conversation: who they are and what they're up to, what they say, and what you can say back (1, 2, 3 ... or
 * tap), with what it costs. Their reply shows in the same card; Bye, T or Esc ends it, and so does walking off.
 */

const CSS = `
#ho-talk-prompt { position: fixed; z-index: 90; left: 50%; bottom: 120px; transform: translateX(-50%); display: none;
  pointer-events: auto; cursor: pointer; border: 0; border-radius: 999px; padding: 8px 16px;
  background: rgba(14, 18, 28, .88); color: #fff; font: 600 14px system-ui, sans-serif; box-shadow: 0 4px 16px rgba(0, 0, 0, .4); }
#ho-talk-prompt kbd, #ho-talk kbd { font: bold 11px system-ui, sans-serif; background: rgba(255, 255, 255, .18); border-radius: 4px;
  padding: 1px 6px; margin-right: 6px; }
#ho-talk { position: fixed; z-index: 96; left: 50%; bottom: 24px; transform: translateX(-50%); display: none; pointer-events: auto;
  width: min(480px, calc(100vw - 32px)); max-height: 74vh; overflow-y: auto; box-sizing: border-box;
  background: rgba(13, 18, 32, .96); color: #fff; border-radius: 16px; border: 1px solid rgba(255, 255, 255, .18);
  box-shadow: 0 10px 34px rgba(0, 0, 0, .55); padding: 10px 14px; font: 14px/1.35 system-ui, sans-serif; animation: ho-talk-in .2s ease-out; }
@keyframes ho-talk-in { from { transform: translate(-50%, 12px); opacity: 0; } to { transform: translateX(-50%); opacity: 1; } }
#ho-talk .who { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
#ho-talk .who b { font-size: 15px; }
#ho-talk .who span { font-size: 12px; color: rgba(255, 255, 255, .55); text-align: right; }
#ho-talk .trust { font-size: 11px; letter-spacing: 1px; margin-top: 1px; }
#ho-talk .line { margin: 6px 0 2px; font-size: 15px; }
#ho-talk .you { color: #93c5fd; font-size: 13px; margin-top: 6px; }
#ho-talk .note { color: #fca5a5; font-size: 13px; margin-top: 6px; }
#ho-talk .opts { display: flex; flex-direction: column; gap: 5px; margin-top: 8px; }
#ho-talk .opts button { text-align: left; cursor: pointer; border: 0; border-radius: 9px; padding: 6px 10px; min-height: 34px; align-items: center;
  background: rgba(255, 255, 255, .1); color: #fff; font: 14px system-ui, sans-serif; display: flex; justify-content: space-between; gap: 8px; }
#ho-talk .opts button:hover { background: rgba(255, 255, 255, .18); }
#ho-talk .opts button .cost { color: #fde68a; white-space: nowrap; font-weight: 600; }
#ho-talk .ask { display: flex; gap: 6px; margin-top: 8px; }
#ho-talk .ask input { flex: 1; min-width: 0; border-radius: 9px; border: 1px solid rgba(255, 255, 255, .2);
  background: rgba(255, 255, 255, .08); color: #fff; padding: 6px 10px; font: 14px system-ui, sans-serif; outline: none; }
#ho-talk .ask input:focus { border-color: rgba(147, 197, 253, .75); }
#ho-talk .ask button { border: 0; border-radius: 9px; padding: 6px 12px; cursor: pointer;
  background: #2563eb; color: #fff; font: 600 13px system-ui, sans-serif; }
#ho-talk .ask button:disabled { opacity: .55; cursor: default; }
`;

export interface TalkCard {
  name: string;
  /** Under their name: what they're up to. */
  sub: string;
  /** Trust in you, -3..5 (drawn as hearts). */
  trust: number;
  /** What they say. */
  line: string;
  /** What you said last, and anything you couldn't do. */
  you?: string;
  note?: string;
  busy?: boolean;
  options: readonly { id: string; label: string; cost?: string }[];
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class TalkView {
  private readonly promptEl: HTMLButtonElement;
  private readonly cardEl: HTMLDivElement;
  private shownPrompt = '';
  private ids: string[] = [];
  /** What the buttons do (castGame.ts sets them). */
  onTalk: () => void = () => {};
  onPick: (id: string) => void = () => {};
  onAsk: (text: string) => void = () => {};

  constructor() {
    if (!document.getElementById('ho-talk-css')) {
      const style = document.createElement('style');
      style.id = 'ho-talk-css';
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    this.promptEl = document.createElement('button');
    this.promptEl.id = 'ho-talk-prompt';
    document.body.appendChild(this.promptEl);
    this.promptEl.addEventListener('click', () => this.onTalk());
    this.cardEl = document.createElement('div');
    this.cardEl.id = 'ho-talk';
    document.body.appendChild(this.cardEl);
    this.cardEl.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button[data-id]') as HTMLElement | null;
      if (b?.dataset.id) this.onPick(b.dataset.id);
    });
    this.cardEl.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = this.cardEl.querySelector<HTMLInputElement>('.ask input');
      const text = input?.value.trim() ?? '';
      if (!text) return;
      input!.value = '';
      this.onAsk(text);
    });
  }

  get isOpen(): boolean {
    return this.cardEl.style.display === 'block';
  }

  /** The option a number key picks (1 is the first), or null. */
  option(n: number): string | null {
    return this.ids[n - 1] ?? null;
  }

  /** "T Talk to Kofi" when you're next to somebody (null: nobody). */
  prompt(text: string | null): void {
    const key = text ?? '';
    if (key === this.shownPrompt) return;
    this.shownPrompt = key;
    this.promptEl.style.display = text ? 'block' : 'none';
    if (text) this.promptEl.innerHTML = `<kbd>T</kbd>${esc(text)}`;
  }

  show(c: TalkCard): void {
    this.ids = c.options.map((o) => o.id);
    const hearts = c.trust > 0 ? '❤️'.repeat(c.trust) : c.trust < 0 ? '💔'.repeat(-c.trust) : '🤍';
    this.cardEl.innerHTML = `
      <div class="who"><b>${esc(c.name)}</b><span>${esc(c.sub)}</span></div>
      <div class="trust">${hearts}</div>
      ${c.you ? `<div class="you">You: ${esc(c.you)}</div>` : ''}
      ${c.line ? `<div class="line">“${esc(c.line)}”</div>` : ''}
      ${c.note ? `<div class="note">${esc(c.note)}</div>` : ''}
      <div class="opts">${c.options
        .map((o, i) => `<button data-id="${esc(o.id)}"><span><kbd>${i + 1}</kbd>${esc(o.label)}</span>${o.cost ? `<span class="cost">${esc(o.cost)}</span>` : ''}</button>`)
        .join('')}</div>
      <form class="ask">
        <input type="text" placeholder="Ask ${esc(c.name)} anything…" maxlength="200" ${c.busy ? 'disabled' : ''} />
        <button type="submit" ${c.busy ? 'disabled' : ''}>${c.busy ? '…' : 'Send'}</button>
      </form>`;
    this.cardEl.style.display = 'block';
  }

  close(): void {
    this.cardEl.style.display = 'none';
    this.ids = [];
  }
}
