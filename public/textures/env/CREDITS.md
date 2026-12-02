# Scoped environment maps

Two equirectangular EXRs from the user's 27–28 November 2026 downloads, shrunk by
`tools/build_27_28_assets.py hdris` from 2K to 512×256 half-float OpenEXR (about 1.5 MB each):

| File | Source | Used by |
| --- | --- | --- |
| `gardens-512.exr` | `C:\Users\Eugene\Downloads\pretoria_gardens_2k.exr` | The street props in shaded court- and yard-side edges (`street.ts` via `realProps.ts`). |
| `workshop-512.exr` | `C:\Users\Eugene\Downloads\university_workshop_2k.exr` | The Automobile Department quarter props (`automobile.ts` via `realProps.ts`). |

Licence: user's download; local prototype use only; no redistribution claim. The real Ho sky remains
`public/sky/kloofendal_48d_partly_cloudy_puresky_2k.hdr` and `scene.environment` stays unset; these maps are opt-in
materials only (`src/scene/scopedEnvironments.ts`) and fade with the time of day.
