// Ho Life — NPC Households, Lifestyles & Gameplay Roles.
// Gives every ordinary townsperson a coherent group, a real Ho house/hostel/compound,
// a 24-hour daily schedule (home -> work/campus -> lunch -> hangout -> home), and a
// meaningful interactive gameplay role so the town feels lived-in instead of aimless.
// Pure TypeScript (no Three.js, no DOM) so schedules and interactions are fully unit-tested.
import type { Role } from './routine.ts';

export type NpcGroupId =
  | 'students'
  | 'traders'
  | 'mechanics'
  | 'footballers'
  | 'drivers'
  | 'security-staff';

export interface NpcHouse {
  readonly id: string;
  readonly name: string;
  readonly district: string;
  readonly door: { readonly x: number; readonly z: number };
}

export interface LifestyleSlot {
  /** Inclusive start hour (0..24). */
  readonly from: number;
  /** Exclusive end hour (0..24; may be < from to wrap midnight). */
  readonly to: number;
  /** Human-readable place name. */
  readonly place: string;
  /** Walkable target point on the Ho map. */
  readonly at: { readonly x: number; readonly z: number };
  /** Short present-participle activity shown on the prompt & talk card. */
  readonly doing: string;
  /** True when the NPC is at or heading back to their own house/hostel. */
  readonly atHome?: boolean;
}

export interface NpcGroup {
  readonly id: NpcGroupId;
  readonly label: string;
  readonly badge: string;
  readonly accent: string;
  readonly houses: readonly NpcHouse[];
  readonly schedule: readonly LifestyleSlot[];
  readonly greetings: {
    readonly morning: readonly string[];
    readonly day: readonly string[];
    readonly evening: readonly string[];
    readonly night: readonly string[];
  };
  readonly tips: readonly string[];
}

export interface NpcProfile {
  readonly id: number;
  readonly name: string;
  readonly female: boolean;
  readonly group: NpcGroup;
  readonly house: NpcHouse;
  readonly roleTitle: string;
}

export type NpcPerkKind =
  | 'snack'       // Traders: buy GH₵ 3 street snack -> +25 Energy
  | 'tuneup'      // Mechanics: GH₵ 5 roadside tune-up -> +25% nearest vehicle condition
  | 'study-tip'   // Students: once/day study notes swap -> +GH₵ 5
  | 'pep-boost'   // Footballers: once/day warm-up pep -> +15 Energy
  | 'route-intel' // Drivers: live fare/bus route intel
  | 'safety-tip'; // Guards & Staff: night safety & Dumsor intel

export interface NpcAction {
  readonly id: string;
  readonly label: string;
  readonly perk: NpcPerkKind;
  readonly costPesewas?: number;
}

export interface NpcGreeting {
  readonly profile: NpcProfile;
  readonly slot: LifestyleSlot;
  readonly line: string;
  readonly actions: readonly NpcAction[];
}

/** Real Ho houses, hostels, compounds, and quarters mapped to walkable outdoor yards/doors. */
export const NPC_HOUSES = {
  vodziHall: { id: 'vodzi-hall', name: 'Vodzi Hall', district: 'HTU Campus', door: { x: 41.3, z: -389.9 } },
  acolatseHall: { id: 'acolatse-hall', name: 'Acolatse Hall', district: 'HTU Campus', door: { x: 114.2, z: -380 } },
  gbalaveCompound: { id: 'gbalave-compound', name: 'Gbalave Compound House', district: 'Gbalave Street', door: { x: 45, z: 19.3 } },
  // [photo] The old rusty-roofed house on the junction's left corner (nogora.ts oldHouse): its door is in front of its veranda.
  nogoraCompound: { id: 'nogora-compound', name: 'Nogora Family Compound', district: 'Nogora Junction', door: { x: 22.9, z: 151.5 } },
  westFlats: { id: 'west-flats', name: 'Poly Road West Flats', district: 'Poly Road', door: { x: -12, z: 135 } },
  defiatQuarters: { id: 'defiat-quarters', name: 'Defiat Drivers’ Yard', district: 'Defiat Hostel', door: { x: 396, z: 105 } },
  staffBungalows: { id: 'staff-bungalows', name: 'East Gate Staff Quarters', district: 'HTU East Gate', door: { x: 20, z: -8.6 } },
} as const satisfies Record<string, NpcHouse>;

/** Key shared Ho destinations used across household schedules. */
const SPOTS = {
  gate: { x: 0, z: 4 },
  polyShops: { x: 2.2, z: 85 },
  nogora: { x: 7.3, z: 156.9 },
  roundabout: { x: 0, z: -174 },
  lecture: { x: 104, z: -152 },
  octagon: { x: -8, z: -174 },
  mummysKitchen: { x: 114.2, z: -188.5 },
  discussion: { x: 107.9, z: -188.5 },
  jcr: { x: 140, z: -469 },
  pitch: { x: 216, z: -475 },
  autoYard: { x: -16, z: -195 },
  office: { x: 66.2, z: -183.5 },
} as const;

/** The 6 coherent Ho Life NPC groups, each with real houses, a 24h lifestyle, and a gameplay role. */
export const NPC_GROUPS: Record<NpcGroupId, NpcGroup> = {
  students: {
    id: 'students',
    label: 'HTU Student',
    badge: '🎓 Student',
    accent: '#60a5fa',
    houses: [NPC_HOUSES.vodziHall, NPC_HOUSES.acolatseHall],
    schedule: [
      { from: 5.5, to: 7.5, place: 'Poly Road', at: SPOTS.polyShops, doing: 'grabbing morning waakye' },
      { from: 7.5, to: 12.5, place: 'Academic Core', at: SPOTS.lecture, doing: 'heading to morning lectures' },
      { from: 12.5, to: 14, place: 'Mummy’s Kitchen', at: SPOTS.mummysKitchen, doing: 'on lunch break' },
      { from: 14, to: 17.5, place: 'Discussion Area', at: SPOTS.discussion, doing: 'revising with classmates' },
      { from: 17.5, to: 21.5, place: 'SRC JCR', at: SPOTS.jcr, doing: 'chilling at the JCR' },
      { from: 21.5, to: 5.5, place: 'Hall of Residence', at: NPC_HOUSES.vodziHall.door, doing: 'heading back to the hall', atHome: true },
    ],
    greetings: {
      morning: [
        'Good morning, chale! Lectures start soon — don’t let the gate traffic catch you.',
        'Mornings in Ho hit different. Grabbed tea before heading to the Octagon.',
      ],
      day: [
        'Charley, this semester’s timetable is tight! At least Mummy’s Kitchen keeps us going.',
        'If you see Kofi or Abena around the Discussion Area, tell them our group meets at 4.',
      ],
      evening: [
        'Lectures are done! Everybody is moving toward the JCR and the pitch now.',
        'Cool breeze this evening. Best time to stroll down Poly Road or catch a keke.',
      ],
      night: [
        'Getting late, boss — I’m heading back to the hall before ECG tries anything funny.',
        'Stay sharp walking back at night; the security guards are posted by the gate.',
      ],
    },
    tips: [
      'Tip: Hailing a passing yellow keke with H saves energy when crossing from Nogora to Vodzi Hall.',
      'Tip: Check your phone (P) for live lectures, bus shifts, and cast meet-ups around HTU.',
      'Tip: Keeping your energy up with waakye or sobolo lets you sprint without tiring out.',
    ],
  },
  traders: {
    id: 'traders',
    label: 'Poly Road Trader',
    badge: '🛒 Trader',
    accent: '#f59e0b',
    houses: [NPC_HOUSES.gbalaveCompound, NPC_HOUSES.nogoraCompound],
    schedule: [
      { from: 6, to: 8, place: 'Poly Road Stalls', at: SPOTS.polyShops, doing: 'setting up the morning stall' },
      { from: 8, to: 12.5, place: 'Nogora Junction', at: SPOTS.nogora, doing: 'serving customers along Poly Road' },
      { from: 12.5, to: 14, place: 'Poly Road', at: SPOTS.polyShops, doing: 'restocking cold water and snacks' },
      { from: 14, to: 18.5, place: 'HTU Main Gate', at: SPOTS.gate, doing: 'selling to students leaving campus' },
      { from: 18.5, to: 20.5, place: 'Nogora Junction', at: SPOTS.nogora, doing: 'closing up and chatting with neighbours' },
      { from: 20.5, to: 6, place: 'Compound House', at: NPC_HOUSES.gbalaveCompound.door, doing: 'resting at the compound house', atHome: true },
    ],
    greetings: {
      morning: [
        'Mawu nyo! Fresh produce and cold drinks just landed — come buy something for the road.',
        'Early bird catches the first keke passengers! How is your morning?',
      ],
      day: [
        'Business is moving well today! Students are always hungry after lectures.',
        'If your phone battery is dropping, grab a powerbank at the Poly Road shops before Dumsor.',
      ],
      evening: [
        'Packing up small-small before night falls. Do you need a quick snack before heading home?',
        'My compound on Gbalave Street is lively every evening — neighbours always gather outside.',
      ],
      night: [
        'Stalls are closed for tonight, my dear. Heading back to the compound to rest for 5am.',
        'Long day on Poly Road! Tomorrow morning we open fresh again.',
      ],
    },
    tips: [
      'Market tip: Keep a little cash and Ho MoMo ready — you can pay keke rides with either.',
      'Market tip: Join the Campus Susu on your phone (P) to grow steady savings every game day.',
      'Market tip: ECG Dumsor can cut street lights on some evenings — keep a powerbank handy.',
    ],
  },
  mechanics: {
    id: 'mechanics',
    label: 'JMTC Mechanic',
    badge: '🔧 Mechanic',
    accent: '#ef4444',
    houses: [NPC_HOUSES.westFlats, NPC_HOUSES.gbalaveCompound],
    schedule: [
      { from: 6.5, to: 8, place: 'Poly Road', at: SPOTS.polyShops, doing: 'walking to the workshop' },
      { from: 8, to: 12.5, place: 'JMTC Service Centre', at: SPOTS.autoYard, doing: 'tuning engines at the workshop' },
      { from: 12.5, to: 14, place: 'Poly Road', at: SPOTS.polyShops, doing: 'grabbing chop-bar lunch' },
      { from: 14, to: 17.5, place: 'JMTC Service Centre', at: SPOTS.autoYard, doing: 'checking tyres and brakes' },
      { from: 17.5, to: 20.5, place: 'Nogora Junction', at: SPOTS.nogora, doing: 'unwinding after the workshop shift' },
      { from: 20.5, to: 6.5, place: 'Poly Road West Flats', at: NPC_HOUSES.westFlats.door, doing: 'heading home to the flats', atHome: true },
    ],
    greetings: {
      morning: [
        'Boss! Heading to the HTU-JMTC workshop — if your keke or car scrapes a wall, holler at me.',
        'Morning! Check your tyres before hitting the red laterite roads today.',
      ],
      day: [
        'Grease on my hands means engines are running smooth! Need a quick roadside check?',
        'A battered keke or bus loses pull uphill. Stop and press R or talk to a fitter to mend it.',
      ],
      evening: [
        'Closed the workshop bay for the day. Nothing beats cold sobolo after four engine jobs.',
        'Saw a GT500 and a campus bus fly past earlier — good suspension work on those!',
      ],
      night: [
        'Workshop is locked up till morning, chale. Drive safe on the speed ramps tonight.',
        'Heading back to Poly Road West Flats to wash up and sleep.',
      ],
    },
    tips: [
      'Workshop tip: Laterite earth and grass have lower tyre grip than tarmac — brake early before bends.',
      'Workshop tip: You can also press R while stopped in any damaged vehicle to pay a roadside fitter.',
    ],
  },
  footballers: {
    id: 'footballers',
    label: 'HTU Footballer',
    badge: '⚽ Athlete',
    accent: '#22c55e',
    houses: [NPC_HOUSES.vodziHall],
    schedule: [
      { from: 5.5, to: 7.5, place: 'Ho Poly Park', at: SPOTS.pitch, doing: 'doing dawn fitness drills' },
      { from: 7.5, to: 13.5, place: 'Academic Core', at: SPOTS.lecture, doing: 'attending daytime lectures' },
      { from: 13.5, to: 18.5, place: 'Ho Poly Park', at: SPOTS.pitch, doing: 'training on the pitch' },
      { from: 18.5, to: 21.5, place: 'SRC JCR', at: SPOTS.jcr, doing: 'watching football highlights in the JCR' },
      { from: 21.5, to: 5.5, place: 'Vodzi Hall', at: NPC_HOUSES.vodziHall.door, doing: 'recovering at Vodzi Hall', atHome: true },
    ],
    greetings: {
      morning: [
        '5:30am laps around Ho Poly Park! That’s how we beat every hall team this semester.',
        'Morning, champ! Keep your legs loose — big match coming up.',
      ],
      day: [
        'Out of boots for lectures now, back on the grass by 1:30pm sharp.',
        'Stamina wins games — eat well before sprinting across campus!',
      ],
      evening: [
        'Solid training session today! Catch us at the JCR TV later.',
        'My legs are burning, chale, but the squad is looking sharp.',
      ],
      night: [
        'Early sleep for the 5:30am jog tomorrow. See you on the pitch!',
        'Heading back to Vodzi Hall — rest is half the training.',
      ],
    },
    tips: [
      'Fitness tip: When your energy drops below 15%, sprinting slows down — eat or rest to recover.',
    ],
  },
  drivers: {
    id: 'drivers',
    label: 'GPRTU Driver',
    badge: '🚕 Transport Union',
    accent: '#eab308',
    houses: [NPC_HOUSES.defiatQuarters, NPC_HOUSES.nogoraCompound],
    schedule: [
      { from: 6, to: 12.5, place: 'Nogora Junction', at: SPOTS.nogora, doing: 'working the morning passenger rush' },
      { from: 12.5, to: 13.5, place: 'Poly Road', at: SPOTS.polyShops, doing: 'on midday chop-bar break' },
      { from: 13.5, to: 21.5, place: 'HTU Main Gate', at: SPOTS.gate, doing: 'picking up campus & hostel fares' },
      { from: 21.5, to: 6, place: 'Defiat Drivers’ Yard', at: NPC_HOUSES.defiatQuarters.door, doing: 'parked up at the drivers’ yard', atHome: true },
    ],
    greetings: {
      morning: [
        'Morning rush is hot! Students from Defiat and Nogora are all trying to beat 8am lectures.',
        'Need a lift? Press H when a yellow keke passes and hop on the back bench!',
      ],
      day: [
        'HTU Main Gate to Nogora Junction is steady money all afternoon, boss.',
        'The campus buses run on a strict timetable from Defiat Hostel — smooth driving pays bonus!',
      ],
      evening: [
        'Evening crowd heading back from campus to the hostels — best time to pick up fares.',
        'Watch the speed ramps on Poly Road; smooth braking keeps passengers happy.',
      ],
      night: [
        'Wrapping up the shift and parking at Defiat Yard. Night roads are quiet now.',
        'Good hustle today! Catch you at 6am sharp.',
      ],
    },
    tips: [
      'Union tip: Driving smoothly without bumps earns a bigger tip on keke fares and 3 stars on bus runs.',
      'Union tip: You can ride as a paying passenger in any moving AI keke — press H to hail, F to board.',
    ],
  },
  'security-staff': {
    id: 'security-staff',
    label: 'HTU Staff & Security',
    badge: '🛡️ Campus Staff',
    accent: '#34d399',
    houses: [NPC_HOUSES.staffBungalows],
    schedule: [
      { from: 7, to: 12.5, place: 'Administration & Gate', at: SPOTS.office, doing: 'on morning campus duty' },
      { from: 12.5, to: 14, place: 'Mummy’s Kitchen', at: SPOTS.mummysKitchen, doing: 'having campus lunch' },
      { from: 14, to: 17, place: 'HTU Main Gate', at: SPOTS.gate, doing: 'supervising campus traffic' },
      { from: 17, to: 22, place: 'East Gate Staff Quarters', at: NPC_HOUSES.staffBungalows.door, doing: 'off duty near Staff Quarters', atHome: true },
      { from: 22, to: 7, place: 'HTU Main Gate', at: SPOTS.gate, doing: 'on night watch patrol' },
    ],
    greetings: {
      morning: [
        'Good morning! Welcome to Ho Technical University. Keep your ID handy.',
        'All clear at the main gate this morning. Drive carefully along the boulevard.',
      ],
      day: [
        'Everything is orderly on campus today. Let us know if you need directions.',
        'Remember: pedestrian lanes stay clear and keep speeds sensible past the roundabout.',
      ],
      evening: [
        'Good evening! Campus lamps come on at dusk — stay on lit paths after dark.',
        'Shift handover at the gate. Have a safe evening in Ho.',
      ],
      night: [
        'Night watch is active! Avoid dark alleys off Poly Road late at night — pickpockets lurk there.',
        'Stay safe out there; the guard room by the main gate is staffed all night.',
      ],
    },
    tips: [
      'Security tip: Late at night, stay near lit roads and keep extra cash in Ho MoMo so you don’t lose it.',
      'Campus tip: The Automobile Dept is west of the roundabout; Halls and Ho Poly Park are further north.',
    ],
  },
};

const MALE_NAMES = [
  'Kwame', 'Yao', 'Etornam', 'Kafui', 'Edem', 'Delali', 'Prosper', 'Courage',
  'Senyo', 'Elikem', 'Korku', 'Mawuko', 'Wisdom', 'Seyram', 'Efo', 'Brighton',
] as const;

const FEMALE_NAMES = [
  'Akosua', 'Dzifa', 'Sena', 'Mawusi', 'Eyram', 'Sedem', 'Gifty', 'Patience',
  'Afi', 'Kafui', 'Enyonam', 'Xornam', 'Yayra', 'Emefa', 'Blessing', 'Fafa',
] as const;

function hashId(id: number): number {
  let x = (id ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function inSlot(hour: number, from: number, to: number): boolean {
  const h = ((hour % 24) + 24) % 24;
  return to <= from ? h >= from || h < to : h >= from && h < to;
}

/** Deterministically map any crowd agent (id, role, gender) to a real Ho household, name, and lifestyle group. */
export function profileForAgent(id: number, role: Role, female: boolean): NpcProfile {
  const h = hashId(id);
  let groupId: NpcGroupId;
  if (role === 'footballer') groupId = 'footballers';
  else if (role === 'keke-rider') groupId = 'drivers';
  else if (role === 'guard') groupId = 'security-staff';
  else if (role === 'staff') groupId = h % 3 === 0 ? 'mechanics' : 'security-staff';
  else {
    // Spread ordinary 'student' crowd walkers across rich town/campus groups so Ho feels alive:
    // ~55% HTU Students, ~25% Poly Road Traders, ~12% JMTC Mechanics, ~8% off-duty Transport Drivers.
    const bucket = h % 12;
    if (bucket < 7) groupId = 'students';
    else if (bucket < 10) groupId = 'traders';
    else if (bucket === 10) groupId = 'mechanics';
    else groupId = 'drivers';
  }
  const group = NPC_GROUPS[groupId];
  const house = group.houses[h % group.houses.length];
  const names = female ? FEMALE_NAMES : MALE_NAMES;
  const name = names[(h >>> 4) % names.length];
  const roleTitle =
    role === 'guard'
      ? 'HTU Security Guard'
      : groupId === 'students'
        ? `${house.name} Student`
        : group.label;
  return { id, name, female, group, house, roleTitle };
}

/** Where this NPC's household schedule places them right now, anchored to their own house at home hours. */
export function scheduleSlotAt(profile: NpcProfile, hour: number): LifestyleSlot {
  const found = profile.group.schedule.find((s) => inSlot(hour, s.from, s.to)) ?? profile.group.schedule[0];
  if (found.atHome) {
    return { ...found, place: profile.house.name, at: profile.house.door };
  }
  return found;
}

/** Convenience helper for routineGame.ts to route an agent to their group's current lifestyle spot. */
export function lifestyleGoalFor(id: number, role: Role, female: boolean, hour: number): { x: number; z: number } {
  const profile = profileForAgent(id, role, female);
  return scheduleSlotAt(profile, hour).at;
}

/** Build the contextual greeting and interactive gameplay actions when the player greets an NPC. */
export function buildNpcGreeting(
  profile: NpcProfile,
  hour: number,
  opts: { nearestVehicleDamaged?: boolean; claimedToday?: boolean } = {},
): NpcGreeting {
  const h = ((hour % 24) + 24) % 24;
  const slot = scheduleSlotAt(profile, h);
  const bucket = h >= 5 && h < 11 ? 'morning' : h >= 11 && h < 17 ? 'day' : h >= 17 && h < 21 ? 'evening' : 'night';
  const lines = profile.group.greetings[bucket];
  const line = lines[(hashId(profile.id) + Math.floor(h)) % lines.length];

  const actions: NpcAction[] = [];
  switch (profile.group.id) {
    case 'traders':
      actions.push({ id: 'snack', label: '🥭 Buy fresh street snack (+25 Energy · GH₵ 3)', perk: 'snack', costPesewas: 300 });
      actions.push({ id: 'tip', label: '💬 Ask for market & Dumsor news', perk: 'safety-tip' });
      break;
    case 'mechanics':
      if (opts.nearestVehicleDamaged) {
        actions.push({ id: 'tuneup', label: '🔧 Quick roadside tune-up (+25% condition · GH₵ 5)', perk: 'tuneup', costPesewas: 500 });
      }
      actions.push({ id: 'tip', label: '🔧 Ask for driving & maintenance tip', perk: 'route-intel' });
      break;
    case 'students':
      if (!opts.claimedToday) {
        actions.push({ id: 'study', label: '📚 Swap study notes (+GH₵ 5 tip)', perk: 'study-tip' });
      }
      actions.push({ id: 'tip', label: '🎓 Ask what’s happening on campus', perk: 'route-intel' });
      break;
    case 'footballers':
      if (!opts.claimedToday) {
        actions.push({ id: 'pep', label: '⚽ Quick warm-up & pep talk (+15 Energy)', perk: 'pep-boost' });
      }
      actions.push({ id: 'tip', label: '💬 Ask about the pitch match', perk: 'safety-tip' });
      break;
    case 'drivers':
      actions.push({ id: 'intel', label: '🚕 Ask for hot fare routes & bus tips', perk: 'route-intel' });
      break;
    case 'security-staff':
      actions.push({ id: 'safety', label: '🛡️ Ask for campus safety & Dumsor update', perk: 'safety-tip' });
      break;
  }
  return { profile, slot, line, actions };
}

export interface HouseholdPorch {
  readonly house: NpcHouse;
  readonly groupId: NpcGroupId;
  readonly signText: string;
  readonly residents: readonly { readonly name: string; readonly female: boolean; readonly offset: readonly [number, number] }[];
  /** Hours when residents are out on the porch/yard (before/after work or relaxing in the evening). */
  readonly windows: readonly { readonly from: number; readonly to: number }[];
}

/** Visible household signboards and porch/yard residents for each Ho neighbourhood house. */
export const HOUSEHOLD_PORCHES: readonly HouseholdPorch[] = [
  {
    house: NPC_HOUSES.vodziHall,
    groupId: 'students',
    signText: '🏠 Vodzi Hall · HTU Students',
    residents: [
      { name: 'Kwame', female: false, offset: [1.6, 1.2] },
      { name: 'Edem', female: false, offset: [-1.6, 1.4] },
    ],
    windows: [{ from: 5.5, to: 8.5 }, { from: 17, to: 22.5 }],
  },
  {
    house: NPC_HOUSES.acolatseHall,
    groupId: 'students',
    signText: '🏠 Acolatse Hall · HTU Students',
    residents: [
      { name: 'Sena', female: true, offset: [1.4, 1.4] },
      { name: 'Mawusi', female: true, offset: [-1.5, 1.2] },
    ],
    windows: [{ from: 5.5, to: 8.5 }, { from: 17, to: 22.5 }],
  },
  {
    house: NPC_HOUSES.gbalaveCompound,
    groupId: 'traders',
    signText: '🏠 Gbalave Compound · Traders',
    residents: [
      { name: 'Dzifa', female: true, offset: [1.5, 1.0] },
      { name: 'Patience', female: true, offset: [-1.5, 1.2] },
    ],
    windows: [{ from: 6, to: 9.5 }, { from: 16, to: 22 }],
  },
  {
    house: NPC_HOUSES.nogoraCompound,
    groupId: 'traders',
    signText: '🏠 Nogora Compound · Traders & Drivers',
    residents: [
      { name: 'Gifty', female: true, offset: [1.5, -1.2] },
      { name: 'Yao', female: false, offset: [-1.4, -1.0] },
    ],
    windows: [{ from: 6, to: 9.5 }, { from: 16, to: 22 }],
  },
  {
    house: NPC_HOUSES.westFlats,
    groupId: 'mechanics',
    signText: '🏠 Poly Rd West Flats · JMTC Mechanics',
    residents: [
      { name: 'Prosper', female: false, offset: [1.4, 1.1] },
    ],
    windows: [{ from: 6, to: 8.5 }, { from: 17.5, to: 22 }],
  },
  {
    house: NPC_HOUSES.defiatQuarters,
    groupId: 'drivers',
    signText: '🏠 Defiat Drivers’ Yard · GPRTU',
    residents: [
      { name: 'Courage', female: false, offset: [1.6, 1.2] },
    ],
    windows: [{ from: 5.5, to: 9 }, { from: 18, to: 22.5 }],
  },
  {
    house: NPC_HOUSES.staffBungalows,
    groupId: 'security-staff',
    signText: '🏠 East Gate Staff Quarters · HTU',
    residents: [
      { name: 'Etornam', female: false, offset: [1.3, 1.2] },
    ],
    windows: [{ from: 6.5, to: 8.5 }, { from: 17, to: 21.5 }],
  },
];

/** True when a household's porch/yard residents should be outside chatting or relaxing. */
export function isPorchActive(porch: HouseholdPorch, hour: number): boolean {
  return porch.windows.some((w) => inSlot(hour, w.from, w.to));
}

/** Pick a deterministic local tip for this NPC group. */
export function tipForGroup(profile: NpcProfile, seed = 0): string {
  const tips = profile.group.tips;
  return tips[(hashId(profile.id) + seed) % tips.length];
}
