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

/**
 * White boundary wall with brown railings. [photo] style. West of the gate it runs out along Poly Road instead
 * (WEST.fence). [photo] Street View, May 2026: east of the gate it runs to the corner where it meets the lower wall
 * along Gbalave Street (perimeter.ts), 9.5 m in from that street's centreline: x 53.26 on this line.
 */
export const WALL = { thickness: 0.3, base: 0.9, rail: 0.9, pierEvery: 2.4, pier: 0.4, reach: { east: 53.26 } };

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
  /**
   * [photo] look; sizes from the user's photos at night (2026-11-25: 6, 13, 17), taken from the west footpath across
   * the boulevard at the Asogli Complex: a white wall about waist high, brown railings on it to about head height
   * (a man walking past it in photo 13), square white piers a few metres apart. [guess] the exact sizes.
   */
  wall: { thickness: 0.25, base: 0.95, rail: 0.8, pierEvery: 3.2, pier: 0.4 },
  /** Breaks in the median and both walls, as [north, south]. [osm] the first, where both service roads join (z ≈ -72); [guess] the other. */
  crossings: [[-75, -69], [-104, -98]] as [number, number][],
  end: -153, // where the median stops, at the roundabout
};

/**
 * The taxi-rank roundabout at the end of the boulevard. [osm] the ring road's centreline is a circle of radius 8.3
 * round (-0.4, -174.2); [photo] kerbed island with a hedge and a street light; [guess] the island's size.
 */
export const ROUNDABOUT = { z: -174, road: 12, island: 5 };

/** West of the boulevard. */
export const WEST = {
  /** [photo] footpath along the boulevard's railing wall, in from the pedestrian gate; the street lights stand in it. */
  path: { minX: -9.6, maxX: -BOULEVARD.wallX - 0.15, minZ: -153, maxZ: -0.2 } as Area,
  /** [osm] service road from the first crossing, centreline (-22.7, -71.3) to (-74.8, -72.1); [guess] 6 m wide. */
  serviceRoad: { minX: -70, maxX: -7.65, minZ: -75, maxZ: -69 } as Area,
  /**
   * G. M. Afeti Auditorium (map no. 3), the hall. [osm] its east face (x -33) and front, which sit on the roof in the
   * Esri satellite view (checked 2026-11-24); [photo] look; [guess] its width (OSM's outline is 27 m across the
   * front: the rest is the block west of it and the round tower, below).
   */
  auditorium: { minX: -51, maxX: -33, minZ: -50, maxZ: -8 } as Area,
  auditoriumHeight: 16,
  /**
   * [photo] the user's photos from the forecourt and from the boulevard (2026-11-25): a block on the boulevard side
   * of the hall's front half, four storeys of big white panels framed in cream, a small window in each, carrying the
   * front on to three bays east of the porch. Not in OSM's outline or the older drone shot (added since).
   * Measured on the straight-on photo against the floors (3.6 m), the porch centred on the walk: the front is about
   * twice as wide as it is tall, its cream strips at x -23, -27.4, -31.5, -36.7 | -46.5, -49.6, -55.4, the round
   * tower beyond. [guess] its depth, short of the round tower.
   */
  auditoriumEast: { minX: -33, maxX: -22.5, minZ: -50, maxZ: -34 } as Area,
  /**
   * [photo] the same photo and the older drone shot: two bays of wide windows west of the porch before the round
   * tower, the last one past the hall's west wall; [osm] the outline's front runs on to x -60.9, the tower's far side.
   * Four storeys like the hall, the wing against its west face. [guess] its depth, as far back as the old wing.
   */
  auditoriumWest: { minX: -55.6, maxX: -51, minZ: -50, maxZ: -26 } as Area,
  /**
   * The hall's corner towards the gate, cut on a slant. [osm] the outline's corner runs (-39.6, -11) → (-38.6, -17.8)
   * → (-33, -29.3), here 3 m nearer the road like the rest of the hall. [photo] 2021 photos from the gate and from
   * Poly Road, the Jan 2023 photosphere just inside the gate: round from the road end, a curved bay of glass block
   * (`bay` to `turn`), then the face with the name over two floors of balconies, looking at the gate (`turn` to `end`).
   */
  corner: { bay: [-39.6, -8] as Point2, turn: [-38.6, -14.8] as Point2, end: [-33, -26.3] as Point2 },
  /** [photo] the round glass-block stair tower where the name face meets the boulevard face, taller than the hall. */
  tower: { x: -33, z: -28.6, radius: 2.5, height: 19 },
  /**
   * The wing past the round glass-block tower on the F. O. Kwami Block side. [photo] the user's photos from the
   * forecourt (2026-11-25), 2021 photos, the Dec 2022 photosphere: four storeys, set back from the front, open
   * walkways along it on the three upper floors under a flat roof just below the hall's, round columns. It runs on
   * past the photo's edge (x -66.5), west of OSM's outline (not traced, or added since). [guess] its west end and
   * depth: back to the F. O. Kwami Block's link (`kwami.link`), `wingJoin` filling the corner behind the tower.
   */
  wing: { minX: -66, maxX: -55.6, minZ: -50, maxZ: -31.5 } as Area,
  wingJoin: { minX: -60, maxX: -55.6, minZ: -31.5, maxZ: -26 } as Area,
  wingHeight: 14.4,
  /** [photo] at the west end of the front, its east side on the front's last strip; it rises a floor over the roof. */
  cornerTower: { x: -57.9, z: -49.6, radius: 2.3, height: 18.6 },
  /**
   * The main entrance: a two-storey porch on the face into the campus, columns below, a balcony over them, its own
   * small gable with the name in it, all beneath the big front gable. [photo] 2021 photos, the Dec 2022 photosphere
   * from the turning circle; [osm] a 12 m by 7.5 m bay on that face, and the paved walk from the south ends at x -42,
   * square to it; [guess] its sizes.
   */
  porch: { minX: -47.1, maxX: -36.9, minZ: -56, maxZ: -50 } as Area,
  porchHeight: 7.2,
  /**
   * [photo] how high the big gable and the porch's gable rise over their eaves. The big one, broad and low, measured
   * on the straight-on photo: about 22 degrees, its foot from the west block to 4 m short of the east end. The
   * porch's, on the user's close shot at night: steeper, about 30 degrees, its top near 10.6 m.
   */
  gableRise: { main: 5.9, porch: 3.1 },
  /**
   * [photo] the drone shot ("Congratulations"): no turning circle; the porch steps down onto a broad paved forecourt
   * that runs out to the service road and the walk from the south, between a lawn either side of the porch, each with
   * a palm (campus.ts). [guess] its edges: the porch's width and a little more, out to the service road's middle.
   */
  porchApron: { minX: -48.5, maxX: -35.5, minZ: -72.3, maxZ: -55.6 } as Area,
  /**
   * [photo] the drone shot: the lawns round the forecourt have rounded corners, the paving sweeping round them. Each is
   * [x, z, sx, sz, r]: the corner where two edges of paving meet, the side the lawn is on, the curve's radius
   * (paving.ts filletRing). The big lawn east of the walk, the lawn west of it, the lawns either side of the porch, the
   * one where the service road turns up the hall's boulevard side, and the big lawn's corner by the boulevard.
   * [guess] the radii, from the drone shot's proportions.
   */
  lawnCorners: [
    [-37.7, -75, 1, -1, 10],
    [-46.7, -75, -1, -1, 6],
    [-35.5, -69, 1, 1, 4],
    [-48.5, -69, -1, 1, 4],
    [-21, -69, -1, 1, 8],
    [-9.6, -75, -1, -1, 5],
  ] as [number, number, number, number, number][],
  /**
   * F. O. Kwami Block, main administration (map no. 2), one OSM outline with the auditorium. [osm][satellite] a long,
   * narrow block of three storeys runs from the auditorium's wing (`link`) up to the head of the block (`head`) at
   * the road end, which is four storeys, with a black water tank on its flat roof. [photo] 2021, from Poly Road: the
   * long block's open verandas look east over the car park, a rail along each upper floor; the head's name is on its
   * east face. [guess] storeys of the long block, the verandas' depth.
   */
  kwami: {
    long: { minX: -76.9, maxX: -69, minZ: -31.5, maxZ: 12.7 } as Area,
    link: { minX: -69, maxX: -60, minZ: -31.5, maxZ: -27 } as Area,
    head: { minX: -83.3, maxX: -64.1, minZ: 12.7, maxZ: 36.2 } as Area,
    longHeight: 11,
    headHeight: 14.4,
    veranda: 2.2,
  },
  /**
   * [satellite] the paved car park between the F. O. Kwami Block's verandas and the drive, north of the hall, cars on
   * both sides of the drive where it runs in; [photo] a green shade over the row along the verandas.
   */
  carPark: { minX: -64, maxX: -38, minZ: -6.5, maxZ: 17.5 } as Area,
  canopy: { minX: -69, maxX: -63.4, minZ: -2.5, maxZ: 12.1, height: 2.6 },
  /** The paving under the canopy, from the verandas to the car park, short of the head of the F. O. Kwami Block. */
  canopyRow: { minX: -69, maxX: -63.9, minZ: -6.5, maxZ: 12.5 } as Area,
  /** [satellite] paving along the hall's road end, from the car park to the drive. [guess] its width. */
  backDrive: { minX: -51.4, maxX: -21, minZ: -7.6, maxZ: -2.6 } as Area,
  /**
   * [osm][satellite] the paved drive that curves round the auditorium's boulevard side from the service road, past
   * the hall's road end and west into the car park; [guess] 5 m wide.
   */
  drive: {
    line: [[-22.7, -71.3], [-19.4, -65.2], [-17.4, -55.6], [-17.8, -28.2], [-18.2, -9.4], [-21, -3], [-27.4, 3.7], [-34.4, 9.4], [-46.7, 9.7], [-56.9, 10.1]] as Point2[],
    width: 5,
  },
  /** [photo] the paved forecourt from the drive to the door in the name face. [guess] size. */
  apron: { minX: -40, maxX: -17, minZ: -27.5, maxZ: -8 } as Area,
  /**
   * The campus boundary west of the gate. [photo] 2021 from outside the gate, Jan 2023 photosphere: a white wall with
   * brown railings runs out from the west guard house along Poly Road, the campus lawn behind it. [osm][satellite]
   * the campus outline: it turns away from the road at about z 60 and comes back along Wudake Avenue's line.
   * [guess] the wall stands just behind the vendors (STREET.market 'gate': the deepest stall and its 0.6 m margin).
   */
  fence: [[-15, 2.2], [-17.2, 2.2], [-17.2, 60], [-49.6, 89.3], [-135.1, 10.5]] as Point2[],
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
  /**
   * [photo] cars parked along the Asogli Complex's face into the campus, off the east service road: the drone shot and
   * the 2021 photo from the walk. [guess] it starts past the walks to the arch and the tower, one row nosed in.
   */
  asogliPark: { minX: 33.2, maxX: 56, minZ: -69, maxZ: -63.6 } as Area,
  /** [photo] car park between the wall and the Asogli Complex. */
  carPark: { minX: 15.4, maxX: 36, minZ: -15, maxZ: -2 } as Area,
  /**
   * Asogli Complex, V-Block (map no. 4). [map] place and shape; [satellite] the ring of wings round its courtyard, under
   * a low hipped roof (2019, the roofs' lean taken off); [photo] four storeys, the ground floor and three (the user's
   * photos at night, 2026-11-25: three rows of corridor windows and of arches; the drone shot; 2021 from the gate).
   * Its stair tower and the open corridors face the boulevard (asogli.ts).
   */
  asogli: { minX: 19, maxX: 56, minZ: -63, maxZ: -18 } as Area,
  asogliCourt: { minX: 29.5, maxX: 46, minZ: -48.5, maxZ: -27.5 } as Area,
  /** Four floors of 3.6 m and the parapet over the top floor's corridors, 1 m. */
  asogliHeight: 15.4,
  /** [photo] concrete benches and blue tables under the trees. [guess] where. */
  benches: { minX: 26, maxX: 42, minZ: -92, maxZ: -78 } as Area,
};

/** The access road from the gate to where the carriageways merge is as wide as the gate. */
export const ACCESS_HALF_WIDTH = OUTER_PILLAR_X + GATE.pillar / 2; // 7.3

/**
 * Outside the gate: Poly Road out past Nogora Junction to Sogakofe Road, Gbalave Street towards SSNIT, and Wudake Avenue.
 */
export const APPROACH = {
  splitEnd: 54, // [osm] the two carriageways outside the gate merge here; tarmac x ±ACCESS_HALF_WIDTH up to it
  /**
   * [osm] Poly Road's centreline, gate merge → Nogora Junction → Sogakofe Road: OSM way 170289419 (Poly Street,
   * asphalt, 7.5 m). It ENDS at [15.5, 421.2], a T-junction on Sogakofe Road (519541155, the Ho–Sogakofe highway),
   * where Freedom Lane (638685915) meets it too. Mawuli School is up Sogakofe Road to the LEFT going out (TOWN.mawuli); there
   * is no road straight on (2026 satellite: houses). Until 2026-12-17 a guessed line ran on from here to z 1200,
   * through Mawuli School's buildings.
   */
  road: [[0, 54], [7.3, 156.9], [10.2, 262.4], [15.5, 421.2]] as Point2[],
  roadWidth: 7.5, // [osm] width tag on Poly Street
  junction: { x: 7.3, z: 156.9 }, // [osm] Nogora Junction (Google: Nogorah), crossroads with Wudake Avenue
  /** [osm] Gbalave Street, towards SSNIT, along the campus's +x side; straightened between the first three points. */
  gbalave: [[0.1, 56.8], [73.1, -4.2], [153.8, -77.5], [178.3, -88.8], [220, -106.5], [238.8, -114.6], [297.4, -138.4], [315.1, -145.1], [473.2, -208.4], [536.7, -235.6]] as Point2[],
  wudakeNW: [[7.3, 156.9], [66.8, 177.4], [108.4, 191.7], [161.2, 204.7]] as Point2[], // [osm]
  /** [osm] unnamed in OSM (Google: Wudake Ave): round the -x side of the campus, past the octagon. */
  wudakeS: [[7.3, 156.9], [-31.5, 143.5], [-59.9, 121.6], [-107.8, 78.7], [-133.2, 54.3], [-151.3, 32.1], [-151.9, 20.4], [-151.5, 0.1], [-155.5, -149.9]] as Point2[],
  sideRoadWidth: 6.5, // [guess]
  shoulder: 2.5, // [guess] packed earth either side of every road
  shopStrip: { fromZ: 95, toZ: 147, depth: 6 }, // [satellite] shopfronts between Poly Road and Wudake Ave
};

/**
 * Street life round Poly Road (Prototype 006, "More of Ho"): vendors, gutters, electricity poles and the walls
 * round people's houses. [guess] all of it, from how Ghanaian roadsides and university gates usually look; none of
 * it is checked against Poly Road itself yet. Positions are found by code (market.ts, compounds.ts): these are the
 * rules it follows.
 */
export const STREET = {
  /**
   * Where vendors set up, as stretches of road side: `front` is how far behind the road's edge their fronts
   * stand (behind the walkway), `side` -1 for the -x side, +1 for the +x side.
   */
  market: [
    { name: 'gate', fromZ: 5, toZ: 53, side: -1, frontX: -10.9 }, // behind the walkway out of the -x pedestrian gate
    { name: 'poly east', fromZ: 58, toZ: 152, side: 1 }, // +x side of Poly Road, behind its earth walkway
    { name: 'poly west', fromZ: 57, toZ: 94, side: -1 }, // -x side, short of the shop strip (houses leave little room)
  ] as { name: string; fromZ: number; toZ: number; side: -1 | 1; frontX?: number }[],
  /** Open concrete gutter just off the tarmac: channel width, kerb width, and slab crossings this wide. */
  drain: { width: 0.6, lip: 0.12, offset: 0.4, slab: 1.3 },
  /** Concrete electricity poles on the +x side of Poly Road: spacing, height, distance outside the tarmac. */
  poles: { every: 34, height: 9, offset: 2.2, sag: 0.7 },
  /** Walls round houses in town: how far out from the house (tried in turn), height, thickness, gate opening. */
  compound: { margins: [3, 2.3, 1.7], height: 2.0, thickness: 0.2, gate: 3.0, smallGate: 1.4, maxArea: 450 },
};

/** Where the player can walk: the campus and the town round it, out to Mawuli School and Mawuko Girls' (north-east,
 * z to 1450) and to Mirage and Voradep (south-west, z to -1300). Inside GROUND (grounds.ts), which the town fills. */
export const BOUNDS = { minX: -620, maxX: 460, minZ: -1300, maxZ: 1450 };

/**
 * Mirage: the junction behind the campus where SSNIT Road ends, named for the Mirage bar on its corner (how people in
 * Ho name places). [osm] node 2971316392 (amenity=bar, "Mirage", SSNIT Road, Ahadede). The roads all come from OSM
 * (osmData.ts, osmTown.ts): SSNIT Road (asphalt) down from the campus's east side past Adaklu Hostel; at `upper` the
 * laterite road from behind the campus (1550585876, 1339060852, back to 366523176) joins it and a laterite road runs
 * south-east (632083558); at `junction` it ends, Voradep Street going on south and the laterite road to Ahadede
 * south-west (235328873). Until 2026-12-17 a guessed straight road and a roundabout stood here: OSM has neither.
 */
export const MIRAGE = {
  /** [osm] the Mirage bar. */
  x: 100.0,
  z: -1191.8,
  /** [osm] where SSNIT Road ends: Voradep Street and the Ahadede road go on from here. */
  junction: [86.3, -1202.2] as Point2,
  /** [osm] the junction above it, where the laterite road from behind the campus comes in. */
  upper: [85.7, -1125.6] as Point2,
  /** Name used in the minimap and bus-line displays. */
  name: 'Mirage',
} as const;

/**
 * UHAS (University of Health and Allied Sciences). Its main campus is at Sokode-Lokoe [osm: place node 5433340915,
 * scene ~(2458, -1229)], about 2.7 km west, off the map; nothing of it is built. The old [wiki] point (258, 1392) is
 * EP church land in Kpodzi, not a campus, and the branch road and gate drawn there until 2026-12-17 were guesses.
 * The bus line still names its last stop after it: the bus leaves the map there, up Sogakofe Road.
 */
export const UHAS = {
  name: 'UHAS',
} as const;

/**
 * The town out to Mawuli School: every building, road and school ground is OpenStreetMap's (osmTown.ts, checked
 * against Airbus/Maxar 2026 satellite on 2026-12-17: the outlines sit on the roofs). This says only what OSM can't.
 */
export const TOWN = {
  /** [osm] Poly Street's T-junction on Sogakofe Road (APPROACH.road's last point). */
  sogakofeJunction: [15.5, 421.2] as Point2,
  mawuli: {
    /** [osm] school grounds, way 270507423. */
    id: 270507423,
    name: 'Mawuli School',
    /**
     * [osm] The way in: the asphalt service road 270507492 leaves Sogakofe Road here, past the Administration Block
     * and Walter Blege Assembly Hall to the school's ring road (Appian Way). [guess] the gate is where it crosses the
     * grounds' outline.
     */
    entrance: [219.4, 795.5] as Point2,
  },
  /** [guess] storeys for Mawuli's named blocks: the boarding houses and classroom blocks of Ghanaian SHSs are 2-3. */
  levels: {
    428969824: 2, // Aggrey House
    428969825: 2, // Lincoln House
    428969826: 2, // Wilberforce House
    546232166: 2, // Trost House
    428969808: 2, // Aku House
    428969829: 2, // Long block
    428969817: 2, // T-Block
    428969810: 1, // Science Lab
    720354807: 2, // White Block
    428969827: 1, // Dining Hall
    630271398: 1, // Walter Blege Assembly Hall (a tall hall: TOWN.tall)
    348801086: 2, // Administration Block
  } as Record<number, number>,
  /** [guess] halls taller than their one storey: the assembly and dining halls, m to the eaves. */
  tall: { 630271398: 7.5, 428969827: 5.5 } as Record<number, number>,
};

/**
 * The modern buildings' looks (modern.ts FACADES): glass shopfronts and aluminium panels instead of painted block.
 * A building gets one through `facade` in FOOTPRINTS.fromList.
 */
export type FacadeName = 'gcb' | 'zenith' | 'office' | 'library';

/**
 * The rest of the campus and the town round it: buildings from OpenStreetMap outlines (osmData.ts, made by
 * tools/osm-extract.ts). [osm] outlines, names, storeys where tagged; [list] the footprint list of 2026-11-17
 * (docs/reference/htu-footprints-2026-11-17.json), which names some outlines OSM leaves unnamed; [guess] the rest.
 */
export const FOOTPRINTS = {
  storey: 3.2, // [guess] floor to floor
  parapet: 0.5, // [guess] slab and parapet above the top floor
  /** [guess] storeys where neither OSM nor the list says: two for outlines bigger than this many m², else one. */
  twoStoreysFrom: { campus: 450, town: 300 },
  /** An outline closer than this to anything solid built by hand is left out: the hand-built version wins. */
  margin: 1.5,
  /** [list] names and storeys for OSM outlines (by OSM way id) that do not carry them. */
  fromList: {
    517495029: { name: 'Vodzi Hall', levels: 2 },
    492862954: { name: 'Dormitory block' },
    517495031: { name: 'Dormitory block' },
    1148075922: { name: 'Student Loan Office', facade: 'office' }, // [guess] facade
    1148075923: { name: 'GCB Bank', facade: 'gcb' }, // [photo] facade: the user's photo of GCB's branch design
    1148075920: { name: 'Zenith Bank', facade: 'zenith' }, // [guess] facade
    492862964: { facade: 'library' }, // [osm] E-Library; [guess] facade
    1331660928: { name: 'Campus Mosque', levels: 1 },
    1149589333: { name: 'Assemblies of God Campus Ministry' },
    1332494117: { name: 'Taxi Rank', levels: 1 },
    314562254: { name: 'The Octagon (IT Department)' },
    517496171: { levels: 1 },
    1204253738: { levels: 1 },
  } as Record<number, { name?: string; levels?: number; facade?: FacadeName }>,
};

/** The octagon (OSM way 314562254): an octagonal hall [map] where the four arms of the cross meet. [guess] heights. */
export const OCTAGON = { id: 314562254, hallRadius: 9.5, hallHeight: 7.5, roofRise: 3 };

/** [osm] the taxi rank shelter is at x 7.2..12.1, z -201..-190.6, another block just past it on +x; [guess] taxis waiting on its -x side. */
export const TAXIS: Point2[] = [[3.8, -191.5], [3.8, -197], [3.8, -202.5]];
