# Ground Clutter 3D Models

From [Poly Haven](https://polyhaven.com), CC0 (public domain). Built by `tools/build_ground_clutter.mjs` from the 1K glTF
scans (raw scans archived in `source-assets/models/ground/`, which git ignores): every stone its own mesh, the grass sprigs
gathered into three round clumps. Drawn by `src/scene/groundClutter.ts`.

| File | Source Asset | Authors | What it is | Size |
| --- | --- | --- | --- | ---: |
| `stones.glb` | [Namaqualand Stones 01](https://polyhaven.com/a/namaqualand_stones_01) | Rico Cilliers | Five single stones, 7-15 cm, 260 triangles each | 169 KB |
| `bermuda.glb` | [Grass Bermuda 01](https://polyhaven.com/a/grass_bermuda_01) | Poly Haven | Three clumps of its sprigs, 241-713 triangles | 65 KB |
| `bermuda_alpha.jpg` | [Grass Bermuda 01](https://polyhaven.com/a/grass_bermuda_01), its Alpha map (1K, cut to 512) | Poly Haven | The blades' cut-out: the colour map has none | 35 KB |

`branches.glb` ([Dry Branches Medium 01](https://polyhaven.com/a/dry_branches_medium_01)) was taken out on 21 December
2026: the twigs read as black worms on the ground. It is kept in `tools/.cache/ground/`.
