// Destination picker modal for Paying Passenger Rides on AI kekes.
import type { PayMethod, RideStopOption } from '../passengerRide.ts';
import { isTyping } from '../network/identity.ts';
import { cedis } from '../wallet.ts';

const CSS = `
#ho-ride-pick {
  position: fixed; z-index: 96; left: 50%; bottom: 24px; transform: translateX(-50%); display: none;
  pointer-events: auto; width: min(440px, calc(100vw - 32px)); max-height: 70vh; overflow-y: auto; box-sizing: border-box;
  background: rgba(13, 18, 32, .96); color: #fff; border-radius: 16px;
  border: 1px solid rgba(250, 204, 21, .32); box-shadow: 0 12px 34px rgba(0, 0, 0, .58);
  padding: 12px 14px; font: 14px/1.35 system-ui, sans-serif;
}
#ho-ride-pick .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; }
#ho-ride-pick .head b { font-size: 15px; color: #fde047; }
#ho-ride-pick .pay { display: flex; gap: 6px; margin-bottom: 9px; }
#ho-ride-pick .pay button {
  flex: 1; cursor: pointer; border: 1px solid rgba(255,255,255,.16); border-radius: 9px; padding: 6px 8px;
  background: rgba(255,255,255,.07); color: rgba(255,255,255,.78); font: 600 12px system-ui, sans-serif;
}
#ho-ride-pick .pay button.on { background: rgba(16,185,129,.22); border-color: #34d399; color: #ecfdf5; }
#ho-ride-pick .stops { display: flex; flex-direction: column; gap: 5px; }
#ho-ride-pick .stops button {
  display: flex; justify-content: space-between; align-items: center; gap: 8px; text-align: left;
  cursor: pointer; border: 0; border-radius: 9px; padding: 7px 10px; min-height: 36px;
  background: rgba(255,255,255,.1); color: #fff; font: 13px system-ui, sans-serif;
}
#ho-ride-pick .stops button:hover { background: rgba(255,255,255,.18); }
#ho-ride-pick kbd { font: bold 11px system-ui, sans-serif; background: rgba(255,255,255,.18); border-radius: 4px; padding: 1px 6px; margin-right: 6px; }
#ho-ride-pick .price { color: #fde68a; font-weight: 700; white-space: nowrap; }
#ho-ride-pick .foot { margin-top: 8px; font-size: 12px; color: rgba(255,255,255,.55); display: flex; justify-content: space-between; align-items: center; }
#ho-ride-pick .close { cursor: pointer; border: 0; border-radius: 8px; padding: 5px 10px; background: rgba(255,255,255,.12); color: #fff; font: 600 12px system-ui; }
`;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class RidePickerView {
  private readonly el: HTMLDivElement;
  private method: PayMethod = 'cash';
  private shownKey = '';
  onPick: (index: number, method: PayMethod) => void = () => {};
  onCancel: () => void = () => {};

  constructor() {
    if (!document.getElementById('ho-ride-pick-css')) {
      const style = document.createElement('style');
      style.id = 'ho-ride-pick-css';
      style.textContent = CSS;
      document.head.appendChild(style);
    }
    this.el = document.createElement('div');
    this.el.id = 'ho-ride-pick';
    document.body.appendChild(this.el);

    this.el.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button');
      if (!btn) return;
      if (btn.dataset.pay === 'cash' || btn.dataset.pay === 'momo') {
        this.method = btn.dataset.pay;
        this.shownKey = '';
        return;
      }
      if (btn.dataset.idx !== undefined) {
        this.onPick(Number(btn.dataset.idx), this.method);
        return;
      }
      if (btn.classList.contains('close')) this.onCancel();
    });

    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.isOpen || e.ctrlKey || e.metaKey || e.altKey || isTyping()) return;
        const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
        if (n) {
          const idx = Number(n[1]) - 1;
          const btn = this.el.querySelector<HTMLButtonElement>(`button[data-idx="${idx}"]`);
          if (btn) this.onPick(idx, this.method);
        } else if (e.code === 'Escape') {
          this.onCancel();
        } else return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true,
    );
  }

  get isOpen(): boolean {
    return this.el.style.display === 'block';
  }

  show(options: readonly RideStopOption[], cash: number, momo: number): void {
    const key = `${this.method}|${cash}|${momo}|${options.map((o) => `${o.stop.name}:${o.price}`).join(',')}`;
    this.el.style.display = 'block';
    if (key === this.shownKey) return;
    this.shownKey = key;
    this.el.innerHTML = `
      <div class="head"><b>🛺 Where are you going?</b><span>Pick a stop</span></div>
      <div class="pay">
        <button data-pay="cash" class="${this.method === 'cash' ? 'on' : ''}">💵 Cash · ${esc(cedis(cash))}</button>
        <button data-pay="momo" class="${this.method === 'momo' ? 'on' : ''}">📲 Ho MoMo · ${esc(cedis(momo))}</button>
      </div>
      <div class="stops">
        ${options
          .map(
            (o, i) =>
              `<button data-idx="${i}"><span><kbd>${i + 1}</kbd>${esc(o.stop.name)} (${Math.round(o.distance)} m)</span><span class="price">${esc(cedis(o.price))}</span></button>`,
          )
          .join('')}
      </div>
      <div class="foot"><span>Press 1–${options.length} or tap</span><button class="close">F Step out</button></div>`;
  }

  hide(): void {
    this.el.style.display = 'none';
    this.shownKey = '';
  }
}
