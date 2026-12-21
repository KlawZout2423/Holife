/**
 * How big a floating name tag (ui/fares.ts labelSprite) is drawn at a distance from the camera. From LABEL_NEAR out
 * it keeps its size in the world, shrinking with distance like everything else; closer than that it shrinks with the
 * distance instead, so it stays the size it had at LABEL_NEAR on screen. Without this, the tag over somebody you walk
 * up to talk to grew to cover half the screen (2026-12-17 playtest).
 *
 * Pure: no three.js, no DOM.
 */

/** [guess] Metres: about where the third-person camera sits when you stand next to somebody, plus a few. */
export const LABEL_NEAR = 7;

/** The factor on a tag's scale at `distance` metres from the camera: 1 from LABEL_NEAR out, less closer in. */
export function labelNearScale(distance: number, near = LABEL_NEAR): number {
  if (!(distance < near)) return 1;
  return Math.max(0.05, distance / near);
}
