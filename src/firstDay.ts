/**
 * Chapter 01 · Fresh Start — "First Day in Ho"
 *
 * Pure state machine for the opening story (no DOM, no Three.js). The first job is an HTU bus run carrying students
 * safely to their stops and back to the bus park. Then a student gives directions, a seated clerk takes the dues in a
 * furnished office, a side notice says class starts tomorrow, and a room-grade choice sets the lifestyle trait.
 *
 * Intentionally separated from the full admissions/hostel/relationship systems: this simulates only the minimum
 * needed for the player's first day, using the existing NPC interaction, objective marker and phone patterns.
 */
import type { Lifestyle } from './lifestyle.ts';
import { DUES } from './lifestyle.ts';
import type { StorageLike } from './settings.ts';

export const FIRST_DAY_KEY = 'holife.firstday.v1';

export type FirstDayStage =
  | 'idle'           // not started yet (waiting for onboarding/character creation)
  | 'title'          // Beat 1: arrive in Ho, brief non-blocking title fade
  | 'bus_run'        // Beat 2: first job — drive students safely and bring the bus back to the park
  | 'senior_gate'    // Beat 3: Senior Kwame gives directions to the department/admissions unit
  | 'find_dept'      // Objective: walk to the office
  | 'confirm_reg'    // Objective: confirm provisional registration with the seated clerk
  | 'dues'           // Objective: pay the registration dues to begin tomorrow
  | 'housing_choice' // Objective: choose a room grade, which sets the lifestyle trait
  | 'lead_received'  // Ending: "classes start tomorrow", Poly Road lead unlocked
  | 'done';          // Chapter 01 complete; handed off to open student life

export interface FirstDayState {
  stage: FirstDayStage;
  /** Whether the Poly Road room lead has been unlocked for tomorrow. */
  leadUnlocked: boolean;
  /** Name of the department office chosen from the world's venues. */
  deptName: string;
  /** Elapsed seconds in the current beat (for title fade / lead timing). */
  elapsed: number;
  /** Registration dues paid once. */
  duesPaid: boolean;
  /** Room chosen from the grade modal. */
  roomId: string;
  /** Social/motivational trait from that room, shown locally and to other players. */
  lifestyle: Lifestyle;
  /** Attempts at the opening bus run, and whether one has been passed. */
  busAttempts: number;
  busPassed: boolean;
}

export interface FirstDayChoice {
  id: string;
  label: string;
}

export interface FirstDayDialogue {
  speaker: string;
  role: string;
  line: string;
  choices: readonly FirstDayChoice[];
}

const fresh = (deptName = 'Octagon (IT)'): FirstDayState => ({
  stage: 'idle',
  leadUnlocked: false,
  deptName,
  elapsed: 0,
  duesPaid: false,
  roomId: '',
  lifestyle: 'plain',
  busAttempts: 0,
  busPassed: false,
});

const STAGES: readonly FirstDayStage[] = [
  'idle', 'title', 'bus_run', 'senior_gate', 'find_dept', 'confirm_reg', 'dues', 'housing_choice', 'lead_received', 'done',
];
const life = (v: unknown): Lifestyle => (v === 'comfortable' || v === 'luxury' ? v : 'plain');
const count = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export function readFirstDay(storage: StorageLike | null): FirstDayState {
  try {
    const raw = JSON.parse(storage?.getItem(FIRST_DAY_KEY) ?? 'null') as Partial<FirstDayState> | null;
    if (!raw || typeof raw !== 'object') return fresh();
    const dept = typeof raw.deptName === 'string' && raw.deptName ? raw.deptName : 'Octagon (IT)';
    return {
      stage: STAGES.includes(raw.stage as FirstDayStage) ? (raw.stage as FirstDayStage) : 'idle',
      leadUnlocked: raw.leadUnlocked === true,
      // Saves from before 2026-12-17 named the desk "HTU Admissions Desk · Ho Living"; it is the Ho Living office.
      deptName: dept === 'HTU Admissions Desk · Ho Living' ? 'Ho Living office' : dept,
      elapsed: 0,
      duesPaid: raw.duesPaid === true,
      roomId: typeof raw.roomId === 'string' ? raw.roomId : '',
      lifestyle: life(raw.lifestyle),
      busAttempts: count(raw.busAttempts),
      busPassed: raw.busPassed === true,
    };
  } catch {
    return fresh();
  }
}

export function writeFirstDay(storage: StorageLike | null, state: FirstDayState): void {
  try {
    storage?.setItem(
      FIRST_DAY_KEY,
      JSON.stringify({
        stage: state.stage,
        leadUnlocked: state.leadUnlocked,
        deptName: state.deptName,
        duesPaid: state.duesPaid,
        roomId: state.roomId,
        lifestyle: state.lifestyle,
        busAttempts: state.busAttempts,
        busPassed: state.busPassed,
      }),
    );
  } catch {
    // storage blocked or full
  }
}

export const TITLE_DURATION = 5.5;
export const LEAD_HOLD_DURATION = 10;

export interface FirstDayWorld {
  /**
   * The way from Senior Kwame to the desk, as he would say it after "<desk> is ...": e.g. "up Poly Road past Nogora
   * Junction, on your left". Without it he sends you through the gate (a department on campus).
   */
  way?: string;
}

export class FirstDayStory {
  state: FirstDayState;
  private readonly storage: StorageLike | null;
  private readonly playerName: () => string;
  private readonly way: string;

  constructor(storage: StorageLike | null, playerName: () => string = () => 'Freshman', world: FirstDayWorld = {}) {
    this.storage = storage;
    this.playerName = playerName;
    this.way = world.way ?? '';
    this.state = readFirstDay(storage);
  }

  get active(): boolean {
    return this.state.stage !== 'idle' && this.state.stage !== 'done';
  }

  get readyForLife(): boolean {
    return this.state.stage === 'done' || this.state.stage === 'lead_received';
  }

  /** Begin Chapter 01 for a new character. */
  start(deptName: string): void {
    this.state = { ...fresh(deptName || 'Octagon (IT)'), stage: 'title' };
    this.save();
  }

  /** Reset on New Game. */
  reset(): void {
    this.state = fresh();
    this.save();
  }

  /** Mark complete immediately (e.g. ?debug or ?autowalk skip). */
  skip(): void {
    this.state.stage = 'done';
    this.state.elapsed = 0;
    this.save();
  }

  /** Advance timed beats (title fade, lead hold). Returns newly entered stage if changed. */
  update(dt: number, distToSeniorAtGate: number): FirstDayStage | null {
    if (!this.active) return null;
    this.state.elapsed += dt;
    if (this.state.stage === 'title') {
      if (this.state.elapsed >= TITLE_DURATION || distToSeniorAtGate < 8) {
        this.state.stage = 'bus_run';
        this.state.elapsed = 0;
        this.save();
        return 'bus_run';
      }
    } else if (this.state.stage === 'lead_received') {
      if (this.state.elapsed >= LEAD_HOLD_DURATION) {
        this.state.stage = 'done';
        this.state.elapsed = 0;
        this.save();
        return 'done';
      }
    }
    return null;
  }

  /**
   * The opening bus run came back. A safe run hands the player to the student at the gate; a failed run keeps the
   * objective open so they can take another departure — it never resets the game.
   */
  onBusRunResult(safe: boolean, stars = 0): FirstDayStage | null {
    if (this.state.stage !== 'bus_run') return null;
    this.state.busAttempts++;
    if (!safe) {
      this.state.elapsed = 0;
      this.save();
      return null;
    }
    this.state.busPassed = true;
    this.state.stage = 'senior_gate';
    this.state.elapsed = 0;
    this.save();
    return 'senior_gate';
  }

  /** Dialogue when talking to Senior Kwame, the admissions clerk, or the housing contact in the current stage. */
  dialogueFor(npc: 'senior' | 'clerk'): FirstDayDialogue | null {
    const name = this.playerName();
    if (npc === 'senior' && (this.state.stage === 'title' || this.state.stage === 'bus_run')) {
      // The first person you meet: why the first job, and how to get to it.
      return {
        speaker: 'Senior Kwame',
        role: 'Level 300 · HTU Student',
        line: `Ei, ${name}, you just reached Ho? Woezor! Dues and a room both cost money, so take this one: the transport office is short of a driver for the HTU bus today, and it pays.`,
        choices: [
          { id: 'how', label: 'How do I get to the bus park?' },
          { id: 'ok', label: "I'm on my way." },
        ],
      };
    }
    if (npc === 'senior' && this.state.stage === 'senior_gate') {
      return {
        speaker: 'Senior Kwame',
        role: 'Level 300 · HTU Student',
        line: 'Freshman? You just came? Have you completed your registration?',
        choices: [
          { id: 'where', label: 'Not yet. Where do I go?' },
          { id: 'dept', label: "I'm looking for my department." },
        ],
      };
    }
    if (npc === 'clerk' && (this.state.stage === 'find_dept' || this.state.stage === 'confirm_reg')) {
      return {
        speaker: 'Madam Efua',
        role: `HTU freshers' desk · ${this.state.deptName}`,
        line: `Welcome to HTU, ${name}. I have your provisional admission file here — let's confirm your registration.`,
        choices: [
          { id: 'confirm', label: 'Confirm my registration details' },
          { id: 'later', label: "I'll come back in a moment" },
        ],
      };
    }
    if (npc === 'clerk' && this.state.stage === 'dues') {
      return {
        speaker: 'Madam Efua',
        role: `HTU freshers' desk · ${this.state.deptName}`,
        line: `You're cleared, ${name}. The registration dues are ${(DUES / 100).toFixed(2)} cedis. Pay now and classes start tomorrow.`,
        choices: [
          { id: 'pay', label: `Pay dues (GH₵ ${(DUES / 100).toFixed(2)})` },
          { id: 'later', label: 'I will pay in a moment' },
        ],
      };
    }
    if (npc === 'senior' && this.state.stage === 'housing_choice') {
      return {
        speaker: 'Senior Kwame',
        role: 'Level 300 · Near Academic Block',
        line: `Ei, ${name}! Registration is done. Have you sorted out where you'll sleep? I can show you the room grades and monthly prices.`,
        choices: [
          { id: 'rooms', label: 'Show me the room grades and prices' },
          { id: 'later', label: 'I will check the housing agent later' },
        ],
      };
    }
    return null;
  }

  /** Handle a player dialogue choice. The adapter spends money on `pay` and opens the modal on `rooms`. */
  pickChoice(npc: 'senior' | 'clerk', choiceId: string): { reply: string; nextStage: FirstDayStage | null } {
    if (npc === 'senior' && (this.state.stage === 'title' || this.state.stage === 'bus_run')) {
      const reply =
        choiceId === 'how'
          ? "Defiat Hostel, east of here: follow the blue marker on your map. It's far to walk, so stop a keke: stand by the road and press H when one comes."
          : 'Go well! Drive gently: the students report a rough driver, and then the run pays nothing.';
      return { reply, nextStage: null };
    }
    if (npc === 'senior' && this.state.stage === 'senior_gate') {
      this.state.stage = 'find_dept';
      this.state.elapsed = 0;
      this.save();
      const dept = this.state.deptName;
      const reply = this.way
        ? choiceId === 'dept'
          ? `Freshers confirm registration at the ${dept} this week. It's ${this.way}. Check in before the desk closes.`
          : `No stress, first day is always like that. Freshers register at the ${dept} this week: ${this.way}.`
        : choiceId === 'dept'
          ? `Straight through the gate and follow the walkway to ${dept}. Check in there before the desk closes.`
          : `No stress, first day is always like that. Head through the gate to ${dept} and confirm your registration.`;
      return { reply, nextStage: 'find_dept' };
    }

    if (npc === 'clerk' && (this.state.stage === 'find_dept' || this.state.stage === 'confirm_reg')) {
      if (choiceId === 'later') return { reply: "No problem. Don't leave it too late!", nextStage: null };
      this.state.stage = 'dues';
      this.state.elapsed = 0;
      this.save();
      return { reply: `Your file is marked provisional. Pay the ${(DUES / 100).toFixed(2)} cedis dues and I'll enrol you for tomorrow's first class.`, nextStage: 'dues' };
    }

    if (npc === 'clerk' && this.state.stage === 'dues') {
      if (choiceId === 'later') return { reply: 'No problem — I will be at this desk.', nextStage: null };
      return { reply: 'Thank you. The payment goes through your wallet now.', nextStage: null };
    }

    if (npc === 'senior' && this.state.stage === 'housing_choice') {
      if (choiceId === 'rooms') return { reply: 'Here are the grades. Pick what fits your budget — you can always work your way up.', nextStage: null };
      return { reply: 'No stress. Kojo at Ho Living has rooms too, when you are ready.', nextStage: null };
    }

    return { reply: '', nextStage: null };
  }

  /** Spend the caller's cash only after this says the dues can be paid; advances to the room choice. */
  payDues(cash: number): { ok: boolean; nextStage: FirstDayStage | null; reason?: string } {
    if (this.state.stage !== 'dues') return { ok: false, nextStage: null, reason: 'The dues are not due now.' };
    if (!Number.isFinite(cash) || cash < DUES) return { ok: false, nextStage: null, reason: 'Not enough cash for the dues yet.' };
    this.state.duesPaid = true;
    this.state.stage = 'housing_choice';
    this.state.elapsed = 0;
    this.save();
    return { ok: true, nextStage: 'housing_choice' };
  }

  /** Record the chosen room and its lifestyle; the adapter has already spent the first month's rent. */
  recordRoom(roomId: string, lifestyle: Lifestyle): FirstDayStage | null {
    if (this.state.stage !== 'housing_choice') return null;
    this.state.roomId = roomId;
    this.state.lifestyle = lifestyle;
    this.state.leadUnlocked = true;
    this.state.stage = 'lead_received';
    this.state.elapsed = 0;
    this.save();
    return 'lead_received';
  }

  /** Player opened their phone during housing_choice: only a recorded room can unlock the lead. */
  onPhoneOpened(): FirstDayStage | null {
    if (this.state.stage !== 'housing_choice' || !this.state.roomId) return null;
    return this.recordRoom(this.state.roomId, this.state.lifestyle);
  }

  /** Player walked near the department office during find_dept -> transitions to confirm_reg. */
  onReachedDept(): FirstDayStage | null {
    if (this.state.stage !== 'find_dept') return null;
    this.state.stage = 'confirm_reg';
    this.state.elapsed = 0;
    this.save();
    return 'confirm_reg';
  }

  /** Current mission summary for the HUD / Missions card. */
  objective(): { title: string; sub: string; color: string; locked?: boolean } | null {
    switch (this.state.stage) {
      case 'bus_run':
        return {
          title: 'First job · HTU bus run',
          sub: 'At the Defiat Hostel bus park: drive students safely to their stops and back',
          color: BUS_OBJECTIVE_COLOR,
        };
      case 'senior_gate':
        return {
          title: 'Ask a student for directions',
          sub: 'Talk to Senior Kwame on Poly Road, where you arrived',
          color: '#f6c628',
        };
      case 'find_dept':
        return {
          title: 'Find your department office',
          sub: this.way
            ? `${this.state.deptName}: ${this.way}. Confirm your registration there`
            : `Head to ${this.state.deptName} and confirm your registration`,
          color: '#f6c628',
        };
      case 'confirm_reg':
        return {
          title: 'Confirm your registration',
          sub: 'Speak to the clerk seated at the admissions desk',
          color: '#f6c628',
        };
      case 'dues':
        return {
          title: 'Pay your dues',
          sub: 'GH₵ 20 at the admissions desk, to begin classes tomorrow',
          color: '#f6c628',
        };
      case 'housing_choice':
        return {
          title: 'Choose where to sleep',
          sub: 'Ask Senior Kwame for the room grades, then pick one within your budget',
          color: '#34d399',
        };
      case 'lead_received':
        return {
          title: 'Classes start tomorrow',
          sub: `Room booked · ${this.state.roomId || 'Poly Road lead'} · inspect it before paying more`,
          color: '#60a5fa',
          locked: true,
        };
      default:
        return null;
    }
  }

  private save(): void {
    writeFirstDay(this.storage, this.state);
  }
}

/** Shared with the world marker so the bus objective and its beacon match. */
export const BUS_OBJECTIVE_COLOR = '#22d3ee';
