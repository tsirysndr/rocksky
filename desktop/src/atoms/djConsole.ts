import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";

export const djConsoleOpenAtom = atom(false);

/** Header strip only: decks and mixer folded away. */
export const djConsoleCompactAtom = atom(false);

export interface DjChannelSettings {
  eq: [number, number, number];
  kills: [boolean, boolean, boolean];
  gain: number;
}

export interface DjMixerSettings {
  a: DjChannelSettings;
  b: DjChannelSettings;
  master: number;
}

const flatChannel = (): DjChannelSettings => ({
  eq: [0, 0, 0],
  kills: [false, false, false],
  gain: 0,
});

/** EQ, kills, trim and master level, kept across reloads. */
export const djMixerSettingsAtom = atomWithStorage<DjMixerSettings>(
  "dj:mixer",
  { a: flatChannel(), b: flatChannel(), master: 1 },
  undefined,
  { getOnInit: true },
);

/** Where the mix is rendered: this browser, or a playerd reached by signalling. */
export type DjEngineChoice =
  | { kind: "local" }
  | { kind: "loopback" }
  | { kind: "device"; deviceId: string; name: string };

export const djEngineAtom = atomWithStorage<DjEngineChoice>(
  "dj:engine",
  { kind: "local" },
  undefined,
  { getOnInit: true },
);
