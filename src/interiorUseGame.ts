// Interactive usability for interior furniture & street assets (nov29Decor.ts + showroom.ts):
// Walk up to a bed to rest (+100% Energy), shop shelves to buy snacks, office printer to print handouts,
// or Poly Road newsstand to check the live ECG Dumsor & Ho briefing. Press E (or tap on mobile).
import type { FaresGame } from './faresGame.ts';
import { isZoneDumsor, type GhanaLife } from './ghanaLife.ts';
import { wasPressed } from './input.ts';
import { isTyping } from './network/identity.ts';
import { NOV29_USABLE_SPOTS, type UsableInteriorSpot } from './scene/nov29Decor.ts';
import { SHOWROOM } from './scene/showroom.ts';
import { toast } from './ui/toast.ts';
import { cedis } from './wallet.ts';

const USE_RANGE = 2.6;

const CSS = `
#ho-use-prompt {
  position: fixed; z-index: 87; left: 50%; bottom: 168px; transform: translateX(-50%); display: none;
  pointer-events: auto; cursor: pointer; border: 1px solid rgba(96, 165, 250, .45); border-radius: 999px;
  padding: 7px 15px; background: rgba(14, 18, 28, .92); color: #fff;
  font: 600 13px system-ui, sans-serif; box-shadow: 0 4px 16px rgba(0,0,0,.45);
}
#ho-use-prompt kbd {
  font: bold 11px system-ui, sans-serif; background: rgba(255,255,255,.18);
  border-radius: 4px; padding: 1px 6px; margin-right: 6px;
}
`;

export interface InteriorUseGame {
  update(hours: number, me: { x: number; y: number; z: number }, seated: boolean): void;
  dispose(): void;
}

export function createInteriorUseGame(opts: {
  fares: FaresGame | null;
  ghana: GhanaLife | null;
  onRest?: () => void;
  blocked: () => boolean;
}): InteriorUseGame | null {
  if (typeof document === 'undefined') return null;
  const { fares, ghana, onRest, blocked } = opts;

  if (!document.getElementById('ho-use-css')) {
    const style = document.createElement('style');
    style.id = 'ho-use-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const promptEl = document.createElement('button');
  promptEl.id = 'ho-use-prompt';
  promptEl.type = 'button';
  document.body.appendChild(promptEl);

  // Combine Nov29 interior spots with the Ho Living upstairs loft bed.
  const spots: UsableInteriorSpot[] = [
    ...NOV29_USABLE_SPOTS,
    {
      id: 'showroom-loft-bed',
      kind: 'bed',
      label: 'Sleep & rest in loft bed (+100% Energy)',
      x: SHOWROOM.cx + SHOWROOM.w / 2 - 1.35,
      y: SHOWROOM.loftY,
      z: SHOWROOM.cz + SHOWROOM.d / 2 - 1.65,
    },
  ];

  let active: UsableInteriorSpot | null = null;
  let lastHours = 9;
  let shownHtml = '';
  const printerDays = new Set<number>();

  const trigger = (spot: UsableInteriorSpot) => {
    const day = Math.floor(lastHours / 24);
    if (spot.kind === 'bed') {
      const energy = ghana?.boostEnergy(100, 'Good rest') ?? 100;
      onRest?.();
      toast(`🛏️ Rested well! Energy restored to ${energy}%.`, 'friend');
    } else if (spot.kind === 'shop-shelf') {
      const cost = 400;
      if (fares && !fares.wallet.spend(cost)) {
        toast(`You need ${cedis(cost)} cash to buy from the shelf.`);
        return;
      }
      fares?.showMoney();
      const energy = ghana?.boostEnergy(28, 'Shop provisions') ?? 100;
      toast(`🛒 Grabbed provisions (${cedis(cost)}) · Energy ${energy}%`, 'money');
    } else if (spot.kind === 'printer') {
      if (printerDays.has(day)) {
        toast('🖨️ Already printed today’s lecture handout batch — check back tomorrow!');
        return;
      }
      printerDays.add(day);
      fares?.wallet.receive(800);
      fares?.showMoney();
      toast('🖨️ Printed & shared lecture handouts · Earned GH₵ 8.00!', 'money');
    } else if (spot.kind === 'newsstand') {
      const dayOff = ghana?.dayOffset ?? 0;
      const campusOff = isZoneDumsor(lastHours, 'campus', dayOff);
      const townOff = isZoneDumsor(lastHours, 'town', dayOff);
      const grid = campusOff
        ? 'ECG Dumsor active on HTU Campus'
        : townOff
          ? 'ECG Dumsor active in Poly Road / Ho Town'
          : 'ECG power is steady across Ho right now';
      toast(`📰 Ho Daily: ${grid}. Campus buses running from Defiat Hostel.`, 'friend');
    }
  };

  promptEl.addEventListener('click', () => {
    if (active) trigger(active);
  });

  return {
    update(hours, me, seated) {
      lastHours = hours;
      if (seated || blocked()) {
        active = null;
        if (shownHtml) {
          promptEl.style.display = 'none';
          shownHtml = '';
        }
        return;
      }
      // Don't compete with trade stall [E] prompt when standing right at a counter.
      const tradeOpen = document.getElementById('ho-trade-prompt')?.style.display === 'block';
      if (tradeOpen) {
        active = null;
        if (shownHtml) {
          promptEl.style.display = 'none';
          shownHtml = '';
        }
        return;
      }
      let best: UsableInteriorSpot | null = null;
      let bestD = USE_RANGE;
      for (const s of spots) {
        if (Math.abs(s.y - me.y) > 1.6) continue;
        const d = Math.hypot(s.x - me.x, s.z - me.z);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      active = best;
      if (!best) {
        if (shownHtml) {
          promptEl.style.display = 'none';
          shownHtml = '';
        }
        return;
      }
      const html = `<kbd>E</kbd>${best.label}`;
      if (html !== shownHtml) {
        shownHtml = html;
        promptEl.innerHTML = html;
      }
      promptEl.style.display = 'block';
      if (!isTyping() && wasPressed('KeyE')) trigger(best);
    },
    dispose() {
      promptEl.remove();
    },
  };
}
