// Applies the persisted engine choice to the singleton engine. The session
// belongs to the engine, not to the console, so closing the console or
// leaving the library keeps the mix running on the playerd.

import { type DjEngineChoice, djEngineKey } from "../../atoms/djConsole";
import { dj } from "./engine";
import { httpSignaller, relaySignaller } from "./signal";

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
