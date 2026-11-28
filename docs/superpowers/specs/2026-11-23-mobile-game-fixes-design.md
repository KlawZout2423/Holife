# Ho Life — mobile game fixes (design)

**Date:** 2026-11-23
**Approach:** Surgical patch, chosen by the user.

## Goal

Make Ho Life playable and comfortable on a phone. Fix four things the user named:
**arrangement** (HUD/panel layout), **controls buttons**, **loading**, and **fastness**
(runtime speed). This is separate from the life-sim/story work other agents are doing.

## Scope

### In
- `index.html` — mobile CSS overrides (safe-area, portrait/landscape, overlaps).
- `src/ui/touch.ts` — joystick discoverability and an explicit sprint control.
- `src/ui/social.ts` — extend the existing mobile button column with a **Controls** button
  and the missing action buttons. Reuse the module's existing safe-area CSS conventions.
- `src/ui/loading.ts`, `src/main.ts` — staged progress, first-frame dismiss, hang timeout,
  shorter fade.
- `src/settings.ts`, `src/main.ts` — device-tier default quality, faster DPR governor on touch.

### Out (hard constraints)
- No renderer tone-mapping/exposure/AA/DPR/fog changes; no `src/settings.ts` quality
  **profile** changes (`qualityProfile()` stays as-is).
- No Stage 1 scene files, world layout, colliders, ground heights or fixed views.
- No story/life-sim content; no new engine, UI framework or assets.
- No global lighting/material changes. Desktop behaviour must stay identical.

## Decisions

1. **Patch in place.** Extend the existing CSS/button/loading/settings modules, not a new
   mobile UI framework. `social.ts` already uses `env(safe-area-inset-*)` and a
   `@media (max-height: 480px)` rule; those become the pattern, not a parallel system.
2. **Controls are a reveal, not a replacement.** A single thumb-sized **Controls** (🎮)
   button toggles a compact panel of tappable actions. Movement stays the floating
   joystick; camera stays the right-half drag.
3. **Reuse existing action callbacks.** The new buttons call the same code paths as
   `KeyF`/`KeyP`/`KeyV`/`KeyG`/`Digit1-6` (exported small action methods where needed),
   rather than synthesizing keyboard events.
4. **Loading ends on the first rendered frame** (with a short minimum display), not on
   the avatar download. The capsule stays visible until the avatar swaps in. A timeout
   guarantees the overlay can never hang the game.
5. **Device tier is additive.** `defaultSettings(touch, lowEnd?)` keeps today's default
   when `lowEnd` is omitted (so tests and desktop are unchanged); `main.ts` passes the
   detected tier. The DPR governor uses shorter timings only on touch.

## Changes

### Arrangement
- Add a `@media (pointer: coarse)` / narrow-viewport block in `index.html` that:
  - uses `env(safe-area-inset-*)` for HUD/minimap/clock/toasts/panels;
  - moves the top-centre toasts below the minimap and the clock out of the right-panel
    column so nothing overlaps on a ~360 px portrait screen;
  - lifts `#drive`, `#gait` and `#prompt` above the bottom button row;
  - adds a landscape/short-height variant that compacts panels and hides non-essential
    hints;
  - keeps every tappable target at least 44×44 px.
- Replace the hard-coded `hudEl.style.top = '160px'` in `main.ts` with a CSS class so the
  debug HUD also respects safe areas.

### Controls buttons
- `touch.ts`: show a faint fixed joystick home ring at bottom-left so the gesture is
  discoverable; keep the floating active ring. Add a visible **SPRINT** button next to
  it that toggles the same sprint state, so the hidden 200 ms past-the-ring gesture is
  no longer the only way to sprint.
- `social.ts`: add a **Controls** (🎮) button to the existing bottom-right column. It
  toggles a small panel with tappable **Sit / Enter (F)**, **Phone (P)**, **Talk (V)**,
  **Wave (G)** and **Emote (1–6)** buttons. Buttons stop propagation so they never feed
  the canvas look-drag.
- Wire each button to the existing action callback (see Decision 3).

### Loading
- `loading.ts`: reduce the dismiss fade to ~120 ms + ~250 ms; keep the existing API.
- `main.ts`: set fine-grained progress around world/scene construction; dismiss after the
  first rendered frame with a ~400 ms minimum display; add an ~8 s watchdog that
  dismisses and falls back to the capsule if the avatar has not loaded. Keep the avatar
  load running in the background.

### Fastness
- `settings.ts`: add `lowEnd` detection (e.g. `navigator.deviceMemory` ≤ 4 GB or
  `hardwareConcurrency` ≤ 4 on a touch device) and pass it into `defaultSettings`.
  Phone default becomes `low` on detected low-end hardware, otherwise today's `medium`.
- `main.ts` governor: on touch only, shorten warmup from 8 s to ~3 s and the slow-spell
  from 2 s to ~1.5 s; allow one direct step to 0.75 when FPS < 25. Keep the never-step-up
  rule, `?dpr=` override and desktop timings unchanged.

## Acceptance criteria
- At a simulated coarse 360×740 viewport, no HUD element overlaps another; all tap
  targets ≥ 44 px; safe-area insets are respected in portrait and landscape.
- The Controls panel opens/closes and every button triggers the same action as its key;
  the sprint button works without the hidden gesture.
- The loading overlay clears on first frame (or within the timeout), never hangs, and
  fades in ≤ 400 ms.
- A detected low-end phone starts on `low`; the governor reacts within ~5 s. Desktop
  quality, timings and Stage 1 screenshots are unchanged.
- `npm test`, `npm run typecheck`, `npm run build` all pass.
- Human visual check of `docs/visual-review/` for Stage 1 remains a separate sign-off.

## Risks
- Action callbacks are spread across `player.ts`, `lifeGame.ts` and `social.ts`; the
  buttons must share those callbacks, not duplicate key handling, or desktop/mobile will
  drift.
- Over-aggressive CSS could hide mission or ride prompts; the layout changes are
  media-query-scoped and must be checked in the browser.
- The first-frame dismiss must not break onboarding, which currently waits for the
  avatar. Verify both flows in the browser.
