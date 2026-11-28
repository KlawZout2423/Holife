// Phase 11: the "Kwasahey boy", a street robber who works quiet roads at night, and the campus security guards you
// report him to. Pure rules (no three.js): when he may try it, how it ends, the cash taken exactly once and never more
// than you have, and what reporting does. robberyGame.ts gives him a body (a townsperson) and the guards a post.
// He is made up for the game; nothing here is about a real person.

/** What he can take from: the wallet (wallet.ts), in pesewas. */
export interface Purse {
  readonly pesewas: number;
  spend(pesewas: number): boolean;
  receive(pesewas: number): void;
}

/** [guess] game balance. */
export const ROBBERY = {
  from: 20, // he's about from 8 pm ...
  to: 5, // ... till 5 am
  cooldown: 3, // game hours from one attempt to the next
  spawnAway: 25, // m: he turns up at least this far from you, never at your elbow
  witnesses: 2, // more people than this about and he won't try
  chance: 0.15, // of trying, each time the game asks (robberyGame.ts: once a game minute in a quiet spot)
  reach: 2, // m: this close, he stops you and demands
  demand: 6, // s to answer: H hand it over, K push him off, or get `escape` m away
  escape: 9,
  share: 0.5, // he takes half your cash ...
  most: 3000, // ... at most GH₵30
  gone: 40, // m: once he's this far off after it, he's gone
  report: 1, // game hours: reported within this, and somebody saw him, the guards catch him
};

export type RobberyPhase = 'none' | 'approach' | 'demand' | 'fleeing';
export type Outcome = 'robbed' | 'escaped' | 'fought off';

/** The guards' record of one robbery. */
export interface Incident {
  id: number;
  /** Game hour it happened (story hours, so later ones are bigger). */
  hour: number;
  x: number;
  z: number;
  outcome: Outcome;
  /** Pesewas he got away with. */
  taken: number;
  /** How many people saw it. */
  witnesses: number;
  suspect: 'at large' | 'caught' | 'lost';
  reported: boolean;
}

interface P {
  x: number;
  z: number;
}
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);
const night = (hour: number) => {
  const h = ((hour % 24) + 24) % 24;
  return h >= ROBBERY.from || h < ROBBERY.to;
};
let nextId = 1;

export class Robbery {
  phase: RobberyPhase = 'none';
  /** Where he turns up for the current attempt. */
  spawn: P | null = null;
  readonly incidents: Incident[] = [];
  private last = -Infinity;
  private timer = 0;
  private seen = 0;
  private hour = 0;

  /**
   * Starts an attempt if the rules allow: night, nobody much about (`people` within sight of you), `spawn` (where he'd
   * come from) far enough off, the cooldown past, and the dice. True if he's on his way.
   */
  tryStart(hour: number, me: P, spawn: P, people: number, rand: () => number): boolean {
    if (this.phase !== 'none' || !night(hour) || hour - this.last < ROBBERY.cooldown) return false;
    if (people > ROBBERY.witnesses || dist(spawn, me) < ROBBERY.spawnAway || rand() >= ROBBERY.chance) return false;
    this.phase = 'approach';
    this.spawn = { ...spawn };
    this.last = this.hour = hour;
    this.seen = people;
    return true;
  }

  /** One step: `robber` is where his body is now. Returns what just happened, for the game to show. */
  step(dt: number, hour: number, me: P, robber: P, purse: Purse): 'demand' | Outcome | 'gone' | null {
    this.hour = hour;
    if (this.phase === 'approach' && dist(robber, me) <= ROBBERY.reach) {
      this.phase = 'demand';
      this.timer = ROBBERY.demand;
      return 'demand';
    }
    if (this.phase === 'demand') {
      if (dist(robber, me) > ROBBERY.escape) return this.end('escaped', me, 0);
      this.timer -= dt;
      if (this.timer <= 0) return this.end('robbed', me, this.take(purse));
    }
    if (this.phase === 'fleeing' && dist(robber, me) > ROBBERY.gone) {
      this.phase = 'none';
      return 'gone';
    }
    return null;
  }

  /** Your answer while he demands: hand it over, or push him off. */
  answer(kind: 'comply' | 'push', purse: Purse, me: P = { x: 0, z: 0 }): Outcome | null {
    if (this.phase !== 'demand') return null;
    return kind === 'comply' ? this.end('robbed', me, this.take(purse)) : this.end('fought off', me, 0);
  }

  /** `n` people saw it (the game counts those about while he's there). */
  witnessed(n: number): void {
    this.seen = Math.max(this.seen, n);
    const last = this.incidents[this.incidents.length - 1];
    if (last && this.phase !== 'approach' && this.phase !== 'demand' && !last.reported) last.witnesses = Math.max(last.witnesses, n);
  }

  /**
   * You tell the guards (at their post) about the latest robbery not yet reported: reported in time, and seen by
   * somebody, he's caught and what he took comes back; else he's lost. Null if there's nothing to report.
   */
  report(hour: number, purse: Purse): 'caught' | 'lost' | null {
    const inc = [...this.incidents].reverse().find((i) => !i.reported);
    if (!inc) return null;
    inc.reported = true;
    const caught = hour - inc.hour <= ROBBERY.report && inc.witnesses > 0;
    inc.suspect = caught ? 'caught' : 'lost';
    if (caught && inc.taken > 0) purse.receive(inc.taken);
    return inc.suspect;
  }

  private take(purse: Purse): number {
    const want = Math.min(ROBBERY.most, Math.round(purse.pesewas * ROBBERY.share), purse.pesewas);
    return want > 0 && purse.spend(want) ? want : 0;
  }

  private end(outcome: Outcome, me: P, taken: number): Outcome {
    this.phase = 'fleeing';
    this.incidents.push({ id: nextId++, hour: this.hour, x: me.x, z: me.z, outcome, taken, witnesses: this.seen, suspect: 'at large', reported: false });
    return outcome;
  }
}
