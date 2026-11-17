// Builds the HTU front campus and the Poly Road approach outside it, and tells the game what it needs to know about it.
import * as THREE from 'three';
import type { Rect } from './collision.ts';
import type { Point } from './autopilot.ts';
import { collidersFromScene } from './colliders.ts';
import { buildGate } from './scene/gate.ts';
import { buildApproach } from './scene/approach.ts';
import { buildCampus } from './scene/campus.ts';
import { flats, lambert, placed, type Placement } from './scene/kit.ts';
import { BOUNDS } from './scene/layout.ts';

export interface WorldInfo {
  /** Ground footprints of everything solid, read from the meshes themselves. */
  colliders: Rect[];
  /** Where the player can walk. */
  bounds: Rect;
  /** Where the player starts. */
  spawn: Point;
  /** The ?autowalk route (loops back to the start). */
  route: Point[];
}

const SKY = 0xcfdfea;

/** On the -x walkway of Poly Road, by the shops, 15 m short of Nogora Junction. [guess] */
const SPAWN: Point = { x: 1.0, z: 142 };

/**
 * Along Poly Road through the gate, up the boulevard, round the roundabout, back down to the first
 * crossing, through the car park and out through the east pedestrian gate, up Gbalave Street and back,
 * then along Poly Road to Nogora Junction, an arm of Wudake Avenue, and back to the start.
 */
const ROUTE: Point[] = [
  SPAWN,
  { x: 2.5, z: 100 },
  { x: -3.8, z: 52 },
  { x: -3.8, z: 4 },
  { x: -3.8, z: -80 },
  { x: -3.8, z: -153 },
  { x: -9, z: -160 },
  { x: -9, z: -171 },
  { x: 9, z: -171 },
  { x: 9, z: -160 },
  { x: 3.8, z: -153 },
  { x: 3.8, z: -80 },
  { x: 3.8, z: -72 },
  { x: 12.9, z: -72 },
  { x: 12.9, z: -8.6 },
  { x: 24, z: -8.6 },
  { x: 14, z: -8.6 },
  { x: 12.9, z: -4 },
  { x: 8.65, z: -3.5 },
  { x: 8.65, z: 4.5 },
  { x: 8.65, z: 50 },
  { x: 20, z: 40.2 },
  { x: 45, z: 19.3 },
  { x: 20, z: 40.2 },
  { x: 2.5, z: 60 },
  { x: 6.5, z: 150 },
  { x: 7.3, z: 156.9 },
  { x: 21.5, z: 161.8 },
  { x: 7.3, z: 156.9 },
];

export function buildWorld(scene: THREE.Scene): WorldInfo {
  buildBackdrop(scene);
  buildApproach(scene);
  buildGate(scene);
  buildCampus(scene);
  return {
    colliders: collidersFromScene(scene),
    bounds: { ...BOUNDS },
    spawn: { ...SPAWN },
    route: ROUTE.map((p) => ({ ...p })),
  };
}

/** Sky, haze, red laterite ground, and the hills that ring Ho. */
function buildBackdrop(scene: THREE.Scene): void {
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 70, 240);
  scene.add(flats('ground', [{ x: 0, z: 0, w: 700, d: 700 }], 0x9a5b2e, 0));

  // Far-off hills, left out of the fog so they read as hazy silhouettes above it. [guess] positions.
  const spots: [number, number, number, number][] = [
    [-260, -300, 120, 85], [-60, -350, 140, 110], [140, -330, 110, 80], [310, -230, 130, 95],
    [-340, -110, 120, 70], [350, -40, 100, 60], [-300, 170, 110, 65], [230, 280, 130, 80], [-80, 340, 120, 70],
  ];
  const tints = [0x7f9a90, 0x8aa39a, 0x768f86];
  const hills: Placement[] = spots.map(([x, z, r, h], i) => ({ x, z, scale: [r, h, r * 0.9], rotY: i, color: tints[i % tints.length] }));
  const cone = new THREE.ConeGeometry(1, 1, 7, 1).translate(0, 0.5, 0);
  scene.add(placed('hills', cone, hills, tints[0], { material: lambert({ fog: false, flatShading: true }) }));
}
