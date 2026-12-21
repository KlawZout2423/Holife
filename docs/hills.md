# The hills

Ho is not flat. From the lowest walkable spot (the valley towards Mirage) to the highest (the hill at Mawuli School) is
about 57 m. This page says where the heights come from, how the town sits on them, and the rules to keep when you add
things.

## Adding things to the town

1. **Build level, at y = 0.** Seats, doors, collisions, jumps, everything in `src/` works on a level town. The hills are
   added as the picture is drawn: every vertex is raised by the height of the ground under it.
2. **After moving or adding roads or buildings, run `npm run hills`** (about two minutes) and commit
   `public/terrain/hills.bin`. `tests/hillsTown.test.ts` fails if the file no longer fits the town.
3. **A vertex shader written by hand** (`ShaderMaterial`) must include `<clipping_planes_pars_vertex>` and
   `<project_vertex>` and share `hillUniforms`, or it stays behind at y = 0. `dustView.ts` is the example. Built-in
   materials, with or without `onBeforeCompile`, need nothing.
4. **Anything long and low that loads after the town is built** (a wall or a path in a GLB) must be cut to the ground:
   only corners are raised, so it would go straight through a rise. Call `fitLate(root)` from `hillFit.ts` on it.
   Things a few metres across need nothing.
5. **Ask for the slope only where it is felt**: `rise(x, z)` and `climb(x, z, dx, dz)` in `hills.ts`. Both are 0 in a
   level town. Driving, walking speed, the camera and the name labels use them.

`?flat` turns the hills off, to compare. Without the file (the Node tests, or a failed download) the town is level too.

## Where the heights come from

`tools/hills_ground.py` writes `tools/hills/ground.json`, the bare ground every 16 m:

- **[copernicus]** Copernicus GLO-30, measured by radar from 2011 to 2015, and **[alos]** ALOS World 3D, from pairs of
  photographs taken from 2006 to 2011. Both are 30 m a pixel and see roofs and treetops as ground. The tool takes their
  average, less whatever stands up above its surroundings.
- **[icesat-2]** Checked against 281 points measured by NASA's laser satellite round Ho: half are within 0.5 m and nine
  in ten within 1.5 m. The older shuttle map (SRTM) is within 1.0 m and 2.7 m.
- **[photo]** HTU's own picture from the boulevard shows the auditorium's floor about 3 m below the walk and the Asogli
  block's about 6.5 m above the auditorium's. The maps say 6.1 m. Both buildings are held at those heights (`known` in
  `tools/hills_bake.ts`). To add another place whose height you can prove, put it in that list with its evidence.

Heights above the gate: Nogora Junction −4.7 m, Sogakofe Road T −0.8 m, the roundabout +2.8 m, Mawuli's gate +13.4 m,
Mawuli's field +30 m, behind campus −18 m, Mirage −16 m.

## How the town is fitted to them

The maps see nothing smaller than about 60 m, so straight on them every road would lean with the hillside and every floor
would slope. `tools/hills_bake.ts` does the earthworks the builders did. It lays the game's own roads, roofs and paving
over the bare ground and finds the smoothest ground close to it where:

- roads are level from side to side and climb evenly along their length,
- the ground under each building is level (long shop rows lean with their street),
- the banks between them are eased where they came out steep.

**[guess]** Where exactly each bank falls between a road and a house: no map is fine enough to show it.

## How it is drawn

| File | What it does |
| --- | --- |
| `src/scene/hills.ts` | The surface: flat triangles on a 2 m grid, small where the ground bends and large where it doesn't. Reads and writes `hills.bin`. |
| `src/scene/hillFit.ts` | Once, after the town is built: cuts roads, lawns and walls along the surface's triangles, and hangs the wires between their poles. |
| `src/scene/hillShader.ts` | Changes three.js's shared shader pieces so every vertex is raised, and raises the eye, the lamps and the tests of what is in view to match. |
| `src/scene/terrain.ts` | Joins the far land to the edge of the town's hills. |

The GPU's sum in `hillAt()` and `Hills.at()` must stay the same.
