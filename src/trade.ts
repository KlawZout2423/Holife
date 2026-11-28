// What the roadside vendors sell (Phase 7): the goods of each kind of stall (market.ts StallKind) with prices in
// pesewas, each stall's stock (sold out till tomorrow when it's gone) and opening hours. Pure. [guess] goods and
// prices, as Ho's kiosks and chop bars sold them in 2026 (GH₵), all in one place so they're easy to change.
import type { StallKind } from './scene/market.ts';

export interface Good {
  id: string;
  name: string;
  /** Pesewas. */
  price: number;
  /** How many a stall has each morning. */
  stock: number;
}

const g = (id: string, name: string, cedis: number, stock = 8): Good => ({ id, name, price: Math.round(cedis * 100), stock });

export const GOODS: Record<StallKind, readonly Good[]> = {
  kiosk: [
    g('water', 'Sachet water (bag of 30)', 12, 6),
    g('bread', 'Sugar bread', 10),
    g('biscuits', 'Biscuits', 3),
    g('soap', 'Bar of soap', 8),
    g('book', 'Exercise book', 6),
    g('pen', 'Pen', 2, 12),
  ],
  umbrella: [
    g('credit', 'Phone credit', 10, 20),
    g('cable', 'Charging cable', 25, 4),
    g('earphones', 'Earphones', 35, 3),
    g('protector', 'Screen protector', 20, 4),
  ],
  // [guess] the produce shop's own stock; the umbrella stands keep their phone accessories.
  produce: [
    g('tomatoes', 'Tomatoes', 6),
    g('onions', 'Onions', 4),
    g('peppers', 'Pepper', 3),
    g('plantains', 'Plantains', 8),
    g('gardenEggs', 'Garden eggs', 5),
  ],
  food: [g('kelewele', 'Kelewele', 10), g('rice', 'Fried rice and chicken', 35, 6), g('pie', 'Meat pie', 8)],
  grill: [g('khebab', 'Khebab', 10, 12), g('sausage', 'Grilled sausage', 8)],
  'chop bar': [g('waakye', 'Waakye', 25, 10), g('banku', 'Banku and tilapia', 50, 5), g('fufu', 'Fufu and light soup', 45, 6)],
  'drinking spot': [g('malt', 'Malt', 12, 12), g('sobolo', 'Sobolo', 6, 10), g('minerals', 'Minerals (soft drink)', 8, 12)],
};

/** [guess] Hours each kind of stall is open, from..to (to past midnight when smaller). */
export const HOURS: Record<StallKind, { from: number; to: number }> = {
  kiosk: { from: 6, to: 22 },
  umbrella: { from: 7, to: 19 },
  produce: { from: 7, to: 19 },
  food: { from: 7, to: 21 },
  grill: { from: 16, to: 24 },
  'chop bar': { from: 8, to: 20 },
  'drinking spot': { from: 11, to: 2 },
};

export function isOpen(kind: StallKind, hour: number): boolean {
  const h = ((hour % 24) + 24) % 24;
  const { from, to } = HOURS[kind];
  return from < to ? h >= from && h < to : h >= from || h < to;
}

export type Sale = 'bought' | 'sold out' | 'closed' | 'short' | 'none';

/** One stall's goods and what's left of them today. */
export class Stock {
  readonly kind: StallKind;
  private readonly left_ = new Map<string, number>();
  private day: number;
  private readonly rand: () => number;

  constructor(kind: StallKind, day: number, rand: () => number) {
    this.kind = kind;
    this.rand = rand;
    this.day = day;
    this.restock(day);
  }

  /** A new day's stock (a little less of some things some days). */
  restock(day: number): void {
    this.day = day;
    for (const good of GOODS[this.kind]) this.left_.set(good.id, Math.max(1, good.stock - Math.floor(this.rand() * 3)));
  }

  left(id: string): number {
    return this.left_.get(id) ?? 0;
  }

  /** Buys one `id` with `wallet` at game hour `hour`: paid exactly once, or nothing happens. */
  buy(id: string, wallet: { spend(pesewas: number): boolean }, hour: number): Sale {
    const good = GOODS[this.kind].find((x) => x.id === id);
    if (!good) return 'none';
    if (!isOpen(this.kind, hour)) return 'closed';
    if (this.left(id) <= 0) return 'sold out';
    if (!wallet.spend(good.price)) return 'short';
    this.left_.set(id, this.left(id) - 1);
    return 'bought';
  }

  /** Restocks if `day` is a new one. */
  newDay(day: number): void {
    if (day !== this.day) this.restock(day);
  }
}
