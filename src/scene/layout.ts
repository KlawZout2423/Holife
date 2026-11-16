// Ho Life — HTU entrance on the Nogora stretch: the numbers behind the blockout. All sizes in metres.
//
// Axes: +x = east (your right when you face the gate from Nogora road), -z = north (into the campus).
// The campus wall and the gate stand on the line z = 0; Nogora road runs along x, south of it.
//
// [photo] = measured from the reference photo of the gate, using the open gate leaf (about 1.8 m) as a ruler.
// [guess] = not verified. Correct these after a site visit; nothing else needs to change.

export const GATE = {
  pillar: 0.6, // [photo] square pillars
  lane: 6.4, // [photo] clear width of each of the two lanes
  clearHeight: 5.3, // [photo] road to the underside of the beam
  beamLength: 18.4, // [photo] the beam overhangs the outer pillars by about 2 m
  beamHeight: 1.1, // [photo]
  beamDepth: 0.7, // [guess]
  archRise: 1.3, // [photo] how far the two shallow arches rise above the beam
  archBand: 0.35, // [photo]
  haunch: 0.9, // [photo] rounded corners where the beam meets the pillars
  leafHeight: 1.8, // [photo] blue barred gates, folded open
  pedWidth: 1.5, // [photo] small pedestrian gate on each side (width is a guess)
  pedPier: 0.6, // [guess]
};

/** Centre of each outer pillar (the centre pillar is at x = 0). */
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

/** Flat-roofed guard houses either side of the gate. [photo] look, [guess] size. */
export const GATEHOUSE = {
  innerX: pedStart + GATE.pedWidth + GATE.pedPier, // 10.0: side facing the gate
  width: 5.0,
  front: 0.8, // road-side face sits a little in front of the wall line
  depth: 4.0,
  height: 3.2,
  roofOverhang: 0.8,
};

/** White boundary wall with brown railings. [photo] style, [guess] how far it runs. */
export const WALL = { thickness: 0.3, base: 0.9, rail: 0.9, pierEvery: 2.4, reach: 90 };

/** Planted island in front of the centre pillar, splitting the way in and the way out. [photo] exists, [guess] size. */
export const MEDIAN = { width: 1.8, startZ: 1.0, endZ: 12 };

/**
 * Inside the gate. [photo] a long, straight boulevard with a planted median runs in from the gate
 * (aerial photo), with a gap to turn into the car park on the right. [guess] all the sizes.
 * The median starts just past the folded-open gate leaves.
 */
export const BOULEVARD = { medianWidth: 1.8, medianFrom: -3.6, medianTo: -58, gapFrom: -35, gapTo: -29 };

/** Nogora road. [guess] distance from the gate, width, drains, walkway and shop depth. */
export const NOGORA = { centreZ: 24, width: 7.4, drain: 0.7, walkway: 2.6, shopDepth: 6 };

/** The access road from Nogora road to the gate is as wide as the gate. */
export const ACCESS_HALF_WIDTH = OUTER_PILLAR_X + GATE.pillar / 2; // 7.3

/** Where the player can walk. The shops close off the south side, the campus wall the middle. */
export const BOUNDS = { minX: -60, maxX: 60, minZ: -60, maxZ: 33 };
