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

/**
 * Greedy nearest-neighbour ordering from the first track: at each step the
 * cheapest transition among what is left comes next. Ties keep the original
 * order, so an already-sensible list is left alone.
 */
export function autoDjOrder<T extends MixableTrack>(
  tracks: T[],
  start = 0,
): T[] {
  if (tracks.length < 3) return [...tracks];
  const remaining = tracks.map((t, i) => ({ t, i }));
  const first = Math.max(0, Math.min(tracks.length - 1, start));
  const ordered: T[] = [remaining.splice(first, 1)[0].t];
  while (remaining.length) {
    const current = ordered[ordered.length - 1];
    let best = 0;
    let bestCost = Number.POSITIVE_INFINITY;
    remaining.forEach(({ t }, k) => {
      const cost = transitionCost(current, t);
      if (cost < bestCost) {
        bestCost = cost;
        best = k;
      }
    });
    ordered.push(remaining.splice(best, 1)[0].t);
  }
  return ordered;
}
