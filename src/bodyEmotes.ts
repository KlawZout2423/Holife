// Emotes the whole body acts out (socialProtocol.ts EMOTES with a `gesture`): which clip plays on which avatar, and
// how the townspeople answer one. Pure, no three.js at run time, so crowd.ts can use the tables too.
//
// An avatar that carries a clip of its own for the emote (the custom player's Wave, Dance) plays that; a Rocketbox
// body plays the baked Mixamo clip (character.ts playGesture, public/models/anim/mixamo-extra.glb). Sitting down or
// riding, the emote is only the bubble over the head.
import type { EmoteGesture, Gesture } from './character.ts';
import { EMOTES, type EmoteId } from './network/socialProtocol.ts';

/** What a body needs to act an emote out: CharacterBody, and on avatars with clips of their own its moves. */
export interface Performer {
  seated: boolean;
  scripted: boolean;
  playGesture(name: Gesture, opts?: { hold?: boolean }): boolean;
  /** Plays a clip the avatar's own model carries; false if it has none of that name. */
  playMove?(name: string, opts?: { hold?: boolean }): boolean;
}

/** Acts `emote` out on `body`: 'move' (its own clip), 'gesture' (the Mixamo one), or null (only the bubble). */
export function performEmote(body: Performer, emote: EmoteId): 'move' | 'gesture' | null {
  const e = EMOTES[emote];
  if (body.seated || body.scripted) return null;
  const opts = e.hold ? { hold: true } : undefined;
  if (e.move && body.playMove?.(e.move, opts)) return 'move';
  if (e.gesture && body.playGesture(e.gesture as Gesture, opts)) return 'gesture';
  return null;
}

/**
 * How long each baked clip lasts once loaded (s), for the crowd to stand still through it: crowd.ts has no three.js
 * and never sees the clips. Measured off the bundle; tests/bodyEmotes.test.ts checks them against it.
 */
export const GESTURE_SECONDS: Readonly<Record<EmoteGesture, number>> = {
  Sit2: 5.933,
  BackStep: 1.833,
  PickFruit: 6.2,
  JumpDown: 3.633,
  SitPose: 0.033,
  Bboy: 2.2,
  Boxing: 1.667,
  Dying: 4.4,
  StandPose: 0.033,
  Uppercut: 1.667,
  Taunt: 2.767,
};

/** How the townspeople near you answer a body emote: up to `most` of those within `range` m, the nearest always. */
export interface Reaction {
  readonly gesture: EmoteGesture;
  readonly range: number;
  /** Of each one after the nearest joining in. */
  readonly chance: number;
  readonly most: number;
}

/** [guess] */
export const CROWD_REACTIONS: Readonly<Partial<Record<EmoteId, Reaction>>> = {
  dance: { gesture: 'Bboy', range: 8, chance: 0.5, most: 3 }, // dance with you
  // Taunt and Boxing are deliberately not here: they read as a gun/shoot pose on an ordinary body. The alert clip
  // belongs to the duty guards alone (routineGame.ts), when you walk close to one.
  dead: { gesture: 'BackStep', range: 6, chance: 0.7, most: 3 }, // step back from somebody dropping dead
};
