/**
 * Phones: the HUD comes from many modules, each pinned to its own spot, and on a small screen the spots meet. The
 * phone's alert sat under the cash card, and so did the tutorial card. "Drive", "Talk to" and "Shake hands" landed
 * on one line, and the cards on the right covered the buttons in landscape. When phone layout is active, this
 * measures what is showing (batched reads before writes, triggered by DOM/resize changes rather than every frame)
 * and moves the shared places so nothing covers anything else:
 *  - the column at the top (the phone's alert, the tutorial card, the lines that fade; the players' notices under it)
 *    goes between the minimap and the cards on the right when there's room (landscape), else under both (portrait);
 *  - the prompts at the bottom in the middle stack one above the other, above the driving readout;
 *  - the cards on the right stop above the buttons under them;
 *  - the lines (ui/toast.ts) show one or two at a time, as many as fit, and wait while a panel covers their place.
 * Wider screens with a mouse keep the layout they had: everything set here is taken back off and no loop runs.
 */
import { lineRoom, lineRoomReset } from './toast.ts';

const PHONE = '(pointer: coarse), (max-width: 600px)';
const GAP = 8;
/** At most this many lines at once on a phone, however much room. */
const MAX_LINES = 2;

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const byId = (id: string) => document.getElementById(id);
const one = (sel: string) => document.querySelector<HTMLElement>(sel);

function showing(el: Element | null): el is HTMLElement {
  if (!el) return false;
  if ((el as HTMLElement).style?.display === 'none') return false;
  const s = getComputedStyle(el);
  if (s.display === 'none' || s.visibility === 'hidden') return false;
  const r = el.getBoundingClientRect();
  return r.width >= 1 && r.height >= 1;
}

function box(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

function union(els: readonly (Element | null)[]): Box | null {
  let u: Box | null = null;
  for (const el of els) {
    if (!showing(el)) continue;
    const b = box(el);
    u = u ? { left: Math.min(u.left, b.left), top: Math.min(u.top, b.top), right: Math.max(u.right, b.right), bottom: Math.max(u.bottom, b.bottom) } : b;
  }
  return u;
}

const meets = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Pure placement for the top-center column: between left and right corners when >= 280 px fits, else below both. */
export function computeTopCol(
  vw: number,
  leftBlock: Box | null,
  rightBlock: Box | null,
  withPhone: Box | null,
): { colLeft: number; colWidth: number; colTop: number } {
  const top0 = Math.min(leftBlock?.top ?? 12, rightBlock?.top ?? 12);
  const fromLeft = leftBlock ? leftBlock.right + GAP : GAP;
  let effectiveRight = rightBlock;
  if (withPhone && withPhone.left - GAP - fromLeft >= 280) effectiveRight = withPhone;
  const toRight = effectiveRight ? effectiveRight.left - GAP : vw - GAP;
  if (toRight - fromLeft >= 280) {
    const colWidth = Math.min(420, toRight - fromLeft);
    return { colWidth, colLeft: fromLeft + (toRight - fromLeft - colWidth) / 2, colTop: top0 };
  }
  const colWidth = Math.min(420, vw - 2 * 12);
  return { colWidth, colLeft: (vw - colWidth) / 2, colTop: Math.max(leftBlock?.bottom ?? 0, rightBlock?.bottom ?? 0) + GAP };
}

/** Pure bottom offset for stacked prompts, guaranteed to stay above `#drive` when driving. */
export function computePromptBase(
  vh: number,
  portrait: boolean,
  driveBox: Box | null,
  ceiling: number,
  totalHeight: number,
): number {
  const floor = driveBox ? Math.max(GAP, vh - driveBox.top + GAP) : GAP;
  let base = Math.max(floor, (portrait ? 0.28 : 0.34) * vh);
  if (totalHeight > 0 && vh - base - totalHeight < ceiling) {
    base = Math.max(floor, vh - ceiling - totalHeight);
  }
  return base;
}

/** Inline styles this module set, so they can all be taken off again when the screen stops being a phone's. */
const touched = new Map<HTMLElement, Set<string>>();
function set(el: HTMLElement, prop: string, value: string): void {
  if (el.style.getPropertyValue(prop) === value) return;
  let props = touched.get(el);
  if (!props) touched.set(el, (props = new Set()));
  // The first time: keep what the module itself had inline (the stall's and the robber's boxes pin their own bottom).
  if (!props.has(prop)) el.dataset[`ho${prop.replace(/-./g, (m) => m[1].toUpperCase())}`] = el.style.getPropertyValue(prop);
  props.add(prop);
  el.style.setProperty(prop, value);
}
function restore(): void {
  for (const [el, props] of touched) {
    for (const prop of props) {
      const key = `ho${prop.replace(/-./g, (m) => m[1].toUpperCase())}`;
      el.style.setProperty(prop, el.dataset[key] ?? '');
      delete el.dataset[key];
    }
  }
  touched.clear();
}

/** One pass: read all geometry first, then apply writes so we never force mid-pass synchronous reflows. */
function layout(): void {
  const vw = innerWidth;
  const vh = innerHeight;
  const portrait = vh > vw;

  // ---- Read phase ----
  const drive = byId('drive');
  const driveShowing = showing(drive);
  const driveBox = driveShowing && drive ? box(drive) : null;

  const col = byId('ho-top-col');
  const hud = byId('ho-hud-col');
  const leftBlock = union([byId('ho-minimap-container'), byId('clock')]);
  const cards = [byId('profile-badge'), ...(hud ? Array.from(hud.children) : [])];
  const rightBlock = union(cards);
  const withPhone = union([...cards, byId('ho-phone')]);
  const { colLeft, colWidth, colTop } = computeTopCol(vw, leftBlock, rightBlock, withPhone);

  let fixedH = 0;
  let contentH = 0;
  if (col) {
    for (const c of Array.from(col.children)) {
      if (!showing(c)) continue;
      const b = box(c);
      const h = b.bottom - b.top;
      contentH += h + 6;
      if (!c.classList.contains('line')) fixedH += h + 6;
    }
  }
  const colBottom = colTop + (contentH > 0 ? contentH - 6 : 0);

  const notices = one('.ho-toasts');
  const noticesH = notices && notices.children.length ? (() => { const b = box(notices); return b.bottom - b.top; })() : 0;
  const noticesTop = colBottom + (colBottom > colTop ? 6 : 0);
  const noticesBottom = noticesH > 0 ? noticesTop + noticesH : colBottom;

  const talk = byId('ho-talk');
  const prompts = [byId('ho-robbery'), byId('ho-stall'), byId('prompt'), byId('ho-talk-prompt'), one('.ho-greet')].filter(showing);
  const promptHeights = prompts.map((p) => p.getBoundingClientRect().height);
  const totalPrompts = promptHeights.length ? promptHeights.reduce((s, h) => s + h + GAP, -GAP) : 0;
  const ceiling = Math.max(noticesBottom, leftBlock?.bottom ?? 0) + GAP;
  const promptBase = computePromptBase(vh, portrait, driveBox, ceiling, totalPrompts);

  const hudBox = hud ? box(hud) : null;
  let hudLimit = vh - GAP;
  if (hudBox) {
    const below = document.querySelectorAll('.ho-stack > *, .ho-round');
    for (const b of Array.from(below)) {
      if (!showing(b)) continue;
      const r = box(b);
      if (r.top > hudBox.top + 20 && r.left < hudBox.right && hudBox.left < r.right) hudLimit = Math.min(hudLimit, r.top - GAP);
    }
  }

  let promptsTop = vh;
  if (prompts.length) {
    let at = promptBase;
    for (let i = 0; i < prompts.length; i++) at += promptHeights[i] + GAP;
    promptsTop = vh - at + GAP;
  }

  const place: Box = { left: colLeft, top: colTop + fixedH, right: colLeft + colWidth, bottom: colTop + fixedH + 92 };
  let covered = false;
  for (const p of [byId('ho-phone'), byId('ho-talk'), one('.ho-panel.open'), one('.ho-controls.open')]) {
    if (showing(p) && meets(place, box(p))) covered = true;
  }

  // ---- Write phase ----
  document.body.classList.toggle('ho-driving', driveShowing);
  if (col) {
    set(col, 'left', `${colLeft + colWidth / 2}px`);
    set(col, 'top', `${colTop}px`);
    set(col, 'width', `${colWidth}px`);
  }
  if (notices) {
    set(notices, 'left', `${colLeft + colWidth / 2}px`);
    set(notices, 'top', `${noticesTop}px`);
    set(notices, 'max-width', `${colWidth}px`);
  }
  if (talk) set(talk, 'max-height', fixedH ? `${Math.max(0.4 * vh, vh - 24 - colBottom - GAP)}px` : '74vh');

  let at = promptBase;
  prompts.forEach((p, i) => {
    set(p, 'bottom', `${Math.round(at)}px`);
    at += promptHeights[i] + GAP;
  });

  if (hud && hudBox) {
    set(hud, 'max-height', `${Math.max(48, hudLimit - hudBox.top)}px`);
    set(hud, 'overflow', 'hidden');
  }

  const bottomLimit = Math.min(promptsTop - GAP, vh * (portrait ? 0.5 : 0.62));
  const room = Math.floor((bottomLimit - colTop - fixedH) / 46);
  lineRoom(Math.max(1, Math.min(MAX_LINES, room)), covered);
}

/**
 * Starts the responsive phone layout manager. No animation-frame loop runs on desktop; on phones,
 * layout runs only when DOM/style/viewport changes occur, coalesced into a single animation frame.
 */
export function startPhoneLayout(): void {
  if (typeof window === 'undefined' || typeof matchMedia === 'undefined') return;
  const phone = matchMedia(PHONE);
  let rafId: number | null = null;
  let mutating = false;
  let observer: MutationObserver | null = null;
  let active = false;

  const schedule = () => {
    if (!active || mutating || rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      if (!active) return;
      mutating = true;
      try {
        layout();
      } finally {
        // Drain records generated by layout() itself before clearing mutating,
        // because MutationObserver callbacks fire asynchronously in a microtask.
        observer?.takeRecords();
        mutating = false;
      }
    });
  };

  const enable = () => {
    if (active) return;
    active = true;
    window.addEventListener('resize', schedule);
    if (typeof MutationObserver !== 'undefined') {
      observer = new MutationObserver(schedule);
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['style', 'class'],
      });
    }
    schedule();
  };

  const disable = () => {
    if (!active) return;
    active = false;
    window.removeEventListener('resize', schedule);
    observer?.disconnect();
    observer = null;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    restore();
    lineRoomReset();
    document.body.classList.remove('ho-driving');
  };

  const sync = () => {
    if (phone.matches) enable();
    else disable();
  };

  phone.addEventListener('change', sync);
  sync();
}
