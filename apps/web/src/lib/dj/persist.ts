import { getDefaultStore } from "jotai";
import {
  type DjMixerSettings,
  djMixerSettingsAtom,
} from "../../atoms/djConsole";
import { type DeckId, dj } from "./engine";

// The mixer's knobs survive a reload: EQ, kills and trim per channel and the
// master level live in a stored atom. They are pushed into the engine once
// it is built and written back, debounced, whenever they move.

const WRITE_DELAY_MS = 300;

function current(): DjMixerSettings {
  const { decks, mixer } = dj.state;
  const channel = (id: DeckId) => ({
    eq: decks[id].eq,
    kills: decks[id].kills,
    gain: decks[id].gain,
  });
  return { a: channel("a"), b: channel("b"), master: mixer.master };
}

function restore(settings: DjMixerSettings) {
  for (const id of ["a", "b"] as const) {
    const deck = dj.deck(id);
    const s = settings[id];
    deck.setGain(s.gain);
    s.eq.forEach((v, i) => deck.setEq(i as 0 | 1 | 2, v));
    s.kills.forEach((on, i) => deck.setKill(i as 0 | 1 | 2, on));
  }
  dj.setMaster(settings.master);
}

let installed = false;

/** Idempotent: wires the stored settings to the engine. */
export function installDjPersistence() {
  if (installed) return;
  installed = true;
  const store = getDefaultStore();
  let restored = false;
  let last = JSON.stringify(store.get(djMixerSettingsAtom));
  let timer: number | null = null;
  dj.onReady(() => {
    restore(store.get(djMixerSettingsAtom));
    restored = true;
  });
  dj.subscribe(() => {
    if (!restored || timer !== null) return;
    timer = window.setTimeout(() => {
      timer = null;
      const next = current();
      const json = JSON.stringify(next);
      if (json === last) return;
      last = json;
      store.set(djMixerSettingsAtom, next);
    }, WRITE_DELAY_MS);
  });
}
