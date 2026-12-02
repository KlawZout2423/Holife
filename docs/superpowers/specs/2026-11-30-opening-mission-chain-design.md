# Opening mission chain — design

## Outcome

A new player's first session follows one guided chain built from systems Ho Life already has:

1. **First job — bus run.** The transport office gives a run immediately after onboarding. Drive students to their stops, go through town, and bring the bus back to the park. Safe completion pays and unlocks the campus hand-off; failure returns you to the bus park to retry, not to a reset game.
2. **Student directions.** At the HTU gate, Senior Kwame (an existing student) points to the department/admissions unit while turning to the player and talking.
3. **Office.** The clerk sits in a small furnished admissions office — desk, chair, monitors, files, cabinet — rather than standing on bare ground. They answer with the model's existing Talk move and take the dues payment.
4. **Side notice.** Paying dues produces one calm notice sliding in from the side of the screen: classes start tomorrow. It does not use the phone or the centre toast column and is throttled.
5. **Room.** A student/agent then offers rooms. A modal lists grades and monthly prices; the player picks within their budget. The choice spends cash and records a lifestyle trait (`plain`, `comfortable`, `luxury`).
6. **Social.** The trait is shown on the player's badge locally and sent in the network state, so another player sees a small status on the remote nametag. Lifestyle nudges work by side notices, never by changing movement rules.

## Shape

- Pure rules stay in `src/firstDay.ts` (stage machine), `src/lifestyle.ts` (trait + room grades), and `src/network/protocol.ts` (cleaning).
- Browser wiring stays in `src/firstDayGame.ts`, `src/ui/sideNotice.ts`, `src/ui/roomModal.ts`, and small hook points in `src/busLineGame.ts`, `src/main.ts`, `src/housingGame.ts`, `src/crowd.ts`, `src/network/client.ts` and `src/network/remotePlayer.ts`. The office is the already-furnished Ho Living agency in `src/scene/showroom.ts`, borrowed through `deskOfficer` rather than rebuilt.
- No new dependencies, assets, bus route, fourth shop, trade kind, collider, or config change.
- No edits to `src/scene/layout.ts`, `src/scene/approach.ts`, `src/scene/grounds.ts`, bus routes, gate/boundary walls, or ground extents.
- No commit, push, install, config/env change, or retry of the earlier failed push.

## Acceptance

- Tests cover: bus run → directions → office → dues → class notice → room choice; dues affordability; retry after a failed bus run; room grades and lifestyle persistence; side-notice throttling; clean lifestyle in network state.
- Focused suites plus full `npm test`, `npm run typecheck`, `npm run build`, and `git diff --check` are run. Tests are extended, not weakened.
- The game remains runnable with `?nocrowd`, `?debug`, `?autowalk`, and offline; every new UI hook is optional and non-fatal.

## Non-goals for this slice

- New adult NPC model, full campus-wide office interiors, new audio samples, new animation asset, real Rapier dependency, or restoring the unavailable pre-change browser budget baseline.
