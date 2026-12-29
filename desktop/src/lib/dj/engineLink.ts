// Applies the persisted engine choice to the singleton engine. The session
// belongs to the engine, not to the console, so closing the console or
// leaving the library keeps the mix running on the playerd.

import { dj } from "@rocksky/dj-engine/engine";
import { httpSignaller, relaySignaller } from "@rocksky/dj-engine/signal";
import { type DjEngineChoice, djEngineKey } from "../../atoms/djConsole";
import { isTauri } from "../tauri";
import { tauriBroadcastHost } from "./broadcastHost";

// The desktop app can stream the in-app mix itself; playerd engines bring
// their own broadcasting, which the engine prefers while one is connected.
if (typeof window !== "undefined" && isTauri()) {
  dj.setBroadcastHost(tauriBroadcastHost());
}

let applied = "";

export function applyDjEngineChoice(choice: DjEngineChoice, force = false) {
  const key = djEngineKey(choice);
  if (!force && key === applied) return;
  applied = key;
  if (choice.kind === "local") {
    dj.disconnectRemote();
    return;
  }
  const signaller =
    choice.kind === "loopback"
      ? httpSignaller()
      : relaySignaller(choice.deviceId);
  const name =
    choice.kind === "loopback" ? "playerd on this computer" : choice.name;
  dj.connectRemote(signaller, name).catch(() => undefined);
}

export function reconnectDjEngine(choice: DjEngineChoice) {
  applyDjEngineChoice(choice, true);
}
