# Ho Life — Prototype 001

A tiny browser 3D test: ground, a road, a few low-poly buildings, a placeholder
character you can walk around, and a performance counter. No external assets.

## Run

```
npm run dev
```

Then open http://localhost:5173 in Chrome or Edge.

## Controls

- **W A S D** or **arrow keys** — walk
- **Shift** — run
- **Q / E** — turn the camera

## Benchmark mode

Open http://localhost:5173/?autowalk and the character walks a fixed route by itself
(same route every time), so FPS numbers can be compared between laptops.

The HUD shows FPS, the lowest 1-second FPS in the last 10 s, frame time, worst frame,
draw calls, triangles, JS heap and the GPU name. The same line is printed to the browser
console every 5 s as `[HoLife perf]`, and the GPU / screen details once as `[HoLife device]`.

FPS is capped by the display's refresh rate (vsync). A steady FPS equal to the refresh rate
means the machine has headroom; the frame time only tells you something once FPS drops below it.

## Files

- `src/main.ts` — renderer, lights, game loop
- `src/world.ts` — ground, road, buildings (one instanced mesh each)
- `src/player.ts` — placeholder character and movement
- `src/camera.ts` — third-person follow camera
- `src/hud.ts` — FPS / frame time / draw calls / JS heap counter (also logs to the console every 5 s)
- `src/input.ts` — keyboard state
