/**
 * The keke driver's money. Kept in pesewas (100 to the cedi), so sums never drift.
 *
 * [ho] "Work and pay": most keke and okada riders in Ghana don't own what they ride. They drive an owner's machine
 * and pay the owner from the takings until it has been paid for, and then it's theirs. Here a share of every fare goes
 * to the owner until `price` has been paid; after that the whole fare is yours. Tips are always yours.
 * [guess] The share and the price are game balance, not real figures: a real keke costs tens of thousands of cedis.
 *
 * Saved in the browser's storage under its own key, so it lasts between visits.
 */

import type { StorageLike } from './settings.ts';

export const WALLET_KEY = 'holife.wallet.v1';

export const WORK_AND_PAY = {
  /** Who you drive for. */
  owner: 'Mr Agbeko',
  /** Of each fare (not tips), until the keke is paid for. */
  share: 0.4,
  /** Pesewas paid to the owner in all, and the keke is yours: GH₵ 150. */
  price: 15_000,
} as const;

/** [story] What a new student arrives in Ho with (the story bible: GH₵ 150 and a phone), apart from the keke's GH₵ 150. */
export const START_CASH = 15_000;

export interface WalletData {
  v: 1;
  /** What you have, in pesewas. */
  pesewas: number;
  /** Paid to the owner so far. */
  paidOwner: number;
  /** Passengers dropped and paid. */
  trips: number;
  /** Tips received, in pesewas. */
  tips: number;
  /** The keke is paid for. */
  owned: boolean;
}

const empty = (): WalletData => ({ v: 1, pesewas: 0, paidOwner: 0, trips: 0, tips: 0, owned: false });

/** A whole, non-negative number of pesewas, or 0. */
const whole = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

/** A wallet read back from storage, checked: anything odd is 0 (never NaN, never negative). */
export function cleanWallet(raw: unknown): WalletData {
  if (!raw || typeof raw !== 'object' || (raw as { v?: unknown }).v !== 1) return empty();
  const r = raw as Record<string, unknown>;
  const paidOwner = Math.min(WORK_AND_PAY.price, whole(r.paidOwner));
  return {
    v: 1,
    pesewas: whole(r.pesewas),
    paidOwner,
    trips: whole(r.trips),
    tips: whole(r.tips),
    owned: r.owned === true || paidOwner >= WORK_AND_PAY.price,
  };
}

/** "GH₵ 4.50". */
export function cedis(pesewas: number): string {
  return `GH₵ ${(pesewas / 100).toFixed(2)}`;
}

export interface FareTaken {
  /** Into your pocket: your share of the fare, and the tip. */
  kept: number;
  /** To the owner. */
  owner: number;
  /** This fare finished paying for the keke. */
  nowOwned: boolean;
}

export class Wallet {
  private data: WalletData;
  private readonly storage: StorageLike | null;
  /** Called after every change to the money (the cash card listens here, so it never shows an old amount). */
  onChange: (() => void) | null = null;

  constructor(storage: StorageLike | null) {
    this.storage = storage;
    let raw: unknown = null;
    try {
      const text = storage?.getItem(WALLET_KEY);
      raw = text ? JSON.parse(text) : null;
    } catch {
      raw = null;
    }
    this.data = cleanWallet(raw);
  }

  get pesewas(): number {
    return this.data.pesewas;
  }
  get paidOwner(): number {
    return this.data.paidOwner;
  }
  get trips(): number {
    return this.data.trips;
  }
  get tips(): number {
    return this.data.tips;
  }
  get owned(): boolean {
    return this.data.owned;
  }

  /** A passenger paid `fare` and `tip`: the owner's share comes off until the keke is paid for. */
  takeFare(fare: number, tip: number): FareTaken {
    fare = whole(fare);
    tip = whole(tip);
    const d = this.data;
    const owner = d.owned ? 0 : Math.min(Math.round(fare * WORK_AND_PAY.share), WORK_AND_PAY.price - d.paidOwner);
    const kept = fare - owner + tip;
    d.paidOwner += owner;
    d.pesewas += kept;
    d.tips += tip;
    d.trips++;
    const nowOwned = !d.owned && d.paidOwner >= WORK_AND_PAY.price;
    if (nowOwned) d.owned = true;
    this.save();
    return { kept, owner, nowOwned };
  }

  /** Pays `pesewas` out if you have it; says whether you did. */
  spend(pesewas: number): boolean {
    const p = whole(pesewas);
    if (p > this.data.pesewas) return false;
    this.data.pesewas -= p;
    this.save();
    return true;
  }

  /** Money that comes to you other than fares: a loan paid back, a delivery paid for. */
  receive(pesewas: number): void {
    this.data.pesewas += whole(pesewas);
    this.save();
  }

  /** Starts again (a new game) with `start` pesewas and nothing else. */
  reset(start = 0): void {
    this.data = empty();
    this.data.pesewas = whole(start);
    this.save();
  }

  private save(): void {
    try {
      this.storage?.setItem(WALLET_KEY, JSON.stringify(this.data));
    } catch {
      // Storage full or blocked: carry on unsaved.
    }
    this.onChange?.();
  }
}
