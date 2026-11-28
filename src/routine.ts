// The day/night roster for the people who are not named cast (cast.ts): how many students, footballers, staff,
// guards and keke riders the crowd should show at each hour, and where each role is headed. Pure rules only — no
// three.js, no DOM — so crowd.ts and the browser adapter (routineGame.ts) read the same timetable.
//
// The windows overlap at dawn and hand-over: dawn wins over night so the 05:45 run to the pitch is visible, and
// evening wins over day so staff go home at 17:00. The counts are the ones in the design's table; each entry is a
// target inside the crowd's existing 22-walker / 10-sitter ceiling, not an extra body on top of it.

export type Role = 'student' | 'footballer' | 'staff' | 'guard' | 'keke-rider';

/** A named destination on the campus map or the road graph. */
export type Place = 'home' | 'pitch' | 'office' | 'lunch' | 'gate' | 'patrol' | 'guard-room' | 'jcr' | 'stop';

export interface Roster {
  /** On foot or standing at a post. */
  walkers: Record<Role, number>;
  /** Sitting: the guard-room chair, the JCR, the two keke driver seats. */
  seated: Record<Role, number>;
  /** Where each role is headed. Keke riders wait at a fare stop. */
  places: Partial<Record<Role, Place>>;
}

/** The hours and destinations the world runs on. Half-open: a window includes its start, excludes its end. */
export const ROUTINE = {
  walkerLimit: 22,
  seatLimit: 10,
  windows: {
    dawn: { start: 5.5, end: 7.5 },
    day: { start: 7, end: 17 },
    lunch: { start: 12.5, end: 14 },
    evening: { start: 17, end: 22 },
    jcr: { start: 18.5, end: 22 },
    night: { start: 22, end: 6 },
  },
  /** Guards move between gate, patrol and guard room every two game hours (four real minutes). */
  guardRotationHours: 2,
  places: {
    home: 'home',
    pitch: 'pitch',
    office: 'office',
    lunch: 'lunch',
    gate: 'gate',
    patrol: 'patrol',
    guardRoom: 'guard-room',
    jcr: 'jcr',
    stop: 'stop',
  },
} as const;

/** Read an hour on a 24-hour clock. A window whose end is before its start runs through midnight. */
export function inWindow(hour: number, start: number, end: number): boolean {
  const h = ((hour % 24) + 24) % 24;
  return end <= start ? h >= start || h < end : h >= start && h < end;
}

/** Fresh, empty counts, so callers can hold on to a roster without sharing another hour's object. */
function emptyRoles(): Record<Role, number> {
  return { student: 0, footballer: 0, staff: 0, guard: 0, 'keke-rider': 0 };
}

/** Keep a roster inside the crowd's ceiling, letting students give way first. */
function cap(record: Record<Role, number>, limit: number): void {
  const order: Role[] = ['student', 'footballer', 'staff', 'keke-rider', 'guard'];
  let total = Object.values(record).reduce((a, b) => a + b, 0);
  for (const role of order) {
    while (total > limit && record[role] > 0) {
      record[role]--;
      total--;
    }
  }
}

/**
 * The target crowd at this hour. `near` is the player's position, kept in the signature so a later pass can bias
 * which named place is chosen without changing the callers; `seed` makes repeated reads deterministic.
 */
export function rosterFor(hour: number, near: { x: number; z: number }, seed = 0): Roster {
  void near;
  void seed;
  const w = ROUTINE.windows;
  const night = inWindow(hour, w.night.start, w.night.end);
  const dawn = inWindow(hour, w.dawn.start, w.dawn.end);
  const day = inWindow(hour, w.day.start, w.day.end);
  const evening = inWindow(hour, w.evening.start, w.evening.end);
  const jcr = inWindow(hour, w.jcr.start, w.jcr.end);

  const walkers = emptyRoles();
  const seated = emptyRoles();
  const places: Roster['places'] = {};
  // Three guards are always on: two on foot at the gate and on patrol, one in the guard-room chair.
  walkers.guard = 2;
  seated.guard = 1;
  places.guard = 'gate';

  if (dawn) {
    walkers.student = 8;
    walkers.footballer = 4;
    places.student = 'home';
    places.footballer = 'pitch';
  } else if (night) {
    walkers.student = 5;
    places.student = 'home';
    places.guard = 'guard-room';
  } else if (evening) {
    walkers.student = 12;
    walkers.staff = 1;
    walkers.footballer = jcr ? 0 : 2;
    if (jcr) {
      seated.footballer = 2; // casual students in the JCR now, not footballers in kit
      places.footballer = 'jcr';
    } else {
      places.footballer = 'pitch';
    }
    places.staff = 'home';
    places.student = inWindow(hour, w.jcr.start, w.jcr.end) ? 'jcr' : 'home';
  } else if (day) {
    walkers.student = 14;
    walkers.footballer = 3;
    walkers.staff = 2;
    places.footballer = 'pitch';
    places.student = inWindow(hour, w.lunch.start, w.lunch.end) ? 'lunch' : 'gate';
    places.staff = inWindow(hour, w.lunch.start, w.lunch.end) ? 'lunch' : 'office';
  } else {
    // The hand-over hour between 06:00 and 07:00 still belongs to dawn's tail: nobody is in kit on the street
    // without a run, and the kekes are already out.
    walkers.student = 8;
    walkers.footballer = 4;
    places.student = 'home';
    places.footballer = 'pitch';
  }

  const h = ((hour % 24) + 24) % 24;
  if (!night && h >= 6) {
    // 06:00–22:00. The dawn run starts before the kekes do, so 05:30–06:00 has no riders.
    seated['keke-rider'] = 2;
    places['keke-rider'] = 'stop';
  }
  cap(walkers, ROUTINE.walkerLimit);
  cap(seated, ROUTINE.seatLimit);
  return { walkers, seated, places };
}

/** Seats left for ordinary sitters once the guards, JCR and keke drivers have theirs. */
export function genericSeats(roster: Roster): number {
  const taken = Object.values(roster.seated).reduce((a, b) => a + b, 0);
  return Math.max(0, ROUTINE.seatLimit - taken);
}
