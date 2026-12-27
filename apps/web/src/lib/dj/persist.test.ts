import type { DjState } from "@rocksky/dj-engine/engine";
import { describe, expect, it } from "vitest";
import { settingsFor, settledEngineKey } from "./persist";

const legacy = {
  a: {
    eq: [0.2, 0, 0] as [number, number, number],
    kills: [false, false, false] as [boolean, boolean, boolean],
    gain: 0.1,
  },
  b: {
    eq: [0, 0, 0] as [number, number, number],
    kills: [false, true, false] as [boolean, boolean, boolean],
    gain: 0,
  },
  master: 0.8,
};

describe("mixer settings per engine", () => {
  it("gives the browser the pre-engine store and others a flat mixer", () => {
    const local = settingsFor("local", {}, legacy);
    expect(local.a.eq).toEqual([0.2, 0, 0]);
    expect(local.a.filter).toBe(0);
    expect(local.master).toBe(0.8);
    const pi = settingsFor("device:pi", {}, legacy);
    expect(pi.a.eq).toEqual([0, 0, 0]);
    expect(pi.master).toBe(1);
  });

  it("prefers the engine's own saved settings, filter included", () => {
    const saved = {
      "device:pi": { ...legacy, a: { ...legacy.a, filter: -0.4 } },
    };
    expect(settingsFor("device:pi", saved, legacy).a.filter).toBe(-0.4);
    expect(settingsFor("local", saved, legacy).a.filter).toBe(0);
  });

  it("settles on the browser, on a connected remote, and on nothing in between", () => {
    const base = { ready: true, remote: null } as unknown as DjState;
    expect(settledEngineKey(base, "device:pi")).toBe("local");
    expect(settledEngineKey({ ...base, ready: false }, "device:pi")).toBeNull();
    const connecting = {
      ...base,
      remote: { phase: "connecting" },
    } as unknown as DjState;
    expect(settledEngineKey(connecting, "device:pi")).toBeNull();
    const connected = {
      ...base,
      remote: { phase: "connected" },
    } as unknown as DjState;
    expect(settledEngineKey(connected, "device:pi")).toBe("device:pi");
  });
});
