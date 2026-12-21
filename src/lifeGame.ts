// Student life in the game: the phone's offers become missions in the world. A lecture is attended sat in a
// classroom of its block (the campus blocks' rooms, interiors.ts) or in the Afeti Auditorium; a friend you meet is
// a townsperson waiting at the place, who turns to you, sits down when you do, and talks; a ride asked for is a
// passenger booked with the fares (fares.ts book). main.ts makes it once (createLife) and calls update() each frame.
import type * as THREE from 'three';
import type { BusLineGame } from './busLineGame.ts';
import type { CastGame } from './castGame.ts';
import type { Agent, Crowd } from './crowd.ts';
import { isFemaleModel, type FaresGame } from './faresGame.ts';
import type { Fare } from './fares.ts';
import {
  ACHIEVEMENTS,
  courseLines,
  Director,
  FRIEND_LINES,
  FRIENDS,
  Life,
  LIFE,
  LectureMission,
  MeetupMission,
  REPLIES,
  timetable,
  type LifeCtx,
  type Offer,
  type Place,
  type Venue,
} from './life.ts';
import { isTyping } from './network/identity.ts';
import { formatTime } from './scene/dayclock.ts';
import { EAST, FOOTPRINTS, WEST } from './scene/layout.ts';
import { OSM_BUILDINGS } from './scene/osmData.ts';
import { boardingOf, taken, type Seat } from './seating.ts';
import { browserStorage } from './settings.ts';
import { beacon, dispose, labelSprite } from './ui/fares.ts';
import type { MapMarker, Minimap } from './ui/minimap.ts';
import {
  GOOD_EFFECTS,
  gridZoneOf,
  isZoneDumsor,
  SUSU_CONTRIBUTION,
  SUSU_PAYOUT,
  SUSU_TARGET_STEPS,
  type GhanaLife,
} from './ghanaLife.ts';
import type { TradeGame } from './tradeGame.ts';
import { PhoneView, type AlertText, type MissionRow, type PhoneRow } from './ui/phone.ts';
import { toast } from './ui/toast.ts';
import { cedis, START_CASH, WORK_AND_PAY } from './wallet.ts';
import { pointInRing } from './walls.ts';
import type { WorldInfo } from './world.ts';
import type { FareStop } from './fares.ts';

/** Seconds an alert stays up before it's gone. */
const ALERT_LIFE = 20;
const LECTURE_COLOR = '#60a5fa';
const FRIEND_COLOR = '#f472b6';
const RIDE_COLOR = '#f6c628';

/** Not teaching blocks: halls of residence, the kitchen, the mosque, the clinic, the banks, the radio station. */
const NOT_TAUGHT = /hall|hostel|dormitory|kitchen|mosque|clinic|bank|jcr|loan|fm|auditorium/i;
const SHORT: Record<string, string> = { Octagon: 'Octagon (IT)', 'The Octagon (IT Department)': 'Octagon (IT)' };

/**
 * Where lectures are held: every named campus block with at least `minSeats` places to sit inside (its classrooms),
 * the Afeti Auditorium for the big classes, and the lecture rooms round the Asogli Complex's courtyard.
 */
export function lifeVenues(world: WorldInfo, minSeats = 6): Venue[] {
  const out: Venue[] = [];
  const seated = (ring: readonly number[]) => world.seats.filter((s) => !boardingOf(s) && pointInRing(s.x, s.z, ring as number[])).length;
  const a = WEST.auditorium;
  const hall = [a.minX, a.minZ, a.maxX, a.minZ, a.maxX, a.maxZ, a.minX, a.maxZ];
  if (seated(hall) >= minSeats) out.push({ name: 'Afeti Auditorium', x: (a.minX + a.maxX) / 2, z: (a.minZ + a.maxZ) / 2, ring: hall });
  // The Asogli Complex (scene/asogli.ts): its middle is the courtyard, which every lecture room opens onto.
  const g = EAST.asogli;
  const block = [g.minX, g.minZ, g.maxX, g.minZ, g.maxX, g.maxZ, g.minX, g.maxZ];
  if (seated(block) >= minSeats) out.push({ name: 'Asogli Complex', x: (g.minX + g.maxX) / 2, z: (g.minZ + g.maxZ) / 2, ring: block });
  const seen = new Set(out.map((v) => v.name));
  for (const f of OSM_BUILDINGS) {
    if (!f.campus) continue;
    const raw = f.name ?? FOOTPRINTS.fromList[f.id]?.name;
    if (!raw || NOT_TAUGHT.test(raw)) continue;
    const name = SHORT[raw] ?? raw;
    if (seen.has(name) || seated(f.ring) < minSeats) continue;
    let [x, z] = [0, 0];
    for (let i = 0; i < f.ring.length; i += 2) [x, z] = [x + f.ring[i], z + f.ring[i + 1]];
    const n = f.ring.length / 2;
    out.push({ name, x: x / n, z: z / n, ring: f.ring });
    seen.add(name);
  }
  return out;
}

/** [ho] Where friends hang out: the food, the JCR, the pitch, the library, the gate, the junction. */
const HANGOUT_NAMES = ['Mummy’s Kitchen', "Mummy's Kitchen", 'SRC JCR', 'Discussion Area', 'Football pitch', 'E-Library', 'Reading Room', 'Afeti Auditorium', 'HTU Gate', 'Nogora Junction', 'Roundabout'];

/** Meet-up places: those stops, your friend waiting where passengers do (off the road). */
export function lifeHangouts(stops: readonly FareStop[]): Place[] {
  return stops.filter((s) => HANGOUT_NAMES.includes(s.name)).map((s) => ({ name: s.name, x: s.wait.x, z: s.wait.z }));
}

export interface LifeGame {
  /** Whether the HoOS phone overlay is open. */
  readonly phoneOpen: boolean;
  /** One frame: the clock's hours, where you are and whether you're sat down. */
  update(dt: number, hours: number, me: { x: number; z: number }, seated: boolean): void;
  /** A new game: lectures, friends, achievements and money start again. */
  reset(): void;
  /** Puts the next lecture on the phone now (the welcome's hand-off). */
  firstMission(): void;
  /** Opens or closes the phone (P, or the mobile Controls button). */
  togglePhone(): void;
}

/** The friend you're meeting: a townsperson waiting for you, or one of the cast (castGame.ts meet). */
interface Who {
  agent(): Agent | null;
  /** Where they are; null once they've gone. */
  at(): { x: number; z: number } | null;
  end(): void;
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const metres = (d: number) => (d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1)} km`);
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/**
 * The phone and its missions, or null without townspeople (?nocrowd, the fixed views). `ready` holds the offers
 * back until it says so (the welcome and the controls are done). Browser only.
 */
export function createLife(opts: {
  scene: THREE.Scene;
  world: WorldInfo;
  crowd: Crowd | null;
  minimap: Minimap | null;
  fares: FaresGame | null;
  /** The people with lives of their own (castGame.ts): run with the phone, met up with through it. */
  cast?: CastGame | null;
  /** The HTU bus line (busLineGame.ts): its runs are offered on the phone, and shown on the missions card. */
  bus?: BusLineGame | null;
  /** Chapter 01 opening story (firstDayGame.ts): contributes its active objective to the missions card. */
  firstDay?: { missionRow(): MissionRow | null; onPhoneOpened(): void } | null;
  /** Living Ho systems: MoMo, Campus Susu, Energy, Battery & ECG Dumsor. */
  ghana?: GhanaLife | null;
  /** Street stall bag for eating/using items inside HoOS. */
  trade?: TradeGame | null;
  /** Optional extra active mission row + minimap marker (e.g. Paying Passenger Ride). */
  extraMission?: () => { row: MissionRow; mark?: MapMarker } | null;
  seed?: number;
  ready?: () => boolean;
}): LifeGame | null {
  const { scene, world, crowd, minimap, fares } = opts;
  const cast = opts.cast ?? null;
  const bus = opts.bus ?? null;
  const firstDay = opts.firstDay ?? null;
  const ghana = opts.ghana ?? null;
  const trade = opts.trade ?? null;
  const extraMission = opts.extraMission ?? null;
  let busOffers = 0;
  if (!crowd) return null;
  const venues = lifeVenues(world);
  const stops = fares?.stops ?? [];
  const life = new Life(browserStorage());
  const director = new Director({ venues, hangouts: lifeHangouts(stops), stops, seed: opts.seed, friends: () => [...FRIENDS, ...(cast?.friends() ?? [])] });
  const view = new PhoneView();
  const results = new Map<string, 'attended' | 'missed'>();

  let offer: Offer | null = null;
  let offerAge = 0;
  let lecture: { m: LectureMission; mark: THREE.Group; talk: number } | null = null;
  let meet: { m: MeetupMission; who: Who; tag: THREE.Sprite; talk: number; turn: number } | null = null;
  let ride: { fare: Fare } | null = null;
  let phoneOpen = false;
  let hoursNow = 0;
  const me = { x: 0, z: 0 };

  const announce = (ids: readonly string[]) => {
    for (const id of ids) toast(`🏆 ${ACHIEVEMENTS[id].title}: ${ACHIEVEMENTS[id].text}`, 'achieve');
  };

  const alertText = (o: Offer): AlertText => {
    switch (o.kind) {
      case 'lecture': {
        const l = o.lecture;
        const late = hoursNow >= l.start;
        return {
          icon: '📚',
          from: 'HTU timetable',
          title: `${l.code} ${l.title}`,
          body: `${late ? 'Started' : 'Starts'} at ${formatTime(l.start)}, ${l.venue.name} (${metres(dist(me, l.venue))}). Sit in a classroom there for most of the hour.`,
        };
      }
      case 'meetup': {
        const her = o.friend.female ? 'her' : 'him';
        return { icon: '💬', from: o.friend.name, title: `"Chale, I dey ${o.place.name}. Come let's chill 😄"`, body: `Meet ${her} there (${metres(dist(me, o.place))}).` };
      }
      case 'bus':
        return bus ? bus.alert(o.dep, me) : { icon: '🚌', from: 'HTU Transport Office', title: 'Bus duty', body: '' };
      case 'ride':
        return {
          icon: '🛺',
          from: 'Ride request',
          title: `${o.name} needs a keke: ${o.from.name} to ${o.to.name}`,
          body: `${cedis(o.price)} with the booking bonus. Pick-up is ${metres(dist(me, o.from))} away.`,
        };
    }
  };

  const accept = () => {
    const o = offer;
    if (!o) return;
    offer = null;
    if (o.kind === 'lecture') {
      const l = o.lecture;
      const mark = beacon(`${l.code} · ${l.venue.name}`, LECTURE_COLOR, 'rgba(20, 40, 90, .88)');
      mark.position.set(l.venue.x, 0, l.venue.z);
      scene.add(mark);
      lecture = { m: new LectureMission(l), mark, talk: 6 };
      toast(`📚 ${l.code} at ${l.venue.name}, ${formatTime(l.start)}. Find a seat in a classroom there.`, 'class');
    } else if (o.kind === 'meetup') {
      const p = o.place;
      let who: Who | null = cast?.meet(o.friend.name, p) ?? null;
      if (!who) {
        const a = crowd.placeWaiting(p.x, p.z, p.x + 1, p.z, (m) => isFemaleModel(m) === o.friend.female);
        if (a) {
          const agent = () => crowd.agents.find((x) => x.id === a.id) ?? null;
          who = { agent, at: () => agent(), end: () => (agent() ? crowd.release(agent()!) : undefined) };
        }
      }
      if (!who) {
        toast(`${o.friend.name}: "Hmm, change of plans. Another time!"`, 'friend');
        return;
      }
      const tag = labelSprite(`💬 ${o.friend.name}`, 'rgba(219, 39, 119, .92)', '#ffffff', 0.5);
      scene.add(tag);
      meet = { m: new MeetupMission(o.friend, p), who, tag, talk: 4, turn: 0 };
      toast(`📍 Meet ${o.friend.name} at ${p.name}.`, 'friend');
    } else if (o.kind === 'bus') {
      bus?.accept(o.dep);
    } else if (fares) {
      const f = fares.job.book(o.from, o.to, { name: o.name, female: o.female, price: o.price });
      if (!f) {
        toast(`${o.name} found another keke.`);
        return;
      }
      ride = { fare: f };
      toast(`🛺 ${o.name} is waiting at ${o.from.name}. Get a keke and pick them up.`, 'money');
    }
  };

  const skip = () => {
    offer = null;
  };

  const endMeet = () => {
    if (!meet) return;
    meet.who.end();
    dispose(meet.tag);
    meet = null;
  };

  const endLecture = () => {
    if (!lecture) return;
    dispose(lecture.mark);
    lecture = null;
  };

  const treat = () => {
    if (!meet || meet.m.state !== 'together' || !fares) return;
    const m = meet.m;
    if (m.treated) return;
    if (m.treat(fares.wallet)) {
      fares.showMoney();
      toast(`You bought kelewele and Malta for two (${cedis(LIFE.treat)}).`, 'money');
      toast(`${m.friend.name}: "Ei, thank you! You be correct person 😄"`, 'friend');
      announce(life.unlock('treat') ? ['treat'] : []);
    } else toast(`Food for two is ${cedis(LIFE.treat)}. Drive a keke to earn some cedis.`);
  };

  const togglePhone = () => {
    phoneOpen = !phoneOpen;
    if (phoneOpen) {
      firstDay?.onPhoneOpened();
      if (typeof document !== 'undefined' && document.pointerLockElement) document.exitPointerLock();
    }
  };

  view.onAccept = accept;
  view.onSkip = skip;
  view.onPhone = togglePhone;
  view.onAction = treat;
  view.onCommand = (cmd) => {
    if (!ghana) return;
    if (cmd === 'susu:pay' && fares) {
      const r = ghana.paySusu(fares.wallet, hoursNow);
      fares.showMoney();
      toast(r.message, r.ok ? 'money' : undefined);
    } else if (cmd.startsWith('use:') && trade) {
      const id = cmd.slice(4);
      if (trade.takeOne(id)) {
        const r = ghana.consume(id);
        toast(r.message, r.ok ? 'money' : undefined);
      }
    }
    view.phone(phoneOpen, phoneOpen ? phoneSections() : [], currentMeta());
  };
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping()) return;
    if (e.code === 'KeyY' && offer) accept();
    else if (e.code === 'KeyX' && offer) skip();
    else if (e.code === 'KeyP') togglePhone();
    else if (e.code === 'KeyB') treat();
    else if (e.code === 'Escape' && phoneOpen) phoneOpen = false;
    else return;
    e.preventDefault();
  });

  /** A free seat on the ground within `r` m of (x, z), nearest first: where your friend sits down beside you. */
  const seatNear = (x: number, z: number, r: number): Seat | null => {
    let best: Seat | null = null;
    let bd = r;
    for (const s of world.seats) {
      if (taken.has(s) || boardingOf(s)) continue;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bd) [best, bd] = [s, d];
    }
    return best;
  };

  const currentMeta = () => {
    if (!ghana) return undefined;
    return {
      clock: formatTime(hoursNow),
      battery: ghana.phoneBattery,
      energy: ghana.energy,
      dumsor: isZoneDumsor(hoursNow, gridZoneOf(me.x, me.z), ghana.dayOffset),
      momo: cedis(ghana.momoPesewas),
    };
  };

  const phoneSections = () => {
    const day = Math.floor(hoursNow / 24);
    const today = timetable(day, venues).map((l): [string, string] => {
      const r = results.get(l.id);
      const now = lecture?.m.lecture.id === l.id ? ' · on your list' : '';
      const mark = r === 'attended' ? ' ✅' : r === 'missed' ? ' ❌' : hoursNow >= l.end ? ' (over)' : '';
      return [`${formatTime(l.start)} ${l.code} ${l.title}`, `${l.venue.name}${mark}${now}`];
    });
    const w = fares?.wallet;
    const bagButtons: PhoneRow[] = [];
    if (trade && ghana) {
      for (const [id, count] of trade.bag) {
        const eff = GOOD_EFFECTS[id];
        if (count > 0 && eff) {
          const boost = eff.energy ? `+${eff.energy}% Energy` : `+${eff.battery ?? 0}% Batt`;
          bagButtons.push({ button: { cmd: `use:${id}`, label: `Use ${eff.name} (${count})`, hint: boost } });
        }
      }
    }
    const zone = gridZoneOf(me.x, me.z);
    const dumsorHere = isZoneDumsor(hoursNow, zone, ghana?.dayOffset ?? 0);
    const susuHint = ghana?.canPaySusu(hoursNow) ? '1x per day' : 'Paid today';
    return [
      { title: 'Today · Class Schedule', rows: today.length ? today : [['No lectures', '']] as [string, string][] },
      ...(ghana
        ? [
            {
              title: 'Vitality & ECG Grid',
              rows: [
                ['Energy', `${Math.round(ghana.energy / 5) * 5}%${ghana.fatigued ? ' (Tired — grab food!)' : ''}`] as [string, string],
                { bar: Math.round(ghana.energy / 5) / 20 },
                ['ECG Power', dumsorHere ? `🕯️ Dumsor (${zone === 'campus' ? 'Campus' : 'Poly Rd'})` : '⚡ Grid On'] as [string, string],
                ...bagButtons,
              ],
            },
          ]
        : []),
      { title: 'Semester', rows: [[`Lectures attended`, `${life.attended} of ${LIFE.semester}`] as [string, string], { bar: life.attended / LIFE.semester }] },
      { title: 'Friends', rows: FRIENDS.map((f): [string, string] => [f.name, '❤️'.repeat(life.hearts(f.name)) + '🤍'.repeat(LIFE.maxHearts - life.hearts(f.name))]) },
      ...(cast?.sections() ?? []),
      ...(bus?.sections() ?? []),
      {
        title: 'Money',
        rows: w
          ? ([
              ['Cash', cedis(w.pesewas)],
              ...(ghana
                ? ([
                    ['Safe in Ho MoMo', cedis(ghana.momoPesewas)],
                    ['Campus Susu', `${ghana.susuStep} of ${SUSU_TARGET_STEPS} · Pot ${cedis(SUSU_PAYOUT)}`],
                    { bar: ghana.susuStep / SUSU_TARGET_STEPS },
                    { button: { cmd: 'susu:pay', label: `Pay Susu Round (${cedis(SUSU_CONTRIBUTION)})`, hint: susuHint } },
                  ] as PhoneRow[])
                : []),
              ['Keke', w.owned ? 'Paid off: yours' : `${cedis(w.paidOwner)} of ${cedis(WORK_AND_PAY.price)} paid`],
              ['Passengers carried', String(w.trips)],
            ] as PhoneRow[])
          : [],
      },
      {
        title: `Achievements · ${life.achievements.length} of ${Object.keys(ACHIEVEMENTS).length}`,
        rows: Object.entries(ACHIEVEMENTS).map(([id, a]) => (life.has(id) ? ([`🏆 ${a.title}`, a.text] as [string, string]) : { locked: [`🔒 ${a.title}`, a.text] as [string, string] })),
      },
    ];
  };

  return {
    get phoneOpen() {
      return phoneOpen;
    },
    reset() {
      endMeet();
      endLecture();
      ride = null;
      offer = null;
      results.clear();
      life.reset();
      cast?.reset();
      ghana?.reset();
      trade?.clearBag();
      fares?.wallet.reset(START_CASH);
      fares?.showMoney();
    },

    firstMission() {
      const o = director.nextLecture(hoursNow);
      if (o) {
        offer = o;
        offerAge = 0;
      }
    },

    togglePhone,

    update(dt, hours, at, seated) {
      hoursNow = hours;
      me.x = at.x;
      me.z = at.z;
      const ctx: LifeCtx = { hours, me, seated, seatedIn: (ring) => seated && pointInRing(me.x, me.z, ring as number[]) };
      const ready = opts.ready?.() ?? true;
      cast?.update(dt, hours, me, seated, ready);

      // The phone: one alert at a time; the next comes once it's taken, skipped or gone.
      if (offer) {
        offerAge += dt;
        if (offerAge > ALERT_LIFE) offer = null;
      } else if (ready) {
        let o: Offer | null = director.update(dt, hours, me, { lecture: !!lecture, meetup: !!meet, ride: !!ride });
        if (!o && bus) {
          const d = bus.offer(dt, hours); // a bus run now and then (busLineGame.ts)
          if (d) o = { id: 1_000_000 + busOffers++, kind: 'bus', dep: d };
        }
        if (o) {
          offer = o;
          offerAge = 0;
        }
      }

      // The lecture.
      if (lecture) {
        const L = lecture.m.lecture;
        const r = lecture.m.update(ctx);
        if (r === 'began') toast(lecture.m.inClass ? `📚 ${L.code} has started. Phones down!` : `📚 ${L.code} has started at ${L.venue.name}. Hurry!`, 'class');
        else if (r === 'attended') {
          results.set(L.id, 'attended');
          const got = life.attend();
          toast(`✅ Attended ${L.code} ${L.title}: ${life.attended} of ${LIFE.semester} this semester.`, 'class');
          announce(got);
        } else if (r === 'missed') {
          results.set(L.id, 'missed');
          life.miss();
          toast(`❌ Missed ${L.code}. There's always the next one.`, 'class');
        }
        if (lecture.m.state === 'during' && lecture.m.inClass) {
          lecture.talk -= dt;
          if (lecture.talk <= 0) {
            lecture.talk = 14;
            toast(`Lecturer: "${pick(courseLines(L.code))}"`, 'class');
          }
        }
        if (lecture.m.state === 'done' || lecture.m.state === 'failed') endLecture();
      }

      // The meet-up.
      if (meet) {
        const m = meet.m;
        const a = meet.who.agent();
        const name = m.friend.name;
        meet.tag.visible = !!a; // (one of the cast not about yet: nothing to hang it on)
        if (a) {
          meet.tag.position.set(a.x, a.y + 2.25, a.z);
          if (m.state === 'together') {
            // Turned to you while standing; sat down beside you when you sit, up again when you get up.
            if (a.state === 'wait') a.yaw = a.loco.heading = Math.atan2(-(me.x - a.x), -(me.z - a.z));
            if (seated && a.state === 'wait' && dist(a, me) < 5) {
              const s = seatNear(me.x, me.z, 3);
              if (s) crowd.boardSeat(a, s);
            } else if (!seated && a.seat && !a.leaving && (a.state === 'seated' || a.state === 'sitting' || a.state === 'toSeat')) crowd.leaveSeat(a);
          }
        }
        const r = m.update(dt, ctx, meet.who.at());
        if (r === 'arrived') {
          toast(`${name}: "${pick(['Ei, you finally come! 😄', 'How far? Come sit.', 'Chale, you dey late o 😂'])}"`, 'friend');
          meet.talk = 5;
        } else if (r === 'away') toast(`${name}: "Ah, you dey go? Come back o!"`, 'friend');
        else if (r === 'back') toast(`${name}: "Ehen, you're back."`, 'friend');
        else if (r === 'done') {
          const got = life.befriend(name, m.hearts);
          cast?.befriend(name, m.hearts);
          toast(`${name}: "That was nice. See you around!"`, 'friend');
          toast(`❤️ +${m.hearts} with ${name}: ${life.hearts(name)} of ${LIFE.maxHearts}`, 'friend');
          announce(got);
          endMeet();
        } else if (r === 'failed') {
          toast(m.waited > LIFE.waitFor ? `${name} got tired of waiting and left.` : `${name} left.`, 'friend');
          endMeet();
        }
        if (meet && a && m.state === 'together' && dist(a, me) <= LIFE.vibeNear) {
          meet.talk -= dt;
          if (meet.talk <= 0) {
            meet.talk = 6;
            toast(meet.turn++ % 2 ? `You: "${pick(REPLIES)}"` : `${name}: "${pick(FRIEND_LINES)}"`, 'friend');
          }
        }
      }

      // A ride asked for on the phone: done when they pay.
      if (ride && fares) {
        for (const e of fares.events) {
          if (e.fare !== ride.fare) continue;
          if (e.kind === 'paid') {
            toast(`🛺 ${e.fare.name} paid ${cedis(e.fare.price)}, the booking bonus with it.`, 'money');
            announce(life.unlock('booked_ride') ? ['booked_ride'] : []);
            ride = null;
            break;
          }
          if (e.kind === 'left') {
            toast(`${e.fare.name} found another keke.`);
            ride = null;
            break;
          }
        }
      }
      if (fares) {
        if (fares.wallet.trips > 0 && life.unlock('first_fare')) announce(['first_fare']);
        if (fares.wallet.owned && life.unlock('keke_owner')) announce(['keke_owner']);
      }

      // On screen: the alert, the missions card, the phone, the minimap.
      view.alert(offer ? alertText(offer) : null, 1 - offerAge / ALERT_LIFE);
      const rows: MissionRow[] = [];
      const marks: MapMarker[] = [];
      if (lecture) {
        const m = lecture.m;
        const L = m.lecture;
        const d = dist(me, L.venue);
        const sub =
          m.state === 'before'
            ? `${L.venue.name} at ${formatTime(L.start)} · ${metres(d)}`
            : m.inClass
              ? `In class: stay for ${Math.round(LIFE.attendShare * 100)}% of it`
              : `It has started! ${L.venue.name} · ${metres(d)}`;
        rows.push({ color: LECTURE_COLOR, title: `${L.code} ${L.title}`, sub, meter: m.state === 'during' ? m.progress / LIFE.attendShare : undefined });
        marks.push({ x: L.venue.x, z: L.venue.z, color: LECTURE_COLOR, label: L.code });
        // The beam leads you to the block; once you're inside it, it would only stand in the classroom with you.
        lecture.mark.visible = !pointInRing(me.x, me.z, L.venue.ring as number[]);
        (lecture.mark.children[2] as THREE.Object3D).visible = d > 25;
      }
      if (meet) {
        const m = meet.m;
        const at = meet.who.at() ?? m.place;
        const her = m.friend.female ? 'her' : 'him';
        rows.push({
          color: FRIEND_COLOR,
          title: `Meet ${m.friend.name}`,
          sub: m.state === 'together' ? `Vibing at ${m.place.name}${seated ? '' : ' · sit down together'}` : `${m.place.name} · ${metres(dist(me, at))}`,
          meter: m.state === 'together' ? m.vibe : undefined,
          action: m.state === 'together' && !m.treated ? { label: `Buy ${her} food (${cedis(LIFE.treat)})`, key: 'B' } : undefined,
        });
        marks.push({ x: at.x, z: at.z, color: FRIEND_COLOR, label: m.friend.name });
      }
      if (ride) {
        const f = ride.fare;
        rows.push({
          color: RIDE_COLOR,
          title: `Ride: ${f.name}`,
          sub: f.state === 'waiting' || f.state === 'boarding' ? `Pick up at ${f.from.name} · ${metres(dist(me, f.from))}` : `To ${f.to.name} · ${cedis(f.price)}`,
        });
      }
      if (cast) {
        const c = cast.rows(me);
        rows.push(...c.rows);
        marks.push(...c.marks);
      }
      if (bus) {
        const c = bus.rows(me);
        rows.push(...c.rows);
        marks.push(...c.marks);
      }
      const fdRow = firstDay?.missionRow();
      if (fdRow) rows.unshift(fdRow);
      const ex = extraMission?.();
      if (ex) {
        rows.unshift(ex.row);
        if (ex.mark) marks.push(ex.mark);
      }
      view.missions(rows, ready ? 'Your phone will buzz with lectures, friends and ride requests. People with 💬 over them want to talk (T).' : 'Your phone is quiet for now.');
      view.phone(phoneOpen, phoneOpen ? phoneSections() : [], currentMeta());
      minimap?.setMarkers(marks, 'life');
    },
  };
}
