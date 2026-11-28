// Student life at HTU: what gives the days a point beyond driving a keke. Your phone buzzes with offers (ride
// requests, lectures on the timetable, friends asking to meet); take one and it becomes a mission; finish it and it
// counts: lectures towards passing the semester, meet-ups towards friendships (hearts), rides towards your keke.
// Achievements mark the milestones.
//
// Pure: no three.js, no DOM. lifeGame.ts puts the missions in the world (the friend you meet is a townsperson, the
// lecture room is a campus block's classroom), ui/phone.ts shows the phone. The clock is the day clock's hours
// (scene/dayclock.ts: a game hour is two real minutes).
import { rng } from './crowd.ts';
import { farePrice, FARES, RIDER_NAMES, type FareStop } from './fares.ts';
import type { StorageLike } from './settings.ts';
import type { Wallet } from './wallet.ts';
import type { Departure } from './busLine.ts';

/** [guess] unless marked. Real seconds unless it says hours (game hours, the day clock's). */
export const LIFE = {
  /** When lectures start, hours, and how long each runs (a game hour: two real minutes). */
  slots: [8, 11, 14, 16] as readonly number[],
  lectureHours: 1,
  /** Sit in the room for this share of a lecture and you attended it. */
  attendShare: 0.6,
  /** A lecture's alert comes this many game hours before it starts (45 game minutes: 90 real seconds). */
  alertLead: 0.75,
  /** Lectures attended to pass the semester. */
  semester: 10,
  /** Seconds together (within vibeNear m) for a meet-up to be done; twice as fast sat down. */
  vibeTime: 40,
  vibeNear: 4,
  /** Within this (m) of your friend you've arrived. */
  meetReach: 3,
  /** Further than this (m) and you've walked off; for longer than leaveAfter s, and they go. */
  walkAway: 12,
  leaveAfter: 30,
  /** Seconds a friend waits for you to turn up. */
  waitFor: 360,
  /** Food for two, pesewas (GH₵ 15: two plates of waakye or kelewele and drinks). */
  treat: 1500,
  maxHearts: 5,
  /** Seconds between ride requests and between meet-up invitations (and before the first of each). */
  rideEvery: [100, 220] as readonly [number, number],
  meetEvery: [150, 300] as readonly [number, number],
  firstRide: 45,
  firstMeet: 80,
  /** Friends ask to meet between these hours. */
  meetHours: [9, 22] as readonly [number, number],
  /** A requested ride pays this on top of the fare, and starts between these distances (m) from you. */
  bookingBonus: 200,
  rideFrom: [40, 450] as readonly [number, number],
};

export interface Place {
  name: string;
  x: number;
  z: number;
}

/** A campus block with classrooms: its outline (a lecture is attended sat on a seat inside it). */
export interface Venue extends Place {
  ring: readonly number[];
}

export interface Lecture {
  /** `${day}-${slot}` */
  id: string;
  code: string;
  title: string;
  venue: Venue;
  /** Game hours, counted from midnight of day 0 (day 1's 08:00 is 32). */
  start: number;
  end: number;
}

/** [guess] courses as HTU's programmes run them, each taught in its department's block where the world has it. */
export const COURSES: readonly { code: string; title: string; dept?: string; lines: readonly string[] }[] = [
  { code: 'EEE 152', title: 'Basic Electronics', dept: 'Electrical Department', lines: ["A diode lets current through one way only.", 'Who can draw a full-wave rectifier?'] },
  { code: 'CSC 121', title: 'Programming in Python', dept: 'Octagon (IT)', lines: ['A list is mutable, a tuple is not.', 'Indentation matters in Python, unlike your handwriting.'] },
  { code: 'MAT 151', title: 'Engineering Mathematics I', lines: ['Differentiate term by term.', 'The integral of 1 over x is ln x, plus C. Never forget the C.'] },
  { code: 'CMS 111', title: 'Communication Skills', lines: ['A good paragraph has one main idea.', 'Your emails to lecturers must not start with "Yo".'] },
  { code: 'ENT 251', title: 'Entrepreneurship', lines: ['Every keke on Poly Road is a small business.', 'Find a problem people will pay you to solve.'] },
  { code: 'MEC 112', title: 'Technical Drawing', dept: 'Fablab/AE Block', lines: ['First-angle projection: the plan goes below.', 'Sharpen your pencils, please.'] },
  { code: 'AUT 141', title: 'Motor Vehicle Technology', dept: 'Automobile Department', lines: ['Suck, squeeze, bang, blow: the four strokes.', 'A tricycle steers like a bicycle.'] },
  { code: 'FAD 131', title: 'Fashion Illustration', dept: 'FAD Block', lines: ['Kente is woven in strips, then sewn together.', 'Draw the figure nine heads tall.'] },
  { code: 'ACC 101', title: 'Principles of Accounting', lines: ['Debit what comes in, credit what goes out.', 'Assets equal liabilities plus equity.'] },
  { code: 'CET 162', title: 'Building Construction', dept: 'Carpentry & Joinery Section', lines: ['Sandcrete blocks need curing: keep them wet.', 'A lintel carries the wall over the door.'] },
];

/** [ho] What a lecturer says to any class. */
export const LECTURER_LINES: readonly string[] = [
  'Phones down, please. Attendance is ten percent.',
  'This one will come in the exam o.',
  'Are we together?',
  'Those at the back, can you hear me?',
  'Read chapter three before the next class.',
];

/** The day's lectures: one in each slot, the day's courses in a shuffled order, each in its department's block. */
export function timetable(day: number, venues: readonly Venue[]): Lecture[] {
  if (!venues.length) return [];
  const r = rng(day * 7919 + 13);
  const order = [...COURSES.keys()];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return LIFE.slots.map((slot, i) => {
    const c = COURSES[order[i]];
    const venue = venues.find((v) => v.name === c.dept) ?? venues[Math.floor(r() * venues.length)];
    const start = day * 24 + slot;
    return { id: `${day}-${i}`, code: c.code, title: c.title, venue, start, end: start + LIFE.lectureHours };
  });
}

/** What a course's lecturer says about it. */
export function courseLines(code: string): readonly string[] {
  return [...(COURSES.find((c) => c.code === code)?.lines ?? []), ...LECTURER_LINES];
}

/** What the world needs to know of you each step. */
export interface LifeCtx {
  hours: number;
  me: { x: number; z: number };
  /** Sat down (anywhere). */
  seated: boolean;
  /** Sat on a seat inside this outline. */
  seatedIn: (ring: readonly number[]) => boolean;
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Going to a lecture: be sat in its room for LIFE.attendShare of it. */
export class LectureMission {
  readonly kind = 'lecture';
  readonly lecture: Lecture;
  state: 'before' | 'during' | 'done' | 'failed' = 'before';
  /** Game hours sat in the room while it was on. */
  sat = 0;
  /** Sat in the room at the last step. */
  inClass = false;
  private last: number | null = null;

  constructor(lecture: Lecture) {
    this.lecture = lecture;
  }

  /** How much of the lecture you've sat through, 0..1. */
  get progress(): number {
    return this.sat / (this.lecture.end - this.lecture.start);
  }

  /** One step: 'began' when it starts, then 'attended' at its end or 'missed' as soon as it can't be made. */
  update(c: LifeCtx): 'began' | 'attended' | 'missed' | null {
    if (this.state === 'done' || this.state === 'failed') return null;
    const { start, end } = this.lecture;
    const from = this.last ?? c.hours;
    this.last = c.hours;
    this.inClass = c.seatedIn(this.lecture.venue.ring);
    if (c.hours < start) return null;
    let out: 'began' | null = null;
    if (this.state === 'before') {
      this.state = 'during';
      out = 'began';
    }
    if (this.inClass) this.sat += Math.max(0, Math.min(c.hours, end) - Math.max(from, start));
    const need = LIFE.attendShare * (end - start);
    if (c.hours >= end) {
      this.state = this.sat >= need - 1e-9 ? 'done' : 'failed';
      return this.state === 'done' ? 'attended' : 'missed';
    }
    if (this.sat + (end - c.hours) < need - 1e-9) {
      this.state = 'failed';
      return 'missed';
    }
    return out;
  }
}

export interface Friend {
  name: string;
  female: boolean;
}

/**
 * [ho] Friends from your year you know already: Ewe names, as most students at HTU in Ho are. (The people you get to
 * know, with stories of their own, are cast.ts; once they trust you they ask you out too.)
 */
export const FRIENDS: readonly Friend[] = [
  { name: 'Dzifa', female: true },
  { name: 'Edem', female: false },
  { name: 'Kekeli', female: true },
  { name: 'Elikem', female: false },
];

/** [ho] Ghanaian student talk (Ghanaian English and pidgin), and what you say back. */
export const FRIEND_LINES: readonly string[] = [
  'Chale, how far?',
  'The sun dey hot today paa.',
  'You go come the SRC jams on Friday?',
  'Make we go buy kelewele later.',
  'That EEE lecturer no dey joke o.',
  'Hearts or Kotoko, which one you dey support?',
  'Send me the notes later, abeg.',
  'This campus dey sweet sha.',
  'Exams dey come, we for start learning.',
  'You see the new kekes for the gate?',
];
export const REPLIES: readonly string[] = ['Chale, I dey.', 'Hahaha, true.', 'Sharp sharp.', 'We move!', 'Eiii, no lie.', 'For real.'];

/** Meeting a friend: get to them, then stay near while the vibe builds (faster sat down together). */
export class MeetupMission {
  readonly kind = 'meetup';
  readonly friend: Friend;
  readonly place: Place;
  state: 'going' | 'together' | 'done' | 'failed' = 'going';
  /** 0..1 */
  vibe = 0;
  waited = 0;
  away = 0;
  treated = false;
  private wandered = false;

  constructor(friend: Friend, place: Place) {
    this.friend = friend;
    this.place = place;
  }

  /** Hearts it's worth when done: one, and one more for treating them. */
  get hearts(): number {
    return this.treated ? 2 : 1;
  }

  /** One step; `at` is where the friend is (null: gone). */
  update(dt: number, c: LifeCtx, at: { x: number; z: number } | null): 'arrived' | 'away' | 'back' | 'done' | 'failed' | null {
    if (this.state === 'done' || this.state === 'failed') return null;
    if (!at) {
      this.state = 'failed';
      return 'failed';
    }
    const d = dist(c.me, at);
    if (this.state === 'going') {
      this.waited += dt;
      if (d <= LIFE.meetReach) {
        this.state = 'together';
        return 'arrived';
      }
      if (this.waited > LIFE.waitFor) {
        this.state = 'failed';
        return 'failed';
      }
      return null;
    }
    if (d <= LIFE.vibeNear) {
      this.away = 0;
      this.vibe = Math.min(1, this.vibe + (dt / LIFE.vibeTime) * (c.seated ? 2 : 1));
      if (this.vibe >= 1) {
        this.state = 'done';
        return 'done';
      }
      if (this.wandered) {
        this.wandered = false;
        return 'back';
      }
      return null;
    }
    if (d > LIFE.walkAway) {
      this.away += dt;
      if (this.away > LIFE.leaveAfter) {
        this.state = 'failed';
        return 'failed';
      }
      if (!this.wandered) {
        this.wandered = true;
        return 'away';
      }
    }
    return null;
  }

  /** Buys food for the two of you, once, if you have the cedis and you're together. */
  treat(wallet: Wallet): boolean {
    if (this.state !== 'together' || this.treated || !wallet.spend(LIFE.treat)) return false;
    this.treated = true;
    return true;
  }
}

/** Something your phone offers: take it (lifeGame.ts) and it becomes a mission. */
export type Offer =
  | { id: number; kind: 'lecture'; lecture: Lecture }
  | { id: number; kind: 'meetup'; friend: Friend; place: Place }
  | { id: number; kind: 'ride'; name: string; female: boolean; from: FareStop; to: FareStop; price: number }
  | { id: number; kind: 'bus'; dep: Departure };

/** Decides what the phone offers, and when: each lecture ahead of time, rides and meet-ups now and then. */
export class Director {
  private readonly venues: readonly Venue[];
  private readonly hangouts: readonly Place[];
  private readonly stops: readonly FareStop[];
  private readonly friends: () => readonly Friend[];
  private readonly rand: () => number;
  private readonly offered = new Set<string>();
  private rideTimer: number = LIFE.firstRide;
  private meetTimer: number = LIFE.firstMeet;
  private nextId = 1;

  /** `friends`: who may ask you out (FRIENDS, unless it says otherwise: castGame adds the cast who trust you). */
  constructor(opts: { venues: readonly Venue[]; hangouts: readonly Place[]; stops: readonly FareStop[]; seed?: number; friends?: () => readonly Friend[] }) {
    this.venues = opts.venues;
    this.hangouts = opts.hangouts;
    this.stops = opts.stops;
    this.friends = opts.friends ?? (() => FRIENDS);
    this.rand = rng(opts.seed ?? 1);
  }

  /** One step: maybe an offer. `busy` says which kinds of mission you already have (no second of a kind). */
  update(dt: number, hours: number, me: { x: number; z: number }, busy: { lecture: boolean; meetup: boolean; ride: boolean }): Offer | null {
    this.rideTimer -= dt;
    this.meetTimer -= dt;
    if (!busy.lecture) {
      const day = Math.floor(hours / 24);
      for (const d of [day, day + 1]) {
        for (const l of timetable(d, this.venues)) {
          if (this.offered.has(l.id)) continue;
          // Announced ahead of time, or late, while it can still be made.
          if (hours >= l.start - LIFE.alertLead && hours < l.start + (1 - LIFE.attendShare) * (l.end - l.start) - 0.05) {
            this.offered.add(l.id);
            return { id: this.nextId++, kind: 'lecture', lecture: l };
          }
        }
      }
    }
    if (this.rideTimer <= 0 && !busy.ride) {
      this.rideTimer = this.between(LIFE.rideEvery);
      const ride = this.ride(me);
      if (ride) return ride;
    }
    const h = hours % 24;
    if (this.meetTimer <= 0 && !busy.meetup && h >= LIFE.meetHours[0] && h < LIFE.meetHours[1] && this.hangouts.length) {
      this.meetTimer = this.between(LIFE.meetEvery);
      const friend = this.pick(this.friends());
      if (friend) return { id: this.nextId++, kind: 'meetup', friend, place: this.pick(this.hangouts)! };
    }
    return null;
  }

  /** The next lecture that can still be made, offered now (and not again): the welcome's first mission. */
  nextLecture(hours: number): Offer | null {
    const day = Math.floor(hours / 24);
    for (const d of [day, day + 1]) {
      for (const l of timetable(d, this.venues)) {
        if (this.offered.has(l.id) || hours >= l.start + (1 - LIFE.attendShare) * (l.end - l.start) - 0.05) continue;
        this.offered.add(l.id);
        return { id: this.nextId++, kind: 'lecture', lecture: l };
      }
    }
    return null;
  }

  private ride(me: { x: number; z: number }): Offer | null {
    const from = this.pick(this.stops.filter((s) => {
      const d = dist(s, me);
      return d >= LIFE.rideFrom[0] && d <= LIFE.rideFrom[1];
    }));
    if (!from) return null;
    const to = this.pick(this.stops.filter((s) => {
      const d = dist(s, from);
      return s.name !== from.name && d >= FARES.minTrip && d <= FARES.maxTrip;
    }));
    if (!to) return null;
    const female = this.rand() < 0.5;
    const names = female ? RIDER_NAMES.female : RIDER_NAMES.male;
    return { id: this.nextId++, kind: 'ride', name: this.pick(names)!, female, from, to, price: farePrice(dist(from, to)) + LIFE.bookingBonus };
  }

  private between([lo, hi]: readonly [number, number]): number {
    return lo + this.rand() * (hi - lo);
  }

  private pick<T>(list: readonly T[]): T | null {
    return list.length ? list[Math.floor(this.rand() * list.length)] : null;
  }
}

// --- what you've done ------------------------------------------------------------------------------------------

export const LIFE_KEY = 'holife.life.v1';

export const ACHIEVEMENTS: Record<string, { title: string; text: string }> = {
  first_fare: { title: 'First fare', text: 'Carried your first passenger.' },
  booked_ride: { title: 'On call', text: 'Answered a ride request on your phone.' },
  keke_owner: { title: 'Your own keke', text: 'Paid the keke off: every fare is yours now.' },
  first_class: { title: 'Present, sir!', text: 'Sat through your first lecture.' },
  good_student: { title: 'Good student', text: 'Attended five lectures.' },
  semester: { title: 'Semester passed', text: `Attended ${LIFE.semester} lectures: on to the next level.` },
  first_hangout: { title: 'Vibes', text: 'Met up with a friend.' },
  treat: { title: 'Big man ting', text: 'Bought food for a friend.' },
  close_friend: { title: 'Close friend', text: 'Three hearts with a friend.' },
  best_friend: { title: 'Best friends', text: `${LIFE.maxHearts} hearts with a friend.` },
};

interface LifeData {
  v: 1;
  attended: number;
  missed: number;
  hearts: Record<string, number>;
  achievements: string[];
}

const whole = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

function cleanLife(raw: unknown): LifeData {
  const empty: LifeData = { v: 1, attended: 0, missed: 0, hearts: {}, achievements: [] };
  if (!raw || typeof raw !== 'object' || (raw as { v?: unknown }).v !== 1) return empty;
  const r = raw as Record<string, unknown>;
  const hearts: Record<string, number> = {};
  if (r.hearts && typeof r.hearts === 'object') {
    for (const [k, v] of Object.entries(r.hearts as Record<string, unknown>)) hearts[k] = Math.min(LIFE.maxHearts, whole(v));
  }
  const achievements = Array.isArray(r.achievements) ? r.achievements.filter((a): a is string => typeof a === 'string' && a in ACHIEVEMENTS) : [];
  return { v: 1, attended: whole(r.attended), missed: whole(r.missed), hearts, achievements: [...new Set(achievements)] };
}

/** Lectures, friends and achievements, kept in the browser's storage. Each record returns achievements it unlocked. */
export class Life {
  private data: LifeData;
  private readonly storage: StorageLike | null;

  constructor(storage: StorageLike | null) {
    this.storage = storage;
    let raw: unknown = null;
    try {
      const text = storage?.getItem(LIFE_KEY);
      raw = text ? JSON.parse(text) : null;
    } catch {
      raw = null;
    }
    this.data = cleanLife(raw);
  }

  get attended(): number {
    return this.data.attended;
  }
  get missed(): number {
    return this.data.missed;
  }
  get achievements(): readonly string[] {
    return this.data.achievements;
  }
  hearts(name: string): number {
    return this.data.hearts[name] ?? 0;
  }
  has(id: string): boolean {
    return this.data.achievements.includes(id);
  }

  attend(): string[] {
    this.data.attended++;
    const n = this.data.attended;
    return this.unlockAll([n >= 1 && 'first_class', n >= 5 && 'good_student', n >= LIFE.semester && 'semester']);
  }

  miss(): void {
    this.data.missed++;
    this.save();
  }

  /** A meet-up done: `n` hearts more with `name`. */
  befriend(name: string, n: number): string[] {
    const h = Math.min(LIFE.maxHearts, this.hearts(name) + Math.max(0, n));
    this.data.hearts[name] = h;
    return this.unlockAll(['first_hangout', h >= 3 && 'close_friend', h >= LIFE.maxHearts && 'best_friend']);
  }

  /** Unlocks one achievement; false if it already was. */
  unlock(id: string): boolean {
    if (!(id in ACHIEVEMENTS) || this.has(id)) return false;
    this.data.achievements.push(id);
    this.save();
    return true;
  }

  reset(): void {
    this.data = cleanLife(null);
    this.save();
  }

  private unlockAll(ids: (string | false)[]): string[] {
    const got = ids.filter((id): id is string => !!id && this.unlock(id));
    this.save();
    return got;
  }

  private save(): void {
    try {
      this.storage?.setItem(LIFE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage full or blocked: carry on unsaved.
    }
  }
}
