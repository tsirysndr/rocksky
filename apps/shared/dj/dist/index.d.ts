// Hand-written types for the bundle spago emits next to this file from
// purescript/dj (module Rocksky.Dj). Keep in step with that module's exports.

export interface Key {
  root: number;
  isMajor: boolean;
}

export interface Mixable {
  key?: string | null;
  bpm?: number | null;
}

export interface Plan {
  seconds: number;
  sync: boolean;
  bassSwap: boolean;
}

export declare const autoSyncMax: number;
export declare const nearEnough: number;
export declare const phraseBeats: number;

export declare function beatLength(bpm: number): number;
export declare function parseKey(value: string | null | undefined): Key | null;
export declare function keyName(key: Key): string;
export declare function wheelPosition(key: Key): number;
export declare function camelot(key: Key): string;
export declare function keyDistance(a: Key | null, b: Key | null): number;
export declare function syncPitch(target: number, mine: number): number;
export declare function tempoDistance(
  a: number | null | undefined,
  b: number | null | undefined,
): number;
export declare function planTransition(
  from: Mixable,
  to: Mixable,
  maxSeconds: number,
): Plan;
export declare function atPhraseBoundary(
  seconds: number,
  bpm: number | null,
  beatOffset: number,
): boolean;
export declare function secondsToPhrase(
  seconds: number,
  bpm: number | null,
  beatOffset: number,
): number;
export declare function transitionCost(from: Mixable, to: Mixable): number;
export declare function compatible(from: Mixable, to: Mixable): boolean;
export declare function autoDjOrder<T extends Mixable>(
  tracks: T[],
  start: number | null,
  random: () => number,
): T[];
