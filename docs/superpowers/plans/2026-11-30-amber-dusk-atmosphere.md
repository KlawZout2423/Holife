# Amber Dusk Atmosphere — implementation plan

Scope: the approved short design `docs/superpowers/specs/2026-11-30-amber-dusk-atmosphere-design.md`. Route 1 only: tune existing curves and lamp numbers. No new draw calls, lights, textures, shaders, post-processing, exposure changes or gameplay changes. Nothing is committed or pushed.

## Task 1 — RED tests

- `tests/dayclock.test.ts`
  - Add a dusk case: `lightAt(12).warm > 0.45` (currently ~0.32), `lightAt(0).sun > 0.08` (currently ~0.02), `lightAt(-4).photo > 0.28` (currently ~0.21).
  - Add a `DayClock` fog case at 17:30 (sun just up): assert the fog colour is warmer than the morning haze (`r > b`, currently `r < b`), while the existing 09:33 and 19:00 assertions still hold.
  - Keep the unchanged assertions: morning state, night floor, moon direction, `dayNightToggle`, `darknessAt`.
- `tests/nightLights.test.ts`
  - Assert street/campus `on[1] <= 0.36`, `shop.on[0] > street.on[1]`, and that the first street colour is warm (`r > b * 1.3`; currently cool blue-white).
  - Keep the existing ramp/order test: by 0.46 darkness all street lamps are on and not every porch is on.
- Run the three focused test files and confirm the new assertions fail before code changes.

## Task 2 — warm the day clock curves

`src/scene/dayclock.ts`:

- In `lightAt(elevation)`:
  - `warm = 1 - smooth(3, 22, elevation)` so amber begins higher up.
  - `sun = smooth(-3, 12, elevation)` so the weak low sun survives closer to the horizon.
  - `sky = CLOCK.night + (1 - CLOCK.night) * smooth(-10, 12, elevation)` for a longer twilight.
  - `photo = 0.1 + 0.9 * smooth(-10, 9, elevation)` (same 0.1 night floor, wider fade).
  - Leave `moon = smooth(0, 14, -elevation)` and `CLOCK` values unchanged.
- In `apply()`:
  - Tint the sky fill toward `CLOCK.moon` over a wider low-sun band: `1 - smooth(-8, 8, sun.elevation)` instead of `1 - smooth(-8, 4, ...)`.
  - Build the haze as `base.haze.lerp(CLOCK.low, 0.35 * l.warm * (1 - 0.7 * darkness)).multiplyScalar(l.photo)`; this keeps the 09:33 haze exactly as before, warms dusk, and fades the tint at full night.
  - Do not touch the scene background texture, `backgroundRotation`, environment levels, moon disc, terrain uniforms or `sky.ts`.

## Task 3 — bring the lamps on earlier and warmer

`src/scene/nightLights.ts`, `LAMP_KINDS` only:

- `street`: `on [0.24, 0.34]`, `colors [0xffd9a0, 0xfff1dc]`, `glow 2.8`, `pool 0.58`, `light 26`.
- `campus`: `on [0.24, 0.34]`, warm colours `[0xffd9a0, 0xffe7c2]`; same reach/pool/glow/light as street.
- `shop`: `on [0.36, 0.54]`; keep its cool fluorescent colours.
- `stall`: `on [0.42, 0.62]`; keep warm bulb colours.
- `globe`: `on [0.46, 0.64]`.
- `porch`: `on [0.52, 0.82]`; keep its colours and strength.
- Do not change lamp counts, positions, the two real lights, `planLamps`, the instanced pools/points, or any draw call.

## Task 4 — verification and report

- Run the focused tests, then `npm test`, `npm run typecheck`, `npm run build` and `git diff --check`.
- Try `?view=street&seed=42&time=17:20`, `17:45` and `19:00`, plus `?view=junction&seed=42`, if the in-app browser can now open pages; save or describe what is visible. If it still fails, state that plainly and do not claim a visual pass.
- Report the exact changed files and the before/after dusk values. Leave all changes uncommitted; do not reset, stash, commit or push anything.
