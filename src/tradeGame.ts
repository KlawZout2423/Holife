// Buying from the roadside vendors (trade.ts): on foot by an open stall, B (or a tap on the box) opens what it sells;
// 1-9 (or a tap) buys, B, Escape or another tap on the box closes. Each stall keeps its own stock through the day. What you buy goes in your bag (for now kept
// only while you play).
import type { Stall } from './scene/market.ts';
import { GOODS, isOpen, Stock } from './trade.ts';
import { wasPressed } from './input.ts';
import { toast } from './ui/toast.ts';
import { cedis } from './wallet.ts';

const REACH = 2; // m from the stall's patch

export const STALL_NAMES: Record<Stall['kind'], string> = {
  kiosk: 'provisions kiosk',
  umbrella: 'phone accessories stand',
  produce: 'produce shop',
  food: 'food stand',
  grill: 'khebab grill',
  'chop bar': 'chop bar',
  'drinking spot': 'drinking spot',
};

export interface TradeGame {
  /** What you've bought, by good id. */
  readonly bag: Map<string, number>;
  update(hours: number, me: { x: number; z: number }, seated: boolean): void;
}

export function createTrade(o: { stalls: readonly Stall[]; wallet: { spend(p: number): boolean }; seed?: number }): TradeGame {
  let seed = o.seed ?? 11;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const stocks = new Map<Stall, Stock>();
  const bag = new Map<string, number>();
  let day = 0;
  let prev = -1;
  let open: Stall | null = null;
  const box = document.createElement('div');
  box.id = 'ho-stall';
  box.style.cssText = 'position:fixed;left:50%;bottom:120px;transform:translateX(-50%);max-width:92vw;max-height:70vh;overflow-y:auto;padding:10px 14px;border-radius:10px;background:rgba(20,20,24,.85);color:#fff;font:15px system-ui;z-index:29;display:none;cursor:pointer';
  document.body.appendChild(box);
  // A phone has no B key: the box itself opens and closes the list (its goods are buttons of their own).
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  let nearNow: Stall | null = null;
  box.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('button') || !nearNow || !isOpen(nearNow.kind, hoursNow)) return;
    open = open ? null : nearNow;
  });
  let shown = '';
  let hoursNow = 0;
  const stockOf = (s: Stall) => {
    let st = stocks.get(s);
    if (!st) stocks.set(s, (st = new Stock(s.kind, day, rand)));
    st.newDay(day);
    return st;
  };
  const buy = (s: Stall, i: number) => {
    const good = GOODS[s.kind][i];
    if (!good) return;
    const res = stockOf(s).buy(good.id, o.wallet, hoursNow);
    if (res === 'bought') {
      bag.set(good.id, (bag.get(good.id) ?? 0) + 1);
      toast(`Bought ${good.name} for ${cedis(good.price)}.`, 'money');
    } else toast(res === 'short' ? `${good.name} is ${cedis(good.price)}. Not enough cash.` : res === 'sold out' ? `${good.name} is sold out today.` : 'They are closed.');
    shown = ''; // stock changed: redraw
  };
  const draw = (html: string, s: Stall | null) => {
    if (html === shown) return;
    shown = html;
    box.style.display = html ? '' : 'none';
    box.innerHTML = html;
    if (!s || !html.includes('data-menu')) return;
    GOODS[s.kind].forEach((good, i) => {
      const b = document.createElement('button');
      b.textContent = `${i + 1}. ${good.name} · ${cedis(good.price)}${stockOf(s).left(good.id) ? '' : ' (sold out)'}`;
      b.style.cssText = 'display:block;width:100%;margin:6px 0 0;padding:8px 10px;border:0;border-radius:8px;text-align:left;font:15px system-ui';
      b.addEventListener('click', () => buy(s, i));
      box.appendChild(b);
    });
  };

  // In the capture phase, so with the menu open the number keys buy here and don't also wave (ui/social.ts emotes).
  window.addEventListener(
    'keydown',
    (e) => {
      if (!open || e.ctrlKey || e.metaKey || e.altKey) return;
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (n) buy(open, Number(n[1]) - 1);
      else if (e.code === 'Escape') open = null;
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );

  return {
    bag,
    update(hours, me, seated) {
      if (prev >= 0 && hours < prev - 12) day++;
      prev = hours;
      hoursNow = hours;
      let near: Stall | null = null;
      if (!seated) {
        let best = REACH;
        for (const s of o.stalls) {
          const d = Math.hypot(Math.max(s.minX - me.x, 0, me.x - s.maxX), Math.max(s.minZ - me.z, 0, me.z - s.maxZ));
          if (d < best) [best, near] = [d, s];
        }
      }
      nearNow = near;
      if (open && open !== near) open = null;
      if (near && wasPressed('KeyB')) open = open ? null : near;
      if (!near) return draw('', null);
      const title = STALL_NAMES[near.kind];
      if (!isOpen(near.kind, hours)) return draw(`The ${title} is closed now.`, null);
      if (touch) draw(open ? `<b>${title}</b> · tap to buy · tap here to close<span data-menu></span>` : `🛒 Tap to buy at the ${title}`, near);
      else draw(open ? `<b>${title}</b> · <kbd>1</kbd>-<kbd>9</kbd> buy · <kbd>B</kbd> close<span data-menu></span>` : `<kbd>B</kbd> buy at the ${title}`, near);
    },
  };
}
