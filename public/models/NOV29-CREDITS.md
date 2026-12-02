# 29 November GLBs and UI sounds — local prototype ledger

All nineteen unique models below are the user’s download from `C:\Users\Eugene\Downloads` on 29 November 2026.
Every source GLB embeds `asset.copyright = "CC0 1.0, https://tevy.dev"` and no separate `LICENSE`, `README`,
`COPYING` or attribution file was bundled with the downloads. This ledger records the embedded metadata exactly;
it makes no broader redistribution claim.

Licence/status for every item here: **user’s download; local prototype use only; no redistribution claim.**

## Unique models baked into `29-nov-decor.glb`

| Family in the shipped GLB | Source filename |
| --- | --- |
| `apartmentBlock` | `apartment-block-v2-lod0.glb` |
| `billboardTower` | `billboard-tower-v2-lod0.glb` |
| `movingBoxes` | `cardboard-moving-boxes-v1-lod0.glb` |
| `cornerSofa` | `corner-sofa-v1-lod0.glb` |
| `drainChannel` | `covered-drain-channel-2-m-v1-lod0.glb` |
| `cubiclePod` | `cubicle-pod-v2-lod0.glb` |
| `doubleBed` | `double-bed-v1-lod0.glb` |
| `footballGoal` | `football-goal-v1-lod0.glb` |
| `footballPitch` | `football-pitch-v1-lod0.glb` |
| `glassShelter` | `glass-bus-shelter-v1-lod1.glb` |
| `groceryShelves` | `grocery-shelf-run-v2-lod0.glb` |
| `trafficSignal` | `horizontal-traffic-signal-v1-lod1.glb` |
| `newsstand` | `newsstand-kiosk-v1-lod0.glb` |
| `laserPrinter` | `office-laser-printer-v1-lod0.glb` |
| `produceDisplay` | `produce-display-v2-lod0.glb` |
| `rooftopCondensers` | `rooftop-condenser-pair-v1-lod0.glb` |
| `rooftopDish` | `rooftop-satellite-dish-large-v1-lod0.glb` |
| `storefront` | `storefront-module-v2-lod0.glb` |
| `wallClock` | `wall-clock-v1-lod0.glb` |

`glass-bus-shelter-v1-lod1 (1).glb` is byte-identical to `glass-bus-shelter-v1-lod1.glb`; it was hash-verified and
left unshipped, so the shelter appears once. The source files used `EXT_meshopt_compression` and
`KHR_texture_basisu`; both were decoded and baked offline. The shipped GLB has embedded buffers/images, one baked
material per family, no runtime decoder requirement and no external URI.

## UI sounds

| Clean public name | Source filename | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `public/audio/camera-accept.mp3` | `alexis_gaming_cam-accepter-1-394922.mp3` | 23,808 | `127824474FA719E49AEA25F33E4328D75CF22F592B00DD838D54C09E85A5C189` |
| `public/audio/notification-chime.mp3` | `universfield-new-notification-09-352705.mp3` | 36,864 | `D6A99E9D0721B7404B351AB5FAFF4AB3B79A061E3C383983640E007A81AE264F` |

The two MP3s are byte-for-byte copies of the Downloads originals, used as lazy optional one-shots over the existing
procedural Web Audio engine. No broader licence is asserted for them: **user’s download; local prototype use only;
no redistribution claim.**
