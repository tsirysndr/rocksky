// The Auto DJ programme: which track follows which. The rules live in the
// PureScript library (purescript/dj, see ../dj/README.md); this is its
// TypeScript doorway with the historical names.

import * as Dj from "../dj/dist/index.js";

export type MixableTrack = Dj.Mixable;

/** 0 = same key, 1 = a safe neighbour, 2 = a stretch, 3 = a clash. */
export const keyDistance = Dj.keyDistance;

/** Relative tempo gap after choosing the closest of ×½, ×1, ×2. */
export const tempoDistance = Dj.tempoDistance;

export const transitionCost = Dj.transitionCost;

/** Tempo within the sync range and the keys the same, neighbours or relatives. */
export const compatible = Dj.compatible;

/** Transitions this close to the best one are all good: pick among them. */
export const NEAR_ENOUGH = Dj.nearEnough;

/**
 * Nearest-neighbour ordering with a dice roll: compatible tracks first,
 * then tempo matches, and a cut only when nothing else is left. Two runs on
 * the same list give two different, equally mixable sets.
 */
export function autoDjOrder<T extends MixableTrack>(
  tracks: T[],
  start?: number,
  random: () => number = Math.random,
): T[] {
  return Dj.autoDjOrder(tracks, start ?? null, random);
}
