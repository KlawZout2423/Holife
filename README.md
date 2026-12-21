# Ho Life — Prototype 007: inside the buildings, and people

Prototype 007 opens the buildings up and puts people in the world. 232 houses, shops and campus blocks in the
walkable world now have a real door you can walk through, and rooms inside with furniture and places to sit;
and townspeople walk the roads round you, stop, and sit at the chop bar and on the benches. It builds on
Prototype 006 (street life round Poly Road: vendors, gutters, poles, compound walls) and Prototype 005
(the whole HTU campus from OpenStreetMap).

**Real assets** (23 November): every real thing now uses the best real asset there is, or is modelled in Blender
where no library has it. `docs/assets.md` lists each one, where it came from and why it was chosen. In short:
- a photographed sky (Poly Haven), lit by the real sun over Ho at 09:33 on 23 November
- the real Ho hills and Mount Adaklu on the horizon (SRTM heights, Sentinel-2 satellite colour)
- painted-plaster walls with red earth splashed up their feet
- corrugated zinc and long-span roofs
- Blender-made Ghanaian louvre windows with burglar-proof bars, and steel security doors
- red laterite underfoot, sandcrete compound walls, container kiosks
- Poly Haven props: plastic chairs, yellow water gallons, enamel pots, gas cylinders, drinks crates, stools, and
  heaps of real produce

A walkable first approximation of Ho Technical University and the town round it, running in the
browser. The main gate, the boulevard and the Poly Road approach are modelled by hand from photos.
Everything past the roundabout, about 590 buildings in all, is built from OpenStreetMap outlines:
the academic blocks, the octagon, the halls, the pitch, the staff bungalows, and the houses of the town
round the campus. Real photo surfaces, real terrain and real props on OSM outlines, plus Rocketbox
characters (`docs/assets.md`). It is meant to be recognisable, not an exact reconstruction.

What is there, from the gate inwards:

- **The gate**: a roofed portal on a front and a back row of pillars, with two white barrel vaults
  on the roof whose ends read as brown arches from the road, guard houses, pedestrian gates.
- **The boulevard**: two carriageways, a median of round shrubs, low white walls with brown
  railings along both sides, two crossings, street lights along the west side.
- **West**: the G. M. Afeti Auditorium, from the user's photos (2021, 2025 drone, 2026-11-25 from the forecourt and
  the boulevard), a Dec 2022 photosphere, OSM and the Esri satellite view: a wide, low front of four storeys (about
  twice as wide as it is tall), white walls in a cream frame (a band at every floor, a strip between the bays, a deep
  fascia on top), under a broad, low gable set back behind a roof terrace; on the face into the campus a two-storey
  porch (src/scene/afeti.ts, from the user's close shots at night: three round columns on square bases with capitals,
  flat arches with rounded corners on both storeys, glass fronts in aluminium behind them, a balcony wider than the
  porch with rounded ends and two rows of slots through its solid white front, a floodlight on it, a steep gable with
  a deep cream raking cornice and the name in blue on two lines) onto a broad paved forecourt with a palm on the lawn
  either side and clipped hedges along the walls. Its middle door is the way in: a foyer and a corridor under raked
  seats that climb from the floor by the stage, at the road end, to the top floor. Aluminium windows all round, about
  half of them lit after dark, curtains drawn in some. On the boulevard side a panelled block and two round
  glass-block stair towers (a band of glass at every landing, glowing at night) with walkways between them, white
  metal railings and square columns, and the name in blue over them. On the gate side (the user's close shots at
  night, 2026-11-25) walkways on every floor of the panelled block's end, the ground floor's a step up and railed
  with glass doors into lit classrooms, the university's board (vision, mission, core values) on the wall beside
  them by a glass door, a Norfolk pine and clipped shrubs before them, drapes in the university's blue and white
  hung from the railings. At the road end a floodlight over the car park and a hedge along the wall. At the west end
  a round glass-block tower and a four-storey wing with open walkways, its ground floor railed. The F. O. Kwami Block, long and narrow, end on to the road with its name over the
  door, joined to the wing by a bridge on three floors; a car park between them with a green shade canopy. A paved
  drive curves past the boulevard side to the door there. The flag on the lawn inside the gate.
- **East**: a footpath from the pedestrian gate, a hedge, a driveway, a car park, and the Asogli
  Complex, V-Block (src/scene/asogli.ts; salmon pink now, four storeys round a courtyard; from the user's photos at
  night, 2026-11-25, all taken from the west footpath across the boulevard, the 2021 photos and the drone shot). Its
  boulevard face, from the campus corner: a blank block with small vents, a bay of arched loggias (open arches with
  white balcony fronts, arched windows with grilles below), the stair tower standing out of the face up through the
  roof to a stepped crown, "V / ASOGLI COMPLEX" and a lamp over its arched way in (the main entrance, into the stair
  hall and on to the corridors and the courtyard), six bays of open corridors 2.3 m deep on three floors (slotted
  white fronts, piers, beams under the slabs, white railings in some ground-floor bays), and a narrow end block with
  small windows. Open corridors along the campus face too, cars nosed in below them. Aluminium windows, many lit
  after dark. Lawn and shrubs along the boulevard face, a paved apron to the tower; the fence in the photos is the
  boulevard's railing wall (white wall to the waist, brown railings to head height), with an electricity cabinet on
  the footpath side); benches and blue
  tables under the trees further in; the banks, the Student Loan Office, the Reading Room, the
  E-Library and the Discussion Area along the footpaths.
- **Walks and drives**: grey interlocking concrete pavers with white-painted kerbs wherever they meet the lawn (every OSM
  walk and drive tagged paving stones or sett, and the hand-built ones), globe lamps on short posts beside them that
  light up after dark, and blue drum bins.
- **The roundabout**: a kerbed island with a hedge and a street light, at its OpenStreetMap position.
  The taxi rank is just past it: a flat canopy on thin posts with two concrete benches under it (sit and wait, F),
  taxis queuing on its road side, a small white office beside it.
- **The Automobile Department quarter** (src/scene/automobile.ts, from the Dec 2022 / Jan 2023 photospheres): the
  Automobile Department, three storeys, its road end a blank white gable, open walkways with solid fronts on every floor
  along the yard side; its ground floor's road end is a classroom you can walk into (AUT 141 is taught there). Beside it
  the walled service yard: a low red wall with white piers, a small white hut with a teal hipped roof at the gate, grey
  concrete, cars in for service and a white bus. Across the road end of the Amatrol Lab, the HTU-JMTC Vehicle Service
  Centre (an industry-academia collaboration with Japan Motors): white over a red base, a veranda on red-and-white
  posts, its banner, red fascia and big red workshop doors; the Amatrol Lab's two-storey block runs back behind it, its
  walkways onto the yard. Red earth from the sheds to the road, a white kerb along it. Porch lamps on the walkways and
  veranda after dark. The octagon gets a lantern on its hall's roof, breeze-block screens across its wing ends, and a
  paved court with shrub beds between its east wings, under a canopy at the hall's door.
- **The campus wall** now runs on from Poly Road down the campus's west side, past the octagon and the workshops,
  with an opening where the road goes out to the west.
- **Past it**: the octagon (IT Department) on the left; the academic blocks (Automobile Department,
  Star C, Amatrol Lab, Avic Lab, Fablab/AE Block, Afese Block, AR Block, S.O.G.S, Carpentry & Joinery,
  Electrical Department) and the campus mosque; Ho Poly Park, the football pitch; Vodzi Hall, the
  dormitory blocks, the SRC JCR, Mummy's Kitchen and Acolatse Hall; the staff bungalows, the HTU
  Clinic and the FAD Block at the far side. Campus buildings carry their names on a board.
- **The town**: houses and hostels on every side, on earth and tarmac streets. Most houses near the walkable
  world stand inside a block compound wall, with a gate towards the nearest road (open, so you can walk in),
  red earth splashed up the foot of the wall, and often a black polytank on a stand in a back corner and
  washing on a line down one side, moving in the wind.
- **Outside the gate** (new in 006): vendors along the walkway out of the west pedestrian gate and along the
  east side of Poly Road: container kiosks (mobile money, airtime, printing...), table-top sellers under big
  umbrellas with heaps of onions, sweet potatoes, citrus and avocados in aluminium basins and woven baskets,
  cooked food (waakye, kenkey...) in enamel pots with a coal pot smoking beside it and a yellow gallon of water,
  a khebab grill, a chop bar with long benches, enamel pots on the counter and a gas cylinder, and a drinking
  spot with plastic chairs, stacked drinks crates, a freezer and a speaker. Open concrete gutters run along both sides
  of Poly Road with a slab across in front of every stall and shop, and concrete electricity poles carry
  three wires, street lamps and drops to the houses. Benches, stools and chairs are places to sit
  (`world.seats`).
- **Grass and trees**: lawns with patches of dry grass and bare earth, and red laterite with the odd weed. Up
  close there are tufts of grass round you that sway in the wind. Three kinds of tree (broad shade trees like
  the mango and neem round the blocks, taller trees, palms) grow in groves with open lawns between, and in rows
  along the campus roads. Each tree has its own size, lean and shade, and the crowns move a little in the wind.
- **Trees** (`src/scene/trees.ts`): forked trunks with Poly Haven bark, crowns of painted leaf-cluster cards,
  coconut palms with arching fronds, and leafy shrubs. BatchedMesh per kind, which skips trees out of view, uses
  a cheap shape past 110 m and drops trees in the fog past 300 m.
- **Townspeople** (new in 007): about 22 people walk the roads and paths round you: beside the roads traffic
  drives, on the sidewalk or the verge (just past the gutter in front of the Poly Road shops, and at the very edge
  of the road only where something stands right up to it), and down the footpaths near one edge, turning at junctions, stopping now and then, stepping aside for you and for each
  other, and turning back when something blocks the way. Up to 10 more sit outside on the benches, stools and
  chairs (the chop bar, the drinking spot, the vendors' stools, the campus benches); walkers also go over and sit
  down for a while, then get up and walk on. Five Rocketbox people: a man in a grey hoodie, a woman in a skirt
  suit (with the women's walk), a builder in a hard hat, a man in a cap and denim shirt, and a footballer, each
  with a slightly different clothing tint and height. You can't walk through them, and a seat somebody is on
  isn't offered to you. People appear 45-85 m away and leave past 100 m, so wherever you go the roads round you
  have people on them; nobody goes indoors yet.
- **Surfaces**: Poly Haven CC0 photos at 1K (`public/textures/CREDITS.md`, fetched by `tools/fetch_textures.py`):
  asphalt, concrete, painted plaster, corrugated zinc and long-span roofing, red laterite, sandcrete block,
  container steel. Most are laid on in world space, so no UVs are needed; the painted canvas textures show until
  they load. Windows and doors come from a Blender-rendered atlas (`tools/blender/build_openings.py`).
- **Inside** (new in 007): every OSM building in the walkable world with room for it (at least 15 m², not the
  octagon, and wholly inside the world's edge) has a door on the side facing the nearest road, standing
  open: 1 m wide in town, a 1.8 m double door on campus. Inside are walls 0.2 m thick, a floor, a white
  ceiling at 3 m, and painted windows where the outside has them. Rectangular buildings are split into rooms
  by partitions with 1 m doorways, and furnished by what they are:
  - **Houses**: a sitting room by the door (sofa, TV, dining table and chairs, cupboard, rug) and bedrooms
    (bed, wardrobe, desk and chair). A one-room house gets a sofa, a bed, a TV and a cupboard.
  - **Classrooms** (campus blocks): a chalkboard, the lecturer's table, and rows of long desks with
    benches facing the board, with an aisle down one side.
  - **Halls** (Vodzi, Acolatse, the dormitories): bedrooms. **Offices** (banks, Student Loan Office,
    clinic, library): office desks with monitors. **Kitchens** (Mummy's Kitchen, the JCR): dining tables.
    **The mosque**: a prayer rug.

  Sofas, beds, chairs, desks and benches are all places to sit (F). Only the ground floor is fitted out;
  upper floors stay painted on, and the rest of the ~590 buildings stay solid.

## Run

```
npm run dev
```

Then open http://localhost:5173 in Chrome or Edge.

## Controls

- **W A S D** or **arrow keys**: move, relative to the camera. You jog by default (3.2 m/s).
- **Shift**: sprint (6 m/s). **Caps Lock**: walk (1.25 m/s). "Walking" shows at the bottom while it's on.
- **Mouse**: click the game to capture the mouse, then move it to look around; **Esc** lets it go. Holding the left button and dragging also works.
- **Wheel**: zoom the camera in and out (1.6–12 m).
- **F**: sit on a bench, picnic table or stool when "F Sit" shows; F or any move key gets you up again.
- **Q / E**: turn the camera.
- **Right mouse button** (held): walk forward where the camera looks.
- **Enter**: chat (Enter sends, Esc cancels; clicking back into the game closes it and keeps what you typed).
- **N**: your name and avatar (or click the badge, top right). **M**: hide the minimap; click it to enlarge.
- **T**: talk to the person next to you when "T Talk to ..." (or "T Say hi") shows; **1, 2, 3 ...** answer, and
  **T** or **Esc** (or walking off) ends it.

On a phone or tablet: drag on the **left half** of the screen for a joystick (a light push walks, further
jogs, and holding it at the edge for a moment sprints), drag on the **right half** to look round, tap the
"F Sit" prompt to sit, and the 💬 button bottom left to chat.

The minimap (top left) is drawn from the same OpenStreetMap roads, outlines and names as the world. Up is
into the campus (the scene's -z, compass 218°), and the red **N** on the rim is true north.

## Your first minutes

A first visit opens on the title over the live street (**Start**); after that it offers **Continue** (back where
you were, saved every few seconds and as the page closes) or **New game** (a new character; lectures, friends,
achievements and money start again).

- **Who are you?**: a name and a look: eight student bodies (women and men), six Ghanaian skin tones, a colour for
  your top and your bottom (or the clothes as they come), or 🎲. Your own body in the street is the preview. **N**
  changes the name and body later. Other players see your look too.
- **Woezɔ** ("welcome" in Ewe): what HTU life is, then the basics, one at a time, each ticked off when you do it:
  look round, walk, sprint, the map, a wave, sit down (with an arrow and the distance to the nearest seat).
  "I know how to play" skips them, as does Skip on the card.
- Then the phone starts buzzing, and a new student's first lecture comes straight away.

Onboarding is remembered in the browser, so it's once per player. `?debug` and `?autowalk` skip it (the phone
is free at once and nothing is saved); `?debug&intro` shows it anyway.

Files: src/onboarding.ts (the rules, no three.js), src/onboardingGame.ts (in the world), src/ui/onboarding.ts,
src/save.ts, src/outfits.ts (the looks); tests in tests/onboarding.test.ts, tests/outfits.test.ts and
tests/gameShell.test.ts.

## Student life: kekes, lectures and friends

- **Keke fares**: get in a keke's driver's seat (they wait at the gate, **F**). Townspeople wave you down at
  named places (a yellow sign over them, a yellow dot on the minimap); stop beside them, they climb in, say
  where they're going, and pay when you stop there. 40% of each fare (not tips) goes to Mr Agbeko until he has
  GH₵ 150 and the keke is yours ("work and pay"); after that every fare is yours.
- **Your phone** buzzes with offers at the top of the screen: **Y** (or tap Accept) takes one as a mission,
  **X** skips it. **P** opens the phone itself: today's lectures, the semester, friends' hearts, money and
  achievements.
  - **Lectures** (08:00, 11:00, 14:00, 16:00, in the campus blocks and the Afeti Auditorium): a blue beam marks
    the block. Sit in one of its classrooms for 60% of the hour to attend. Ten lectures pass the semester.
  - **Friends** (Dzifa, Edem, Kekeli, Elikem, and any of the people below who trust you enough) ask to meet at hangouts. Find them (pink dot and name), stay
    close and hang out, and sit down together to make it go twice as fast. **B** buys you both food for GH₵ 15.
    Each meet-up earns hearts.
  - **Ride requests**: a passenger booked on the phone waits at their stop however far away you are, and pays
    a GH₵ 2 booking bonus.
- One game hour is two real minutes. Progress is kept in the browser (localStorage). A new game starts you
  with GH₵ 150 from home (the story bible's), apart from the keke's GH₵ 150.

Files: src/life.ts (the rules, no three.js), src/lifeGame.ts (in the world), src/ui/phone.ts, src/ui/toast.ts,
src/fares.ts, src/faresGame.ts, src/ui/fares.ts, src/wallet.ts; tests in tests/life.test.ts, tests/fares.test.ts
and tests/crowdRiders.test.ts.

## People with lives of their own

Seven people from the story bible (docs/story/cast.md) live in Ho whether you're there or not: **Kofi** looking
for a room, **Abena** working to pay her fees, **Selorm** and his phone accessories, **Bright** and his football
trial, quiet **Esi**, careless **Nii** and **Mawuli** the class rep.

- Each has a **day**: where they are at each hour, at real places (the Discussion Area, Mummy's Kitchen, the
  pitch, the TAXI RANK, Nogora Junction ...), home at night. Near you they're there in person, always in the
  same body and clothes; when their day moves on they walk there along the roads. Those in your class come to
  your lectures, and you find them sat in the room.
- Each has a **story** that moves on by itself (a few game hours a stage): ignore Kofi and he finds a cheap room
  far away; nobody helps Abena and she burns out. What happened goes round as **campus talk** (a line at the
  top, and the phone).
- Somebody with **💬** over them hasn't met you yet: walk up and press **T** (or tap the prompt). What you say
  changes their story and their trust in you (hearts): lend Kofi GH₵ 20 (he pays it back), bring Abena notes,
  buy waakye from her at Mummy's Kitchen, put GH₵ 50 into Selorm's stock, deliver for him for GH₵ 10, push
  Bright to do his assignment, introduce Esi to Kofi, trust Nii with the slides (or don't)... Trust also
  decides what they'll do with you (Esi won't go to the jams with a stranger) and who asks you out on the phone.
- **P** shows who you've met, what they're up to now, and the campus talk.

Their stories are kept with story time (game hours played) in the browser, so lives carry on across visits; a
new game starts them all again. `?debug` exposes `holife.cast` (`holife.cast.cast.update(6)` runs six hours of
story).

Files: src/cast.ts (the people, their days and stories, no three.js), src/castGame.ts (in the world),
src/ui/talk.ts (the conversation); crowd.ts `sendTo` / `placeSeated` / `dismiss` (walking somewhere by road,
already sat); tests in tests/cast.test.ts and tests/crowd.test.ts.

## Multiplayer

`npm run dev` also serves the multiplayer server on `/ws` (vite.config.ts), so everyone who opens the dev
server's address plays together; the badge shows who's online. Players are "Guest 1234" (kept in the
browser) until they choose a name in the character creator or with **N**; their look (skin tone and clothes) is
sent with their name and avatar, so everyone sees them as they chose.

- `/?name=Kofi&avatar=6` — a name and avatar (0-11, the customiser's order) for this visit only, e.g. for a
  second test window.
- `/?offline` — no connection. `/?server=ws://host:3000` — a standalone server started with `npm run server`
  (for a built game hosted elsewhere).

The server (server/server.ts) checks everything a client sends (finite positions inside the map, known gaits,
names cleaned to 20 characters, messages up to `MAX_MESSAGE_BYTES`), limits chat to a burst of 5 lines then one
every 1.5 s, only announces a player once they've sent a position, and drops a connection that stops answering
pings (a phone that left the hotspot) after 10-20 s.

### Talking to other players

- Chat lines also float over the speaker's head.
- **1–9, 0** or the 😀 button: emotes (👋 👍 😂 👏 ❤️ 🙏). **7–0** move the whole body: 🕺 dance, 😤 taunt,
  🥊 shadowbox, 💀 play dead (you stay down till you walk off). Everyone online sees it, and townspeople nearby
  answer: they dance with you, taunt or square up back, or step back from you dropping. Townspeople also stop at
  the umbrella stalls to pick over the fruit and flinch back from a keke going right past. The clips are the
  downloaded Mixamo animations baked onto the Rocketbox skeleton (`tools/mixamo/`); the four Mixamo-bodied
  townspeople don't play them (a different skeleton), and sitting down or riding an emote is only its bubble.
- **G** (or tap the prompt): wave at whoever you face, or wave back at whoever just waved at you.
- **V** or the 🎙 button: join proximity voice. Hold V (or the button) to talk; on a phone, tap 🎙 to open or
  close the mic. Voices carry about 30 m, louder when closer and from where the speaker stands. It is
  peer-to-peer WebRTC: the server only relays the set-up messages. Microphones need https or localhost
  (over plain http on a LAN you can listen but not talk).
- **Tab** or 👥: the people panel (distance, who's talking, wave, and mute someone for you only).

Files: src/socialHub.ts, src/ui/social.ts, src/network/voice.ts, src/network/socialProtocol.ts; tests in
tests/social.test.ts, tests/voice.test.ts and tests/socialServer.test.ts.

## Views

- `/` — start on the walkway of Poly Road outside the gate, near the shops.
- `/?view=photo` — a fixed camera on the carriageway, beside the island in front of the gate.
- `/?view=approach` — high over Poly Road looking south towards the gate.
- `/?view=junction` — high over Nogora Junction looking along Poly Road towards the gate.
- `/?view=aerial` — high over the approach, looking down the boulevard, like the aerial photo.
- `/?view=inside` — high up inside the campus, looking back down the boulevard at the gate, like the
  drone shot from the official HTU account.
- `/?view=campus` — high over the roundabout, looking in over the academic blocks.
- `/?view=octagon` — over the roundabout, looking at the octagon.
- `/?view=pitch` — high over the Afese Block side, looking across Ho Poly Park.
- `/?view=hills`, `/?view=adaklu` — high over Poly Road, looking at the real Ho hills (north-west) and Mount
  Adaklu (south-south-east). `/?view=park` — at eye height in Ho Poly Park, looking north-west at the hills.
  `/?view=street` — at eye height on Poly Road. `/?view=sun` — straight at the sun: the sky photo's sun should be
  dead centre (checks `sky.ts`).
- `/?at=x,z` — start walking at scene position (x, z), e.g. `/?at=125,-186` on the campus road past the
  academic blocks, `/?at=60,-150` on the big lawn east of the roundabout, `/?at=-8,33` on the walkway
  outside the gate by the chop bar, `/?at=8.5,150` on Poly Road among the kiosks, `/?at=222.2,101.6` in a
  compound's side yard by its washing line, `/?at=14.1,142.5` facing the open door of a house on Poly Road
  (walk east into it), `/?at=76.5,-68.8` outside a campus block's double door (walk south into the
  classrooms).
- `/?nostreet` — leaves out the street life (vendors, gutters, poles, compound walls), to measure what it
  costs in FPS.
- `/?noanimals` — leaves out the goats, hens and dogs.
- `/?nocrowd` — leaves out the townspeople, to measure what they cost. `/?seed=N` gives the same crowd every
  time (otherwise it's different each load).
- `/?dpr=1` fixes the pixel ratio (the game now draws at the screen's real resolution, e.g. 1.25 on a 125%
  laptop, and steps down by itself if FPS stays under 40). `/?aa` turns on antialiasing.
- `/?debug` exposes `window.holife.step(seconds)`, `pause()`, `lockCamera()`, to test motion when Chrome
  throttles a covered window to 1 FPS.
- `/?autowalk` — benchmark: the character walks from Poly Road in through the gate, half round the
  roundabout, out along the campus road past the academic blocks and the pitch to the halls, along the
  road by the Electrical Department and back, round the rest of the roundabout, back down the east side,
  along the driveway into the car park, out through the east pedestrian gate, up Gbalave Street, along
  Poly Road to Nogora Junction, an arm of Wudake Avenue, and back on a loop.

## What is measured and what is guessed

Every layout number lives in `src/scene/layout.ts` and is tagged:

- **[photo]** read from photos. The gate sizes were measured from a photo of the gate, using the open
  gate leaf (about 1.8 m) as the ruler: two 6.4 m lanes, 0.6 m pillars, 5.3 m to the underside of the
  beam, an 18.4 m beam. Later photos (the aerial photo, drone shots from inside and outside, and a
  straight-on photo of the gate) showed it is a roofed portal with barrel vaults, and gave the arch
  proportions, the boulevard, the walls with railings, the hedges, the car park, the look of the
  auditorium and the Asogli Complex, the benches and the roundabout.
- **[map]** read from the HTU campus map (Alumni Association), at about 0.8 m per map pixel. Only the
  auditorium, the F. O. Kwami Block and the Asogli Complex still stand where the map puts them; the
  octagon, the taxi rank and the academic core have moved to their OpenStreetMap places.
- **[osm]** OpenStreetMap data, converted to scene coordinates via `src/scene/geo.ts`: every road, the
  roundabout, every building outline past the front campus (with names and storeys where OSM has
  them), the university's land, and the pitch.
- **[list]** the footprint list of 2026-11-17 (`docs/reference/htu-footprints-2026-11-17.json`). Every
  building on it matches an OSM outline (the test checks this), and it names outlines OSM leaves
  unnamed: Vodzi Hall, the dormitory blocks, the banks, the Student Loan Office, the mosque.
- **[satellite]** measured on Google Maps satellite imagery, calibrated against the gate anchor:
  building corners (auditorium, Asogli), trees along the approach, and the shopfront strip.
- **[guess]** everything else. That includes storeys where neither OSM nor the list says (two above
  450 m² on campus or 300 m² in town, else one), roof shapes (hipped where an outline fills at least 85%
  of its best rectangle, else flat), every colour in town, windows, doors, name boards, the pitch
  markings (standard sizes fitted inside OSM's outline), road widths where OSM gives none, and where
  the trees stand.

Street life (Prototype 006) is **[guess]** throughout: what a Ghanaian university gate and a busy road
usually have, not yet checked against Poly Road. The rules are in `STREET` in `layout.ts` (which stretches
vendors use, gutter and pole sizes, how far compound walls stand from a house); the code finds the actual
places, keeping every stall and wall off roads, walkways and houses. One change to OSM data: town houses
whose outline reached onto Poly Road's tarmac (four of them) or within 1 m of it are moved straight back to
1 m off it, since both OSM's outlines and its road centrelines are only good to a few metres.

The insides (Prototype 007) are **[guess]** throughout too, from how Ghanaian houses and HTU blocks usually
are: the sizes are in `INSIDE` at the top of `src/scene/interiors.ts` (wall thickness, ceiling height, door
and doorway widths), and what goes in each kind of building in `furnish()` there. Doorways are 1.0 m, a
little wider than a real 0.9 m opening, so the player doesn't snag on the frame.

The ways in (`src/scene/entrances.ts`, 2026-11-23) are **[guess]** sizes on a **[photo]** pattern. The
pattern comes from Google Maps photospheres of HTU taken in Dec 2022 and Jan 2023. Those photospheres are
older and badly geotagged, so the user's own photos should replace them.
- **Plinth:** every building you can walk into stands on one, with its floor 30 cm up.
- **Porches:** each door has a landing, one step down, and a concrete canopy. Campus porches have two columns.
- **Corridors:** 18 rectangular campus blocks (classrooms, offices, halls) have an open corridor along the front
  instead of a porch.
  - It is 2.4 m deep, inside the outline and under the roof, on columns about 3.6 m apart.
  - A step runs along its edge and round both ends.
  - A door leads off it into every room: double doors near the back of a classroom, single ones elsewhere.
  - Upper floors have the same corridor behind a 1 m parapet.

The modern buildings (`src/scene/modern.ts`, 2026-11-24) are glass and aluminium panels instead of painted block:
GCB Bank **[photo]** from the user's photo of GCB's branch design, and Zenith Bank, the Student Loan Office and the
E-Library **[guess]**. Each has a glass shopfront on a long side, which you can see into and walk through. Above it
are a deep fascia with the flat roof hidden behind, a cantilevered canopy over the door and a lit sign. A paved
forecourt runs along the front with bollards. The banks also have an ATM wall, and inside a banking hall: a counter
with a screen at each window, the bank's colour behind it, and rows of chairs to wait in (F to sit). Customers'
cars are parked outside GCB. To make another building modern, give it `facade` in `FOOTPRINTS.fromList`
(`layout.ts`); the styles are `FACADES` in `modern.ts`.

The town now runs out to Mawuli School and Mawuko Girls' (north-east) and to Mirage and Voradep (south-west),
2026-12-17 to 19. Its 2,087 buildings, 190 roads, pitches, courts and named places are all **[osm]**, in
`src/scene/osmTown.ts`, and checked against 2026 satellite pictures at Mawuli. Three guesses of ours turned out wrong
and are gone: a straight road through Mawuli School, a roundabout at Mirage, and a UHAS gate (UHAS is at
Sokode-Lokoe, 2.7 km west, off the map).
- **Poly Road** ends at a T-junction on Sogakofe Road. Mawuli School is up it to the left.
- **Mirage** is the bar at the end of SSNIT Road, behind the campus.
- **The laterite road from behind the campus to Mirage** was graded out during 2026. **[satellite]** Sentinel-2's
  passes of January and December put it at about 30 m, +/- 5 m; it is drawn 28 m wide.
  The one on south-east from Mirage was already about 24 m.
- **[guess]**: Mawuli's gate and colours, its blocks' storeys, the drinking spot at Mirage, the name boards, the courts'
  posts and hoops. No photos of any of these yet.
- **The ground:** the town's real hills, from two height maps made from space ([docs/hills.md](docs/hills.md)): Mawuli's
  field is about 30 m above the campus gate and Mirage about 16 m below it. Roads are level from side to side and
  buildings stand on level plots. After moving either, run `npm run hills`. `?flat` shows the town without them.

To bring in later edits to the town, run `node tools/osm-town-extract.ts --fetch`, then `npm test`.

The OSM data is saved in `src/scene/osmData.ts`, made by `tools/osm-extract.ts`. To bring in later
edits to OpenStreetMap, run `node tools/osm-extract.ts --fetch`, then `npm test`. Map data © OpenStreetMap
contributors, under the ODbL (https://www.openstreetmap.org/copyright).

To correct the layout after a site visit, change the numbers in `layout.ts` and run `npm test`:
the tests say if a change blocks a gate opening, leaves a gap in the wall, closes a crossing, or
blocks the walk route. Shop names are generic (no real businesses). Building names are the real
ones, from OSM, the list and the campus map. The boards that show them on campus buildings are there to
help you find your way; the real buildings may not have them. No HTU crest or logo is used.

## Open questions

- **The campus boundary.** The front wall runs from 90 m west to 60 m east of the gate, as before. Past
  its ends the world is now open, so you can walk round them. OSM's drive round the auditorium (way
  348801091) and OSM's outline of the auditorium's back wing both run up to 36 m outside that wall line.
  So on the auditorium's side the real wall must bend outwards, as the campus map draws it. Where does
  the wall really run, and is there one along Gbalave Street?
- **The F. O. Kwami Block and the auditorium.** Settled 2026-11-24 from the user's photos, a Dec 2022 photosphere
  at the turning circle and the Esri satellite view with OSM's outline over it (they agree): the auditorium moved
  9 m west, its boulevard face on OSM's at x -33, its porch facing into the campus, square to the paved walk from
  the south. 2026-11-25, measured on the user's straight-on photo against the floors: the front is about 33 m
  (x -55.6 to -22.5), the hall's 18 m with a block either side, the round tower beyond (OSM's 27 m front ends at
  the tower: the block on the boulevard side was added since, and the walkway wing west of the tower isn't traced).
  The user: the porch is the main way in, and the seats climb from the ground floor to the top floor, so the stage
  is at the road end. Still open: the F. O. Kwami Block really runs on past the front wall's line, so it stops
  short of it here; the depths of the blocks and the wing; and the layout inside (no photos of it). Photo 4 of 2021 shows the name
  on a face beside a tower with balconies, from outside the fence: here that is the boulevard face, as in the
  2025 drone photo.
- **Storeys and roofs.** OSM gives storeys for only 9 buildings; the list adds a few. The rest are
  guessed from their size, so a two-storey block may be drawn as one storey, or the other way round.
- **The Asogli Complex** has no outline in OSM; it stays where the map and the satellite put it.
- **The roundabout** moved 9 m further in, to OSM's ring road; the campus map drew it nearer the gate.
- **Tree species and where they stand** are guessed (groves from a noise pattern, rows along the campus
  roads), not mapped tree by tree. The satellite view would give the real canopy.
- **Street life.** Are there really vendors outside the west pedestrian gate, and which side of Poly Road
  are they on? The east side gets most of them here because the west side is lined with houses right at the
  road. Are the gutters open, and where are the poles and on which side? Photos from the street would settle
  these; nothing else needs to change but the rules in `STREET`.
- **Compound walls** are drawn round every town house with room for one. Some real houses will have none,
  some share walls with the neighbours, and gates may face a different way.
- **Acolatse Hall's annex.** The list calls the small block east of Acolatse Hall its annex; OSM names
  both "Acolatse Hall". Both carry that name here.
- **Townspeople.** How many, where and when are guesses (`CROWD` in `src/crowd.ts`): about 22 walking and 10
  sitting round you at any hour, everywhere. Real Poly Road is busier at the gate and at lecture changes, and
  quieter in the backstreets; the five Rocketbox outfits (suits, a footballer, a builder) are what was available,
  not what Ho wears. More avatars, and townspeople going into houses and shops, are next.
- **The modern buildings.** GCB's look comes from a design photo of a GCB branch, not of the HTU branch itself.
  Which side is its front, how tall is it, and does it have the ATM wall and the sign box? Zenith Bank, the Student
  Loan Office and the E-Library are guessed outright. Which other campus buildings (and town banks and offices)
  are glass-fronted? A photo of each settles it with one line in `layout.ts`.
- **Insides.** Every room is guessed. Photos would settle the most: a main entrance up close (steps, door
  frame, door type), a classroom block's corridor or balcony walkway, the inside of a classroom and a
  staircase, a window close up (frame, louvres, burglar bars), and the inside of a Poly Road shop or chop
  bar. Real campus blocks are likely entered from an open corridor, not straight into a classroom as here.

## Performance counter

The HUD shows FPS, the lowest FPS in the last 10 s, average and worst frame time, draw calls,
triangles, JS heap and the GPU name. It is measured from the real time between frames, so a pause
shows up as a big worst frame and a "stall" (any frame over 100 ms) instead of hiding.

The console gets a `[HoLife perf]` line every 5 s (worst frame and stalls over those 5 s; it adds
`TAB WAS HIDDEN` if the tab was in the background), and `[HoLife device]` once at start. In autowalk
mode it also logs `[HoLife collide]` every 5 s (violations — player inside something solid or
outside the world — must always be 0) and `[HoLife route] lap N complete`.

FPS is capped by the display's refresh rate (vsync). A steady FPS equal to the refresh rate means
the machine has headroom; the frame time only tells you something once FPS drops below it. Chrome also
slows a window it thinks is covered down to about 1 FPS. If the counter sits at 1 FPS with frames of
exactly 1000 ms, bring the window to the front.

## Tests

```
npm test          # Node's built-in test runner, no extra packages
npm run typecheck # TypeScript check of src/
```

- collision maths (walls from every side, sliding, corners, no tunnelling, world edge)
- angled outlines (walls.ts): stopping a radius short of a wall at 38°, sliding along it, no tunnelling
  with one huge step, the inside corner of an L, pushes off a wall never shoving into a box, a 20,000-step
  random walk among angled buildings
- colliders read from the scene (parents, rotation, instancing, non-solid parts ignored)
- FPS counter maths (a 2 s freeze must show up)
- autowalk steering
- the HTU scene: spawn is clear; the wall line is closed from end to end except at the four gate
  openings; every opening can be walked through; both crossings on the boulevard lead through to the
  paths on either side; the median and walls are split exactly at the crossings; the whole autowalk
  route, out to the halls, can be walked twice without getting stuck; a 20,000-step random walk never
  ends up inside anything or outside the world
- the follow camera: a building between the head and the camera blocks the view, one below the line of
  sight does not; it stops in front of a wall and rises over the head when backed right up to one; at 3,000
  random spots all over the campus, facing every way, it never ends up behind or inside a building
- the campus from OSM: every building on the footprint list has an OSM outline under it and is solid
  in the scene; named ones carry the list's name; storeys come from OSM, then the list, then size; OSM
  outlines are left out only where the hand-built scene already has that building (the auditorium, the
  gate canopy, the shops on Poly Road); walls face outwards; the pitch is where the list puts Ho Poly
  Park and has solid goalposts; no tree stands on a road, and every trunk is solid; grass grows on the lawns,
  weeds on bare earth, and nothing on roads or under buildings
- street life (Prototype 006): vendors line the gate walkway and Poly Road; no stall stands on a road, on the
  walkway or in a house, and each can be walked up to; the walkways stay open past stalls, poles and gutters;
  every compound wall misses roads, houses and other compounds, and every compound in the walkable world can
  be walked into through its gate; poles are solid; every seat sits on something solid, faces a sensible
  way and has room to stand up in front or behind
- the ways in: every floor is up on the plinth and most landings and steps read at their own height under a
  foot; at least 10 campus blocks have a corridor that can be walked along end to end and entered from its
  ends, with solid columns and a door into every room
- the insides (Prototype 007): at least 200 buildings can be entered; every front door can be walked through
  from the street; every room and every doorway inside can be reached from the door past the furniture
  (the fill crosses each doorway by really walking through it both ways); the walls are solid everywhere but
  the door; `indoors()` knows inside from out, through the doorway; there are 300+ seats indoors; no grass
  grows on a floor indoors
- the town (`tests/mirage.test.ts`): Mirage and Mawuli are where OSM has them; the road to Mirage, Sogakofe Road and
  Mawuli's way in, gate and all, can be walked; every driven road is open from end to end; the graded road is its
  2026 width with nothing on it; no trees or walls stand on a pitch
- moves borrowed from the Mixamo bundle: a jumping student stays upright from the push off to the landing
- townspeople: lanes run 0.9 m in from a road's edge on the walker's side; dead ends of the network are joined to
  the road beside them; the network mostly joins up and 98%+ of its lanes are clear; at five places round the
  world, a minute of crowd never puts anyone inside anything or indoors and keeps the walkers coming; walkers
  cover ground rather than stand stuck; people walk over to seats, sit, get up again, and never share a seat;
  leaving an area frees its seats; the player slides round people instead of through them

## Collision

Most solid things are axis-aligned boxes marked `userData.solid` where they are built, and
`src/colliders.ts` reads each one's ground rectangle from the mesh itself. Overhead parts (the gate
roof and vaults, balconies, roofs, awnings, tree crowns) are not solid. Round things (the stair
towers, the roundabout island) block with two crossed invisible boxes instead of their whole
bounding square. Against boxes the player is a 0.7 m square; movement is resolved one axis at a time,
which gives wall sliding, and each axis is swept so a big step cannot pass through a wall.

Buildings from OSM stand at every angle, so they are solid through their outlines instead
(`userData.solidRings`, read by `ringsFromScene`). `src/walls.ts` files every side of every outline in a
grid. After each box sweep it pushes the player, a circle of the same radius, back out of any side it
touches. Moves are cut into steps of half the radius, so the player's centre can never cross a side in
one step, and a step that would still end inside something is undone. The scattered tree trunks and
the goalposts are small rings too, so a thousand of them cost nothing in the box sweep.

## The camera

The camera follows from 9 m behind and 4.5 m up. Walls are drawn one-sided, so a camera behind or inside a
building would look straight through it. `src/occluders.ts` knows the outline and height of everything solid
that stands above head height. Each frame the camera checks the line from the player's head to where it
wants to be, and stops 0.6 m short of the first wall that line passes below the top of. If that leaves less
than 1.5 m, you have your back to a wall, so it rises over your head and looks down. It eases back out once
the view is clear.

Indoors (`world.indoors(x, z)` gives the floor and ceiling under a point, null outside) the camera stays
0.35 m under the ceiling, pulling in closer rather than poking through it. It never slips out through the
door while you are inside, or in while you are out, which would show the walls from behind, and its view
widens from 60° to 70° in the 3–5 m rooms, eased in as you step through the door. Walls inside are
occluders up to the ceiling, so it stops in front of partitions too. In a small room it can only be a metre or so
behind you, so it looks down over your shoulder.

## Files

- `src/main.ts` — renderer, lights, game loop, `?autowalk` and `?view=...`
- `src/world.ts` — puts the scene together; sky, haze, ground, hills; spawn point and autowalk route
- `src/scene/layout.ts` — every layout number, tagged [photo], [map], [osm], [list], [satellite] or [guess]
- `src/scene/geo.ts` — latitude/longitude to scene metres (toScene)
- `src/scene/osmData.ts` — building outlines, roads, the campus outline and the pitch from OSM (generated)
- `src/scene/osmTown.ts` — the same for the town out to Mawuli School and Mirage (generated)
- `src/scene/town.ts` — what else the town has: pitches, courts, name boards, Mawuli's gate, the spot at Mirage
- `src/scene/gate.ts` — gate, guard houses, boundary wall, planted island on the approach
- `src/scene/approach.ts` — Poly Road, Gbalave Street, Wudake Avenue, outside land and trees
- `src/scene/shops.ts` — shops along Poly Road and the procedural sign atlas
- `src/scene/wallKit.ts` — what every wall is made of: one material for paint, cement, block, shutters, tiles and sheets,
  with rain streaks and red earth at the foot; `quadBatch.ts` collects the quads that wear it
- `src/scene/realOpenings.ts` — windows, doors and burglar bars as built things, for the shops; `nearOpenings.ts` puts them
  on the houses nearest to the eye, over the pictures (`openings.ts`) every other house keeps
- `src/scene/sunShadows.ts` — the sun's shadows, drawn into one picture that is only redrawn when the player has moved on;
  `look.ts` grades the finished picture (contrast, warmth, edges)
- `src/scene/campus.ts` — paving, roads, the boulevard and its walls, roundabout, street lights, the
  front campus's trees, cars, benches, flag
- `src/scene/buildings.ts` — auditorium and F. O. Kwami Block, Asogli Complex
- `src/scene/automobile.ts` — the Automobile Department quarter: the department and its classroom, the HTU-JMTC
  Vehicle Service Centre, the Amatrol Lab block, the yard with its wall and hut, the forecourt, the taxi rank's canopy,
  the octagon's lantern, screens and court, and the campus wall down the west side
- `src/scene/footprints.ts` — every other building, from its OSM outline: walls, roofs, windows, doors,
  name boards, the octagon's central hall; which ones get an inside
- `src/scene/interiors.ts` — the insides (007): where the door goes, rooms and doorways, furniture
  (planInterior), drawing them (drawInterior), and the indoors lookup (Indoors)
- `src/scene/modern.ts` — the modern buildings: glass shopfronts, aluminium panels, fascia, canopy, ATMs, lit
  signs, bollards, forecourts and customers' cars (FACADES, frontBays, drawFacade)
- `src/scene/cars.ts` — car models lofted in code: saloon, hatchback, taxi, trotro, SUV, pickup (buildCars)
- `src/scene/entrances.ts` — the ways in: the plinth, the landing, step and canopy at each door, and the
  corridors along campus blocks (planned by interiors.ts, drawn by footprints.ts)
- `src/scene/grounds.ts` — OSM roads and paths, the campus lawn, the pitch, where trees go, the grass map
- `src/scene/nature.ts` — grass and earth textures (drawn in code, laid on in world space), the trees, wind
- `src/scene/grass.ts` — the grass tufts round the player, and the map of where grass grows
- `src/scene/street.ts` — street life (006): puts the vendors, gutters, poles and compounds together
- `src/scene/market.ts` — where the vendors go (planMarket) and what each stall is made of (buildMarket)
- `src/scene/compounds.ts` — compound walls, gates, polytanks and washing lines round the town houses
- `src/scene/props.ts` — umbrellas, plastic chairs, polytanks, smoke, washing and signboards
- `src/scene/kit.ts` — helpers for instanced boxes, flat patches, roofs, roads, railing walls, canvas
  textures, and places to sit (withSeats)
- `src/colliders.ts` — reads collision rectangles and outlines from solid meshes
- `src/collision.ts` — player-vs-box and world-edge collision (pure functions)
- `src/walls.ts` — player-vs-outline collision for anything at an angle
- `src/occluders.ts` — what the camera must stay in front of
- `src/autopilot.ts` — autowalk steering
- `src/frameStats.ts` — FPS counter maths
- `src/player.ts`, `src/camera.ts`, `src/hud.ts`, `src/input.ts` — character, follow camera, HUD, keyboard
- `src/locomotion.ts` — speeds, acceleration, turning (pure, shared by player/NPCs/network later)
- `src/seating.ts` — seats, sitting down and standing up
- `src/character.ts` — Rocketbox model with Idle/Walk/Run/Sprint/Sit, gait blending tied to ground speed
  (each model's own strides, so the women's walk keeps its feet planted too)
- `src/crowd.ts` — the townspeople (pure): the walking network from the roads, who walks where, sitting down and
  getting up, stepping round people, `slideRound` for the player
- `src/animals.ts` — the goats, hens and dogs (pure): which squares of the town have a herd, feeding, wandering,
  keeping out of the way of people and traffic. `src/animalsView.ts` draws them; `tools/build_animals.mjs` makes them.
- `src/crowdView.ts` — the townspeople's bodies: which models, pooling, clothing tints, animating only those in
  view and near (`CROWD_MODELS`)
- `public/models/*.glb` — the player (male_adult_12) and the five townspeople, Microsoft Rocketbox (MIT, see
  `LICENSE-Microsoft-Rocketbox.txt`), built outside this repo by HoLife-rocketbox-spike/tools/build_glb.py
- `src/scene/sky.ts` — the sky photo, the real sun over Ho at one moment, the light and the haze colour
- `src/scene/terrain.ts`, `terrainData.ts` — the real land round Ho out to 24 km (SRTM heights, Sentinel-2 colour)
- `src/scene/hills.ts`, `hillFit.ts`, `hillShader.ts`, `tools/hills_bake.ts` — the town's own hills; everything else is
  built on a level town at y = 0 and raised as it is drawn. Read `docs/hills.md` before adding to the town
- `src/scene/openings.ts` — which window and door each building gets, from the Blender atlas
- `src/scene/realProps.ts` — Poly Haven props baked into chunked meshes once they load
- `public/sky/`, `public/terrain/`, `public/textures/`, `public/models/props.glb` — the real assets, each folder
  with its CREDITS.md; `docs/assets.md` lists every asset and why it was chosen
- `tools/build_walls.py`, `tools/openings_glass.py` — pack the wall photos; put the sky in the window glass
- `tools/terrain_extract.py`, `tools/fetch_textures.py`, `tools/fetch_models.py`, `tools/hdr_sun.py` — fetch and
  prepare the real assets (resumable, md5-checked; downloads cached in `tools/.cache/`)
- `tools/blender/build_openings.py`, `tools/blender/build_props.py` — Blender 5.1 builds of the window and door
  atlas and the props atlas
- `tools/osm-extract.ts` — turns an OpenStreetMap download into `src/scene/osmData.ts`
- `tools/osm-town-extract.ts` — the same for `src/scene/osmTown.ts`, leaving out what `osmData.ts` already has
- `docs/reference/htu-footprints-2026-11-17.json` — the footprint list the campus was checked against
- `tests/` — the tests above
