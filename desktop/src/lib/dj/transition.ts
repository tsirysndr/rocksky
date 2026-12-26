import {
  keyDistance,
  tempoDistance,
} from "../../../../apps/shared/browser/autoDj";
import { parseKey } from "../../../../apps/shared/browser/musicKey";
import { beatLength } from "./analysis";

// How two tracks should be mixed, decided the way a DJ would: a long blend
// with the bass handed over halfway when key and tempo agree, a shorter
// synced fade when only the tempo does, and a quick cut when they clash
// (stretching a track 15% to force a sync sounds worse than a clean cut).

export interface Mixable {
  key: string | null;
  bpm: number | null;
}

export interface TransitionPlan {
  seconds: number;
  sync: boolean;
  bassSwap: boolean;
}

export const PHRASE_BEATS = 16;

export function planTransition(
  from: Mixable,
  to: Mixable,
  maxSeconds: number,
): TransitionPlan {
  const tempo = tempoDistance(from.bpm, to.bpm);
  const key = keyDistance(parseKey(from.key), parseKey(to.key));
  const sync = !!from.bpm && !!to.bpm && tempo <= 0.08;
  const blend = sync && key <= 1;
  const seconds = Math.max(2, Math.min(maxSeconds, blend ? 24 : sync ? 12 : 6));
  return { seconds, sync, bassSwap: blend };
}

/** True within half a beat after a 16-beat phrase line of the track's grid. */
export function atPhraseBoundary(
  seconds: number,
  bpm: number | null,
  beatOffset: number,
): boolean {
  if (!bpm) return true;
  const beats = (seconds - beatOffset) / beatLength(bpm);
  const into = ((beats % PHRASE_BEATS) + PHRASE_BEATS) % PHRASE_BEATS;
  return into < 0.5;
}

/** Seconds until the next phrase line, so a mix can wait for it when there is time. */
export function secondsToPhrase(
  seconds: number,
  bpm: number | null,
  beatOffset: number,
): number {
  if (!bpm) return 0;
  const beat = beatLength(bpm);
  const beats = (seconds - beatOffset) / beat;
  const into = ((beats % PHRASE_BEATS) + PHRASE_BEATS) % PHRASE_BEATS;
  return (PHRASE_BEATS - into) * beat;
}
