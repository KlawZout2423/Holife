/**
 * Your phone: an alert at the top when something comes in (a ride request, a lecture, a friend's message) with
 * Accept (Y) and Skip (X); a card on the right for each mission you've taken, with how far it is and how it's going;
 * and the phone itself (P): today's lectures, your friends, the semester, your money and your achievements.
 * Buttons are big enough to tap, for phones and tablets with no keyboard.
 */

import { hudColumn, topColumn } from './toast.ts';

const CSS = `
#ho-alert { pointer-events: auto; width: min(400px, 78vw); background: rgba(14, 18, 28, .94); color: #fff; border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, .22); box-shadow: 0 8px 28px rgba(0, 0, 0, .45); padding: 10px 12px 8px;
  font: 14px/1.35 system-ui, sans-serif; animation: ho-alert-in .25s ease-out; }
@keyframes ho-alert-in { from { transform: translateY(-14px); opacity: 0; } to { transform: none; opacity: 1; } }
#ho-alert .top { display: flex; gap: 10px; align-items: flex-start; }
#ho-alert .icon { font-size: 26px; line-height: 1; }
#ho-alert .title { font-weight: 700; }
#ho-alert .body { color: rgba(255, 255, 255, .82); font-size: 13px; margin-top: 2px; }
#ho-alert .from { font-size: 11px; color: rgba(255, 255, 255, .5); text-transform: uppercase; letter-spacing: .6px; }
#ho-alert .buttons { display: flex; gap: 8px; margin-top: 9px; }
#ho-alert button { flex: 1; font: 600 13px system-ui, sans-serif; border-radius: 8px; padding: 7px 0; cursor: pointer; border: 0; }
#ho-alert .yes { background: #22c55e; color: #052e12; }
#ho-alert .no { background: rgba(255, 255, 255, .14); color: #fff; }
#ho-alert kbd, #ho-mission kbd, #ho-phone kbd { font: bold 11px system-ui, sans-serif; background: rgba(0, 0, 0, .3); border-radius: 4px;
  padding: 0 5px; margin-right: 4px; }
#ho-alert .time { height: 3px; background: rgba(255, 255, 255, .12); border-radius: 2px; margin-top: 8px; overflow: hidden; }
#ho-alert .time i { display: block; height: 100%; background: #f6c628; }
#ho-mission .head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px; }
#ho-mission .head b { font-size: 12px; letter-spacing: .5px; color: rgba(255, 255, 255, .7); }
#ho-mission .head button, #ho-mission .act { pointer-events: auto; cursor: pointer; font: 600 12px system-ui, sans-serif;
  background: rgba(255, 255, 255, .14); color: #fff; border: 0; border-radius: 6px; padding: 3px 8px; }
#ho-mission .act { margin-top: 5px; background: #db2777; }
#ho-mission .meter { height: 5px; border-radius: 3px; background: rgba(255, 255, 255, .14); margin-top: 4px; overflow: hidden; }
#ho-mission .meter i { display: block; height: 100%; border-radius: 3px; transition: width .3s; }
#ho-phone { position: fixed; z-index: 95; right: max(12px, env(safe-area-inset-right)); top: 50%; transform: translateY(-50%);
  width: min(330px, 88vw); max-height: 78vh; overflow-y: auto; display: none; pointer-events: auto;
  background: #0d1220; color: #fff; border-radius: 26px; border: 3px solid #2b3245; box-shadow: 0 14px 40px rgba(0, 0, 0, .6);
  padding: 16px 16px 18px; font: 13px/1.4 system-ui, sans-serif; }
#ho-phone h2 { font-size: 15px; margin: 0 0 8px; display: flex; justify-content: space-between; align-items: center; }
#ho-phone h2 button { font: 600 12px system-ui, sans-serif; background: rgba(255, 255, 255, .14); color: #fff; border: 0;
  border-radius: 6px; padding: 3px 8px; cursor: pointer; }
#ho-phone h3 { font-size: 11px; letter-spacing: .8px; text-transform: uppercase; color: rgba(255, 255, 255, .5); margin: 14px 0 5px; }
#ho-phone .item { display: flex; justify-content: space-between; gap: 8px; padding: 4px 0; border-bottom: 1px solid rgba(255, 255, 255, .06); }
#ho-phone .item span:last-child { color: rgba(255, 255, 255, .7); text-align: right; }
#ho-phone .locked { opacity: .45; }
#ho-phone .bar { height: 6px; border-radius: 3px; background: rgba(255, 255, 255, .12); margin: 4px 0; overflow: hidden; }
#ho-phone .bar i { display: block; height: 100%; background: #60a5fa; }
`;

export interface AlertText {
  icon: string;
  from: string;
  title: string;
  body: string;
}

export interface MissionRow {
  color: string;
  title: string;
  sub: string;
  /** 0..1, drawn as a meter when given. */
  meter?: number;
  /** A button under it (and the key that does the same). */
  action?: { label: string; key: string };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class PhoneView {
  private readonly alertEl: HTMLDivElement;
  private readonly missionEl: HTMLDivElement;
  private readonly phoneEl: HTMLDivElement;
  private shownAlert = '';
  private shownMissions = '';
  private shownPhone = '';
  /** What the buttons do (lifeGame.ts sets them). */
  onAccept: () => void = () => {};
  onSkip: () => void = () => {};
  onPhone: () => void = () => {};
  onAction: () => void = () => {};

  constructor() {
    if (!document.getElementById('ho-phone-css')) {
      const style = document.createElement('style');
      style.id = 'ho-phone-css';
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    this.alertEl = document.createElement('div');
    this.alertEl.id = 'ho-alert';
    this.alertEl.style.display = 'none';
    topColumn().prepend(this.alertEl);
    this.missionEl = document.createElement('div');
    this.missionEl.id = 'ho-mission';
    this.missionEl.className = 'card';
    hudColumn().appendChild(this.missionEl);
    this.phoneEl = document.createElement('div');
    this.phoneEl.id = 'ho-phone';
    document.body.appendChild(this.phoneEl);
    // One listener each; the markup inside is replaced as things change.
    this.alertEl.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest('button');
      if (t?.classList.contains('yes')) this.onAccept();
      else if (t?.classList.contains('no')) this.onSkip();
    });
    this.missionEl.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest('button');
      if (t?.classList.contains('phone')) this.onPhone();
      else if (t?.classList.contains('act')) this.onAction();
    });
    this.phoneEl.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) this.onPhone();
    });
  }

  /** The alert at the top, or none; `left` is how much of its time is left, 0..1. */
  alert(a: AlertText | null, left: number): void {
    const key = a ? `${a.icon}|${a.title}|${a.body}` : '';
    if (key !== this.shownAlert) {
      this.shownAlert = key;
      this.alertEl.style.display = a ? 'block' : 'none';
      if (a) {
        this.alertEl.innerHTML = `
          <div class="from">${esc(a.from)}</div>
          <div class="top"><div class="icon">${a.icon}</div><div><div class="title">${esc(a.title)}</div><div class="body">${esc(a.body)}</div></div></div>
          <div class="buttons"><button class="yes"><kbd>Y</kbd>Accept</button><button class="no"><kbd>X</kbd>Skip</button></div>
          <div class="time"><i></i></div>`;
      }
    }
    if (a) (this.alertEl.querySelector('.time i') as HTMLElement).style.width = `${Math.max(0, left) * 100}%`;
  }

  /** The missions card: what you're doing, or a hint when nothing. */
  missions(rows: readonly MissionRow[], hint: string): void {
    const body = rows.length
      ? rows
          .map(
            (r) => `<div class="row"><span class="dot" style="background:${r.color}"></span><span class="what">${esc(r.title)}<small>${esc(r.sub)}</small>
            ${r.meter !== undefined ? `<div class="meter"><i style="width:${(Math.min(1, r.meter) * 100).toFixed(0)}%;background:${r.color}"></i></div>` : ''}
            ${r.action ? `<button class="act"><kbd>${esc(r.action.key)}</kbd>${esc(r.action.label)}</button>` : ''}</span></div>`,
          )
          .join('')
      : `<div class="tip">${esc(hint)}</div>`;
    const html = `<div class="head"><b>MISSIONS</b><button class="phone"><kbd>P</kbd>Phone</button></div>${body}`;
    if (html !== this.shownMissions) {
      this.shownMissions = html;
      this.missionEl.innerHTML = html;
    }
  }

  get open(): boolean {
    return this.phoneEl.style.display === 'block';
  }

  /** Shows or hides the phone; `sections` are [heading, rows of [left, right] or a bar 0..1] in order. */
  phone(open: boolean, sections: readonly { title: string; rows: readonly ([string, string] | { bar: number } | { locked: [string, string] })[] }[]): void {
    this.phoneEl.style.display = open ? 'block' : 'none';
    if (!open) return;
    const html =
      `<h2>📱 Phone <button><kbd>P</kbd>Close</button></h2>` +
      sections
        .map(
          (s) =>
            `<h3>${esc(s.title)}</h3>` +
            s.rows
              .map((r) =>
                Array.isArray(r)
                  ? `<div class="item"><span>${esc(r[0])}</span><span>${esc(r[1])}</span></div>`
                  : 'bar' in r
                    ? `<div class="bar"><i style="width:${(Math.min(1, r.bar) * 100).toFixed(0)}%"></i></div>`
                    : `<div class="item locked"><span>${esc(r.locked[0])}</span><span>${esc(r.locked[1])}</span></div>`,
              )
              .join(''),
        )
        .join('');
    if (html !== this.shownPhone) {
      this.shownPhone = html;
      this.phoneEl.innerHTML = html;
    }
  }
}
