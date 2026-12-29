// Live broadcasting for the engine running inside the desktop app: the mix
// the master worklet taps goes to the Rust side (crates/dj-broadcast), which
// encodes and streams it and reports the connections' state back as events.

import type {
  BroadcastHost,
  BroadcastNowPlaying,
  BroadcastProfile,
  BroadcastState,
} from "@rocksky/dj-engine/engine";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

const IDLE: BroadcastState = {
  enabled: false,
  status: "unconnected",
  connections: [],
  profiles: [],
};

export function tauriBroadcastHost(): BroadcastHost {
  let state = IDLE;
  const listeners = new Set<(s: BroadcastState) => void>();
  const set = (next: BroadcastState) => {
    state = next;
    for (const l of listeners) l(next);
  };
  void invoke<BroadcastState>("dj_broadcast_state").then(set, () => undefined);
  void listen<BroadcastState>("dj://broadcast", (e) => set(e.payload));
  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },
    setEnabled(on, sampleRate) {
      invoke<BroadcastState>("dj_broadcast_set_enabled", { on, sampleRate })
        .then(set)
        .catch((e) => window.alert(String(e)));
    },
    setProfiles(profiles) {
      invoke<BroadcastState>("dj_broadcast_set_profiles", { profiles })
        .then(set)
        .catch((e) => window.alert(String(e)));
    },
    pushAudio(frames) {
      const bytes = new Uint8Array(
        frames.buffer,
        frames.byteOffset,
        frames.byteLength,
      );
      void invoke("dj_broadcast_audio", bytes).catch(() => undefined);
    },
    setNowPlaying(now: BroadcastNowPlaying | null) {
      void invoke("dj_broadcast_now_playing", { now }).catch(() => undefined);
    },
  };
}

export type { BroadcastProfile };
