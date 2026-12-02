/**
 * A calm notice that slides in from the side of the screen. It is deliberately not a toast: it never joins the top
 * column, it never uses the phone, and it is throttled so opening dialogue does not fill the edge with messages.
 */
export const SIDE_NOTICE_GAP_MS = 30_000;
export const SIDE_NOTICE_LIFE_MS = 7_500;

/** Pure timing rule: one side notice at most every `gapMs`. Call with `performance.now()`-style milliseconds. */
export function sideNoticeAllowed(now: number, lastAt: number | null, gapMs = SIDE_NOTICE_GAP_MS): boolean {
  if (!Number.isFinite(now) || !Number.isFinite(lastAt ?? 0)) return false;
  return lastAt === null || now - lastAt >= gapMs;
}

let lastShown: number | null = null;
const active = new Set<HTMLDivElement>();

/** The side column, created lazily so Node tests and fixed views never need a document. */
function column(): HTMLDivElement | null {
  if (typeof document === 'undefined') return null;
  const id = 'ho-side-notices';
  let el = document.getElementById(id) as HTMLDivElement | null;
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    document.body.appendChild(el);
  }
  if (!document.getElementById('ho-side-notice-css')) {
    const style = document.createElement('style');
    style.id = 'ho-side-notice-css';
    style.textContent = `
#ho-side-notices { position: fixed; z-index: 89; right: max(8px, env(safe-area-inset-right)); top: 132px;
  width: min(280px, 62vw); display: flex; flex-direction: column; gap: 6px; pointer-events: none;
  font: 13px/1.35 system-ui, sans-serif; color: #fff; }
.ho-side-notice { background: rgba(12, 18, 30, .92); border: 1px solid rgba(96, 165, 250, .42);
  border-left: 3px solid #60a5fa; border-radius: 10px; padding: 9px 11px;
  box-shadow: 0 6px 20px rgba(0,0,0,.45); transform: translateX(120%); opacity: 0;
  transition: transform .45s cubic-bezier(.2,.9,.25,1), opacity .45s ease; }
.ho-side-notice.in { transform: none; opacity: 1; }
.ho-side-notice.out { transform: translateX(120%); opacity: 0; }
.ho-side-notice b { color: #bfdbfe; display: block; font-size: 11px; letter-spacing: .8px; text-transform: uppercase; margin-bottom: 2px; }
@media (pointer: coarse) { #ho-side-notices { top: 118px; width: min(240px, 54vw); } }
`;
    document.head.appendChild(style);
  }
  return el;
}

/** Show one notice at the side. Returns false when throttled or when there is no document. */
export function showSideNotice(text: string, title = 'Around Ho', opts: { force?: boolean; lifeMs?: number } = {}): boolean {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!opts.force && !sideNoticeAllowed(now, lastShown)) return false;
  const col = column();
  if (!col) return false;
  lastShown = now;
  const el = document.createElement('div');
  el.className = 'ho-side-notice';
  el.innerHTML = `<b>${title.replace(/[&<>]/g, '')}</b><span>${text.replace(/[&<>]/g, '')}</span>`;
  col.appendChild(el);
  active.add(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => {
    el.classList.add('out');
    active.delete(el);
    setTimeout(() => el.remove(), 500);
  }, opts.lifeMs ?? SIDE_NOTICE_LIFE_MS);
  return true;
}

/** Clear any side notices (used on New Game / skip). Mostly for tests and debug. */
export function clearSideNotices(): void {
  for (const el of active) el.remove();
  active.clear();
  lastShown = null;
}
