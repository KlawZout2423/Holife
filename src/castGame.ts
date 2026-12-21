// The cast in the world (cast.ts): each person's day puts them somewhere on campus or in Ho, and when you're near
// they're there in person, as a townsperson (crowd.ts) who keeps the same body and clothes: sat on a bench at the
// Discussion Area, serving at Mummy's Kitchen, in your lecture when you sit in on it. When their day moves them on they
// walk there along the roads; out of your sight they only exist in cast.ts, and their story carries on there. Walk up
// to them and press T (or tap) to talk (ui/talk.ts). lifeGame.ts makes this (createCast), calls update() each frame,
// and asks it for the meet-ups, the phone's People and Campus talk, and the delivery you're doing.
import type * as THREE from 'three';
import { Cast, PEOPLE, personById, type Activity, type CastEvent, type Person } from './cast.ts';
import type { Agent, Crowd } from './crowd.ts';
import { CROWD_MODELS } from './crowdView.ts';
import type { FaresGame } from './faresGame.ts';
import { lifeVenues } from './lifeGame.ts';
import { timetable, type Friend, type Place, type Venue } from './life.ts';
import { askNpcReply } from './network/ai.ts';
import { isTyping } from './network/identity.ts';
import { boardingOf, taken, type Seat } from './seating.ts';
import { browserStorage } from './settings.ts';
import { dispose, labelSprite } from './ui/fares.ts';
import type { MapMarker } from './ui/minimap.ts';
import type { MissionRow } from './ui/phone.ts';
import { campusMapData } from './ui/mapData.ts';
import { TalkView } from './ui/talk.ts';
import { toast } from './ui/toast.ts';
import { cedis } from './wallet.ts';
import { pointInRing } from './walls.ts';
import type { WorldInfo } from './world.ts';

/** [guess] Within this (m) somebody whose day has them outdoors is there in person; past DESPAWN they go. */
const SPAWN = 70; // under crowdView's DRAW_FAR (75 m), so nobody appears in plain view
const DESPAWN = 100;
/** Close enough to talk (m), and walking further than LEAVE from them ends the conversation. */
const TALK = 2.6;
const LEAVE = 4.5;
/** Name tags show within this (m). */
const TAG_NEAR = 28;
const ERRAND_COLOR = '#a78bfa';
/** Game hours before a lecture that classmates set off for it. */
const LECTURE_LEAD = 0.5;

export interface CastMeet {
  /** Their townsperson, while they're about. */
  agent(): Agent | null;
  /** Where they are (in person, or waiting at the place). */
  at(): { x: number; z: number };
  end(): void;
}

export type PhoneSection = { title: string; rows: ([string, string] | { bar: number } | { locked: [string, string] })[] };

export interface CastGame {
  readonly cast: Cast;
  /** One frame: the clock's hours, where you are, whether you're sat; `ready` false holds story time (the welcome). */
  update(dt: number, hours: number, me: { x: number; z: number }, seated: boolean, ready: boolean): void;
  /** A new game: everybody's lives start again. */
  reset(): void;
  /** Whether a friend's name is one of the cast (their meet-ups go through meet()). */
  has(name: string): boolean;
  /** A meet-up you took with one of the cast: they go and wait for you at `place`. */
  meet(name: string, place: Place): CastMeet | null;
  /** A meet-up done: trust up by its hearts. */
  befriend(name: string, hearts: number): void;
  /** The cast who'd ask you out now (the phone's meet-up invitations). */
  friends(): Friend[];
  /** The phone's People and Campus talk. */
  sections(): PhoneSection[];
  /** The missions card's row for a delivery you're doing, and its map marker. */
  rows(me: { x: number; z: number }): { rows: MissionRow[]; marks: MapMarker[] };
  /** In a conversation (the phone's keys stay quiet). */
  readonly talking: boolean;
}

interface Body {
  agent: Agent;
  tag: THREE.Sprite;
  tagText: string;
  /** The activity they were last sent to (place|doing), and whether they're going indoors at the end of it. */
  key: string;
  goingIn: boolean;
  /** Sat in a lecture room (castGame only takes them out of it). */
  indoorSeat: boolean;
  /** Looked for a seat at this activity already; turned to face the middle of the place. */
  triedSeat: boolean;
  faced: boolean;
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const metres = (d: number) => (d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toFixed(1)} km`);
const seedOf = (id: string) => [...id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
const hearts = (t: number) => (t > 0 ? '❤️'.repeat(t) : t < 0 ? '💔'.repeat(-t) : '🤍');

/** The crowd body for somebody: the first of CROWD_MODELS whose `who` fits theirs. */
export function castModel(p: Person): number {
  const re = new RegExp(p.body, 'i');
  const i = CROWD_MODELS.findIndex((m) => re.test(m.who) && !!(m as { female?: boolean }).female === p.female);
  return i >= 0 ? i : CROWD_MODELS.findIndex((m) => !!(m as { female?: boolean }).female === p.female);
}

/** The cast in the world, or null without townspeople. Browser only. */
export function createCast(opts: {
  scene: THREE.Scene;
  world: WorldInfo;
  crowd: Crowd | null;
  fares: FaresGame | null;
  seed?: number;
  /** Talking is off while this says so (the welcome, the chat box). */
  blocked?: () => boolean;
  /** Live world context (dumsor, time, player state) passed to AI NPCs. */
  aiContext?: () => string;
  /** Optional street item the player can share from their bag for +1 trust (once per CAST.chatEvery hours). */
  giftOffer?: () => { id: string; label: string } | null;
  onGiftGiven?: (id: string, personName: string) => boolean;
}): CastGame | null {
  const { scene, world, crowd, fares } = opts;
  if (!crowd) return null;
  const cast = new Cast(browserStorage(), opts.seed ?? 1);
  const venues: Venue[] = lifeVenues(world);
  const stops = fares?.stops ?? [];
  const mapPlaces = campusMapData().places;
  const view = new TalkView();
  const bodies = new Map<string, Body>();
  const meetings = new Map<string, Place>();
  const index = new Map(PEOPLE.map((p, i) => [p.id, i]));
  let lastHours: number | null = null;
  let hoursNow = 0;
  const me = { x: 0, z: 0 };
  let talking: { id: string } | null = null;
  let askAbort: AbortController | null = null;
  const aiHistory = new Map<string, { role: 'user' | 'assistant'; content: string }[]>();
  const lastGiftHour = new Map<string, number>();
  let near: string | null = null;
  /** Seconds to the next look at where everybody should be (four times a second is plenty). */
  let tick = 0;

  /**
   * The stop for a place: its own, or for one out of the walkable world (Kofi's room at Altiza, the AG Campus
   * Ministry) the stop nearest it on the map, the way they go.
   */
  const stopAt = (place: string) => {
    const own = stops.find((x) => x.name === place);
    if (own) return own;
    const m = mapPlaces.find((x) => x.name === place);
    if (!m) return null;
    let best = stops[0] ?? null;
    for (const s of stops) if (dist(s, m) < dist(best!, m)) best = s;
    return best;
  };

  /** The middle of a place, where its stop's waiting point is. */
  const middle = (place: string) => stopAt(place)?.wait ?? null;

  /** Where somebody stands at a place: by its stop off the road, each of the cast at their own spot round it. */
  const spot = (id: string, place: string): { x: number; z: number } | null => {
    const m = meetings.get(id);
    if (m && m.name === place) return { x: m.x, z: m.z };
    const s = stopAt(place);
    if (!s) return null;
    const k = index.get(id) ?? 0;
    const a = (k / PEOPLE.length) * Math.PI * 2;
    return { x: s.wait.x + Math.cos(a) * 1.6, z: s.wait.z + Math.sin(a) * 1.6 };
  };

  const lectureNow = (): { id: string; code: string; place: string } | null => {
    const day = Math.floor(hoursNow / 24);
    // From half an hour before (a game hour is two real minutes: they need the time to walk there) to just after.
    const l = timetable(day, venues).find((x) => hoursNow >= x.start - LECTURE_LEAD && hoursNow < x.end + 0.1);
    return l ? { id: l.id, code: l.code, place: l.venue.name } : null;
  };

  const activity = (id: string): Activity => cast.activity(id, hoursNow, lectureNow(), meetings.get(id)?.name ?? null);

  const freeSeat = (ok: (s: Seat) => boolean, from: { x: number; z: number }, r: number): Seat | null => {
    let best: Seat | null = null;
    let bd = r;
    for (const s of world.seats) {
      if (taken.has(s) || boardingOf(s) || !ok(s)) continue;
      const d = dist(s, from);
      if (d < bd) [best, bd] = [s, d];
    }
    return best;
  };

  const outdoors = (s: Seat) => world.indoors(s.x, s.z) === null;

  const tagFor = (p: Person) => (cast.met(p.id) ? p.name : '💬');

  const tagSprite = (text: string) => {
    const tag = labelSprite(text, 'rgba(76, 29, 149, .88)', '#ffffff', 0.42);
    scene.add(tag);
    return tag;
  };

  const embody = (p: Person, a: Agent, key: string, indoorSeat: boolean) => {
    a.look = seedOf(p.id);
    const text = tagFor(p);
    bodies.set(p.id, { agent: a, tag: tagSprite(text), tagText: text, key, goingIn: false, indoorSeat, triedSeat: indoorSeat || !!a.seat, faced: true });
  };

  const unembody = (id: string) => {
    const b = bodies.get(id);
    if (!b) return;
    crowd.dismiss(b.agent);
    dispose(b.tag);
    bodies.delete(id);
    if (talking?.id === id) endTalk();
  };

  /** Makes, moves or takes away each of the cast's townspeople to match where their day has them. */
  const place = (p: Person) => {
    const act = activity(p.id);
    const key = `${act.place}|${act.doing}`;
    const b = bodies.get(p.id);
    if (b) {
      const a = b.agent;
      if (dist(a, me) > DESPAWN) return unembody(p.id);
      if (b.indoorSeat) {
        // Sat in a lecture room: there while you're in it (they can't be seen leaving through the walls anyway).
        const ring = ringOf(b);
        if (!ring || !pointInRing(me.x, me.z, ring)) unembody(p.id);
        return;
      }
      if (talking?.id === p.id) return; // they stop to talk
      if (key !== b.key) {
        // Their day moves on: up from any seat, then walk there (and in, if it's indoors).
        if (a.seat) {
          if (a.state === 'seated' || a.state === 'sitting' || a.state === 'toSeat') crowd.leaveSeat(a);
          return;
        }
        if (a.state !== 'wait' && a.state !== 'walk' && a.state !== 'rejoin' && a.state !== 'toGoal') return;
        const to = spot(p.id, act.place);
        if (!to) return unembody(p.id); // somewhere off the map: they're gone that way
        b.key = key;
        b.goingIn = act.indoors;
        b.triedSeat = false;
        b.faced = false;
        if (!crowd.sendTo(a, to.x, to.z)) unembody(p.id);
        return;
      }
      if (a.state === 'wait' && !a.seat) {
        if (b.goingIn) return unembody(p.id); // gone inside
        const to = spot(p.id, act.place);
        if (to && dist(a, to) > 3) crowd.sendTo(a, to.x, to.z);
        else if (!act.sit && !b.faced && !act.meeting) {
          b.faced = true; // there: turn to the middle of the place
          const mid = middle(act.place);
          if (mid && dist(a, mid) > 0.5) a.yaw = a.loco.heading = Math.atan2(-(mid.x - a.x), -(mid.z - a.z));
        } else if (act.sit && !b.triedSeat) {
          b.triedSeat = true; // once: with nowhere to sit, they stand
          const s = freeSeat(outdoors, a, 12);
          if (s) crowd.boardSeat(a, s);
        }
      }
      return;
    }
    // Not about: are they somewhere near you?
    if (act.lecture) {
      const venue = venues.find((v) => v.name === act.place);
      if (!venue || !pointInRing(me.x, me.z, venue.ring as number[])) return;
      // In your lecture, already sat down when you come in (near you, not on the seat at your feet).
      const s = freeSeat((x) => pointInRing(x.x, x.z, venue.ring as number[]) && dist(x, me) > 1.2, me, 60);
      const a = s ? crowd.placeSeated(s, castModel(p)) : null;
      if (a) embody(p, a, key, true);
      return;
    }
    if (act.indoors) return;
    const to = spot(p.id, act.place);
    if (!to || dist(to, me) > SPAWN) return;
    const s = act.sit ? freeSeat(outdoors, to, 12) : null;
    // Stood about, they face the middle of the place: a few of the cast there together look like a group talking.
    const mid = middle(act.place) ?? me;
    const a = s ? crowd.placeSeated(s, castModel(p)) : crowd.placeWaiting(to.x, to.z, mid.x, mid.z, (m) => m === castModel(p));
    if (a) embody(p, a, key, false);
  };

  /** The lecture room somebody's sat in (the venue whose outline holds their seat). */
  const ringOf = (b: Body): number[] | null => {
    const s = b.agent.seat;
    if (!s) return null;
    return (venues.find((v) => pointInRing(s.x, s.z, v.ring as number[]))?.ring as number[] | undefined) ?? null;
  };

  const sub = (id: string) => {
    const act = activity(id);
    return `${cast.stage(id).status} · ${act.doing}`;
  };

  const GIFT_PREFIX = 'gift:';
  const canGiftTo = (id: string) => hoursNow - (lastGiftHour.get(id) ?? -Infinity) >= 10;
  const show = (id: string, said?: { you?: string; reply?: string; note?: string; busy?: boolean }) => {
    const v = cast.talk(id, activity(id));
    const options = v.options.map((o) => ({ id: o.id, label: o.label, cost: o.cost ? cedis(o.cost) : undefined }));
    const gift = canGiftTo(id) ? opts.giftOffer?.() : null;
    if (gift && options.length > 0) {
      options.splice(options.length - 1, 0, { id: `${GIFT_PREFIX}${gift.id}`, label: `Share ${gift.label} from bag`, cost: 'Gift ❤️' });
    }
    view.show({
      name: v.full,
      sub: sub(id),
      trust: cast.trust(id),
      line: said?.reply !== undefined ? said.reply : v.line,
      you: said?.you,
      note: said?.note,
      busy: said?.busy,
      options,
    });
  };

  const startTalk = (id: string) => {
    const b = bodies.get(id);
    if (!b) return;
    const a = b.agent;
    // They stop where they are (and turn to you, below); their day picks up again after.
    if (!a.seat && (a.state === 'walk' || a.state === 'rejoin' || a.state === 'toGoal')) {
      a.route = null;
      a.goal = null;
      a.state = 'wait';
      b.key = '';
    }
    talking = { id };
    if (typeof document !== 'undefined' && document.pointerLockElement) document.exitPointerLock();
    show(id);
  };

  const endTalk = () => {
    askAbort?.abort();
    askAbort = null;
    talking = null;
    view.close();
  };

  const onEvents = (events: readonly CastEvent[]) => {
    for (const e of events) {
      if (e.kind === 'money') {
        fares?.wallet.receive(e.amount);
        fares?.showMoney();
        toast(`💰 ${e.text} +${cedis(e.amount)}`, 'money');
      } else toast(e.known ? `📣 ${e.text}` : `📣 Campus talk: ${e.text}`, 'friend');
    }
  };

  const pick = (option: string) => {
    if (!talking) return;
    const id = talking.id;
    if (option.startsWith(GIFT_PREFIX)) {
      const itemId = option.slice(GIFT_PREFIX.length);
      const person = personById(id);
      const giftLabel = opts.giftOffer?.()?.id === itemId ? opts.giftOffer()!.label : itemId;
      if (person && canGiftTo(id) && (opts.onGiftGiven?.(itemId, person.name) ?? false)) {
        lastGiftHour.set(id, hoursNow);
        cast.addTrust(id, 1);
        const hist = aiHistory.get(id) ?? [];
        const giftReply = `Ei, for me?! Chale, thank you so much! God bless you 🙏`;
        aiHistory.set(id, [...hist, { role: 'user' as const, content: `Here, take this ${giftLabel}.` }, { role: 'assistant' as const, content: giftReply }].slice(-4));
        toast(`❤️ ${person.name} appreciated your ${giftLabel}! (+1 trust)`, 'friend');
        show(id, { you: `Shared ${giftLabel}`, reply: giftReply });
      } else {
        show(id, { note: 'No longer in your bag or already shared with them recently.' });
      }
      return;
    }
    const label = cast.talk(id, activity(id)).options.find((o) => o.id === option)?.label;
    const r = cast.choose(id, option, activity(id), fares?.wallet ?? { spend: () => false });
    onEvents(r.events);
    if (r.bye) {
      toast(`${personById(id)!.name}: "${r.reply}"`, 'friend');
      endTalk();
      return;
    }
    show(id, { you: option === 'chat' ? undefined : label, reply: r.reply, note: r.note });
  };

  const ask = (text: string) => {
    if (!talking) return;
    const id = talking.id;
    const person = personById(id);
    if (!person) return;
    askAbort?.abort();
    const controller = new AbortController();
    askAbort = controller;
    const act = activity(id);
    const stage = cast.stage(id);
    const history = aiHistory.get(id) ?? [];
    show(id, { you: text, reply: '…', busy: true });
    void askNpcReply(
      {
        npcId: id,
        npcName: person.full,
        npcAbout: person.about,
        npcStatus: stage.status,
        place: act.place,
        doing: act.doing,
        trust: cast.trust(id),
        worldContext: opts.aiContext?.(),
        message: text,
        history,
      },
      controller.signal,
    ).then((outcome) => {
      if (controller.signal.aborted || talking?.id !== id) return;
      if (outcome.reply) {
        const nextHistory = [...history, { role: 'user' as const, content: text }, { role: 'assistant' as const, content: outcome.reply }].slice(-4);
        aiHistory.set(id, nextHistory);
        show(id, { you: text, reply: outcome.reply });
      } else {
        const fallback = cast.talk(id, act).line;
        const note =
          outcome.reason === 'unconfigured'
            ? 'Live AI reply unavailable (set RADOXAI_API_KEY on server).'
            : 'Live AI reply offline — showing local dialogue.';
        show(id, { you: text, reply: fallback, note });
      }
    });
  };

  view.onTalk = () => (talking ? endTalk() : near && startTalk(near));
  view.onPick = pick;
  view.onAsk = ask;
  // In the capture phase, so the number keys answer here and don't also wave (ui/social.ts emotes).
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping()) return;
      if (talking) {
        const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
        if (n) {
          const id = view.option(Number(n[1]));
          if (id) pick(id);
        } else if (e.code === 'KeyT' || e.code === 'Escape') endTalk();
        else return;
      } else if (e.code === 'KeyT' && near && !(opts.blocked?.() ?? false)) startTalk(near);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );

  return {
    cast,
    get talking() {
      return !!talking;
    },

    reset() {
      endTalk();
      for (const id of [...bodies.keys()]) unembody(id);
      meetings.clear();
      cast.reset((opts.seed ?? 1) + Math.floor(Math.random() * 1e6));
    },

    has(name) {
      return PEOPLE.some((p) => p.name === name);
    },

    meet(name, place) {
      const p = PEOPLE.find((x) => x.name === name);
      if (!p) return null;
      meetings.set(p.id, place);
      return {
        agent: () => bodies.get(p.id)?.agent ?? null,
        at: () => {
          const a = bodies.get(p.id)?.agent;
          return a ? { x: a.x, z: a.z } : { x: place.x, z: place.z };
        },
        end: () => {
          meetings.delete(p.id);
        },
      };
    },

    befriend(name, n) {
      const p = PEOPLE.find((x) => x.name === name);
      if (p) cast.addTrust(p.id, n);
    },

    friends() {
      return cast.inviters().map((p) => ({ name: p.name, female: p.female }));
    },

    sections() {
      const known = PEOPLE.filter((p) => cast.met(p.id));
      const people: PhoneSection['rows'] = known.map((p): [string, string] => {
        const act = activity(p.id);
        const where = act.home ? (act.doing === 'asleep' ? 'asleep' : 'at home') : `${act.doing}, ${act.place}`;
        return [`${p.name} ${hearts(cast.trust(p.id))}`, `${cast.stage(p.id).status}. Now: ${where}`];
      });
      const unknown = PEOPLE.length - known.length;
      if (unknown) people.push({ locked: [`${unknown} more to meet`, 'Look for 💬 round campus'] });
      const talk: PhoneSection['rows'] = [...cast.news].reverse().slice(0, 6).map((n): [string, string] => [n.text, '']);
      return [
        { title: 'People', rows: people },
        { title: 'Campus talk', rows: talk.length ? talk : [['Nothing yet.', '']] },
      ];
    },

    rows(at) {
      const e = cast.errand;
      if (!e) return { rows: [], marks: [] };
      const p = personById(e.to)!;
      const b = bodies.get(p.id);
      const act = activity(p.id);
      const pos = b?.agent ?? spot(p.id, act.place);
      const where = act.indoors && !b ? `${act.doing} (${act.place})` : act.place;
      return {
        rows: [
          {
            color: ERRAND_COLOR,
            title: `Deliver ${e.item} to ${p.name}`,
            sub: `${where}${pos ? ` · ${metres(dist(at, pos))}` : ''} · ${cedis(e.pay)} from ${personById(e.from)!.name}`,
          },
        ],
        marks: pos ? [{ x: pos.x, z: pos.z, color: ERRAND_COLOR, label: p.name }] : [],
      };
    },

    update(dt, hours, at, _seated, ready) {
      hoursNow = hours;
      me.x = at.x;
      me.z = at.z;
      // Story time: the clock's hours as they pass (not its jumps: ?time, a new day's reload), only once you're playing.
      const step = lastHours === null ? 0 : hours - lastHours;
      lastHours = hours;
      if (ready && step > 0 && step < 0.5) onEvents(cast.update(step));
      tick -= dt;
      if (tick <= 0) {
        tick = 0.25;
        for (const p of PEOPLE) place(p);
      }

      // Tags over their heads; turn to you while you talk.
      near = null;
      let nd = TALK;
      for (const [id, b] of bodies) {
        const a = b.agent;
        const d = dist(a, me);
        const text = tagFor(personById(id)!);
        if (text !== b.tagText) {
          dispose(b.tag);
          b.tag = tagSprite(text);
          b.tagText = text;
        }
        b.tag.position.set(a.x, a.y + (a.seated ? 1.75 : 2.15), a.z);
        // Not right up close (the prompt says who it is, and a tag in your face hides them), nor in a meet-up (it has its own).
        b.tag.visible = d < TAG_NEAR && d > 3 && talking?.id !== id && !meetings.has(id);
        if (d < nd) [near, nd] = [id, d];
        if (talking?.id === id && a.state === 'wait') a.yaw = a.loco.heading = Math.atan2(-(me.x - a.x), -(me.z - a.z));
      }
      if (talking && (!bodies.has(talking.id) || dist(bodies.get(talking.id)!.agent, me) > LEAVE)) endTalk();
      const blocked = opts.blocked?.() ?? false;
      if (blocked && talking) endTalk();
      const who = near ? personById(near)! : null;
      view.prompt(!talking && who && !blocked ? (cast.met(who.id) ? `Talk to ${who.name}` : 'Say hi') : null);
    },
  };
}

