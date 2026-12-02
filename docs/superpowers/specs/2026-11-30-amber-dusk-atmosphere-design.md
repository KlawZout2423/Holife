# Amber Dusk Atmosphere — short design

## Intent and why

Ho already has a real clock, a photographed sky, moonlight, fog and lamps that come on at dusk, but the transition still reads as "daylight fading" rather than a city settling into evening. The player chose the **amber dusk** direction: warmer low sunlight, cooler shadows, lamps arriving earlier, and haze that catches the last light. This is atmosphere, not new geometry: it should make the existing world feel lived-in without undoing the realism and performance work.

## Goals

- Give the 17:00–19:00 window a visible amber-blue contrast: low orange sun, blue-ish sky fill, warm haze.
- Bring the street lamps on a little earlier and warm their glow, so the town lights up while the sun is still just above the horizon.
- Keep the opening 09:33 morning **exactly** as it is today; all new colour appears only as the sun drops.
- Change only numbers/curves in existing code. No new draw calls, lights, textures, shaders, post-processing or URIs.

## Non-goals and anti-goals

- No camera, UI, gameplay, crowd-routine, traffic, mission, seat, collider or model changes.
- No trees, props, static decor, avatars, bikes, cars or bus changes.
- No real shadows, bloom pass, full-screen overlay, or changed exposure/AA/DPR in `main.ts`.
- Do not make night so bright that it stops feeling like night, or dusk so orange that the photographed sky and the new hero assets look fake.

## Constraints

- The renderer targets an Intel HD 520. Hundreds of lamps are already batched into two glow draws and one pool draw, with only two real lights; that structure must not change.
- The earlier visual-realism spec rejected post-processing and heavy shadows. This change stays inside the existing lighting/fog/lamp systems.
- Performance gate remains **≤ +6 draw calls, ≤ +35% triangles, ≤ +25 MB heap** against the fixed-view baseline. This work should add **0** draw calls.
- The in-app browser failed to open pages in the previous session. If it still cannot, report the missing fixed-view screenshots instead of claiming a visual pass.

## Approaches considered

1. **Curve tune (chosen).** Alter the existing `lightAt` curves in `src/scene/dayclock.ts`, tint the fog toward the warm low-sun colour there, and adjust the lamp thresholds/colours in `src/scene/nightLights.ts`. Cheapest, reversible, and keeps the HD 520 shaders untouched. This is what the player picked as "A".
2. **Exposure grade.** Also animate `renderer.toneMappingExposure` through dusk. More filmic, but it brightens the whole frame and can blow out highlights; it needs screenshot comparison before it can be trusted.
3. **Mood layer.** Add a full-screen haze/flare overlay and much stronger lamp bloom. Most "GTA" punch, but it breaks the no-post-processing rule and costs extra overdraw, so it was rejected.

## Decided how

- `src/scene/dayclock.ts`: widen the dusk ramps so warmth begins a little higher up, the weak low sun survives longer near the horizon, and the sky photo/haze fade over a longer twilight. Keep the night floor (`CLOCK.night`), moon behaviour, 09:33 morning state and `?time=` / `?timerate=` API unchanged.
- In `DayClock.apply()`, tint the existing fog colour toward `CLOCK.low` in proportion to the warm factor and fade that tint out as full night arrives; do not change `src/scene/sky.ts` or load a new sky.
- `src/scene/nightLights.ts`: lower the "on" darkness for street/campus lamps first, then shops, stalls, globes and porches, preserving the one-by-one order and the test that porches are not all on at 0.46 darkness. Warm the street/campus lamp colours toward sodium amber and very slightly raise their glow/pool strength. Keep the same two real lights and the same three batched draws.
- Leave `src/main.ts`, `src/scene/sky.ts`, terrain shaders, all GLBs, and every gameplay system alone.

## Left to the builder

- Exact curve constants and lamp numbers, chosen within the ranges above and checked against `tests/dayclock.test.ts` and `tests/nightLights.test.ts`.
- Update those tests so they assert the new dusk warmth and earlier lamp order while still pinning the unchanged morning and night.
- Capture `?view=street&seed=42` and `?view=junction&seed=42` at `time=17:20`, `17:45` and `19:00` if the browser works, and compare with the current look by eye.
- Run focused tests, `npm test`, `npm run typecheck`, `npm run build` and `git diff --check`. Report measured draw calls/triangles/heap only if they can actually be captured.
