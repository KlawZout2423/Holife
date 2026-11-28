// A new player's first minutes at HTU: the title (Start for a first visit, Continue or New game after), who you are
// (name and look), a few lines of welcome, then the controls one at a time, each ticked off as you do it: look
// round, walk, sprint, open the map, wave, sit down. Remembered, so a returning player goes straight back in.
//
// Pure: no three.js, no DOM. ui/onboarding.ts draws it; onboardingGame.ts feeds it the player and camera each frame.
import type { SaveData } from './save.ts';
import type { StorageLike } from './settings.ts';

export type StepId = 'look' | 'move' | 'sprint' | 'map' | 'wave' | 'sit';

export interface Step {
  readonly id: StepId;
  /** What to do, in a few words. */
  readonly title: string;
  /** How, in this player's controls. Keys are in [brackets] (ui/onboarding.ts draws them as keycaps). */
  readonly how: string;
}

/** The controls, in the order a new player needs them; `touch`: a phone's stick and buttons, not keys and mouse. */
export function tutorialSteps(touch: boolean): Step[] {
  return touch
    ? [
        { id: 'look', title: 'Look around', how: 'Drag on the right half of the screen' },
        { id: 'move', title: 'Walk', how: 'Push the stick on the left' },
        { id: 'sprint', title: 'Sprint', how: 'Push the stick right out past its ring' },
        { id: 'map', title: 'Check the map', how: 'Tap the map in the top corner' },
        { id: 'wave', title: 'Say hi', how: 'Tap 😀 and pick an emote' },
        { id: 'sit', title: 'Take a seat', how: 'Walk up to a bench or chair and tap the prompt' },
      ]
    : [
        { id: 'look', title: 'Look around', how: 'Click the game, then move the mouse (or [Q] [E])' },
        { id: 'move', title: 'Walk', how: '[W] [A] [S] [D] to move' },
        { id: 'sprint', title: 'Sprint', how: 'Hold [Shift] while you move' },
        { id: 'map', title: 'Check the map', how: 'Click the map (top left) to make it bigger; [M] hides it' },
        { id: 'wave', title: 'Say hi', how: '[G] waves, [1]–[6] are emotes' },
        { id: 'sit', title: 'Take a seat', how: 'Walk up to a bench or chair and press [F]' },
      ];
}

/** What the game shows the tutorial each frame. */
export interface Signals {
  /** The camera's yaw (radians). */
  yaw: number;
  /** Where the player stands. */
  x: number;
  z: number;
  /** How fast they're going, m/s. */
  speed: number;
  seated: boolean;
}

/** Things the player did that the tutorial can't see in Signals: opened the map, waved or emoted. */
export type Press = 'map' | 'wave';

/** [guess] How much of each it takes. */
const NEED = {
  /** Radians of looking round. */
  look: 1.5,
  /** Metres on foot. */
  move: 10,
  /** Seconds at sprinting speed (anything over `fast` m/s). */
  sprint: 0.8,
  fast: 5,
  /** A step longer than this in one frame is a teleport (a save loaded, getting out of a keke), not walking. */
  jump: 2,
};

/** The controls tutorial: the current step, ticked off when its signal says it's been done. */
export class Tutorial {
  readonly steps: readonly Step[];
  private i = 0;
  private amount = 0;
  private last: Signals | null = null;
  private pressed = new Set<Press>();

  constructor(steps: readonly Step[]) {
    this.steps = steps;
  }

  /** The step to do now, or null when they're all done (or skipped). */
  get current(): Step | null {
    return this.steps[this.i] ?? null;
  }

  get done(): boolean {
    return this.i >= this.steps.length;
  }

  /** The current step's progress, 0..1 (for a bar under it). */
  get progress(): number {
    const id = this.current?.id;
    if (id === 'look') return Math.min(1, this.amount / NEED.look);
    if (id === 'move') return Math.min(1, this.amount / NEED.move);
    if (id === 'sprint') return Math.min(1, this.amount / NEED.sprint);
    return 0;
  }

  /** The player opened the map, or waved; counts towards the current step on the next update. */
  press(what: Press): void {
    this.pressed.add(what);
  }

  /** Ends the tutorial now. */
  skip(): void {
    this.i = this.steps.length;
  }

  /** Each frame. Returns the step finished this frame, if one was. */
  update(s: Signals, dt: number): StepId | null {
    const step = this.current;
    const last = this.last;
    this.last = { ...s };
    const pressed = this.pressed;
    this.pressed = new Set();
    if (!step) return null;
    let finished = false;
    switch (step.id) {
      case 'look':
        if (last) this.amount += Math.abs(Math.atan2(Math.sin(s.yaw - last.yaw), Math.cos(s.yaw - last.yaw)));
        finished = this.amount >= NEED.look;
        break;
      case 'move': {
        const d = last ? Math.hypot(s.x - last.x, s.z - last.z) : 0;
        if (d < NEED.jump && !s.seated) this.amount += d;
        finished = this.amount >= NEED.move;
        break;
      }
      case 'sprint':
        if (s.speed >= NEED.fast) this.amount += dt;
        finished = this.amount >= NEED.sprint;
        break;
      case 'map':
      case 'wave':
        finished = pressed.has(step.id);
        break;
      case 'sit':
        finished = s.seated;
        break;
    }
    if (!finished) return null;
    this.i++;
    this.amount = 0;
    return step.id;
  }
}

// ---- remembering it ------------------------------------------------------------------------------------------------

export const ONBOARD_KEY = 'holife.onboarding.v1';

export interface OnboardState {
  /** They've chosen a name and look. */
  created: boolean;
  tutorial: 'todo' | 'done' | 'skipped';
}

const FRESH: OnboardState = { created: false, tutorial: 'todo' };

/** What's remembered of this player's onboarding; a fresh start if nothing (or nothing sensible) is. */
export function readOnboard(storage: StorageLike | null): OnboardState {
  try {
    const raw = JSON.parse(storage?.getItem(ONBOARD_KEY) ?? 'null') as Record<string, unknown> | null;
    if (!raw || typeof raw !== 'object') return { ...FRESH };
    return {
      created: raw.created === true,
      tutorial: raw.tutorial === 'done' || raw.tutorial === 'skipped' ? raw.tutorial : 'todo',
    };
  } catch {
    return { ...FRESH };
  }
}

export function writeOnboard(storage: StorageLike | null, state: OnboardState): void {
  try {
    storage?.setItem(ONBOARD_KEY, JSON.stringify(state));
  } catch {
    // storage blocked or full: they'll see the welcome again next time, no worse
  }
}

/** The title's buttons: Start on a first visit; Continue (where they left off) or New game once they've a save. */
export function titleChoices(save: SaveData | null, state: OnboardState): ('start' | 'continue' | 'new')[] {
  return save && state.created ? ['continue', 'new'] : ['start'];
}

// ---- what each choice leads to -------------------------------------------------------------------------------------

export type Stage = 'create' | 'welcome' | 'tutorial';

/**
 * The screens after the title: Start and New game make a character and say welcome; the controls tutorial runs
 * until it has been done (or skipped) once. Continue goes straight back in, into the tutorial if they left mid-way.
 */
export function stagesFor(choice: 'start' | 'continue' | 'new', state: OnboardState): Stage[] {
  const tutorial: Stage[] = state.tutorial === 'todo' ? ['tutorial'] : [];
  return choice === 'continue' ? tutorial : ['create', 'welcome', ...tutorial];
}

/**
 * The bodies the character creator offers (network/identity.ts AVATAR_OPTIONS indices), women and men in turn: the
 * students. The staff and trades looks stay in the profile panel (N).
 */
export const CREATOR_AVATARS: readonly number[] = [9, 0, 10, 7, 11, 1, 8, 3, 12];

// ---- the way to a seat ---------------------------------------------------------------------------------------------

/** The seat nearest (x, z), and how far it is. */
export function nearestSeat<S extends { x: number; z: number }>(seats: readonly S[], x: number, z: number): { seat: S; distance: number } | null {
  let best: S | null = null;
  let bestD = Infinity;
  for (const s of seats) {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best ? { seat: best, distance: bestD } : null;
}

const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];

/** An arrow, as the screen shows it, towards something (dx, dz) away, for a camera at `yaw` (camera.ts). */
export function arrowTo(dx: number, dz: number, yaw: number): string {
  // The camera looks along (-sin yaw, -cos yaw); its right is (cos yaw, -sin yaw).
  const ahead = -dx * Math.sin(yaw) - dz * Math.cos(yaw);
  const right = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  const k = Math.round(Math.atan2(right, ahead) / (Math.PI / 4));
  return ARROWS[((k % 8) + 8) % 8];
}
