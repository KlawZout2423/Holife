// The keke fares in the game: the stops at the world's named places, the wallet, the passengers from the crowd, and
// what's on screen. main.ts makes it once (createFares) and calls update() each frame after the kekes have moved.
import type * as THREE from 'three';
import { overlapsAny } from './collision.ts';
import type { Crowd } from './crowd.ts';
import { CROWD_MODELS } from './crowdView.ts';
import { crowdRiders } from './crowdRiders.ts';
import { FareJob, fareStops, type DrivenKeke, type FareEvent, type FareStop } from './fares.ts';
import { allRoads } from './scene/grounds.ts';
import { APPROACH } from './scene/layout.ts';
import { boardingOf } from './seating.ts';
import { browserStorage } from './settings.ts';
import { FaresView, fareLine } from './ui/fares.ts';
import { campusMapData, type MapPlace } from './ui/mapData.ts';
import type { Minimap } from './ui/minimap.ts';
import { Wallet } from './wallet.ts';
import type { WorldInfo } from './world.ts';

/** Half a keke's width and a bit (m): a stop must have this much clear round it. */
const KEKE_CLEAR = 1.0;

/**
 * The stops: one by the road at each named place in the walkable world (the minimap's places), and Nogora Junction
 * on Poly Road, where a keke can stand clear of everything and outdoors.
 */
export function worldFareStops(world: WorldInfo, places: readonly MapPlace[] = campusMapData().places): FareStop[] {
  const b = world.bounds;
  const inside = (x: number, z: number, m: number) => x > b.minX + m && x < b.maxX - m && z > b.minZ + m && z < b.maxZ - m;
  const fits = (x: number, z: number) =>
    inside(x, z, 3) && !overlapsAny(x, z, KEKE_CLEAR, world.colliders) && !world.walls.overlaps(x, z, KEKE_CLEAR) && world.indoors(x, z) === null;
  // [osm] Nogora Junction is the middle point of Poly Road's line (layout.ts APPROACH.road; the minimap puts it at
  // the far end, out of the world). Its stop goes on the east side, by the shops: the "place" is put a little east.
  const [jx, jz] = APPROACH.road[1];
  const named = [...places.filter((p) => inside(p.x, p.z, 0) && p.name !== 'Nogora Junction'), { name: 'Nogora Junction', x: jx + 12, z: jz }];
  return fareStops(named, allRoads(), fits);
}

/**
 * Whether crowd body `m` is a woman's (crowdView.ts CROWD_MODELS: its `female` flag, or "woman" in who it is), so the
 * names fit.
 */
export function isFemaleModel(m: number): boolean {
  const e = CROWD_MODELS[m] as { who?: string; female?: boolean } | undefined;
  return e?.female ?? /woman/i.test(e?.who ?? '');
}

export interface FaresGame {
  readonly wallet: Wallet;
  readonly job: FareJob;
  /** The stops (one at each named place). */
  readonly stops: readonly FareStop[];
  /** What happened in the last update (the missions watch for rides asked for on the phone). */
  readonly events: readonly FareEvent[];
  /** Puts the money on screen again (after it's been spent elsewhere). */
  showMoney(): void;
  /** One frame, after the kekes have moved: `me` is where the player is. */
  update(dt: number, me: { x: number; z: number }): void;
}

/** The fares, or null in a world without kekes or townspeople (?nocrowd, the fixed views). Browser only. */
export function createFares(opts: { scene: THREE.Scene; world: WorldInfo; crowd: Crowd | null; minimap: Minimap | null; seed?: number }): FaresGame | null {
  const { scene, world, crowd, minimap } = opts;
  const fleet = world.kekes;
  if (!crowd || !fleet || !fleet.spots.length) return null;
  const wallet = new Wallet(browserStorage());
  const riders = crowdRiders(crowd, isFemaleModel);
  const stops = worldFareStops(world);
  const job = new FareJob({ stops, riders, wallet, seed: opts.seed });
  const view = new FaresView(scene);
  view.money(wallet);
  // Whoever spends or pays (dues, rent, a loan, a run's pay), the cash card shows the money as it is now.
  wallet.onChange = () => view.money(wallet);
  const events: FareEvent[] = [];
  return {
    wallet,
    job,
    stops,
    events,
    showMoney: () => view.money(wallet),
    update(dt, me) {
      events.length = 0;
      const i = fleet.driven;
      const keke: DrivenKeke | null =
        i >= 0
          ? {
              x: fleet.spots[i].x,
              z: fleet.spots[i].z,
              speed: fleet.motions[i].speed,
              hit: fleet.motions[i].hit,
              bench: fleet.seats[i].filter((s) => !boardingOf(s)?.driver),
            }
          : null;
      for (const e of job.update(dt, keke)) {
        events.push(e);
        const l = fareLine(e);
        view.line(l.text, l.kind);
        if (e.kind === 'paid') view.money(wallet);
      }
      minimap?.setMarkers(view.update(dt, job.fares, (id) => riders.where(id), me, !!keke), 'fares');
    },
  };
}
