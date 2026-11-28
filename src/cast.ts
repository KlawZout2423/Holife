// The people of Ho Life with lives of their own (docs/story/cast.md): Kofi looking for a room, Abena working to pay
// her fees, Selorm's phone accessories business, Bright's football trial, quiet Esi, careless Nii and Mawuli the class
// rep. Each has a day (where they are at each hour, at real places on campus and in Ho), a story that moves on by
// itself whether you're there or not (off-screen it is only this: stages and the story hours spent in them), and
// things to say and decide when you walk up and talk to them. What you do changes their story, their trust in you and
// your money; ignore them and their lives go on anyway, and the campus talks about it.
//
// Pure: no three.js, no DOM. castGame.ts puts them in the world (as townspeople, crowd.ts) and ui/talk.ts shows the
// conversation. Story time is game hours (scene/dayclock.ts: a game hour is two real minutes) counted only while you
// play, and kept with the rest of the story in the browser's storage, so lives carry on across visits.
//
// [story] Everything here is made up for the game, from the story bible the user wrote (2026-11-24); the places are
// the real ones on the minimap.
import { rng } from './crowd.ts';
import type { StorageLike } from './settings.ts';
import { cedis as money } from './wallet.ts';

/** [guess] how the cast behaves. Hours are game hours. */
export const CAST = {
  /** Hours between chats that count towards trust (and between daily buys). */
  chatEvery: 10,
  maxTrust: 5,
  minTrust: -3,
  /** Campus talk kept for the phone. */
  newsKept: 14,
  /** What a delivery for Selorm pays, pesewas (GH₵ 10). */
  errandPay: 1000,
};

/** Somewhere to be for part of the day: from..to hours (to may pass 24), at a named place, doing something. */
export interface Window {
  from: number;
  to: number;
  place: string;
  doing: string;
  /** Sat down there (on a bench, a stool or the steps nearby). */
  sit?: boolean;
  /** Inside, out of sight: in a lecture, at home. */
  indoors?: boolean;
}

/** Where somebody is and what they're doing, right now. */
export interface Activity {
  place: string;
  doing: string;
  sit: boolean;
  indoors: boolean;
  /** In one of your lectures (castGame sits them in the room). */
  lecture: string | null;
  /** At home (asleep at night). */
  home: boolean;
  /** Waiting for you (a meet-up you took on your phone). */
  meeting: boolean;
}

export interface Choice {
  id: string;
  label: string;
  /** What they say back. */
  reply: string;
  /** Pesewas it costs you (food, stock, a loan). */
  cost?: number;
  /** Trust it needs; below it they say `refuse` instead, and nothing happens. */
  needTrust?: number;
  refuse?: string;
  /** How it changes their trust in you. */
  trust?: number;
  /** The stage it moves their story to. */
  to?: string;
  flag?: string;
  /** Money you lend (cost) comes back: this many pesewas, this many hours later. */
  lend?: { back: number; after: number };
  /** Offered only while they're at this place (Abena serving at Mummy's Kitchen). */
  at?: string;
  /** Can be done again, once every CAST.chatEvery hours (buying food); else once per stage. */
  daily?: boolean;
  /** Selorm gives you a delivery to do. */
  errand?: boolean;
}

/** Which stage comes next, the first that fits: one you set a flag for, one that comes up by chance, or the last. */
export interface Branch {
  to: string;
  flag?: string;
  chance?: number;
}

export interface Stage {
  /** What they're up to, for the phone. */
  status: string;
  /** What they say when you walk up (one of them, turn about). */
  says: readonly string[];
  /** Said instead once they trust you (2 or more). */
  warm?: string;
  /** Said instead at a place (Abena at work). */
  saysAt?: Record<string, string>;
  choices?: readonly Choice[];
  /** Parts of the day that change in this stage (they go first, over the usual day). */
  routine?: readonly Window[];
  /** Where they sleep in this stage, if not their usual home. */
  home?: string;
  /** Share of your lectures they come to in this stage. */
  attend?: number;
  /** Their story moves on by itself after this many hours. */
  after?: { hours: number; to: string | readonly Branch[] };
  /** What the campus says when they get to this stage. */
  news?: string;
  /** Trust with you on getting here, if you'd set this flag (you trusted Nii; he let you down). */
  trustIf?: { flag: string; trust: number };
}

export interface Person {
  id: string;
  name: string;
  full: string;
  female: boolean;
  /** Which body (crowdView.ts CROWD_MODELS `who`, matched as a regular expression). */
  body: string;
  /** One line about them, on the phone once you've met. */
  about: string;
  /** What they say the first time you talk. */
  intro: string;
  /** Where they live (asleep there at night). */
  home: string;
  /** Share of your lectures they come to (0: not in your class). */
  attend: number;
  /** Their usual day; hours no window covers they're at home. */
  day: readonly Window[];
  /** Small talk ("Chat a bit"). */
  chat: readonly string[];
  /** Trust they need in you before they ask you out themselves (the phone's meet-ups). */
  invites: number;
  start: string;
  stages: Record<string, Stage>;
}

const M = 'Mummy’s Kitchen';

/** [story] The cast. */
export const PEOPLE: readonly Person[] = [
  {
    id: 'kofi',
    name: 'Kofi',
    full: 'Kofi Mensah',
    female: false,
    body: 'hoodie and jeans',
    about: 'Level 100 IT, from Kpando. Money is tight; he wants to prove coming to HTU was worth it.',
    intro: "Hey! I'm Kofi, Level 100 IT. I just came from Kpando. We're in some of the same lectures.",
    home: 'Altiza',
    attend: 0.9,
    day: [
      { from: 6.5, to: 7.5, place: 'HTU Gate', doing: 'walking to campus' },
      { from: 7.5, to: 12, place: 'Discussion Area', doing: 'going through his notes', sit: true },
      { from: 12, to: 13.5, place: M, doing: 'eating waakye', sit: true },
      { from: 13.5, to: 17, place: 'E-Library', doing: 'reading', sit: true },
      { from: 17, to: 20, place: 'SRC JCR', doing: 'watching the match on the JCR TV', sit: true },
      { from: 20, to: 21, place: 'Roundabout', doing: 'heading home' },
    ],
    chat: [
      'Ho is nice. Small small traffic, not like Accra.',
      'My mum calls every evening to ask if I have eaten 😂',
      'The hills around Ho are beautiful in the morning.',
    ],
    invites: 2,
    start: 'searching',
    stages: {
      searching: {
        status: 'Looking for a room',
        says: ["Chale, the hostel I wanted is full. An agent at Nogora wants GH₵ 900 for a single room. Eiii.", 'Still no room. My cousin at Altiza says I can only stay one more week.'],
        routine: [
          { from: 13.5, to: 15.5, place: 'Defiat Hostel', doing: 'asking about rooms' },
          { from: 15.5, to: 17.5, place: 'Nogora Junction', doing: 'talking to a room agent' },
        ],
        choices: [
          { id: 'vodzi', label: 'Vodzi Hall still has bed space. Share a room.', reply: "Sharing? Hmm... it's cheap sha. I'll go and check now. Thanks, chale!", trust: 1, to: 'vodzi' },
          { id: 'lend', label: 'Lend him GH₵ 20 for the agent’s viewing fee', cost: 2000, lend: { back: 2000, after: 10 }, reply: "You be correct person! I'll pay you back when my mum sends money.", trust: 2, to: 'agent' },
          { id: 'luck', label: 'Good luck, chale.', reply: "Thanks. I'll keep looking." },
        ],
        after: { hours: 6, to: 'far' },
      },
      agent: {
        status: 'Viewing rooms with an agent',
        says: ["The agent is showing me a room at Defiat this evening. Pray for me 🙏"],
        routine: [{ from: 13.5, to: 18, place: 'Defiat Hostel', doing: 'viewing a room with the agent' }],
        after: { hours: 3, to: 'pricey' },
      },
      pricey: {
        status: 'In a nice room, but broke',
        home: 'Defiat Hostel',
        news: "Kofi took the agent's room at Defiat Hostel. Nice room, but he's broke till month end.",
        says: ["This room is nice paa. But I'm eating gari and shito till month end 😅"],
        choices: [{ id: 'lunch', label: 'Buy him lunch (GH₵ 10)', cost: 1000, reply: 'Ah! God bless you. Next time is on me.', trust: 1, daily: true }],
      },
      vodzi: {
        status: 'Settled in at Vodzi Hall (a shared room)',
        home: 'Vodzi Hall',
        news: 'Kofi moved into a shared room at Vodzi Hall.',
        says: ['My roommate snores like a generator 😂 but I can wake up at 7:30 and still be early for lectures.'],
        warm: "You helped me when I knew nobody here. If a fresher needs anything, send them to me.",
      },
      far: {
        status: 'Walking far to lectures every day',
        home: 'King Jesus Palace',
        attend: 0.6,
        news: 'Kofi found a cheap room behind King Jesus Palace. It’s a long walk to lectures.',
        says: ['I wake up at 5 to walk to campus. My legs are now strong like Bright’s 😂'],
        choices: [{ id: 'vodzi', label: 'Tell him Vodzi Hall still has bed space', reply: 'For real? Close to lectures? I’m going to see them today!', trust: 1, to: 'vodzi' }],
      },
    },
  },
  {
    id: 'abena',
    name: 'Abena',
    full: 'Abena Owusu',
    female: true,
    body: 'T-shirt and jeans',
    about: 'Level 200 Accounting. One of the best in her class, but her family can’t pay her fees this year.',
    intro: "Hi, I'm Abena, Level 200 Accounting. You're a fresher? Welcome to HTU.",
    home: 'Acolatse Hall',
    attend: 0,
    day: [
      { from: 7.5, to: 12, place: 'Afese Block', doing: 'in a Level 200 lecture', indoors: true },
      { from: 12, to: 13, place: M, doing: 'buying lunch' },
      { from: 13, to: 16, place: 'Reading Room', doing: 'studying', sit: true },
      { from: 16, to: 17, place: 'E-Library', doing: 'printing her assignment' },
      { from: 17, to: 20.5, place: 'Discussion Area', doing: 'with her study group', sit: true },
    ],
    chat: ['Debit what comes in, credit what goes out. That one I can do in my sleep 😄', 'Level 200 is harder than people say o.', 'My mum sells cloth in Kumasi market. She is my hero.'],
    invites: 3,
    start: 'worried',
    stages: {
      worried: {
        status: 'Worried about her fees',
        says: ["Mummy's Kitchen wants someone for the evenings, GH₵ 25 a night. But that's when my study group meets... and fees are due."],
        choices: [
          { id: 'notes', label: 'Take the job. I’ll bring you the study group’s notes.', reply: "You'd do that for me? Then I'll take it. Thank you!", trust: 2, flag: 'notes', to: 'working' },
          { id: 'loan', label: 'Ask the Student Loan Office first', reply: "I didn't think of that. I'll go tomorrow morning.", trust: 1, to: 'loan' },
          { id: 'hard', label: 'Money is hard for all of us.', reply: 'True. I’ll manage somehow.' },
        ],
        after: { hours: 5, to: 'working' },
      },
      loan: {
        status: 'Applying for a student loan',
        routine: [{ from: 8.5, to: 11, place: 'Student Loan Office', doing: 'waiting to hand in her loan forms' }],
        says: ['They want my admission letter, my ID card, two photos and a guarantor. Chaii.'],
        after: { hours: 6, to: 'supported' },
      },
      working: {
        status: "Working evenings at Mummy's Kitchen",
        news: "Abena started working evenings at Mummy's Kitchen.",
        routine: [{ from: 17, to: 21.5, place: M, doing: 'serving food' }],
        says: ['I closed at ten last night and had a quiz at eight. I am tired, but the money helps.'],
        saysAt: { [M]: 'Welcome! Waakye with egg is GH₵ 10. Kelewele is fresh.' },
        choices: [
          { id: 'waakye', label: 'Buy waakye (GH₵ 10)', cost: 1000, at: M, reply: 'Enjoy! Our waakye is the best on campus, no argument.', trust: 1, daily: true, flag: 'customer' },
          { id: 'notes', label: 'I’ll bring you notes from the study group', reply: 'That would save me. Thank you.', trust: 1, flag: 'notes' },
        ],
        after: { hours: 10, to: [{ to: 'balanced', flag: 'notes' }, { to: 'tired' }] },
      },
      tired: {
        status: 'Exhausted: work is eating her study time',
        news: 'Abena fell asleep in the Reading Room again. She missed a quiz.',
        routine: [{ from: 17, to: 21.5, place: M, doing: 'serving food' }],
        says: ["I can't keep up. Work, lectures, work... I missed a quiz on Monday."],
        saysAt: { [M]: 'Waakye is GH₵ 10... sorry, I’m just tired.' },
        choices: [
          { id: 'loan', label: 'Try the Student Loan Office', reply: 'Maybe you’re right. I can’t continue like this.', trust: 1, to: 'loan' },
          { id: 'notes', label: 'Share my notes with you', reply: 'Thank you. Truly.', trust: 2, flag: 'notes', to: 'balanced' },
          { id: 'waakye', label: 'Buy waakye (GH₵ 10)', cost: 1000, at: M, reply: 'Thank you. Enjoy.', trust: 1, daily: true },
        ],
      },
      balanced: {
        status: 'Working and keeping up with her classes',
        news: 'Abena is working evenings and keeping up with her classes.',
        routine: [{ from: 17, to: 21.5, place: M, doing: 'serving food' }],
        says: ['Work in the evening, your notes at night. It is working, small small.'],
        saysAt: { [M]: 'My favourite customer! Waakye is GH₵ 10.' },
        choices: [{ id: 'waakye', label: 'Buy waakye (GH₵ 10)', cost: 1000, at: M, reply: 'Extra shito for you 😄', trust: 1, daily: true }],
      },
      supported: {
        status: 'Got a student loan; back to studying full time',
        news: 'Abena got her student loan. She’s back to studying full time.',
        says: ['The loan came through! Now I can breathe and study.'],
        warm: 'Thank you for that advice. If you need help with Accounting, I’m in the Reading Room.',
      },
    },
  },
  {
    id: 'selorm',
    name: 'Selorm',
    full: 'Selorm Agbeko',
    female: false,
    body: 'bomber jacket',
    about: 'Level 100 IT. Sells phone accessories and fixes screens; says waiting till graduation to make money is a mistake.',
    intro: "Selorm Agbeko. Level 100 IT, and CEO of Selorm Gadgets 😎. Chargers, earphones, screens: I have.",
    home: 'Defiat Hostel',
    attend: 0.7,
    day: [
      { from: 7, to: 10, place: 'Discussion Area', doing: 'fixing a phone screen', sit: true },
      { from: 10, to: 12, place: 'TAXI RANK', doing: 'selling phone accessories' },
      { from: 12, to: 13, place: M, doing: 'eating', sit: true },
      { from: 13, to: 16.5, place: 'TAXI RANK', doing: 'selling phone accessories' },
      { from: 16.5, to: 20, place: 'Nogora Junction', doing: 'selling by the road' },
    ],
    chat: ['Every keke on Poly Road is a small business. Our ENT lecturer said it and he is right.', 'Business is about trust. Sell one fake charger and you are finished.', 'One day I will have a shop at Nogora with my name on it.'],
    invites: 2,
    start: 'selling',
    stages: {
      selling: {
        status: 'Selling phone accessories round campus',
        says: ['Chargers, earphones, power banks! Earphones GH₵ 30 only. Or I fit fix your screen.'],
        choices: [
          { id: 'buy', label: 'Buy earphones (GH₵ 30)', cost: 3000, reply: 'Correct choice! Original, no fake.', trust: 1, daily: true },
          { id: 'how', label: 'How’s business?', reply: 'Small small. I need a better supplier, then I go fly.' },
        ],
        after: { hours: 4, to: 'deal' },
      },
      deal: {
        status: 'Deciding on a big stock deal',
        news: 'A supplier at Nogora Junction offered Selorm a hundred chargers at half price.',
        says: ['A supplier at Nogora wants to sell me a hundred chargers at half price. It will take all my savings, and exams are next week. What do you think?'],
        choices: [
          { id: 'half', label: 'Buy half. Keep some savings.', reply: 'Wise. Small small, the bird builds its nest.', trust: 1, to: 'steady' },
          { id: 'all', label: 'Go all in, chale!', reply: 'Big risk, big reward! Let’s go!', to: 'allin' },
          { id: 'invest', label: 'I’ll put in GH₵ 50 with you', cost: 5000, lend: { back: 6000, after: 12 }, reply: "Partner! We check every charger together, and you get sixty back when they sell.", trust: 2, to: 'partners' },
        ],
        after: { hours: 4, to: 'allin' },
      },
      allin: {
        status: 'Bought a hundred chargers',
        says: ['A hundred chargers in my room. My roommate is vexing 😂. Now I sell!'],
        after: { hours: 6, to: [{ to: 'boom', chance: 0.5 }, { to: 'badstock' }] },
      },
      steady: {
        status: 'Growing his business slowly',
        says: ['Half the stock, half the stress. And I still have money for exams.'],
        after: { hours: 8, to: 'growing' },
      },
      partners: {
        status: 'In business with you',
        says: ['Partner! We checked every one: original. They are selling fast.'],
        after: { hours: 6, to: 'growing' },
      },
      boom: {
        status: 'Business booming',
        news: 'Selorm sold all his chargers in a week. He is looking at a shop at Nogora Junction.',
        says: ['Sold out! Everybody wants a charger. I need help with deliveries.'],
        choices: [
          { id: 'work', label: 'Any work for me?', errand: true, daily: true, reply: 'Yes! Take this to them and I pay you GH₵ 10.' },
          { id: 'buy', label: 'Buy earphones (GH₵ 30)', cost: 3000, reply: 'For you, the best ones.', trust: 1, daily: true },
        ],
      },
      growing: {
        status: 'Business growing; passed his quiz too',
        news: "Selorm's business is growing slowly, and he passed his quiz.",
        says: ['Customers trust me now. Slow, but it is growing.'],
        choices: [
          { id: 'work', label: 'Any work for me?', errand: true, daily: true, reply: 'Yes! Take this to them and I pay you GH₵ 10.' },
          { id: 'buy', label: 'Buy earphones (GH₵ 30)', cost: 3000, reply: 'Original, no fake.', trust: 1, daily: true },
        ],
      },
      badstock: {
        status: 'Lost money on fake stock',
        news: "Half of Selorm's chargers were fake. He lost most of his savings.",
        says: ['I trusted that supplier. Half of them don’t charge. Lesson learnt: check the goods first.'],
        choices: [{ id: 'help', label: 'I’ll help you check the next stock', reply: "You'd do that? Then we start again, properly.", trust: 1, to: 'steady' }],
        after: { hours: 12, to: 'steady' },
      },
    },
  },
  {
    id: 'bright',
    name: 'Bright',
    full: 'Bright Tetteh',
    female: false,
    body: 'footballer',
    about: 'Level 100, a gifted striker who wants to make the university team. His assignments are suffering.',
    intro: 'Bright. Striker. Future Black Stars 😂. Level 100, when I am not on the pitch.',
    home: 'Vodzi Hall',
    attend: 0.5,
    day: [
      { from: 6, to: 8, place: 'Football pitch', doing: 'morning training' },
      { from: 8, to: 12, place: 'Discussion Area', doing: 'chilling with teammates', sit: true },
      { from: 12, to: 13, place: M, doing: 'eating', sit: true },
      { from: 13, to: 15.5, place: 'Football pitch', doing: 'practising free kicks' },
      { from: 15.5, to: 18.5, place: 'Football pitch', doing: 'training with the team' },
      { from: 18.5, to: 21, place: 'SRC JCR', doing: 'watching football', sit: true },
    ],
    chat: ['Hearts of Oak forever. Don’t tell Kotoko people 😂', 'Coach says I shoot before I think. Is that bad?', 'When I score, I do the Azonto. You will see.'],
    invites: 2,
    start: 'trial',
    stages: {
      trial: {
        status: 'Trials soon, assignment due',
        says: ["Coach says trials are this weekend. But my CMS assignment is due and I haven't even started 😩"],
        choices: [
          { id: 'study', label: 'Let’s do the assignment together now', reply: 'Now now? Okay, okay. I go dey Reading Room. Come.', trust: 2, to: 'studying' },
          { id: 'hype', label: 'Football first! Train hard.', reply: "That's what I'm saying! Assignment can wait.", trust: 1, to: 'hyped' },
          { id: 'ext', label: 'Ask Mawuli to get you an extension', reply: 'Mawuli? The class rep? Good idea. He knows the lecturers.', to: 'extension' },
        ],
        after: { hours: 8, to: [{ to: 'warned', chance: 0.5 }, { to: 'missed' }] },
      },
      studying: {
        status: 'Doing his assignment before the trial',
        attend: 0.9,
        routine: [{ from: 8, to: 15.5, place: 'Reading Room', doing: 'writing his CMS assignment', sit: true }],
        says: ['Two pages done! Who knew I could write? 😂'],
        after: { hours: 6, to: 'team' },
      },
      hyped: {
        status: 'Training hard for the trial',
        routine: [{ from: 8, to: 15.5, place: 'Football pitch', doing: 'extra training' }],
        says: ['Extra training every day. I go chop the trial!'],
        after: { hours: 6, to: 'warned' },
      },
      extension: {
        status: 'Got an extension for his assignment',
        says: ['Mawuli talked to the lecturer: one more week. Now I can focus on the trial.'],
        after: { hours: 6, to: 'team' },
      },
      team: {
        status: 'On the university team',
        news: 'Bright made the university team AND submitted his assignment.',
        says: ['I made the team! And my assignment is in. Chale, come and watch our match.'],
        warm: 'You pushed me to do that assignment. I won’t forget.',
      },
      warned: {
        status: 'On the team, on academic warning',
        news: 'Bright made the team, but he got a warning for a missing assignment.',
        says: ['I made the team, but the department says one more missing assignment and I can’t play. Chaii.'],
        choices: [{ id: 'plan', label: 'Make a study plan with him', reply: 'A plan? Like a training plan, but for books. Okay, coach 😂', trust: 1, to: 'team' }],
      },
      missed: {
        status: 'Missed the trial',
        news: 'Bright overslept and missed the football trial.',
        says: ['I overslept on trial day. Coach says next season. I’m finished, chale.'],
        choices: [{ id: 'train', label: 'Train with him for next season', reply: 'You for real? Then 6am, the pitch. Don’t be late!', trust: 2, to: 'hyped' }],
      },
    },
  },
  {
    id: 'esi',
    name: 'Esi',
    full: 'Esi Nyarko',
    female: true,
    body: 'zip hoodie',
    about: 'Level 100, new to Ho. Quiet, does all her work, wants friends but finds it hard to approach people.',
    intro: "I'm... Esi. We're in the same class, I think.",
    home: 'Acolatse Hall',
    attend: 0.95,
    day: [
      { from: 7, to: 12, place: 'E-Library', doing: 'reading', sit: true },
      { from: 12, to: 13, place: M, doing: 'eating alone', sit: true },
      { from: 13, to: 16.5, place: 'Reading Room', doing: 'studying', sit: true },
      { from: 16.5, to: 18.5, place: 'AG Campus Ministry', doing: 'at fellowship', indoors: true },
      { from: 18.5, to: 21, place: 'Reading Room', doing: 'studying', sit: true },
    ],
    chat: ['I like the Reading Room. It’s quiet.', 'I’m from Cape Coast. Ho is greener.', 'I sing in the fellowship choir. Only in the back row 😅'],
    invites: 3,
    start: 'alone',
    stages: {
      alone: {
        status: 'Keeps to herself',
        says: ['Oh... hi.', 'Hi. Sorry, I was reading.'],
        warm: 'Hi! I was hoping I’d see you.',
        choices: [
          { id: 'study', label: 'Want to study together sometime?', reply: "Okay... if you want. I'm usually in the Reading Room.", trust: 1 },
          { id: 'jams', label: 'Come with me to the SRC jams on Friday', needTrust: 2, refuse: "Ah, I don't really go to parties... maybe next time.", reply: "Me? Okay... but you'll stay with me, right?", trust: 1, to: 'jams' },
          { id: 'kofi', label: 'You should meet my friend Kofi', needTrust: 1, refuse: "Hmm... maybe. I'm not good with new people.", reply: 'Kofi from our class? He seems nice. Okay.', trust: 1, to: 'circle' },
        ],
        after: { hours: 10, to: 'misread' },
      },
      misread: {
        status: 'People think she’s proud',
        news: 'Someone said Esi thinks she’s too good for everybody. She’s just shy.',
        says: ["They say I'm proud. I'm just... quiet."],
        choices: [
          { id: 'kofi', label: 'Introduce her to Kofi', reply: "Okay. If he's your friend, he must be nice.", trust: 2, to: 'circle' },
          { id: 'mind', label: 'Don’t mind them', reply: 'Thank you. That helps, honestly.', trust: 1 },
          { id: 'jams', label: 'Come with me to the SRC jams', needTrust: 2, refuse: 'Not now. People already talk about me.', reply: "Okay. Let's show them I'm not proud 😄", trust: 1, to: 'jams' },
        ],
      },
      jams: {
        status: 'Going to the SRC jams',
        says: ['What do people wear to the jams? Don’t laugh at me.'],
        after: { hours: 4, to: 'circle' },
      },
      circle: {
        status: 'Has a small circle of friends',
        news: 'Esi is studying with Kofi now, and she went to the SRC jams. Who knew she could dance?',
        routine: [{ from: 12, to: 13, place: M, doing: 'eating with friends', sit: true }],
        says: ['Kofi and I study together now. Thank you for... everything.'],
        warm: 'Come and sit with us at lunch. I saved you a seat.',
      },
    },
  },
  {
    id: 'nii',
    name: 'Nii',
    full: 'Nii Lartey',
    female: false,
    body: 'track jacket',
    about: 'Level 100, from Accra. Understands everything first time, then leaves it all to the last minute.',
    intro: 'Nii Lartey, from Accra. The one who sleeps in Python class but still gets an A 😎',
    home: 'Defiat Hostel',
    attend: 0.45,
    day: [
      { from: 9.5, to: 13, place: 'SRC JCR', doing: 'playing FIFA', sit: true },
      { from: 13, to: 14, place: M, doing: 'eating', sit: true },
      { from: 14, to: 18, place: 'Nogora Junction', doing: 'chilling with friends' },
      { from: 18, to: 23, place: 'Discussion Area', doing: 'playing cards', sit: true },
    ],
    chat: ['Accra is fast. Ho is chill. I like chill 😎', 'Python is easy. It’s the 8am lectures that are hard.', 'Have you tried the kelewele at Nogora? Ten over ten.'],
    invites: 1,
    start: 'promise',
    stages: {
      promise: {
        status: 'Promised to do the group’s slides',
        says: ['Chale, the group presentation? Relax. I’ll do the slides tonight. Trust me 😎'],
        choices: [
          { id: 'plan', label: 'Let’s plan it now, together', reply: "Eh, you're serious oo. Okay, fine. We do it now.", trust: 1, to: 'planned' },
          { id: 'trust', label: 'Okay, we trust you', reply: "You won't regret it!", flag: 'trusted', to: 'trusted' },
          { id: 'myself', label: 'No. I’ll do the slides myself.', reply: 'Ah, no faith in me? Fine.', trust: -1, to: 'replaced' },
        ],
        after: { hours: 6, to: 'trusted' },
      },
      planned: {
        status: 'Working on the slides (with a plan)',
        says: ['The slides are half done. Planning works, who knew? 😂'],
        after: { hours: 6, to: 'delivered' },
      },
      trusted: {
        status: 'Says the slides are “almost done”',
        says: ["Almost done, almost done. Tonight, I promise."],
        after: { hours: 6, to: [{ to: 'delivered', chance: 0.3 }, { to: 'flopped' }] },
      },
      delivered: {
        status: 'Pulled it off',
        news: "Nii's slides were brilliant. The group presentation went well.",
        says: ['See? Told you. The lecturer said our slides were the best.'],
      },
      flopped: {
        status: 'Let the group down',
        news: "Nii didn't do the slides. His group presented with nothing.",
        trustIf: { flag: 'trusted', trust: -1 },
        says: ['I know, I know. I messed up. Next time, I promise.'],
        choices: [
          { id: 'change', label: 'A promise means nothing without action. Plan the next one with me.', needTrust: 1, refuse: 'Hmm. Let me think about it.', reply: 'You’re right. Okay. Help me.', trust: 1, to: 'changing' },
          { id: 'done', label: 'I’m not rescuing you again.', reply: 'Fair. I deserve that.' },
        ],
        after: { hours: 12, to: 'changing' },
      },
      replaced: {
        status: 'Out of the presentation group',
        says: ['You did the slides without me. They were good sha.'],
        after: { hours: 8, to: 'changing' },
      },
      changing: {
        status: 'Trying to change his habits',
        attend: 0.8,
        news: 'Nii asked to join the next group project and promised to pull his weight.',
        says: ['I set three alarms for the 8am. Three!'],
        after: { hours: 10, to: [{ to: 'reformed', chance: 0.6 }, { to: 'relapse' }] },
      },
      reformed: {
        status: 'Hands things in early now',
        attend: 0.85,
        news: 'Nii submitted an assignment two days early. People are shocked.',
        says: ['Early submission. Me. Write it down 😎'],
      },
      relapse: {
        status: 'Back to the last minute',
        news: "Nii is back to doing everything at the last minute.",
        says: ['Small slip. I’ll start fresh on Monday. For real this time.'],
        choices: [{ id: 'plan', label: 'Plan the week with him', needTrust: 1, refuse: 'Later, later.', reply: 'Okay, okay. One more try.', trust: 1, to: 'changing' }],
      },
    },
  },
  {
    id: 'mawuli',
    name: 'Mawuli',
    full: 'Mawuli Kpodo',
    female: false,
    body: 'cap and denim',
    about: 'Level 100 class rep. Wants to help, and enjoys being respected for it. Thinking about the SRC.',
    intro: 'Mawuli Kpodo, class rep for Level 100. Any complaint, come to me. Any. Complaint. 😅',
    home: 'Vodzi Hall',
    attend: 0.95,
    day: [
      { from: 7, to: 8, place: 'AR Block', doing: 'checking the timetable with the department' },
      { from: 8, to: 12, place: 'Discussion Area', doing: 'collecting class dues', sit: true },
      { from: 12, to: 13, place: M, doing: 'eating', sit: true },
      { from: 13, to: 16, place: 'SRC JCR', doing: 'at an SRC meeting', sit: true },
      { from: 16, to: 20, place: 'Discussion Area', doing: 'answering the class WhatsApp', sit: true },
    ],
    chat: ['The class WhatsApp has 312 unread messages. I am only one person!', 'Lecturers like it when you email them properly. No “Yo”.', 'Leadership is service. Tiring service.'],
    invites: 2,
    start: 'rep',
    stages: {
      rep: {
        status: 'Class rep, getting the blame',
        says: ['The lecture room changed and they told me late. Now everybody is vexing at me.'],
        choices: [
          { id: 'help', label: 'I’ll help spread the next announcement', reply: 'Thank you! Post it in your hostel group too.', trust: 1, flag: 'helped' },
          { id: 'blame', label: 'You should have told us earlier', reply: "Hmm. You're right, but it's not easy.", trust: -1 },
        ],
        after: { hours: 8, to: 'election' },
      },
      election: {
        status: 'Thinking of running for SRC',
        news: 'Mawuli is thinking of running for SRC Secretary.',
        says: ['Should I run for SRC Secretary? My friend says he will support me, if I favour his group when I win...'],
        choices: [
          { id: 'fair', label: 'Run, and be fair to everyone', reply: 'Fair to everyone. That will be my slogan!', trust: 1, to: 'fair' },
          { id: 'friends', label: 'Run, and look after your friends', reply: 'Friends first. That is how it works, no?', to: 'biased' },
          { id: 'wait', label: 'Not yet. Learn to delegate first.', reply: 'Hmm. Maybe I do too much alone.', trust: 1, to: 'delegate' },
        ],
        after: { hours: 6, to: 'fair' },
      },
      fair: {
        status: 'Campaigning for SRC Secretary',
        routine: [{ from: 13, to: 18, place: 'SRC JCR', doing: 'campaigning', sit: false }],
        says: ['Vote Mawuli: fair to everyone! You will vote for me, abi?'],
        after: { hours: 10, to: 'elected' },
      },
      biased: {
        status: 'Campaigning for SRC Secretary',
        routine: [{ from: 13, to: 18, place: 'SRC JCR', doing: 'campaigning' }],
        says: ['My friends are campaigning for me everywhere. We have this!'],
        after: { hours: 10, to: 'lost' },
      },
      elected: {
        status: 'SRC Secretary',
        news: 'Mawuli was elected SRC Secretary.',
        says: ['SRC Secretary! Now the real work starts.'],
      },
      lost: {
        status: 'Lost the SRC election',
        news: 'Mawuli lost the SRC election. Students said he played favourites.',
        says: ['I lost. They said I only cared about my friends. Maybe they were right.'],
      },
      delegate: {
        status: 'Running the class with helpers',
        news: 'Mawuli now has three helpers for class announcements. Fewer missed lectures.',
        says: ['Three helpers now. I even slept eight hours yesterday!'],
      },
    },
  },
  // [story] Phase 13, a mystery quest: "The Whistling Tree". Made up for the game, and explained in the end by a
  // bamboo pipe in a hollow: no claim about real beliefs or events in Ho.
  {
    id: 'yao',
    name: 'Uncle Yao',
    full: 'Yao Dogbe',
    female: false,
    body: 'cap and denim shirt',
    about: 'The campus groundsman. He has heard the big tree by the pitch whistle after rain, and wants to know why.',
    intro: "Ah, a fresher! I'm Yao, I keep the grounds here. You look like somebody who isn't afraid of the dark.",
    home: 'Altiza',
    attend: 0,
    day: [
      { from: 6, to: 12, place: 'Football pitch', doing: 'cutting the grass' },
      { from: 12, to: 13, place: 'Roundabout', doing: 'sweeping the roundabout' },
      { from: 13, to: 17, place: 'HTU Gate', doing: 'trimming the hedges by the gate' },
    ],
    chat: ['After rain the whole campus smells of wet earth. Best time of the year.', 'Thirty years I have cut this grass.'],
    invites: 9,
    start: 'whistle',
    stages: {
      whistle: {
        status: 'Hears the tree by the pitch whistle at night',
        says: ["Every night after rain, the big tree by the pitch whistles. Some students say it is spirits. Me, I don't know."],
        choices: [
          { id: 'look', label: "I'll go and listen tonight", reply: 'Come by the pitch after eight. I will be there with my torch.', trust: 1, to: 'night' },
          { id: 'wind', label: "It's probably just the wind", reply: 'Maybe. But wind does not whistle a tune, my friend.' },
        ],
      },
      night: {
        status: 'Waiting by the whistling tree after dark',
        says: ['You came! Listen... there. You hear it?'],
        routine: [{ from: 20, to: 23, place: 'Football pitch', doing: 'waiting by the whistling tree with a torch' }],
        choices: [
          { id: 'hollow', label: 'Shine the torch into the hollow in the trunk', reply: 'Look! A split bamboo pipe, wedged in the hollow. When the wind crosses it, it whistles.', trust: 1, to: 'found', at: 'Football pitch' },
          { id: 'leave', label: 'Leave the tree alone', reply: 'Ei. Maybe it is wise to let the tree keep its song.', to: 'song' },
        ],
      },
      found: {
        status: 'Found a bamboo pipe in the whistling tree',
        says: ['So all this time it was a pipe! Somebody put it there years ago. Shall I take it out?'],
        news: 'Uncle Yao and a fresher found a bamboo pipe in the whistling tree by the pitch.',
        choices: [
          { id: 'out', label: 'Take it out: no more fright', reply: 'There. The tree is quiet. The night porters will sleep better.', to: 'quiet' },
          { id: 'keep', label: "Leave it: it's a nice sound", reply: 'You are right. Let the campus keep its little song.', trust: 1, to: 'song' },
        ],
      },
      quiet: {
        status: 'The whistling tree is quiet now',
        says: ['No more whistling. Funny, I miss it small.'],
        news: 'The whistling tree by the pitch has gone quiet.',
      },
      song: {
        status: 'The whistling tree still sings after rain',
        says: ['The tree still sings after rain. Students come to the pitch just to hear it now.'],
        news: 'Students go down to the pitch after rain to hear the whistling tree.',
      },
    },
  },
];

export const personById = (id: string): Person | undefined => PEOPLE.find((p) => p.id === id);

/** Every place the cast goes to (castGame finds each on the map; a test checks they're all there). */
export function castPlaces(): string[] {
  const s = new Set<string>();
  for (const p of PEOPLE) {
    s.add(p.home);
    for (const w of p.day) s.add(w.place);
    for (const st of Object.values(p.stages)) {
      if (st.home) s.add(st.home);
      for (const w of st.routine ?? []) s.add(w.place);
    }
  }
  return [...s];
}

const inWindow = (w: Window, h: number) => (h >= w.from && h < w.to) || (w.to > 24 && h + 24 >= w.from && h + 24 < w.to);

/** A seeded roll 0..1 that is the same for the same key. */
function roll(seed: number, key: string): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return rng(h)();
}

// --- what's kept -----------------------------------------------------------------------------------------------

export const CAST_KEY = 'holife.cast.v1';

interface PersonState {
  stage: string;
  /** Story hour they got to this stage. */
  since: number;
  trust: number;
  met: boolean;
  flags: string[];
  /** Choices made in this stage (once each). */
  done: string[];
  /** Story hour of the last chat that counted, and of each daily choice. */
  last: Record<string, number>;
  /** How many times you've chatted (for which line comes next). */
  chats: number;
}

export interface News {
  /** Story hour. */
  t: number;
  who: string;
  text: string;
}

interface Debt {
  who: string;
  amount: number;
  due: number;
}

/** Something to take to somebody for Selorm. */
export interface Errand {
  from: string;
  to: string;
  item: string;
  pay: number;
}

interface CastData {
  v: 1;
  seed: number;
  /** Story hours played. */
  t: number;
  people: Record<string, PersonState>;
  debts: Debt[];
  news: News[];
  errand: Errand | null;
}

const fresh = (p: Person): PersonState => ({ stage: p.start, since: 0, trust: 0, met: false, flags: [], done: [], last: {}, chats: 0 });
const num = (v: unknown, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);

/** The cast read back from storage, checked: anyone or anything odd starts again. */
export function cleanCast(raw: unknown, seed = 1): CastData {
  const r = (raw && typeof raw === 'object' && (raw as { v?: unknown }).v === 1 ? raw : {}) as Record<string, unknown>;
  const people: Record<string, PersonState> = {};
  const rp = (r.people && typeof r.people === 'object' ? r.people : {}) as Record<string, Record<string, unknown> | undefined>;
  for (const p of PEOPLE) {
    const s = rp[p.id];
    if (!s || typeof s !== 'object' || typeof s.stage !== 'string' || !(s.stage in p.stages)) {
      people[p.id] = fresh(p);
      continue;
    }
    const last: Record<string, number> = {};
    if (s.last && typeof s.last === 'object') for (const [k, v] of Object.entries(s.last as Record<string, unknown>)) last[k] = num(v);
    people[p.id] = {
      stage: s.stage,
      since: num(s.since),
      trust: Math.max(CAST.minTrust, Math.min(CAST.maxTrust, Math.round(num(s.trust)))),
      met: s.met === true,
      flags: strings(s.flags),
      done: strings(s.done),
      last,
      chats: Math.max(0, Math.round(num(s.chats))),
    };
  }
  const debts = (Array.isArray(r.debts) ? r.debts : [])
    .filter((d): d is Debt => !!d && typeof d === 'object' && typeof (d as Debt).who === 'string' && num((d as Debt).amount) > 0)
    .map((d) => ({ who: d.who, amount: Math.round(num(d.amount)), due: num(d.due) }));
  const news = (Array.isArray(r.news) ? r.news : [])
    .filter((n): n is News => !!n && typeof (n as News).text === 'string' && typeof (n as News).who === 'string')
    .map((n) => ({ t: num(n.t), who: n.who, text: n.text }))
    .slice(-CAST.newsKept);
  const e = r.errand as Errand | null | undefined;
  const errand = e && typeof e === 'object' && personById(e.from) && personById(e.to) && typeof e.item === 'string' ? { from: e.from, to: e.to, item: e.item, pay: Math.round(num(e.pay)) } : null;
  return { v: 1, seed: Math.round(num(r.seed, seed)), t: Math.max(0, num(r.t)), people, debts, news, errand };
}

// --- the cast --------------------------------------------------------------------------------------------------

export type CastEvent =
  /** Their story moved on; `known`: somebody you've met. */
  | { kind: 'news'; who: string; text: string; known: boolean }
  /** Money coming to you: a loan paid back, a delivery paid for. */
  | { kind: 'money'; who: string; amount: number; text: string };

export interface TalkOption {
  id: string;
  label: string;
  cost: number;
}

export interface TalkView {
  id: string;
  name: string;
  full: string;
  /** What they say. */
  line: string;
  status: string;
  options: TalkOption[];
}

export interface Said {
  /** What they say back (or what happened, for `note`). */
  reply: string;
  /** Something you couldn't do (not enough money). */
  note?: string;
  /** The conversation is over. */
  bye?: boolean;
  events: CastEvent[];
}

const ITEMS = ['a power bank', 'a pair of earphones', 'a phone charger', 'a repaired phone'];

/** Everybody's lives, their trust in you and what's been said about them. One per game; kept in storage. */
export class Cast {
  private data: CastData;
  private readonly storage: StorageLike | null;
  private events: CastEvent[] = [];

  constructor(storage: StorageLike | null, seed = 1) {
    this.storage = storage;
    let raw: unknown = null;
    try {
      const text = storage?.getItem(CAST_KEY);
      raw = text ? JSON.parse(text) : null;
    } catch {
      raw = null;
    }
    this.data = cleanCast(raw, seed);
  }

  /** Story hours played. */
  get hours(): number {
    return this.data.t;
  }
  get news(): readonly News[] {
    return this.data.news;
  }
  get errand(): Errand | null {
    return this.data.errand;
  }

  state(id: string): Readonly<PersonState> {
    return this.data.people[id];
  }
  stage(id: string): Stage {
    const p = personById(id)!;
    return p.stages[this.data.people[id].stage];
  }
  trust(id: string): number {
    return this.data.people[id]?.trust ?? 0;
  }
  met(id: string): boolean {
    return this.data.people[id]?.met ?? false;
  }

  /** Trust up (or down) by n, kept within bounds (a meet-up done adds its hearts). */
  addTrust(id: string, n: number): void {
    const s = this.data.people[id];
    if (!s) return;
    s.trust = Math.max(CAST.minTrust, Math.min(CAST.maxTrust, s.trust + n));
    s.met = true;
    this.save();
  }

  /** People who'd ask you out themselves now: met, and trusting you enough. */
  inviters(): Person[] {
    return PEOPLE.filter((p) => this.met(p.id) && this.trust(p.id) >= p.invites);
  }

  /**
   * Where somebody is at `hour` (of the day, 0..24): waiting for you if they are, in your lecture if one's on and they
   * go to it, where their story has them, where their day has them, else at home.
   */
  activity(id: string, hour: number, lecture: { id: string; code: string; place: string } | null, meeting: string | null = null): Activity {
    const p = personById(id)!;
    const s = this.data.people[id];
    const st = p.stages[s.stage];
    const h = ((hour % 24) + 24) % 24;
    const base = { sit: false, indoors: false, lecture: null, home: false, meeting: false };
    if (meeting) return { ...base, place: meeting, doing: 'waiting for you', meeting: true };
    const attend = st.attend ?? p.attend;
    if (lecture && attend > 0 && roll(this.data.seed, `${id}|${lecture.id}`) < attend) {
      return { ...base, place: lecture.place, doing: `in ${lecture.code}`, indoors: true, sit: true, lecture: lecture.id };
    }
    const w = (st.routine ?? []).find((x) => inWindow(x, h)) ?? p.day.find((x) => inWindow(x, h));
    if (w) return { ...base, place: w.place, doing: w.doing, sit: !!w.sit, indoors: !!w.indoors };
    const night = h >= 22 || h < 6;
    return { ...base, place: st.home ?? p.home, doing: night ? 'asleep' : 'at home', indoors: true, home: true };
  }

  /**
   * Story time passes (game hours): stages that have run their time move on by themselves, loans come back. Returns
   * what happened (also kept for the phone's campus talk).
   */
  update(hours: number): CastEvent[] {
    if (!(hours > 0)) return [];
    this.data.t += hours;
    const t = this.data.t;
    let changed = false;
    for (const p of PEOPLE) {
      const s = this.data.people[p.id];
      // At most a few steps at once (after a long absence the story catches up a stage at a time, not all at once).
      for (let k = 0; k < 3; k++) {
        const after = p.stages[s.stage].after;
        if (!after || t - s.since < after.hours) break;
        const next = typeof after.to === 'string' ? after.to : this.branch(p, s, after.to);
        this.enter(p, next, s.since + after.hours);
        changed = true;
      }
    }
    for (const d of [...this.data.debts]) {
      if (t < d.due) continue;
      this.data.debts.splice(this.data.debts.indexOf(d), 1);
      const p = personById(d.who);
      this.events.push({ kind: 'money', who: d.who, amount: d.amount, text: `${p?.name ?? 'Somebody'} paid you back.` });
      changed = true;
    }
    // Saved when something happened, and every tenth of an hour anyway (twelve real seconds), so time played is kept.
    if (changed || Math.floor(t * 10) !== Math.floor((t - hours) * 10)) this.save();
    return this.take();
  }

  /** Walking up to somebody: what they say and what you can say. Talking to them is how you meet. */
  talk(id: string, at: Activity | null): TalkView {
    const p = personById(id)!;
    const s = this.data.people[id];
    const st = p.stages[s.stage];
    let line: string;
    if (!s.met) line = `${p.intro} ${st.says[0]}`;
    else if (at && st.saysAt?.[at.place]) line = st.saysAt[at.place];
    else if (st.warm && s.trust >= 2) line = st.warm;
    else line = st.says[Math.floor(this.data.t / 3) % st.says.length];
    if (!s.met) {
      s.met = true;
      this.save();
    }
    const options: TalkOption[] = [];
    const e = this.data.errand;
    if (e && e.to === id) options.push({ id: 'deliver', label: `Give ${p.name} ${e.item} from ${personById(e.from)!.name}`, cost: 0 });
    for (const c of st.choices ?? []) {
      if (c.at && at?.place !== c.at) continue;
      if (c.errand && e) continue; // one delivery at a time
      if (!c.daily && s.done.includes(c.id)) continue;
      if (c.daily && this.data.t - (s.last[c.id] ?? -Infinity) < CAST.chatEvery) continue;
      options.push({ id: c.id, label: c.label, cost: c.cost ?? 0 });
    }
    options.push({ id: 'chat', label: 'Chat a bit', cost: 0 }, { id: 'bye', label: 'Bye', cost: 0 });
    return { id, name: p.name, full: p.full, line, status: st.status, options };
  }

  /** You say something (an option's id): what they say back, and what came of it. `wallet` pays for what costs. */
  choose(id: string, option: string, at: Activity | null, wallet: { spend(pesewas: number): boolean }): Said {
    const p = personById(id)!;
    const s = this.data.people[id];
    const t = this.data.t;
    if (option === 'bye') return { reply: pickBye(p, t), bye: true, events: [] };
    if (option === 'chat') {
      const reply = p.chat[s.chats++ % p.chat.length];
      if (t - (s.last.chat ?? -Infinity) >= CAST.chatEvery) {
        s.last.chat = t;
        s.trust = Math.min(CAST.maxTrust, s.trust + 1);
      }
      this.save();
      return { reply, events: [] };
    }
    if (option === 'deliver') {
      const e = this.data.errand;
      if (!e || e.to !== id) return { reply: '...', events: [] };
      this.data.errand = null;
      const from = personById(e.from)!;
      s.trust = Math.min(CAST.maxTrust, s.trust + 1);
      this.addTrust(e.from, 1);
      this.events.push({ kind: 'money', who: e.from, amount: e.pay, text: `${from.name} paid you for the delivery.` });
      this.save();
      return { reply: `Ah, ${e.item.replace(/^an? /, 'my ')}! Thank you. Tell ${from.name} I said thanks.`, events: this.take() };
    }
    const st = p.stages[s.stage];
    const c = (st.choices ?? []).find((x) => x.id === option);
    if (!c || (c.at && at?.place !== c.at)) return { reply: '...', events: [] };
    if (c.needTrust !== undefined && s.trust < c.needTrust) return { reply: c.refuse ?? 'Hmm. Maybe another time.', events: [] };
    if (c.cost && !wallet.spend(c.cost)) return { reply: '', note: `You don't have ${money(c.cost)} on you. Drive a keke to earn some.`, events: [] };
    if (c.daily) s.last[c.id] = t;
    else s.done.push(c.id);
    s.trust = Math.max(CAST.minTrust, Math.min(CAST.maxTrust, s.trust + (c.trust ?? 0)));
    if (c.flag && !s.flags.includes(c.flag)) s.flags.push(c.flag);
    if (c.lend) this.data.debts.push({ who: id, amount: c.lend.back, due: t + c.lend.after });
    let reply = c.reply;
    if (c.errand) {
      const to = this.errandFor(id);
      if (to) {
        const item = ITEMS[Math.floor(roll(this.data.seed, `item|${t}`) * ITEMS.length)];
        this.data.errand = { from: id, to: to.id, item, pay: CAST.errandPay };
        reply = `Yes! Take ${item} to ${to.name}. I'll pay you ${money(CAST.errandPay)} when they get it.`;
      } else reply = 'Not right now. Come back later.';
    }
    if (c.to) this.enter(p, c.to, t);
    this.save();
    return { reply, events: this.take() };
  }

  /** Starts everybody's lives again (a new game). */
  reset(seed = 1): void {
    this.data = cleanCast(null, seed);
    this.events = [];
    this.save();
  }

  private errandFor(from: string): Person | null {
    const others = PEOPLE.filter((p) => p.id !== from);
    return others[Math.floor(roll(this.data.seed, `errand|${this.data.t}`) * others.length)] ?? null;
  }

  private branch(p: Person, s: PersonState, branches: readonly Branch[]): string {
    for (const b of branches) {
      if (b.flag !== undefined) {
        if (s.flags.includes(b.flag)) return b.to;
        continue;
      }
      if (b.chance !== undefined) {
        if (roll(this.data.seed, `${p.id}|${s.stage}|${b.to}`) < b.chance) return b.to;
        continue;
      }
      return b.to;
    }
    return branches[branches.length - 1].to;
  }

  private enter(p: Person, stage: string, at: number): void {
    const s = this.data.people[p.id];
    const st = p.stages[stage];
    if (!st) return;
    s.stage = stage;
    s.since = at;
    s.done = [];
    if (st.trustIf && s.flags.includes(st.trustIf.flag)) s.trust = Math.max(CAST.minTrust, Math.min(CAST.maxTrust, s.trust + st.trustIf.trust));
    if (st.news) {
      this.data.news.push({ t: at, who: p.id, text: st.news });
      if (this.data.news.length > CAST.newsKept) this.data.news.splice(0, this.data.news.length - CAST.newsKept);
      this.events.push({ kind: 'news', who: p.id, text: st.news, known: s.met });
    }
  }

  private take(): CastEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private save(): void {
    try {
      this.storage?.setItem(CAST_KEY, JSON.stringify(this.data));
    } catch {
      // Storage full or blocked: carry on unsaved.
    }
  }
}

const BYES = ['Later!', 'See you around.', 'Okay, go well.', 'We dey!'];
const pickBye = (p: Person, t: number) => (p.id === 'esi' ? 'Bye... see you.' : BYES[Math.floor(t) % BYES.length]);
