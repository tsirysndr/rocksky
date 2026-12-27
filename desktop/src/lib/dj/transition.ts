// How two tracks should be mixed, decided the way a DJ would: a long blend
// with the bass handed over halfway when key and tempo agree, a shorter
// synced fade when only the tempo does, and a quick cut when they clash.
// The rules live in the PureScript library (see ../../../../apps/shared/dj/README.md).

import * as Dj from "../../../../apps/shared/dj/dist/index.js";

export type Mixable = Dj.Mixable;
export type TransitionPlan = Dj.Plan;

export const PHRASE_BEATS = Dj.phraseBeats;

/** The most Auto DJ will stretch a track to sync it, as a fraction of its tempo. */
export const AUTO_SYNC_MAX = Dj.autoSyncMax;

/** The pitch that puts `mine` on `target` or its half or double, whichever is nearer. */
export const syncPitch = Dj.syncPitch;

export const planTransition = Dj.planTransition;
export const atPhraseBoundary = Dj.atPhraseBoundary;
export const secondsToPhrase = Dj.secondsToPhrase;
