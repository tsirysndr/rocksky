import { type MusicKey, parseKey, wheelPosition } from "./musicKey";

// Orders a set of tracks the way a DJ would plan a set: each track is
// followed by the one that mixes best into it, judged on the Camelot wheel
// (same key, a neighbour, or the relative major/minor) and on how far the
// tempos sit apart, allowing a half- or double-time match.

export interface MixableTrack {
  key?: string | null;
  bpm?: number | null;
}

/** 0 = same key, 1 = a compatible neighbour, 2 = a stretch, 3 = a clash. */
export function keyDistance(a: MusicKey | null, b: MusicKey | null): number {
  if (!a || !b) return 2;
  const pa = wheelPosition(a);
  const pb = wheelPosition(b);
  const around = Math.min((pa - pb + 12) % 12, (pb - pa + 12) % 12);
  if (a.isMajor === b.isMajor) return around === 0 ? 0 : around === 1 ? 1 : 3;
  return around === 0 ? 1 : 3;
}

/** Relative tempo gap after choosing the closest of ×½, ×1, ×2. */
export function tempoDistance(
  a: number | null | undefined,
  b: number | null | undefined,
): number {
  if (!a || !b) return 0.08;
  const gap = (x: number) => Math.abs(x - a) / a;
  return Math.min(gap(b), gap(b * 2), gap(b / 2));
}

export function transitionCost(from: MixableTrack, to: MixableTrack): number {
  return (
    keyDistance(parseKey(from.key), parseKey(to.key)) +
    tempoDistance(from.bpm, to.bpm) * 10
  );
}

/** Transitions this close to the best one are all good: pick among them. */
export const NEAR_ENOUGH = 0.6;

/**
 * Nearest-neighbour ordering with a dice roll: the set starts on a random
 * track and, at each step, continues with one of the transitions that are
 * about as good as the best (within NEAR_ENOUGH), chosen at random. Two
 * runs on the same list give two different, equally mixable sets.
 */
export function autoDjOrder<T extends MixableTrack>(
  tracks: T[],
  start?: number,
  random: () => number = Math.random,
): T[] {
  if (tracks.length < 3) return [...tracks];
  const remaining = [...tracks];
  const first =
    start === undefined
      ? Math.floor(random() * tracks.length)
      : Math.max(0, Math.min(tracks.length - 1, start));
  const ordered: T[] = [remaining.splice(first, 1)[0]];
  while (remaining.length) {
    const current = ordered[ordered.length - 1];
    const costs = remaining.map((t) => transitionCost(current, t));
    const best = Math.min(...costs);
    const near = costs
      .map((cost, k) => ({ cost, k }))
      .filter(({ cost }) => cost <= best + NEAR_ENOUGH)
      .sort((x, y) => x.cost - y.cost);
    const pick = near[Math.floor(random() * near.length)].k;
    ordered.push(remaining.splice(pick, 1)[0]);
  }
  return ordered;
}
