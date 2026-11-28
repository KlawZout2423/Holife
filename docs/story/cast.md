# Ho Life: the cast (what's built from the story bible)

The story bible ("Character Storylines & Life Goals", 2026-11-24) asks for people with a reason to wake up, a place
to be, problems and goals, living their lives whether the player is around or not, with storylines the player can
follow, ignore, help or interfere with. This is what the game has of it now, and what it doesn't yet.

Code: `src/cast.ts` (all of the content below is data in `PEOPLE`), `src/castGame.ts`, `src/ui/talk.ts`.

## How a life works

- **A day.** Each person has windows of the day at named places (the minimap's), sitting or standing, or indoors
  (a lecture, home). Anything their day doesn't cover, they're at home; from 22:00 to 06:00 asleep. Their story
  stage can override parts of the day (Kofi looks for a room in the afternoons; Abena works evenings at Mummy's
  Kitchen once she takes the job).
- **Your lectures.** Kofi, Selorm, Bright, Esi, Nii and Mawuli are in your class. Each decides, for each lecture,
  whether to go (Esi and Mawuli nearly always, Nii under half the time; their story can change it). They set off
  half a game hour before and are sat in the room when you're there.
- **In person or not.** Within 70 m of where their day puts them outdoors, they're there as a townsperson (always
  the same body and clothes), with a name tag (💬 until you've met). When their day moves on they walk there by
  road. Past 100 m, or gone indoors, they exist only in `cast.ts`.
- **A story.** Stages, each with what they're up to, what they say, what you can say back, and an `after`: how
  many game hours until it moves on by itself, and where to (a fixed stage, or the first branch that fits: a flag
  you set by your choices, a chance, or the default). Off-screen this is the whole simulation, and it runs on
  *story time*, game hours played, kept in the browser, so it carries on across visits (the day clock itself
  restarts at the real Ho time each visit).
- **Trust** (-3 to 5, shown as hearts). Choices change it; chatting adds one at most every 10 game hours; meet-ups
  add their hearts. Some choices need it (Esi won't go to the jams with a stranger). Once trust reaches a person's
  `invites`, they can text you to meet up.
- **Money.** Choices can cost (lunch for Kofi, waakye from Abena, earphones from Selorm), lend (Kofi's GH₵ 20 comes
  back 10 h later; Selorm's GH₵ 50 comes back as GH₵ 60), or pay (deliveries for Selorm, GH₵ 10). A new game starts
  with GH₵ 150 from home.
- **Campus talk.** Reaching a stage can come with news; it shows as a line at the top and in the phone.

## The seven

| Who | Where they're from in the bible | Paths in the game |
|---|---|---|
| **Kofi Mensah**, Level 100 IT | Story 01, the new student | Room hunt: tell him about Vodzi Hall (shared room, close) / lend GH₵ 20 for the agent (nice room at Defiat, broke till month end; he pays you back) / do nothing (cheap room behind King Jesus Palace, long walk, misses more lectures; you can still send him to Vodzi). |
| **Abena Owusu**, Level 200 Accounting | Story 02, can't afford to fail | Fees: take the evening job with your notes (keeps up) / try the Student Loan Office (loan, studies full time) / nothing (takes the job, burns out, misses a quiz; you can still help). Sells waakye at Mummy's Kitchen in the evenings. |
| **Selorm Agbeko**, Level 100 IT | Story 03, the entrepreneur | Sells accessories at the TAXI RANK and Nogora Junction. The supplier's deal: buy half (steady) / go all in (boom or fake stock, by chance) / invest GH₵ 50 with him (checked stock, you get GH₵ 60). Once growing, he pays you to deliver to the others. |
| **Bright Tetteh**, Level 100 | Story 04, the footballer | Trial vs assignment: study with him now (makes the team and hands it in) / football first (team, but an academic warning) / extension through Mawuli / nothing (warning or misses the trial). |
| **Esi Nyarko**, Level 100 | Story 05, left behind | Shy at first; study together, chat, then (with trust) the SRC jams or an introduction to Kofi: a small circle of friends. Left alone, she's taken for proud. |
| **Nii Lartey**, Level 100 | Story 06, brilliant but careless | The group slides: plan with him (delivers) / trust him (usually lets the group down, and you lose trust) / do them yourself. Then trying to change, which sticks or doesn't. |
| **Mawuli Kpodo**, class rep | Story 07, the class rep | Blamed for a late room change; then the SRC election: fair to all (elected) / favour friends (loses) / learn to delegate first. |

Your earlier friends Dzifa, Edem, Kekeli and Elikem stay as people you already know, with no story ("not every
character needs a dramatic problem"). Selorm was one of them; he's now the cast's Selorm, and Edem took his place.
The keke passengers' names no longer include anybody's from the cast or your friends.

## Not built yet (from the bible)

- **The main story, "Chale, Welcome to Ho!"**: chapters 1-4 (admission and documents, fees and the department,
  finding and renting a room, the first lecture), with free order. The onboarding hands off to the first lecture;
  the rest needs places and people to do them with (an admissions officer, a landlord or agent, the finance office).
- **The lighter storylines** in the table (musician, photographer, hostel organiser, activist, researcher, software
  developer, transfer student, debtor, caregiver, gossip, aspiring leader, final-year student).
- **Places to sit on campus.** There are almost no outdoor seats near the Discussion Area, Mummy's Kitchen, the
  library or the JCR, so people who'd sit there stand in groups instead. Benches and tables there (from photos)
  would fix it.
- **Interfering.** The bible's darker options (spreading a rumour about Esi, recommending a dishonest agent,
  competing with Abena or Selorm) aren't choices yet.
- **Lives between each other.** Stories mention each other (Esi and Kofi, Bright and Mawuli) but don't yet change
  each other's stages.
- **Multiplayer.** Stories are per player, kept in the browser; other players don't see your Kofi's room.
