import type { DjTrack } from "@rocksky/dj-engine/engine";
import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";

/** Open survives a reload, so a running set keeps its console and its engine link. */
export const djConsoleOpenAtom = atomWithStorage("dj:open", false, undefined, {
  getOnInit: true,
});

/** The Auto DJ programme, kept across reloads. */
export interface DjProgramme {
  queue: DjTrack[];
  queueIndex: number;
  autoDj: boolean;
}

export const djProgrammeAtom = atomWithStorage<DjProgramme>(
  "dj:programme",
  { queue: [], queueIndex: -1, autoDj: true },
  undefined,
  { getOnInit: true },
);

/** Header strip only: decks and mixer folded away. */
export const djConsoleCompactAtom = atom(false);

export interface DjChannelSettings {
  eq: [number, number, number];
  kills: [boolean, boolean, boolean];
  gain: number;
  /** The sweep filter knob, -1..1; absent in settings saved before it was kept. */
  filter?: number;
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

export const flatMixerSettings = (): DjMixerSettings => ({
  a: flatChannel(),
  b: flatChannel(),
  master: 1,
});

/** EQ, kills, trim and master level, kept across reloads (the pre-engine store). */
export const djMixerSettingsAtom = atomWithStorage<DjMixerSettings>(
  "dj:mixer",
  flatMixerSettings(),
  undefined,
  { getOnInit: true },
);

/**
 * The same settings per audio engine: each engine (this browser, a playerd,
 * another browser) keeps its own EQ, filter, trim and master, since they
 * describe that engine's sound, not the console's.
 */
export const djMixerByEngineAtom = atomWithStorage<
  Record<string, DjMixerSettings>
>("dj:mixer-by-engine", {}, undefined, { getOnInit: true });

/** Where the mix is rendered: this browser, or a playerd reached by signalling. */
export type DjEngineChoice =
  | { kind: "local" }
  | { kind: "loopback" }
  | { kind: "device"; deviceId: string; name: string };

/** The storage key an engine choice settles under. */
export const djEngineKey = (c: DjEngineChoice): string =>
  c.kind === "device" ? `device:${c.deviceId}` : c.kind;

export const djEngineAtom = atomWithStorage<DjEngineChoice>(
  "dj:engine",
  { kind: "local" },
  undefined,
  { getOnInit: true },
);
