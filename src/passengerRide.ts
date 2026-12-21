// Paying Passenger Rides: lets the player hail an AI keke, climb into the passenger bench,
// pick a destination stop (with real farePrice), pay via Cash or Ho MoMo, ride through Ho,
// and hop off when arrived (or signal the driver to pull up early).
// Pure: no DOM, no Three.js.
import { FARES, farePrice, type FareStop } from './fares.ts';
import type { PurseLike } from './ghanaLife.ts';

export type RidePhase = 'idle' | 'choosing' | 'riding' | 'arrived';
export type PayMethod = 'cash' | 'momo';

export interface RideStopOption {
  stop: FareStop;
  distance: number;
  price: number;
}

export interface MomoWallet {
  readonly momoPesewas: number;
  spendMomo(amount: number): boolean;
}

const FEATURED_STOPS = [
  'HTU Gate',
  'Nogora Junction',
  'Roundabout',
  'Defiat Hostel',
  'Mirage',
  'UHAS',
  "Mummy's Kitchen",
  'Mummy’s Kitchen',
  'Football pitch',
];

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Picks up to `limit` varied destination stops at least 60 m away from `origin`, with real keke fares. */
export function pickRideDestinations(origin: { x: number; z: number }, stops: readonly FareStop[], limit = 6): RideStopOption[] {
  const valid = stops
    .map((stop) => ({ stop, distance: dist(origin, stop), price: farePrice(dist(origin, stop)) }))
    .filter((o) => o.distance >= 60);

  const featured: RideStopOption[] = [];
  const rest: RideStopOption[] = [];
  for (const o of valid) {
    if (FEATURED_STOPS.includes(o.stop.name)) featured.push(o);
    else rest.push(o);
  }
  featured.sort((a, b) => a.distance - b.distance);
  rest.sort((a, b) => a.distance - b.distance);
  return [...featured, ...rest].slice(0, limit);
}

export class PassengerRide {
  phase: RidePhase = 'idle';
  kekeIndex: number | null = null;
  destination: FareStop | null = null;
  options: RideStopOption[] = [];
  paidPrice = 0;
  paidMethod: PayMethod | null = null;

  /** Called when the player sits on an AI keke passenger bench. */
  board(kekeIndex: number, origin: { x: number; z: number }, stops: readonly FareStop[]): void {
    this.phase = 'choosing';
    this.kekeIndex = kekeIndex;
    this.destination = null;
    this.paidPrice = 0;
    this.paidMethod = null;
    this.options = pickRideDestinations(origin, stops);
  }

  /** Chooses a stop by index (0-based) and pays Cash or Ho MoMo up-front. */
  choose(
    index: number,
    method: PayMethod,
    purse: PurseLike,
    momo: MomoWallet,
  ): { ok: boolean; message: string; destination?: FareStop; price?: number } {
    if (this.phase !== 'choosing' && this.phase !== 'arrived') {
      return { ok: false, message: 'Board a hailed keke first.' };
    }
    const opt = this.options[index];
    if (!opt) return { ok: false, message: 'Destination not found.' };

    if (method === 'momo') {
      if (!momo.spendMomo(opt.price)) {
        return { ok: false, message: `Need GH₵ ${(opt.price / 100).toFixed(2)} in Ho MoMo — switch to Cash or visit an umbrella stand.` };
      }
    } else if (!purse.spend(opt.price)) {
      return { ok: false, message: `Need GH₵ ${(opt.price / 100).toFixed(2)} cash — try Ho MoMo or drive a fare first.` };
    }

    this.phase = 'riding';
    this.destination = opt.stop;
    this.paidPrice = opt.price;
    this.paidMethod = method;
    return {
      ok: true,
      destination: opt.stop,
      price: opt.price,
      message: `🛺 Paid GH₵ ${(opt.price / 100).toFixed(2)} (${method === 'momo' ? 'Ho MoMo' : 'Cash'}) — heading to ${opt.stop.name}!`,
    };
  }

  /** Updates ride progress each frame while aboard (or detects stepping off). */
  step(
    kekePos: { x: number; z: number } | null,
    kekeSpeed: number,
    seatedInSameKeke: boolean,
  ): 'arrived' | 'ended' | null {
    if (this.phase === 'idle') return null;
    if (!seatedInSameKeke || !kekePos) {
      this.reset();
      return 'ended';
    }
    if (this.phase === 'riding' && this.destination) {
      const d = dist(kekePos, this.destination);
      if (d <= FARES.dropReach && Math.abs(kekeSpeed) <= FARES.stopSpeed) {
        this.phase = 'arrived';
        return 'arrived';
      }
    }
    return null;
  }

  reset(): void {
    this.phase = 'idle';
    this.kekeIndex = null;
    this.destination = null;
    this.options = [];
    this.paidPrice = 0;
    this.paidMethod = null;
  }
}
