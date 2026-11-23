/**
 * Shared places on screen for the fares and the phone: a column down the right under your name badge and the clock
 * (cards: cash, passengers, missions), and a column at the top in the middle (the phone's alert, then short lines
 * that fade: what people say, money, achievements).
 */

const CSS = `
#ho-hud-col { position: fixed; z-index: 88; top: 84px; right: max(8px, env(safe-area-inset-right)); width: min(250px, 46vw);
  display: flex; flex-direction: column; gap: 6px; pointer-events: none; font: 13px/1.35 system-ui, sans-serif; color: #fff; }
#ho-top-col { position: fixed; z-index: 87; left: 50%; top: 56px; transform: translateX(-50%); width: min(440px, 80vw);
  display: flex; flex-direction: column; align-items: center; gap: 6px; pointer-events: none; }
#ho-top-col .line { font: 14px/1.35 system-ui, sans-serif; color: #fff; background: rgba(0, 0, 0, .62); padding: 6px 12px;
  border-radius: 8px; text-align: center; transition: opacity .5s; }
#ho-top-col .line.money { color: #fde68a; font-weight: 600; }
#ho-top-col .line.friend { color: #fbcfe8; }
#ho-top-col .line.class { color: #bfdbfe; }
#ho-top-col .line.big { font-size: 16px; background: rgba(120, 84, 0, .82); border: 1px solid #f6c628; }
#ho-top-col .line.achieve { font-size: 15px; background: rgba(30, 64, 30, .85); border: 1px solid #4ade80; color: #dcfce7; }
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

/** A line at the top in the middle for a few seconds (at most four at once). */
export function toast(text: string, kind?: LineKind): void {
  const col = topColumn();
  const d = document.createElement('div');
  d.className = kind ? `line ${kind}` : 'line';
  d.textContent = text;
  col.appendChild(d);
  const lines = col.querySelectorAll('.line');
  for (let i = 0; i < lines.length - 4; i++) lines[i].remove();
  const life = kind === 'big' || kind === 'achieve' ? 7000 : 4500;
  setTimeout(() => (d.style.opacity = '0'), life);
  setTimeout(() => d.remove(), life + 600);
}
