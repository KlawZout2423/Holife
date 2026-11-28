# Stage 1 visual comparison — Poly Road, z = 95–165

Same fixed `?view=` cameras on the in-app Chromium/ANGLE Intel HD 520 setup. Baseline captures were 1000×764;
the stage 1b captures came out 1140×840 because the browser pane changed size part-way through. Stage 1b was
resized to 1000×764 before the pixel differences below were measured, so those numbers are indicative, not exact.
**Please inspect the JPEGs side by side before accepting this stage** — I cannot view images.

| View | Stage | Mean RGB | Edge response | Mean pixel change vs baseline |
| --- | --- | --- | --- | --- |
| street | baseline | 97.8 / 95.9 / 101.9 | 4.16 | — |
| street | 1a | 98.8 / 97.3 / 103.5 | 4.27 | 2.0 / 2.1 / 2.4 |
| street | 1b | 101.0 / 99.8 / 106.3 | 4.45 | 14.1 / 13.8 / 13.9 |
| junction | baseline | 118.4 / 117.9 / 125.5 | 4.72 | — |
| junction | 1a | 118.5 / 118.2 / 125.8 | 4.77 | 1.1 / 1.0 / 1.1 |
| junction | 1b | 115.6 / 115.4 / 122.6 | 5.10 | 19.7 / 18.8 / 19.7 |
| photo | baseline | 99.5 / 104.8 / 107.6 | 4.72 | — |
| photo | 1a | 99.4 / 104.8 / 107.6 | 5.33 | 3.0 / 2.9 / 3.2 |
| photo | 1b | 100.9 / 106.3 / 109.0 | 5.56 | 17.9 / 17.1 / 16.3 |
| aerial | baseline | 105.5 / 111.9 / 98.3 | 6.33 | — |
| aerial | 1a | 105.5 / 111.8 / 98.2 | 6.31 | 1.1 / 1.1 / 1.1 |
| aerial | 1b | 107.1 / 113.8 / 99.4 | 6.61 | 18.8 / 17.8 / 16.9 |

The first Stage 1b attempt set the HDR as `scene.environment`. Three.js feeds that to Lambert materials too, which
lifted the whole town by roughly 20–30 RGB levels. It was replaced with an explicit env map on the opt-in Stage 1
materials only; the sky photo is still the PMREM source, but the rest of the world is unchanged. The numbers above
are after that correction.

## Performance gate, `?view=junction`

| Stage | Draw calls | Triangles | JS heap |
| --- | --- | --- | --- |
| Baseline | 154 | 306,866 | 186 MB |
| Stage 1a | 155 | 311,042 | 138 MB |
| Stage 1b | 156 | 311,140 | 167 MB |

+2 draw calls, +1.4% triangles, heap within GC noise. Gate was ≤ +6 calls, ≤ +25% triangles, ≤ +25 MB.

## What to look for

1. `stage1a-junction.jpeg` vs `baseline-junction.jpeg`: raised kerb blocks and drain grates along the gutter past
   the shops; the shop shutter jambs, lintels, damp course and roof edge; kiosk panel seams, hatch surround,
   counter lip and roof edge. Camera looks from z = 172 toward z = 40, so the section is in the middle distance.
2. `stage1a-street.jpeg` and `stage1a-photo.jpeg`: same details at ground level. `photo` must still show the HTU
   gate unchanged.
3. `stage1b-*.jpeg`: the same geometry now picks up restrained sky reflections on the street/shop/kiosk surfaces,
   and soft contact patches sit under the shopfronts and kiosks. Nothing should look glossy, blown out or dark.
4. Kekes: paint is less mirror-like, rubber/plastic matte, windows more transparent. This affects the whole fleet,
   since kekes are shared batched meshes.

All 290 tests, typecheck and build pass. If any of the above looks wrong, revert Stage 1b first (the material
envelope), then Stage 1a geometry, rather than changing the renderer or the world layout.

## Review of the images (holife-0e, 23 November 2026, evening)

Looked at every baseline / 1a / 1b pair, and in the running game.

- **Stage 1b drew the whole Poly Road shop strip pure black** (`stage1b-junction.jpeg`, the block left of the road;
  in the game every shop body, awning, shutter and the fruit stall). Cause: `stage1SurfaceMaterial()` asked for
  vertex colours (`vertexColors: true`, right for the merged street batch), but `shops.ts` used it on kit.ts
  `boxes()`, which are instanced meshes coloured per instance and have no `color` attribute, so WebGL fed the shader
  black. Fixed: `stage1SurfaceMaterial(side, roughness, envMapIntensity, instanced)`; shops.ts passes
  `instanced = true`. `tests/materials.test.ts` now fails on any mesh whose material wants vertex colours its
  geometry doesn't have (it listed exactly the ten shop meshes before the fix).
- After the fix (`stage1b-fixed-junction.jpeg`, `-street.jpeg`, `-shopfront.jpeg`, same 1000×764 @ 1.25 views):
  the strip is lit again, 156 draw calls (baseline 154), 311,058 triangles. The shutter jambs, lintels and damp
  course read at close range; the kiosk's panel seams and hatch surround read in `street`. The gate (`photo`) and
  `aerial` are unchanged, as intended.
- Honest size of the change: from the fixed cameras stage 1 is subtle. The shop block in `junction` is still a big
  flat lilac box, and the reflections are barely visible. The dated look comes from the plain boxes and flat colours
  more than from the materials, so a stage 2 that actually changes the picture would have to replace those
  facades (real photo textures or Blender models), not tune their materials further.
