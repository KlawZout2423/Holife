/**
 * Your phone: an alert at the top when something comes in (a ride request, a lecture, a friend's message) with
 * Accept (Y) and Skip (X); a card on the right for each mission you've taken, with how far it is and how it's going;
 * and the phone itself (P): today's lectures, your friends, the semester, your money and your achievements.
 * Buttons are big enough to tap, for phones and tablets with no keyboard.
 */

import { hudColumn, topColumn } from './toast.ts';
import { setUiActivityState } from './uiState.ts';

const CSS = `
/* ── Alert card ──────────────────────────────────────────────────────── */
#ho-alert { pointer-events: auto; width: min(400px, 88vw);
  background: rgba(12,16,24,.94); color: #fff; border-radius: 16px;
  border: 1px solid rgba(255,255,255,.16); box-shadow: 0 10px 32px rgba(0,0,0,.55);
  padding: 12px 14px 10px; font: 13px/1.4 system-ui, sans-serif;
  animation: ho-alert-in .22s ease-out; overflow: hidden; }
@keyframes ho-alert-in { from { transform: translateY(-16px) scale(.96); opacity: 0; } to { transform: none; opacity: 1; } }
/* coloured top-bar accent */
#ho-alert::before { content:''; display:block; height:3px; border-radius:2px; background:linear-gradient(90deg,#22c55e,#16a34a); margin:-12px -14px 10px; }
#ho-alert .from { font-size:10px; font-weight:600; color:rgba(255,255,255,.52); text-transform:uppercase; letter-spacing:.8px; margin-bottom:4px; }
#ho-alert .top { display:flex; gap:12px; align-items:flex-start; }
#ho-alert .icon-wrap { width:38px; height:38px; border-radius:10px; background:rgba(34,197,94,.16);
  display:flex; align-items:center; justify-content:center; font-size:20px; flex-shrink:0; }
#ho-alert .title { font-weight:700; font-size:15px; line-height:1.25; color:#fff; }
#ho-alert .body { color:rgba(255,255,255,.8); font-size:13px; margin-top:4px; line-height:1.35; }
#ho-alert .buttons { display:flex; gap:8px; margin-top:12px; }
#ho-alert button { flex:1; min-height:36px; font:600 13px system-ui,sans-serif; border-radius:10px; padding:8px 12px; cursor:pointer; border:0; transition:opacity .15s; }
#ho-alert button:active { opacity:.75; }
#ho-alert .yes { background:linear-gradient(135deg,#22c55e,#16a34a); color:#fff; }
#ho-alert .no { background:rgba(255,255,255,.11); color:rgba(255,255,255,.88); }
#ho-alert kbd, #ho-mission kbd, #ho-phone kbd { font:bold 11px system-ui,sans-serif; background:rgba(0,0,0,.32); border-radius:4px; padding:1px 5px; margin-right:4px; }
#ho-alert .time { height:2px; background:rgba(255,255,255,.1); border-radius:1px; margin-top:9px; overflow:hidden; }
#ho-alert .time i { display:block; height:100%; background:#22c55e; transition:width .1s linear; }

/* ── Mission card ────────────────────────────────────────────────────── */
#ho-mission { min-height: 62px; }
#ho-mission .head { display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; }
#ho-mission .head b { font-size:11px; font-weight:700; letter-spacing:.7px; color:rgba(255,255,255,.65); text-transform:uppercase; }
#ho-mission .head button, #ho-mission .act { pointer-events:auto; cursor:pointer; font:600 12px system-ui,sans-serif;
  background:rgba(255,255,255,.12); color:#fff; border:0; border-radius:8px; padding:5px 10px; min-height:28px; }
#ho-mission .act { margin-top:6px; background:linear-gradient(135deg,#22c55e,#16a34a); }
#ho-mission .row { display:flex; align-items:flex-start; gap:8px; padding:4px 0; }
#ho-mission .dot { width:8px; height:8px; border-radius:50%; flex-shrink:0; margin-top:5px; }
#ho-mission .what { font-size:13px; font-weight:600; line-height:1.3; color:#fff; }
#ho-mission .what small { display:block; font-size:12px; font-weight:400; color:rgba(255,255,255,.72); margin-top:2px; }
#ho-mission .meter { height:4px; border-radius:2px; background:rgba(255,255,255,.12); margin-top:6px; overflow:hidden; }
#ho-mission .meter i { display:block; height:100%; border-radius:2px; transition:width .3s; }
#ho-mission .tip { font-size:12px; color:rgba(255,255,255,.68); line-height:1.35; padding:2px 0; }

/* ── Phone panel (HoOS) ──────────────────────────────────────────────── */
#ho-phone { position:fixed; z-index:95; right:max(12px,env(safe-area-inset-right)); top:50%; transform:translateY(-50%);
  width:min(332px,89vw); max-height:80vh; display:none; flex-direction:column; pointer-events:auto;
  background:linear-gradient(165deg,#0d1322 0%,#090d16 100%); color:#fff;
  border-radius:26px; border:1px solid rgba(255,255,255,.14); box-shadow:0 18px 52px rgba(0,0,0,.74);
  overflow:hidden; font:13px/1.4 system-ui,sans-serif; animation:ho-phone-in .2s ease-out; }
@keyframes ho-phone-in { from { transform:translateY(calc(-50% + 10px)) scale(.97); opacity:0; } to { transform:translateY(-50%) scale(1); opacity:1; } }
/* status bar */
#ho-phone .ho-status { display:flex; justify-content:space-between; align-items:center;
  padding:10px 16px 6px; font-size:11px; color:rgba(255,255,255,.55); flex-shrink:0; }
#ho-phone .ho-status-r { display:flex; align-items:center; gap:6px; }
#ho-phone .ho-net { font:700 10px/1 system-ui,sans-serif; letter-spacing:.5px; color:#34d399; }
#ho-phone .ho-status .ho-sig { display:flex; gap:2px; align-items:flex-end; }
#ho-phone .ho-status .ho-sig span { width:3px; border-radius:1px; background:rgba(255,255,255,.7); }
/* header row */
#ho-phone .ho-ph-head { display:flex; align-items:center; gap:10px; padding:4px 16px 12px;
  border-bottom:1px solid rgba(255,255,255,.08); flex-shrink:0; }
#ho-phone .ho-ph-icon { width:38px; height:38px; border-radius:12px; background:linear-gradient(135deg,#059669,#0284c7);
  display:flex; align-items:center; justify-content:center; flex-shrink:0; box-shadow:0 4px 12px rgba(5,150,105,.35); }
#ho-phone .ho-ph-title { font-weight:700; font-size:15px; letter-spacing:.2px; }
#ho-phone .ho-ph-sub { font-size:11px; color:rgba(255,255,255,.48); margin-top:1px; }
#ho-phone .ho-ph-close { margin-left:auto; font:600 12px system-ui,sans-serif; background:rgba(255,255,255,.1); color:#fff;
  border:0; border-radius:9px; padding:5px 10px; cursor:pointer; pointer-events:auto; }
#ho-phone .ho-ph-close:hover { background:rgba(255,255,255,.18); }
/* scrollable app body */
#ho-phone .ho-ph-body { flex:1; overflow-y:auto; padding:10px 0 12px; min-height:180px; }
#ho-phone h3 { font-size:10px; letter-spacing:.9px; text-transform:uppercase; color:rgba(255,255,255,.42); margin:12px 16px 5px; }
#ho-phone h3:first-child { margin-top:4px; }
#ho-phone .item { display:flex; justify-content:space-between; gap:8px; padding:6px 16px;
  border-bottom:1px solid rgba(255,255,255,.05); }
#ho-phone .item span:last-child { color:rgba(255,255,255,.68); text-align:right; }
#ho-phone .locked { opacity:.42; }
#ho-phone .bar { height:5px; border-radius:3px; background:rgba(255,255,255,.1); margin:4px 16px 2px; overflow:hidden; }
#ho-phone .bar i { display:block; height:100%; background:linear-gradient(90deg,#34d399,#38bdf8); }
/* Ho MoMo hero card */
#ho-phone .ho-momo { margin:4px 14px 10px; padding:14px; border-radius:16px;
  background:linear-gradient(135deg,#064e3b 0%,#0f766e 60%,#ca8a04 140%);
  border:1px solid rgba(255,255,255,.16); box-shadow:0 8px 24px rgba(0,0,0,.35); }
#ho-phone .ho-momo-top { display:flex; justify-content:space-between; align-items:center; font-size:10px;
  letter-spacing:.9px; text-transform:uppercase; color:rgba(255,255,255,.78); }
#ho-phone .ho-momo-badge { background:rgba(250,204,21,.22); color:#fde047; border:1px solid rgba(250,204,21,.4);
  border-radius:999px; padding:2px 7px; font-weight:700; font-size:10px; }
#ho-phone .ho-momo-bal { font-size:24px; font-weight:800; font-variant-numeric:tabular-nums; margin:6px 0 2px; letter-spacing:-.3px; }
#ho-phone .ho-momo-sub { font-size:11px; color:rgba(255,255,255,.78); }
#ho-phone .ho-btn-row { padding:6px 16px; border-bottom:1px solid rgba(255,255,255,.05); }
#ho-phone .ho-act-btn { width:100%; display:flex; justify-content:space-between; align-items:center; gap:8px;
  border:1px solid rgba(52,211,153,.35); border-radius:10px; padding:7px 10px; cursor:pointer; pointer-events:auto;
  background:rgba(16,185,129,.14); color:#ecfdf5; font:600 12px system-ui,sans-serif; text-align:left; }
#ho-phone .ho-act-btn:hover { background:rgba(16,185,129,.26); }
#ho-phone .ho-act-btn small { color:#a7f3d0; font-weight:500; }
/* bottom app dock */
#ho-phone .ho-dock { display:grid; grid-template-columns:repeat(4,1fr); gap:4px; padding:8px 10px 10px;
  background:rgba(7,10,18,.92); border-top:1px solid rgba(255,255,255,.08); flex-shrink:0; }
#ho-phone .ho-tab { display:flex; flex-direction:column; align-items:center; gap:3px; padding:6px 4px;
  border:0; border-radius:12px; background:transparent; color:rgba(255,255,255,.52);
  font:600 10px/1 system-ui,sans-serif; cursor:pointer; pointer-events:auto; transition:background .15s,color .15s; }
#ho-phone .ho-tab:hover { background:rgba(255,255,255,.06); color:rgba(255,255,255,.85); }
#ho-phone .ho-tab.active { background:rgba(52,211,153,.14); color:#34d399; }
#ho-phone .ho-empty { padding:24px 16px; text-align:center; color:rgba(255,255,255,.45); font-size:12px; }
`;

// SVG icons for phone panel (inline, currentColor)
const SVG_PHONE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2"/><circle cx="12" cy="17" r="1" fill="#fff"/><line x1="8" y1="6" x2="16" y2="6"/></svg>`;
const SVG_SIG = `<span class="ho-sig"><span style="height:4px"></span><span style="height:7px"></span><span style="height:10px"></span></span>`;
const TAB_ICONS: Record<PhoneTab, string> = {
  campus: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`,
  momo: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`,
  circle: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  badges: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>`,
};

export type PhoneTab = 'campus' | 'momo' | 'circle' | 'badges';
export type PhoneRow =
  | [string, string]
  | { bar: number }
  | { locked: [string, string] }
  | { button: { cmd: string; label: string; hint?: string } };
export interface PhoneSection {
  title: string;
  rows: readonly PhoneRow[];
}
export interface PhoneMeta {
  clock?: string;
  battery?: number;
  energy?: number;
  dumsor?: boolean;
  momo?: string;
}

const TAB_LABELS: readonly { id: PhoneTab; label: string }[] = [
  { id: 'campus', label: 'Campus' },
  { id: 'momo', label: 'MoMo' },
  { id: 'circle', label: 'Circle' },
  { id: 'badges', label: 'Badges' },
];

/** Groups flat phone sections into HoOS's 4 apps without changing caller contracts. */
export function groupPhoneSections(sections: readonly PhoneSection[]): Record<PhoneTab, PhoneSection[]> {
  const out: Record<PhoneTab, PhoneSection[]> = { campus: [], momo: [], circle: [], badges: [] };
  for (const s of sections) {
    const t = s.title.toLowerCase();
    if (t.startsWith('money') || t.includes('wallet') || t.includes('momo')) out.momo.push(s);
    else if (t.startsWith('friend') || t.startsWith('people') || t.startsWith('circle')) out.circle.push(s);
    else if (t.startsWith('achievement') || t.startsWith('badge')) out.badges.push(s);
    else out.campus.push(s);
  }
  return out;
}

/** Named area of Ho for the live HUD zone pill, derived from world coordinates (m). */
export function hoZoneName(x: number, z: number): string {
  if (z >= 1180 && x >= 35) return 'UHAS';
  if (Math.hypot(x - 100.1, z + 1192.4) <= 140 || z < -1050) return 'Mirage';
  if (Math.hypot(x + 527.5, z + 341.4) <= 180) return 'Maryland';
  if (Math.hypot(x - 7.3, z - 156.9) <= 45) return 'Nogora Junction';
  if (z < -2) return 'HTU Campus';
  if (z <= 54 && Math.abs(x) <= 22) return 'HTU Main Gate';
  if (z > 54) return 'Poly Road';
  if (x > 30) return 'Gbalave St';
  return 'Ho Town';
}

function hoTime(): string {
  const d = new Date();
  return `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
}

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
  private shownStatus = '';
  private shownBody = '';
  private shownDock = '';
  private statusEl: HTMLDivElement | null = null;
  private bodyEl: HTMLDivElement | null = null;
  private dockEl: HTMLDivElement | null = null;
  private activeTab: PhoneTab = 'campus';
  private lastSections: readonly PhoneSection[] = [];
  /** What the buttons do (lifeGame.ts sets them). */
  onAccept: () => void = () => {};
  onSkip: () => void = () => {};
  onPhone: () => void = () => {};
  onAction: () => void = () => {};
  onCommand: (cmd: string) => void = () => {};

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
      const target = e.target as HTMLElement;
      const tab = target.closest<HTMLButtonElement>('.ho-tab');
      if (tab?.dataset.tab) {
        this.activeTab = tab.dataset.tab as PhoneTab;
        this.shownBody = '';
        this.shownDock = '';
        if (this.bodyEl) this.bodyEl.scrollTop = 0;
        this.phone(true, this.lastSections);
        return;
      }
      const cmdBtn = target.closest<HTMLButtonElement>('.ho-act-btn');
      if (cmdBtn?.dataset.cmd) {
        this.onCommand(cmdBtn.dataset.cmd);
        return;
      }
      if (target.closest('.ho-ph-close')) this.onPhone();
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
          <div class="top">
            <div class="icon-wrap">${a.icon}</div>
            <div><div class="title">${esc(a.title)}</div><div class="body">${esc(a.body)}</div></div>
          </div>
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
    return this.phoneEl.style.display === 'flex';
  }

  private lastMeta: PhoneMeta | undefined;

  /** Shows or hides the phone; `sections` are [heading, rows of [left, right] or a bar 0..1] in order. */
  phone(open: boolean, sections: readonly PhoneSection[], meta?: PhoneMeta): void {
    setUiActivityState({ phone: open });
    this.phoneEl.style.display = open ? 'flex' : 'none';
    if (!open) return;
    this.lastSections = sections;
    if (meta !== undefined) this.lastMeta = meta;
    const m = this.lastMeta;
    const grouped = groupPhoneSections(sections);
    const active = grouped[this.activeTab];
    const renderRows = (rows: readonly PhoneRow[]) =>
      rows
        .map((r) =>
          Array.isArray(r)
            ? `<div class="item"><span>${esc(r[0])}</span><span>${esc(r[1])}</span></div>`
            : 'bar' in r
              ? `<div class="bar"><i style="width:${(Math.min(1, r.bar) * 100).toFixed(0)}%"></i></div>`
              : 'button' in r
                ? `<div class="ho-btn-row"><button class="ho-act-btn" data-cmd="${esc(r.button.cmd)}"><span>${esc(r.button.label)}</span>${r.button.hint ? `<small>${esc(r.button.hint)}</small>` : ''}</button></div>`
                : `<div class="item locked"><span>${esc(r.locked[0])}</span><span>${esc(r.locked[1])}</span></div>`,
        )
        .join('');

    let bodyHtml = '';
    if (this.activeTab === 'momo') {
      const cashRow = active.flatMap((s) => s.rows).find((r): r is [string, string] => Array.isArray(r) && r[0].toLowerCase() === 'cash');
      const kekeRow = active.flatMap((s) => s.rows).find((r): r is [string, string] => Array.isArray(r) && r[0].toLowerCase() === 'keke');
      const rest = active.map((s) => ({
        title: s.title,
        rows: s.rows.filter((r) => !(Array.isArray(r) && (r[0].toLowerCase() === 'cash' || r[0].toLowerCase() === 'keke'))),
      }));
      bodyHtml +=
        `<div class="ho-momo">` +
        `<div class="ho-momo-top"><span>Ho MoMo</span><span class="ho-momo-badge">GH₵</span></div>` +
        `<div class="ho-momo-bal">${esc(m?.momo ?? cashRow?.[1] ?? 'GH₵ 0.00')}</div>` +
        `<div class="ho-momo-sub">${esc(`Pocket Cash: ${cashRow?.[1] ?? 'GH₵ 0.00'}`)} · ${esc(kekeRow ? `Keke: ${kekeRow[1]}` : 'Student Wallet')}</div>` +
        `</div>`;
      bodyHtml += rest.filter((s) => s.rows.length).map((s) => `<h3>${esc(s.title)}</h3>${renderRows(s.rows)}`).join('');
    } else if (active.length) {
      bodyHtml = active.map((s) => `<h3>${esc(s.title)}</h3>${renderRows(s.rows)}`).join('');
    } else {
      bodyHtml = `<div class="ho-empty">Nothing here yet — explore Ho to fill this app.</div>`;
    }

    const gridTag = m?.dumsor ? '🕯️ DUMSOR' : '⚡ ON';
    const battTag = m?.battery !== undefined ? `🔋 ${Math.round(m.battery)}%` : '4G';
    const energyTag = m?.energy !== undefined ? ` · ⚡ ${Math.round(m.energy)}%` : '';
    const clockTag = m?.clock ?? hoTime();
    const statusHtml = `<span>${esc(clockTag)} · HoOS${energyTag}</span><span class="ho-status-r"><span class="ho-net">${gridTag} · ${battTag}</span>${SVG_SIG}</span>`;

    if (!this.statusEl) {
      this.phoneEl.innerHTML =
        `<div class="ho-status"></div>` +
        `<div class="ho-ph-head"><div class="ho-ph-icon">${SVG_PHONE_ICON}</div>` +
        `<div><div class="ho-ph-title">HoOS</div><div class="ho-ph-sub">Ho Technical University</div></div>` +
        `<button class="ho-ph-close"><kbd>P</kbd>Close</button></div>` +
        `<div class="ho-ph-body"></div>` +
        `<div class="ho-dock"></div>`;
      this.statusEl = this.phoneEl.querySelector('.ho-status');
      this.bodyEl = this.phoneEl.querySelector('.ho-ph-body');
      this.dockEl = this.phoneEl.querySelector('.ho-dock');
    }
    if (this.statusEl && statusHtml !== this.shownStatus) {
      this.shownStatus = statusHtml;
      this.statusEl.innerHTML = statusHtml;
    }
    if (this.bodyEl && bodyHtml !== this.shownBody) {
      const prevScroll = this.bodyEl.scrollTop;
      this.shownBody = bodyHtml;
      this.bodyEl.innerHTML = bodyHtml;
      this.bodyEl.scrollTop = prevScroll;
    }
    const innerDockHtml = TAB_LABELS.map(
      ({ id, label }) =>
        `<button class="ho-tab${this.activeTab === id ? ' active' : ''}" data-tab="${id}">${TAB_ICONS[id]}<span>${label}</span></button>`,
    ).join('');
    if (this.dockEl && innerDockHtml !== this.shownDock) {
      this.shownDock = innerDockHtml;
      this.dockEl.innerHTML = innerDockHtml;
    }
  }
}
