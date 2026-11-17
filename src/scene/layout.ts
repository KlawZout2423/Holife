// Ho Life — HTU main gate, the front of the campus and the Poly Road approach: the numbers behind the blockout.
// All sizes in metres; one scene unit is one metre.
//
// Axes: -z runs into the campus along the boulevard (compass bearing 218°, south-west); +x is your right as you
// face the gate from outside (bearing 308°, north-west). Real north is (x 0.616, z 0.788). "East" and "west" in
// names below mean the scene's +x and -x, not the compass.
// The back row of gate pillars and the campus wall stand on the line z = 0. src/scene/geo.ts converts
// latitude/longitude to these axes; its anchor, the middle of the gate canopy in OpenStreetMap, is (0, 1.5).
//
// [photo]     = read from photos: the gate photos, the aerial photo, drone shots from inside and outside.
// [map]       = read from the HTU campus map (Alumni Association), at about 0.8 m per map pixel (OSM agrees).
//               The map is a drawing, not a survey, so [map] positions are good to about 5–10 m.
// [osm]       = OpenStreetMap, converted with toScene(); good to a few metres.
// [satellite] = measured on the Google Maps satellite view, converted with toScene().
// [guess]     = not verified. Correct these after a site visit; nothing else needs to change.

export const GATE = {
  pillar: 0.6, // [photo] square pillars
  lane: 6.4, // [photo] clear width of each of the two lanes
  clearHeight: 5.3, // [photo] road to the underside of the beam
  beamLength: 18.4, // [photo] the beam overhangs the outer pillars by about 2 m
  beamHeight: 1.1, // [photo]
  beamDepth: 0.7, // [guess]
  canopy: 3.0, // [photo] a front and a back row of pillars under one flat roof; [guess] the spacing
  archChord: 5.8, // [photo] each barrel vault spans most of its lane, not pillar to pillar
  archRise: 1.1, // [photo] how far the vaults rise above the roof
  archBand: 0.3, // [photo] cream rim round each brown arch end
  haunch: 0.9, // [photo] rounded corners where the beam meets the pillars
  bracketDrop: 1.0, // [photo] curved bracket under each overhanging end of the beam
  leafHeight: 1.8, // [photo] blue barred gates, folded open
  pedWidth: 1.5, // [photo] small pedestrian gate on each side (width is a guess)
  pedPier: 0.6, // [guess]
};

/** Centre of each outer pillar (the centre pillars are at x = 0). */
export const OUTER_PILLAR_X = GATE.pillar + GATE.lane; // 7.0

/** The two lanes under the beam, as [west edge, east edge]. */
export const LANES: [number, number][] = [
  [-(OUTER_PILLAR_X - GATE.pillar / 2), -GATE.pillar / 2], // [-6.7, -0.3]
  [GATE.pillar / 2, OUTER_PILLAR_X - GATE.pillar / 2], // [0.3, 6.7]
];

const pedStart = OUTER_PILLAR_X + GATE.pillar / 2 + GATE.pedPier; // 7.9
/** The pedestrian gates, between the main gate and each gatehouse. */
export const PED_OPENINGS: [number, number][] = [
  [-(pedStart + GATE.pedWidth), -pedStart], // [-9.4, -7.9]
  [pedStart, pedStart + GATE.pedWidth], // [7.9, 9.4]
];

/** Flat-roofed guard houses either side of the gate, level with its front. [photo] look, [guess] size. */
export const GATEHOUSE = {
  innerX: pedStart + GATE.pedWidth + GATE.pedPier, // 10.0: side facing the gate
  width: 5.0,
  front: GATE.canopy + 0.2, // road-side face, level with the front of the gate
  depth: 4.4,
  height: 3.2,
  roofOverhang: 0.8,
};

/** White boundary wall with brown railings. [photo] style, [guess] how far it runs. */
export const WALL = { thickness: 0.3, base: 0.9, rail: 0.9, pierEvery: 2.4, pier: 0.4, reach: { east: 60, west: 90 } };

/** Planted island on the approach, in front of the gate. [photo] exists, [guess] size; [osm] runs to where lanes merge. */
export const MEDIAN = { width: 1.8, startZ: GATE.canopy + 1.2, endZ: 48 };

/** An axis-aligned rectangle on the ground. */
export interface Area {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** A point on the ground: [x, z]. */
export type Point2 = [number, number];

/**
 * The boulevard inside the gate. [photo] two carriageways, a median of round shrubs, and low white walls
 * with brown railings along both sides. [map] it runs straight in to the taxi-rank roundabout.
 */
export const BOULEVARD = {
  halfWidth: 6.7, // [photo] each carriageway about as wide as a gate lane
  medianWidth: 1.8, // [photo]
  medianFrom: -3.6, // just past the folded-open gate leaves
  wallX: 7.5, // [photo] the railing walls; [guess] just inside the pedestrian gates
  wall: { thickness: 0.25, base: 0.45, rail: 0.6, pierEvery: 2.6, pier: 0.35 }, // [photo] look, [guess] sizes
  /** Breaks in the median and both walls, as [north, south]. [osm] the first, where both service roads join (z ≈ -72); [guess] the other. */
  crossings: [[-75, -69], [-104, -98]] as [number, number][],
  end: -153, // where the median stops, at the roundabout
};

/** The taxi-rank roundabout at the end of the boulevard. [map] position; [photo] kerbed island with hedge and a street light. */
export const ROUNDABOUT = { z: -165, road: 14, island: 5, armWidth: 8 };

/** West of the boulevard. */
export const WEST = {
  /** [photo] big paved forecourt between the boulevard and the auditorium. */
  forecourt: { minX: -24, maxX: -BOULEVARD.wallX - 0.15, minZ: -50, maxZ: -1.2 } as Area,
  /** [photo] footpath along the wall north of the forecourt; the street lights stand in it. */
  path: { minX: -9.6, maxX: -BOULEVARD.wallX - 0.15, minZ: -153, maxZ: -50 } as Area,
  /** [osm] service road from the first crossing, centreline (-22.7, -71.3) to (-74.8, -72.1); [guess] 6 m wide. */
  serviceRoad: { minX: -70, maxX: -7.65, minZ: -75, maxZ: -69 } as Area,
  /** G. M. Afeti Auditorium (map no. 3). [photo] look, [map] place, [guess] size. */
  auditorium: { minX: -42, maxX: -24, minZ: -50, maxZ: -8 } as Area,
  auditoriumHeight: 16,
  /** [photo] the round blue-glass stair towers on the boulevard side: z of each, radius. */
  towers: { z: [-11, -35], radius: 2.4, height: 19 },
  /** F. O. Kwami Block, main administration (map no. 2), joined on behind the auditorium. [map] place, [guess] size. */
  admin: { minX: -66, maxX: -42, minZ: -38, maxZ: -20 } as Area,
  adminHeight: 12,
  /** [map] the taxi rank: a gravel lot with a shelter, by the roundabout. */
  taxiRank: { minX: -36, maxX: -18, minZ: -184, maxZ: -171 } as Area,
  /** Computer Science block, "the octagon" / ICT lab (map no. 8): a cross shape. [map] place, [guess] size. */
  ict: { x: -52, z: -183, arm: 24, width: 9 },
};

/** East of the boulevard. */
export const EAST = {
  /** [photo] footpath from the east pedestrian gate, along the wall. */
  path: { minX: BOULEVARD.wallX + 0.15, maxX: 9.6, minZ: -153, maxZ: -0.2 } as Area,
  /** [photo] hedge between the footpath and the driveway, with gaps by the car park and the crossing; [guess] where it ends. */
  hedges: [{ minX: 9.6, maxX: 10.4, minZ: -67, maxZ: -6 }] as Area[],
  /** [photo] driveway along the front of the Asogli Complex; [osm] it runs on to the east service road. */
  drive: { minX: 10.4, maxX: 15.4, minZ: -75, maxZ: -1.4 } as Area,
  /** [osm] service road from the first crossing, centreline (1.1, -73.8) to (69.5, -69.6); [guess] 6 m wide. */
  serviceRoad: { minX: 10.4, maxX: 60, minZ: -75, maxZ: -69 } as Area,
  /** [photo] car park between the wall and the Asogli Complex. */
  carPark: { minX: 15.4, maxX: 36, minZ: -15, maxZ: -2 } as Area,
  /** Asogli Complex, V-Block (map no. 4): four storeys round a courtyard. [map] place and shape, [photo] look. */
  asogli: { minX: 19, maxX: 57, minZ: -62, maxZ: -18 } as Area,
  asogliCourt: { minX: 31, maxX: 45, minZ: -50, maxZ: -30 } as Area,
  asogliHeight: 15,
  /** [photo] concrete benches and blue tables under the trees. [guess] where. */
  benches: { minX: 26, maxX: 42, minZ: -92, maxZ: -78 } as Area,
};

/** The access road from the gate to where the carriageways merge is as wide as the gate. */
export const ACCESS_HALF_WIDTH = OUTER_PILLAR_X + GATE.pillar / 2; // 7.3

/**
 * Outside the gate: Poly Road, Gbalave Street towards SSNIT, Nogora Junction, and Wudake Avenue.
 */
export const APPROACH = {
  splitEnd: 54, // [osm] the two carriageways outside the gate merge here; tarmac x ±ACCESS_HALF_WIDTH up to it
  road: [[0, 54], [7.3, 156.9], [10.2, 262.4]] as Point2[], // [osm] Poly Road: merge -> Nogora Junction -> on
  roadWidth: 7.5, // [osm] width tag on Poly Street
  junction: { x: 7.3, z: 156.9 }, // [osm] Nogora Junction (Google: Nogorah), crossroads with Wudake Avenue
  gbalave: [[0.1, 56.8], [73.1, -4.2], [153.8, -77.5]] as Point2[], // [osm] Gbalave Street, towards SSNIT
  wudakeNW: [[7.3, 156.9], [66.8, 177.4], [108.4, 191.7]] as Point2[], // [osm]
  wudakeS: [[7.3, 156.9], [-31.5, 143.5], [-59.9, 121.6], [-107.8, 78.7]] as Point2[], // [osm] unnamed in OSM; Google: Wudake Ave
  sideRoadWidth: 6.5, // [guess]
  shoulder: 2.5, // [guess] packed earth either side of every road
  shopStrip: { fromZ: 95, toZ: 147, depth: 6 }, // [satellite] shopfronts between Poly Road and Wudake Ave
};

/** Where the player can walk: Nogora Junction in the south/outwards, the taxi rank and the octagon in the north. */
export const BOUNDS = { minX: -70, maxX: 60, minZ: -185, maxZ: 175 };
