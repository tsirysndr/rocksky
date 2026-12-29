import type { DjEq } from "@rocksky/actor-profile/schema.mjs";
import { type DeckId, type DjState, dj } from "@rocksky/dj-engine/engine";
import { getDefaultStore } from "jotai";
import {
  type DjMixerSettings,
  type DjProgramme,
  djEngineAtom,
  djEngineKey,
  djMixerByEngineAtom,
  djMixerSettingsAtom,
  djProgrammeAtom,
  flatMixerSettings,
} from "../../atoms/djConsole";
import { playerAtom } from "../../atoms/player";

// The mixer's knobs survive a reload, per audio engine: EQ, filter, kills and
// trim per channel and the master level live in a stored map keyed by the
// engine they were set on. They are pushed into whichever engine is live once
// it settles and written back, debounced, whenever they move.

const WRITE_DELAY_MS = 300;

export function currentSettings(state: DjState = dj.state): DjMixerSettings {
  const { decks, mixer } = state;
  const channel = (id: DeckId) => ({
    eq: decks[id].eq,
    kills: decks[id].kills,
    gain: decks[id].gain,
    filter: decks[id].filter,
  });
  return { a: channel("a"), b: channel("b"), master: mixer.master };
}

/** The stored settings for an engine; "local" inherits the pre-engine store. */
export function settingsFor(
  key: string,
  byEngine: Record<string, DjMixerSettings>,
  legacy: DjMixerSettings,
): DjMixerSettings {
  const base =
    byEngine[key] ?? (key === "local" ? legacy : null) ?? flatMixerSettings();
  return {
    a: { ...base.a, filter: base.a.filter ?? 0 },
    b: { ...base.b, filter: base.b.filter ?? 0 },
    master: base.master,
  };
}

/**
 * Which engine the knobs belong to right now: the browser when no remote
 * session exists, the remote once it is connected, nothing in between.
 */
export function settledEngineKey(
  state: DjState,
  choiceKey: string,
): string | null {
  if (!state.remote) return state.ready ? "local" : null;
  return state.remote.phase === "connected" ? choiceKey : null;
}

function restore(settings: DjMixerSettings) {
  for (const id of ["a", "b"] as const) {
    const deck = dj.deck(id);
    const s = settings[id];
    deck.setGain(s.gain);
    s.eq.forEach((v, i) => deck.setEq(i as 0 | 1 | 2, v));
    s.kills.forEach((on, i) => deck.setKill(i as 0 | 1 | 2, on));
    deck.setFilter(s.filter ?? 0);
  }
  dj.setMaster(settings.master);
}

// Restore only the EQ of the selected engine. Never move controls in a live set.
export function restoreProfileEq(eq: DjEq) {
  const store = getDefaultStore();
  const key = djEngineKey(store.get(djEngineAtom));
  if (dj.state.decks.a.playing || dj.state.decks.b.playing) return;
  const all = store.get(djMixerByEngineAtom);
  const base = settingsFor(key, all, store.get(djMixerSettingsAtom));
  store.set(djMixerByEngineAtom, {
    ...all,
    [key]: { ...base, a: { ...base.a, ...eq.a }, b: { ...base.b, ...eq.b } },
  });
  if (settledEngineKey(dj.state, key) !== key) return;
  for (const id of ["a", "b"] as const) {
    const deck = dj.deck(id);
    eq[id].eq.forEach((v, i) => deck.setEq(i as 0 | 1 | 2, v));
    eq[id].kills.forEach((v, i) => deck.setKill(i as 0 | 1 | 2, v));
  }
}

export function currentProgramme(state: DjState = dj.state): DjProgramme {
  return {
    queue: state.queue,
    queueIndex: state.queueIndex,
    autoDj: state.autoDj,
  };
}

let installed = false;

/** Idempotent: wires the stored settings and programme to the engine. */
export function installDjPersistence() {
  if (installed) return;
  installed = true;
  const store = getDefaultStore();

  // The programme first: a set that was running keeps its queue, its place
  // and Auto DJ, and the miniplayer shows the DJ again.
  const programme = store.get(djProgrammeAtom);
  if (programme.queue.length && !dj.state.queue.length) {
    dj.restoreProgramme(
      programme.queue,
      programme.queueIndex,
      programme.autoDj,
    );
    if (store.get(playerAtom) === null) store.set(playerAtom, "dj");
  }
  let lastProgramme = JSON.stringify(currentProgramme());
  let programmeTimer: ReturnType<typeof setTimeout> | null = null;
  dj.subscribe(() => {
    if (programmeTimer !== null) return;
    programmeTimer = setTimeout(() => {
      programmeTimer = null;
      const next = currentProgramme();
      const json = JSON.stringify(next);
      if (json === lastProgramme) return;
      lastProgramme = json;
      store.set(djProgrammeAtom, next);
    }, WRITE_DELAY_MS);
  });
  let activeKey: string | null = null;
  let applying = false;
  let last = "";
  let timer: ReturnType<typeof setTimeout> | null = null;

  // Restoring moves knobs, and every move emits a state change that lands
  // back here; the key is claimed first and re-entry is refused so a restore
  // never triggers itself.
  const apply = (key: string) => {
    activeKey = key;
    applying = true;
    try {
      restore(
        settingsFor(
          key,
          store.get(djMixerByEngineAtom),
          store.get(djMixerSettingsAtom),
        ),
      );
    } finally {
      applying = false;
    }
    last = JSON.stringify(currentSettings());
  };

  const sync = () => {
    if (applying) return;
    const key = settledEngineKey(
      dj.state,
      djEngineKey(store.get(djEngineAtom)),
    );
    if (!key) return;
    if (key !== activeKey) {
      apply(key);
      return;
    }
    if (timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      if (activeKey !== key) return;
      const next = currentSettings();
      const json = JSON.stringify(next);
      if (json === last) return;
      last = json;
      store.set(djMixerByEngineAtom, {
        ...store.get(djMixerByEngineAtom),
        [key]: next,
      });
    }, WRITE_DELAY_MS);
  };

  dj.onReady(sync);
  dj.subscribe(sync);
  store.sub(djEngineAtom, sync);
}
