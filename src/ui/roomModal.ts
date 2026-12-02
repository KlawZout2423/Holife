/**
 * The room-grade card: a short modal at the end of the opening chain. Prices come from lifestyle.ts (pesewas) and
 * are shown in cedis; a grade you cannot afford is visibly locked, and choosing one spends the cash in the adapter.
 */
import { cedis } from '../wallet.ts';
import { chooseRoom, lifestyleLabel, ROOM_GRADES, type Lifestyle, type RoomChoice } from '../lifestyle.ts';
import { setUiActivityState } from './uiState.ts';

export interface RoomRowView {
  id: string;
  name: string;
  detail: string;
  price: number;
  lifestyle: Lifestyle;
  priceLabel: string;
  affordable: boolean;
}

/** Pure view of the grades against the player's cash, for tests and the modal. */
export function roomRows(cash: number): RoomRowView[] {
  return ROOM_GRADES.map((r) => ({
    id: r.id,
    name: r.name,
    detail: r.detail,
    price: r.price,
    lifestyle: r.lifestyle,
    priceLabel: `${cedis(r.price)}/month`,
    affordable: Number.isFinite(cash) && cash >= r.price,
  }));
}

export interface RoomModalHandle {
  close(): void;
}

/** Open the modal. `onChoose` is called only with a room the player can afford; Escape closes without choosing. */
export function openRoomModal(opts: {
  cash: number;
  onChoose: (choice: RoomChoice) => void;
  onClose?: () => void;
}): RoomModalHandle | null {
  if (typeof document === 'undefined') return null;
  if (document.getElementById('ho-room-modal')) return null;

  if (!document.getElementById('ho-room-css')) {
    const style = document.createElement('style');
    style.id = 'ho-room-css';
    style.textContent = `
#ho-room-modal { position: fixed; inset: 0; z-index: 210; background: rgba(0,0,0,.68);
  display: flex; align-items: center; justify-content: center; font: 14px/1.4 system-ui, sans-serif; color: #fff; }
#ho-room-modal > div { width: min(520px, calc(100vw - 24px)); max-height: calc(100vh - 24px); overflow-y: auto;
  background: #101724; border: 1px solid rgba(96,165,250,.45); border-radius: 16px; padding: 18px; box-sizing: border-box;
  box-shadow: 0 20px 60px rgba(0,0,0,.6); }
#ho-room-modal h2 { margin: 0 0 4px; font-size: 20px; }
#ho-room-modal .sub { color: #bfdbfe; margin: 0 0 14px; font-size: 13px; }
#ho-room-modal .grade { width: 100%; text-align: left; display: block; cursor: pointer; margin: 0 0 8px;
  border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.07); color: #fff;
  border-radius: 12px; padding: 10px 12px; font: inherit; }
#ho-room-modal .grade:hover:not(:disabled) { background: rgba(96,165,250,.18); border-color: rgba(96,165,250,.6); }
#ho-room-modal .grade:disabled { cursor: not-allowed; opacity: .48; }
#ho-room-modal .grade b { font-size: 15px; }
#ho-room-modal .grade .price { float: right; color: #fde68a; font-weight: 700; }
#ho-room-modal .grade .detail { display: block; color: rgba(255,255,255,.68); font-size: 12px; margin-top: 3px; }
#ho-room-modal .close { margin-top: 6px; width: 100%; border: 0; border-radius: 9px; padding: 8px;
  background: rgba(255,255,255,.1); color: #fff; cursor: pointer; font: inherit; }
`;
    document.head.appendChild(style);
  }

  const overlay = document.createElement('div');
  overlay.id = 'ho-room-modal';
  const rows = roomRows(opts.cash)
    .map((r) =>
      `<button class="grade" data-id="${r.id}" ${r.affordable ? '' : 'disabled'}>` +
      `<span class="price">${r.priceLabel}</span><b>${r.name}</b>` +
      `<span class="detail">${r.detail} · ${lifestyleLabel(r.lifestyle)}</span>` +
      `${r.affordable ? '' : '<span class="detail">Not enough cash yet — work a run or a fare.</span>'}</button>`,
    )
    .join('');
  overlay.innerHTML =
    `<div><h2>Choose your room</h2>` +
    `<p class="sub">Monthly rents · you have ${cedis(opts.cash)}. Inspect before paying: the first month is due now.</p>` +
    rows +
    `<button class="close" data-close="1">Maybe later — I'll earn more first</button></div>`;
  document.body.appendChild(overlay);
  setUiActivityState({ critical: true });
  if (document.pointerLockElement) document.exitPointerLock();

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    setUiActivityState({ critical: false });
    overlay.remove();
    window.removeEventListener('keydown', onKey);
    opts.onClose?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'Escape') {
      close();
      e.preventDefault();
    }
  };
  overlay.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    if (btn.dataset.close) {
      close();
      return;
    }
    const id = btn.dataset.id;
    if (!id) return;
    const choice = chooseRoom(id, opts.cash);
    if (choice.ok) {
      close();
      opts.onChoose(choice);
    }
  });
  window.addEventListener('keydown', onKey);
  return { close };
}
