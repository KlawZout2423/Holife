# Implementation plan — mobile game fixes

Design: `docs/superpowers/specs/2026-11-23-mobile-game-fixes-design.md`

## Steps

1. **Arrangement CSS** — `index.html`
   - Add a `@media (pointer: coarse), (max-width: 600px)` block using `env(safe-area-inset-*)`.
   - Move top-centre toasts clear of the minimap; move clock clear of the right-hand
     panel column; lift `#drive`/`#gait`/`#prompt` above the bottom button row.
   - Add a short-height landscape variant; keep tap targets ≥ 44 px.
   - Replace `hudEl.style.top = '160px'` in `src/main.ts` with a CSS class.

2. **Controls** — `src/ui/touch.ts`, `src/ui/social.ts`, `src/socialHub.ts`, `src/main.ts`,
   `src/lifeGame.ts`
   - `touch.ts`: faint bottom-left home ring; visible SPRINT toggle that ORs with the
     existing past-the-ring hold (`manualSprint` in `updateSprint`).
   - `social.ts`: add 🎮 Controls button + panel with Sit/Enter, Phone, Talk, Wave, Emote.
     Extend `SocialUIOptions` with optional `onInteract` / `onPhone`; buttons stop
     propagation and reuse the existing callbacks.
   - `socialHub.ts`: pass the two new callbacks through its constructor.
   - `lifeGame.ts`: expose `togglePhone()` on `LifeGame`.
   - `main.ts`: pass `() => controller.triggerInteract()` and `() => life?.togglePhone()`.

3. **Loading** — `src/ui/loading.ts`, `src/main.ts`
   - Shorten dismiss fade to ~120 ms + ~250 ms.
   - Fine-grained progress after world build and scene setup.
   - Dismiss on first rendered frame after a ~400 ms minimum; 8 s watchdog fallback.

4. **Fastness** — `src/settings.ts`, `src/main.ts`
   - `defaultSettings(touch, lowEnd = false)`; `detectLowEnd()` from
     `deviceMemory` / `hardwareConcurrency`. Tests' two-arg calls unchanged.
   - Pass detected tier from `getProfile()`.
   - Touch-only governor: 3 s warmup, 1.5 s spells, direct step to 0.75 below 25 FPS;
     desktop timings and `?dpr=` unchanged.

5. **Verify**
   - Browser check at 360×740 coarse viewport (portrait + landscape): layout, buttons,
     loading, no console errors.
   - `npm test`, `npm run typecheck`, `npm run build`.
   - Confirm Stage 1 screenshot files and renderer settings are untouched.

## Constraints
- No Stage 1 scene files, world layout, renderer tone mapping/exposure/DPR/fog,
  `qualityProfile()` profiles, story content or new assets.
