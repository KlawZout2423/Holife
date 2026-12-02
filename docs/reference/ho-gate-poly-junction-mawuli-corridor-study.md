# Ho Gate -> Poly Junction -> Mawuli Schools Corridor Study

**Date:** 2026-12-01  
**Status:** Desktop study from repo/game data + public web sources. **Not survey-grade / not for construction setout.**

## 1) Scope and interpretation

Requested corridor: **HTU Ho Main Gate -> Poly Junction -> slope/curve to Mawuli Schools**, for construction planning context.

| Term | Interpretation used | Confidence | Notes |
|---|---|---:|---|
| Ho Gate | HTU Main Gate anchor in game geo model | High | `src/scene/geo.ts` anchor `lat 6.59192, lon 0.46995`, scene `(0,1.5)`. |
| Poly Junction | Nogora Junction / Poly Road junction in model | Medium | Codebase names it `Nogora Junction` at `APPROACH.junction (7.3,156.9)` (`src/scene/layout.ts`). In Ho this is commonly the Poly Junction/Nogora Junction area; confirm locally. |
| Poly Road | `APPROACH.road` Poly Street centerline | High (model) | `src/scene/layout.ts`, `src/scene/approach.ts`, `src/busRoute.ts`. |
| Mawuli Schools | Mawuli School / Mawuli SHS, Ho | Medium | Web coords vary by source; see Section 2. The modeled Poly Road passes through the Mawuli area around scene `z~780-820`. |

## 2) Sources

### Repo / model sources
- `src/scene/geo.ts` - WGS84 to scene conversion, gate anchor, bearing.
- `src/scene/layout.ts` - `APPROACH.road`, `APPROACH.junction`, `BOUNDS`.
- `src/busRoute.ts` - bus line path along Gbalave/East Rd/Poly Rd.
- `src/scene/terrain.ts`, `src/scene/terrainData.ts`, `public/terrain/ho-heights.bin` - SRTM-derived macro terrain.
- `src/scene/terrainField.ts` - local graded prototype only for Gbalave Street East; **Poly Road north is not locally graded in this module**.
- `tools/terrain_extract.py` - terrain extraction pipeline (SRTM Terrarium + Sentinel-2).
- Generated profile sample: `docs/reference/ho-gate-poly-mawuli-profile.csv`.

### Public/web sources (accessed 2026-12-01)
- Mawuli School location (Mapcarta/OSM): 6.59662N, 0.47537E. <https://mapcarta.com/W270507423>
- Mawuli School location (Google Maps place): 6.5979261N, 0.4741526E. <https://www.google.com/maps/place?q=place_id:ChIJK7XpaWslJxAR9NU6OC_iTYU>
- HTU location (Mapcarta/OSM): 6.58897N, 0.46673E. <https://mapcarta.com/W267256450>
- Ho Municipal Assembly notice: temporary diversion HTU Junction to Nogora Junction due caved-in culvert (June 17, 2026). <https://www.hma.gov.gh/notice-of-road-diversion/>
- Modern Ghana report: same closure/diversion, HTU main entrance off Rev Trost Street closed 17 Jun-17 Jul 2026; HTU Junction-Nogora Junction diversion. <https://www.modernghana.com/news/1503363/urban-roads-ho-assembly-announce-alternative-rout.html>
- GNA: collapsed bridge on Nogora-HTU road (June 10, 2026). <https://gna.org.gh/2026/06/collapsed-bridge-on-htu-road-raises-safety-concerns>
- GNA: slow pace of rehabilitation on HTU collapsed road bridge (Sept 10, 2026). <https://gna.org.gh/2026/09/htu-bridge-collapse-residents-students-decry-slow-pace-of-work/>

## 3) Coordinate reconciliation

Converted web coordinates to scene coords using `geo.ts` formula (same anchor/bearing as codebase).

| Point | WGS84 | Scene (x,z) | Dist from gate anchor | Notes |
|---|---:|---:|---:|---|
| HTU Gate anchor | 6.59192, 0.46995 | (0.0, 1.5) | 0 m | Model anchor. |
| Nogora/Poly Junction | model point | (7.3, 156.9) | ~156 m along road axis | Model junction. |
| Mawuli School (Mapcarta) | 6.59662, 0.47537 | (-152.3, 780.1) | ~793 m | Projects ~180 m left of modeled Poly Rd centerline. |
| Mawuli School (Google) | 6.5979261, 0.4741526 | (42.7, 811.0) | ~811 m | Projects ~14 m right of modeled Poly Rd centerline. |
| UHAS gate | 6.603266, 0.475854 | (258.0, 1392.2) | ~1414 m | Existing model landmark. |

**Implication:** the exact Mawuli SHS access point relative to Poly Road must be field-confirmed. The Google point is close to the modeled Poly Road corridor; the Mapcarta/OSM point is significantly offset, indicating source/feature-centroid differences or a different access alignment.

## 4) Alignment / curve study (model polyline)

### Poly Road model vertices (`APPROACH.road`)

| Vertex | Scene (x,z) | Cumulative from merge (m) | Segment length (m) | Scene bearing |
|---|---:|---:|---:|---:|
| P0 Gate merge | (0,54) | 0.0 | - | - |
| P1 Nogora Jn | (7.3,156.9) | 103.2 | 103.2 | 4.1° |
| P2 | (10.2,262.4) | 208.7 | 105.5 | 1.6° |
| P3 | (15.5,421.2) | 367.6 | 158.9 | 1.9° |
| P4 Mirage area | (18.1,500) | 446.4 | 78.8 | 1.9° |
| P5 UHAS Jn | (41.5,1200) | 1146.8 | 700.4 | 1.9° |

### Curvature at modeled vertices (3-point circle approximation)

| Vertex | Deflection | Approx radius | Assessment |
|---|---:|---:|---|
| P1 Nogora Jn | ~2.48° | ~2,408 m | Very gentle bend. |
| P2 | ~-0.34° | ~22,479 m | Essentially tangent. |
| P3 | ~0.02° | very large | Effectively straight. |
| P4 | ~-0.02° | very large | Effectively straight. |

**Conclusion:** the current modeled Poly Road is nearly straight after Nogora. Real-world curvature, lane width, shoulder, and junction geometry must be surveyed; do not use this as geometric design.

## 5) Longitudinal slope/profile (SRTM-derived, coarse)

Source: sampled `public/terrain/ho-heights.bin` along `APPROACH.road` centerline. Elevations are **meters above gate base** (scene y=0 reference), not finished road level. SRTM is coarse (~30 m source, resampled); expect smoothing and local error.

### Key stations

| Station | Chainage from merge (m) | Scene (x,z) | Elev (m) | Grade from prev key | Comment |
|---|---:|---:|---:|---:|---|
| Gate merge | 0 | (0.0,54.0) | -2.43 | - | Start of Poly Road in model. |
| Nogora / Poly Junction | 103.2 | (7.3,156.9) | -4.00 | -1.52% avg | Local low/sag near junction. |
| Post-junction | 208.7 | (10.2,262.4) | -1.93 | +1.96% avg | Climb begins. |
| Mid corridor | 367.6 | (15.5,421.2) | +3.13 | +3.19% avg | Above gate level. |
| Mirage area | 446.4 | (18.1,500.0) | +6.39 | +4.14% avg | Sustained climb. |
| Mawuli approach (Google proj. nearest) | ~758 | (28.5,811.0) | +24.60 | ~+5.84% avg from Mirage | High ground near Mawuli SHS area. |
| UHAS junction | 1146.8 | (41.5,1200.0) | +28.67 | +1.05% avg from Mawuli | Plateaus. |

### Observed grade bands (10 m sampling, see CSV)

| Band (scene z approx.) | Typical grade | Risk / note |
|---|---:|---|
| z 54-130 | -3.1% to -2.1% | Mild descent into junction sag. |
| z 130-170 | ~+1.3% | Recovery out of sag. |
| z 170-420 | +1.1% to +3.5% | Moderate climb. |
| z 420-560 | +4.1% to +9.6% | **Steepest observed band**; verify with survey. |
| z 560-830 | +2.5% to +5.7% | Rolling climb to Mawuli area. |
| z 830-1200 | ~0.2% to +2.6% | Eases to plateau. |

**Design implication:** if SRTM pattern is directionally right, the corridor from Poly Junction toward Mawuli includes a sustained uphill with a potentially steep middle band. For construction, obtain ground survey and check against Ghana road geometric standards (speed class, stopping sight distance, drainage, heavy-vehicle climbing performance).

## 6) Cross-section / side-slope (SRTM quick check)

Sampled perpendicular offsets at key stations (positive = model right of travel, coarse):

| Station | -20 m | -10 m | 0 m CL | +10 m | +20 m | Note |
|---|---:|---:|---:|---:|---:|---|
| Gate merge | -3.89 | -3.20 | -2.43 | -1.65 | -0.87 | Falls to left, rises to right. |
| Nogora Jn | -5.01 | -4.51 | -4.00 | -3.50 | -3.00 | Similar cross-fall tendency. |
| Mawuli area | 24.08 | 24.34 | 24.60 | 24.86 | 25.12 | Mild cross-fall; near ridge/high ground. |
| UHAS Jn | 27.49 | 28.08 | 28.67 | 29.25 | 29.84 | Mild cross-fall. |

Use only as terrain context; actual road crossfall/superelevation requires design survey.

## 7) Recent construction / condition signals (public reports)

| Date | Location | Reported issue/work | Source | Relevance to requested corridor |
|---|---|---|---|---|
| 2026-06-10 | Nogora-HTU road bridge | Section of bridge collapsed; safety risk | GNA | **High** - directly on HTU/Nogora access near corridor start. |
| 2026-06-17 | HTU Junction to Nogora Junction | Temporary diversion; culvert caved in; repair/reconstruction | Ho Municipal Assembly, Modern Ghana | **High** - corridor start segment affected. |
| 2026-06-17 to 2026-07-17 (announced) | HTU Main Entrance off Rev Trost St | Complete closure for urgent repairs; SSNIT Flats-Poly Link/Volta Vicharles Hotel Rd alternative | Modern Ghana / Urban Roads | **Medium** - affects gate access, not Poly Road northbound mainline itself. |
| 2026-09-10 | HTU collapsed road bridge | Residents/students decried slow pace of rehabilitation | GNA | **High** - indicates repair may have been prolonged; verify current status on site. |

### 7a) Nogora–HTU bridge / culvert node (corridor start)

This is the most material recent infrastructure issue found on the requested corridor's start segment.

- **2026-06-09/10 (GNA):** A section of a bridge on the **Nogora–Ho Technical University (HTU) road** collapsed. It is on the main access road to HTU main entrance, frequently used by students/staff/residents. Ho Municipal NADMO Director (Mr. Christian Youngs) warned commuters to exercise caution. GNA reported calls for urgent assessment/rehabilitation by Department of Urban Roads, Ho Municipal Assembly, and stakeholders. Source: <https://gna.org.gh/2026/06/collapsed-bridge-on-htu-road-raises-safety-concerns>
- **2026-06-17 (Ho Municipal Assembly):** Temporary road diversion **from HTU Junction to Nogora Junction** due to ongoing construction works on a **culvert that has caved in** along the route. Advised motorists to follow designated alternative routes and traffic management directions. Source: <https://www.hma.gov.gh/notice-of-road-diversion/>
- **2026-06-17 (Modern Ghana / Evans Attah Akangla):** Reported both the HTU main entrance closure (off Rev Trost St, 17 Jun–17 Jul 2026, Department of Urban Roads) and the HTU Junction–Nogora Junction diversion for caved-in culvert repair/reconstruction (Ho Municipal Assembly). Alternative for main entrance: SSNIT Flats–Poly Link Road / Volta Vicharles Hotel Road. Source: <https://www.modernghana.com/news/1503363/urban-roads-ho-assembly-announce-alternative-rout.html>
- **2026-09-10 (GNA):** Residents, students, business owners, and tricycle operators decried slow pace of rehabilitation on HTU collapsed road bridge; reported longer detours, lost business, and calls for Ho Municipal Assembly/relevant road authorities to expedite works. Source: <https://gna.org.gh/2026/09/htu-bridge-collapse-residents-students-decry-slow-pace-of-work/>

**Planning interpretation:** The reports describe the same general HTU–Nogora access problem area (bridge/caved-in culvert). Public sources do not provide precise coordinates, structure type, span, invert, design load, or completion status. For construction planning, treat this as an **active/uncertain tie-in and traffic-management constraint** at corridor start; obtain as-built/damage assessment, current completion status, and drainage design from Ho Municipal Assembly / Urban Roads / NADMO before final alignment/level decisions.

**No confirmed major recent reconstruction found in searched public sources specifically for Poly Road north of Nogora Junction to Mawuli School/UHAS.** This is an absence-of-evidence result from quick web search, not proof of no works. Verify with GHA/Ho Municipal Urban Roads/Department of Feeder Roads and site inspection.

## 8) Risks / unknowns for construction planning

1. **Survey gap:** no topo, ROW, utility, drainage, or geotech data in repo. SRTM cannot replace survey.
2. **Alignment uncertainty:** modeled Poly Road is simplified/near-straight; real curvature and junction geometry may differ.
3. **Mawuli endpoint ambiguity:** two public coordinates disagree materially in lateral offset. Confirm exact school gate/access road.
4. **Active/adjacent repair zone:** HTU-Nogora culvert/bridge repairs (2026 reports) may affect staging, traffic management, tie-in levels, and drainage outfall assumptions at corridor start. Treat as a confirmed constraint until current as-built/completion status is obtained.
5. **Drainage:** sag near Nogora and steep mid-bands suggest careful stormwater/cross-drainage design.
6. **Model limitation:** `terrainField.ts` grades only Gbalave East; do not infer current game terrain as engineering profile for Poly Road.

## 9) Recommended next deliverables (if you want me to continue)

- **Field-confirmed corridor map:** pick exact Poly Junction node and Mawuli School gate(s), then trace actual road centerline (OSM + satellite + GPX).
- **Engineering profile pack:** stationing, existing ground, proposed grade, vertical curves, earthwork estimate bands - requires survey/DEM.
- **Cross-sections:** at 20-25 m intervals through junction, steep band, and Mawuli frontage.
- **Construction constraints memo:** traffic diversion plan, culvert/bridge tie-ins, drainage outfalls, utilities, ROW.

## 10) Files produced

- `docs/reference/ho-gate-poly-junction-mawuli-corridor-study.md` (this report)
- `docs/reference/ho-gate-poly-mawuli-profile.csv` (10 m sampled SRTM profile along modeled Poly Road)