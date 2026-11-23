// Real-world coordinates to scene metres, so positions can be taken straight from OpenStreetMap or a
// satellite view. Checked against OSM in tests/geo.test.ts: the gate barriers land on the gate lanes,
// and the boulevard's carriageways end at the roundabout.

/** The middle of the gate canopy in OpenStreetMap (between its two covered lane segments), and where that is in the scene. */
export const GEO_ANCHOR = { lat: 6.59192, lon: 0.46995, sceneZ: 1.5 };

/** Compass bearing of the boulevard going into the campus (OSM lanes: 218° in, 37° out). The scene's -z points this way. */
export const BEARING_IN = 218;

const RAD = Math.PI / 180;
const PHI = GEO_ANCHOR.lat * RAD;
const M_PER_DEG_LAT = 111132.954 - 559.822 * Math.cos(2 * PHI) + 1.175 * Math.cos(4 * PHI);
const M_PER_DEG_LON = 111412.84 * Math.cos(PHI) - 93.5 * Math.cos(3 * PHI);
const IN = [Math.sin(BEARING_IN * RAD), Math.cos(BEARING_IN * RAD)]; // into the campus, as (east, north)
const RIGHT = [Math.sin((BEARING_IN + 90) * RAD), Math.cos((BEARING_IN + 90) * RAD)]; // scene +x, as (east, north)

/** A compass bearing (degrees clockwise from north) as a unit direction on the scene's ground plane. */
export function bearingToScene(bearing: number): { x: number; z: number } {
  const east = Math.sin(bearing * RAD);
  const north = Math.cos(bearing * RAD);
  return { x: east * RIGHT[0] + north * RIGHT[1], z: -(east * IN[0] + north * IN[1]) };
}

/**
 * Converts a latitude/longitude (WGS84, as OpenStreetMap and Google Maps give them) to scene metres:
 * x to your right as you face the gate from outside, z out of the campus.
 */
export function toScene(lat: number, lon: number): { x: number; z: number } {
  const east = (lon - GEO_ANCHOR.lon) * M_PER_DEG_LON;
  const north = (lat - GEO_ANCHOR.lat) * M_PER_DEG_LAT;
  return {
    x: east * RIGHT[0] + north * RIGHT[1],
    z: GEO_ANCHOR.sceneZ - (east * IN[0] + north * IN[1]),
  };
}
