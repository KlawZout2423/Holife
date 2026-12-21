// Living Ho daily systems: Energy & Street Food consumption, Phone Battery & Charging,
// Ho MoMo wallet separation (safe from night pickpockets), Campus Susu savings circle,
// and rotating ECG "dumsor" power outages across HTU Campus and Poly Road / Town.
// Pure module (no DOM, no Three.js) so rules can be tested cleanly in Node.
import type { StorageLike } from './settings.ts';
import type { LampKind } from './scene/nightLights.ts';
import { hoZoneName } from './ui/phone.ts';
import { formatTime } from './scene/dayclock.ts';
import { cedis } from './wallet.ts';

export const GHANA_LIFE_KEY = 'holife.ghanaLife.v1';
export const SUSU_CONTRIBUTION = 2_000; // GH₵ 20 per step
export const SUSU_TARGET_STEPS = 5;
export const SUSU_PAYOUT = SUSU_CONTRIBUTION * SUSU_TARGET_STEPS; // GH₵ 100
export const MOMO_STEP = 2_000; // GH₵ 20 deposit/withdraw increment at umbrella stands

export type GridZone = 'campus' | 'town';

export interface GhanaLifeState {
  v: 1;
  energy: number; // 0..100
  phoneBattery: number; // 0..100
  momoPesewas: number; // Safe mobile-money balance (in pesewas)
  susuStep: number; // 0..4 paid in current circle
  susuCirclesDone: number;
  susuLastDay: number; // Last game day index when Susu was paid (-1 = none yet)
  lastMeal: string;
}

export interface GoodEffect {
  name: string;
  energy?: number;
  battery?: number;
  verb: string;
}

/** Gameplay effects for goods sold in trade.ts. */
export const GOOD_EFFECTS: Record<string, GoodEffect> = {
  waakye: { name: 'Waakye', energy: 58, verb: 'ate hot' },
  banku: { name: 'Banku and tilapia', energy: 65, verb: 'enjoyed' },
  fufu: { name: 'Fufu and light soup', energy: 65, verb: 'finished' },
  rice: { name: 'Fried rice and chicken', energy: 55, verb: 'ate' },
  kelewele: { name: 'Kelewele', energy: 28, verb: 'munched' },
  khebab: { name: 'Khebab', energy: 30, verb: 'ate' },
  sausage: { name: 'Grilled sausage', energy: 24, verb: 'ate' },
  pie: { name: 'Meat pie', energy: 24, verb: 'ate' },
  bread: { name: 'Sugar bread', energy: 26, verb: 'ate' },
  biscuits: { name: 'Biscuits', energy: 14, verb: 'snacked on' },
  sobolo: { name: 'Chilled sobolo', energy: 20, verb: 'drank' },
  malt: { name: 'Cold Malt', energy: 24, verb: 'drank' },
  minerals: { name: 'Soft drink', energy: 18, verb: 'drank' },
  water: { name: 'Sachet water', energy: 14, verb: 'drank' },
  plantains: { name: 'Plantains', energy: 18, verb: 'ate' },
  tomatoes: { name: 'Tomatoes', energy: 10, verb: 'ate' },
  onions: { name: 'Onions', energy: 6, verb: 'munched' },
  peppers: { name: 'Pepper', energy: 6, verb: 'tasted' },
  gardenEggs: { name: 'Garden eggs', energy: 12, verb: 'ate' },
  cable: { name: 'Power boost / cable', battery: 60, verb: 'charged phone with' },
  credit: { name: 'Airtime & data bundle', battery: 25, energy: 6, verb: 'topped up with' },
};

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

function fresh(): GhanaLifeState {
  return {
    v: 1,
    energy: 92,
    phoneBattery: 88,
    momoPesewas: 5_000, // GH₵ 50 starter MoMo buffer
    susuStep: 0,
    susuCirclesDone: 0,
    susuLastDay: -1,
    lastMeal: '',
  };
}

export function cleanGhanaLife(raw: unknown): GhanaLifeState {
  if (!raw || typeof raw !== 'object' || (raw as { v?: unknown }).v !== 1) return fresh();
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, def: number, lo: number, hi: number) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : def;
  return {
    v: 1,
    energy: num(r.energy, 92, 0, 100),
    phoneBattery: num(r.phoneBattery, 88, 0, 100),
    momoPesewas: Math.round(num(r.momoPesewas, 5_000, 0, 10_000_000)),
    susuStep: Math.floor(num(r.susuStep, 0, 0, SUSU_TARGET_STEPS - 1)),
    susuCirclesDone: Math.floor(num(r.susuCirclesDone, 0, 0, 10_000)),
    susuLastDay: typeof r.susuLastDay === 'number' && Number.isFinite(r.susuLastDay) ? Math.floor(r.susuLastDay) : -1,
    lastMeal: typeof r.lastMeal === 'string' ? r.lastMeal.slice(0, 60) : '',
  };
}

/** Which grid zone a world coordinate belongs to (true HTU campus vs rest of Ho). */
export function gridZoneOf(x: number, z: number): GridZone {
  const name = hoZoneName(x, z);
  return name === 'HTU Campus' || name === 'HTU Main Gate' ? 'campus' : 'town';
}

/**
 * Deterministic rotating ECG "dumsor" schedule:
 * Every 6-hour window cycles through Campus Lights Off -> Town Lights Off -> Both On,
 * offset by `dayOffset` (seeded from the calendar date in play so Day 0 evening isn't always dark).
 */
export function isZoneDumsor(hours: number, zone: GridZone, dayOffset = 0): boolean {
  const h = ((hours % 24) + 24) % 24;
  const day = Math.floor(hours / 24) + dayOffset;
  const slot = Math.floor(h / 6); // 0: 00-06, 1: 06-12, 2: 12-18, 3: 18-24
  const phase = (((slot + day) % 3) + 3) % 3;
  if (phase === 0) return zone === 'campus';
  if (phase === 1) return zone === 'town';
  return false;
}

/** Effective lamp power multiplier (0..1) under ECG dumsor. Stalls/shops fall back to dim generator/lanterns. */
export function lampPowerAt(hours: number, x: number, z: number, kind: LampKind, dayOffset = 0): number {
  const zone = gridZoneOf(x, z);
  if (!isZoneDumsor(hours, zone, dayOffset)) return 1;
  // Generators & solar lanterns keep stalls and some shops lit with a cozy dim glow during blackouts.
  if (kind === 'stall') return 0.72;
  if (kind === 'shop') return 0.45;
  return 0;
}

export interface StepVitalInput {
  moving: boolean;
  sprinting: boolean;
  seated: boolean;
  driving?: boolean;
  indoors: boolean;
  x: number;
  z: number;
  phoneOpen: boolean;
}

export interface PurseLike {
  readonly pesewas: number;
  spend(pesewas: number): boolean;
  receive(pesewas: number): void;
}

export class GhanaLife {
  private data: GhanaLifeState;
  private readonly storage: StorageLike | null;
  readonly dayOffset: number;
  private dumsorInit = false;
  private lastDumsorZone: GridZone | null = null;
  private lastEnergyWarn = false;
  private lastBatteryWarn = false;
  private saveTimer = 0;

  constructor(storage: StorageLike | null, dayOffset?: number) {
    this.storage = storage;
    this.dayOffset = dayOffset ?? (new Date().getUTCDate() + 1) % 3;
    let raw: unknown = null;
    try {
      const text = storage?.getItem(GHANA_LIFE_KEY);
      raw = text ? JSON.parse(text) : null;
    } catch {
      raw = null;
    }
    this.data = cleanGhanaLife(raw);
  }

  get energy(): number {
    return this.data.energy;
  }
  get phoneBattery(): number {
    return this.data.phoneBattery;
  }
  get momoPesewas(): number {
    return this.data.momoPesewas;
  }
  get susuStep(): number {
    return this.data.susuStep;
  }
  get susuCirclesDone(): number {
    return this.data.susuCirclesDone;
  }
  get lastMeal(): string {
    return this.data.lastMeal;
  }
  get fatigued(): boolean {
    return this.data.energy < 16;
  }

  /** Restore energy directly (e.g. street snack from a Poly Road trader or footballer warm-up pep). */
  boostEnergy(amount: number, label?: string): number {
    this.data.energy = clamp(this.data.energy + amount, 0, 100);
    if (label) this.data.lastMeal = label.slice(0, 60);
    if (this.data.energy >= 32) this.lastEnergyWarn = false;
    this.save();
    return Math.round(this.data.energy);
  }

  canPaySusu(hours: number): boolean {
    const day = Math.floor(hours / 24);
    if (this.data.susuLastDay > day) this.data.susuLastDay = -1;
    return day > this.data.susuLastDay;
  }

  /** Updates Energy, Phone Battery, and returns an optional alert message on notable transitions. */
  step(dt: number, hours: number, input: StepVitalInput): { gridAlert?: string; vitalAlert?: string } {
    const zone = gridZoneOf(input.x, input.z);
    const dumsor = isZoneDumsor(hours, zone, this.dayOffset);
    const gridOn = !dumsor;
    let gridAlert: string | undefined;
    let vitalAlert: string | undefined;

    // Gentle pacing (~6.4 min continuous sprint from 100 -> 15).
    // Driving a keke/bus does NOT count as resting on a bench; bench rest is moderate so food stays valuable.
    const resting = (input.seated && !input.driving) || input.indoors;
    const energyDelta = resting
      ? 0.45 * dt
      : input.sprinting
        ? -0.22 * dt
        : input.moving || input.driving
          ? -0.06 * dt
          : 0.05 * dt;
    this.data.energy = clamp(this.data.energy + energyDelta, 0, 100);

    // Phone charges automatically when indoors with power on; drains gently when browsing outside or in dumsor.
    const battDelta = input.indoors && gridOn
      ? 3.2 * dt
      : input.phoneOpen
        ? -0.28 * dt
        : -0.035 * dt;
    this.data.phoneBattery = clamp(this.data.phoneBattery + battDelta, 0, 100);

    const activeDumsorZone: GridZone | null = isZoneDumsor(hours, 'campus', this.dayOffset)
      ? 'campus'
      : isZoneDumsor(hours, 'town', this.dayOffset)
        ? 'town'
        : null;
    if (!this.dumsorInit) {
      this.dumsorInit = true;
      this.lastDumsorZone = activeDumsorZone;
    } else if (activeDumsorZone !== this.lastDumsorZone) {
      gridAlert = activeDumsorZone
        ? `🕯️ ECG Dumsor: Lights off around ${activeDumsorZone === 'campus' ? 'HTU Campus' : 'Poly Road & Ho Town'}!`
        : '⚡ ECG Power restored across Ho!';
      this.lastDumsorZone = activeDumsorZone;
    }

    if (this.data.energy < 16 && !this.lastEnergyWarn) {
      this.lastEnergyWarn = true;
      vitalAlert = '🍲 Getting hungry! Grab waakye, kelewele or sobolo at a stall, or rest on a bench.';
    } else if (this.data.energy >= 32) {
      this.lastEnergyWarn = false;
    }

    if (this.data.phoneBattery < 15 && !this.lastBatteryWarn) {
      this.lastBatteryWarn = true;
      vitalAlert = vitalAlert ?? '🪫 HoOS battery low! Step indoors with power on or use a cable from an umbrella stand.';
    } else if (this.data.phoneBattery >= 30) {
      this.lastBatteryWarn = false;
    }

    this.saveTimer += dt;
    if (this.saveTimer >= 15) {
      this.saveTimer = 0;
      this.save();
    }

    return { gridAlert, vitalAlert };
  }

  /** Consumes an item from trade.ts and applies its energy / phone-battery restoration. */
  consume(id: string): { ok: boolean; message: string } {
    const eff = GOOD_EFFECTS[id];
    if (!eff) return { ok: false, message: 'Cannot use that directly right now.' };
    if (eff.energy) this.data.energy = clamp(this.data.energy + eff.energy, 0, 100);
    if (eff.battery) this.data.phoneBattery = clamp(this.data.phoneBattery + eff.battery, 0, 100);
    if (eff.energy && eff.energy >= 14) this.data.lastMeal = eff.name;
    this.save();
    const parts: string[] = [];
    if (eff.energy) parts.push(`+${eff.energy}% Energy`);
    if (eff.battery) parts.push(`+${eff.battery}% Battery`);
    return { ok: true, message: `You ${eff.verb} ${eff.name} (${parts.join(', ')}).` };
  }

  /** Spend directly from Ho MoMo (for rides, rent, etc.); returns false if insufficient. */
  spendMomo(amount: number): boolean {
    const a = Math.round(amount);
    if (!Number.isFinite(a) || a <= 0 || this.data.momoPesewas < a) return false;
    this.data.momoPesewas -= a;
    this.save();
    return true;
  }

  /** Move cash from pocket into safe Ho MoMo (via umbrella stand). */
  depositMomo(wallet: PurseLike, amount = MOMO_STEP): { ok: boolean; message: string } {
    if (!wallet.spend(amount)) return { ok: false, message: `Need ${cedis(amount)} cash in pocket to deposit.` };
    this.data.momoPesewas += amount;
    this.save();
    return { ok: true, message: `📲 Deposited ${cedis(amount)} to Ho MoMo (safe from night pickpockets).` };
  }

  /** Withdraw Ho MoMo back into cash in pocket. */
  withdrawMomo(wallet: PurseLike, amount = MOMO_STEP): { ok: boolean; message: string } {
    if (this.data.momoPesewas < amount) return { ok: false, message: `Ho MoMo balance is under ${cedis(amount)}.` };
    this.data.momoPesewas -= amount;
    wallet.receive(amount);
    this.save();
    return { ok: true, message: `💵 Withdrew ${cedis(amount)} cash from Ho MoMo.` };
  }

  /** Contribute GH₵ 20 to the 5-person Campus Susu circle (at most once per game day); step 5 pays GH₵ 100 to MoMo! */
  paySusu(wallet: PurseLike, hours = 0): { ok: boolean; payout: boolean; message: string } {
    const day = Math.floor(hours / 24);
    if (this.data.susuLastDay > day) this.data.susuLastDay = -1;
    if (day <= this.data.susuLastDay) {
      return { ok: false, payout: false, message: 'Already paid today’s Campus Susu round — come back tomorrow!' };
    }
    // Prefer paying from MoMo first, then cash in pocket so players aren't blocked either way.
    if (this.data.momoPesewas >= SUSU_CONTRIBUTION) {
      this.data.momoPesewas -= SUSU_CONTRIBUTION;
    } else if (!wallet.spend(SUSU_CONTRIBUTION)) {
      return { ok: false, payout: false, message: `Campus Susu needs ${cedis(SUSU_CONTRIBUTION)} (cash or MoMo).` };
    }
    this.data.susuLastDay = day;
    this.data.susuStep += 1;
    if (this.data.susuStep >= SUSU_TARGET_STEPS) {
      this.data.susuStep = 0;
      this.data.susuCirclesDone += 1;
      this.data.momoPesewas += SUSU_PAYOUT;
      this.save();
      return {
        ok: true,
        payout: true,
        message: `🎉 Campus Susu payout! Your turn in the circle paid ${cedis(SUSU_PAYOUT)} into Ho MoMo!`,
      };
    }
    this.save();
    return {
      ok: true,
      payout: false,
      message: `🤝 Paid ${cedis(SUSU_CONTRIBUTION)} into Campus Susu (${this.data.susuStep}/${SUSU_TARGET_STEPS} toward ${cedis(SUSU_PAYOUT)}).`,
    };
  }

  /** Live world context summary passed to RadoxAI NPCs so they react to Ho's actual conditions. */
  npcContext(hours: number, x: number, z: number, bagSummary?: string): string {
    const zone = hoZoneName(x, z);
    const dumsor = isZoneDumsor(hours, gridZoneOf(x, z), this.dayOffset);
    const energyLabel = this.data.energy < 25 ? 'looking tired/hungry' : this.data.energy > 80 ? 'energetic' : 'doing alright';
    const meal = this.data.lastMeal ? `recently had ${this.data.lastMeal}` : '';
    return [
      `Time in Ho: ${formatTime(hours)}.`,
      `Current area: ${zone}.`,
      dumsor ? 'ECG power grid: DUMSOR (lights out in this area right now).' : 'ECG power grid: power is ON here.',
      `The player is ${energyLabel}${meal ? ` (${meal})` : ''}.`,
      bagSummary ? `Player is carrying: ${bagSummary}.` : '',
    ]
      .filter(Boolean)
      .join(' ');
  }

  reset(): void {
    this.data = fresh();
    this.save();
  }

  save(): void {
    try {
      this.storage?.setItem(GHANA_LIFE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage full or blocked: carry on unsaved.
    }
  }
}
