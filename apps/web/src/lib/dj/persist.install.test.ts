import { getDefaultStore } from "jotai";
import { beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in engine whose setters emit synchronously, as the real one does:
// that is what made the restore re-enter itself.
const listeners = new Set<() => void>();
const calls: string[] = [];
const channel = () => ({
  eq: [0, 0, 0] as [number, number, number],
  kills: [false, false, false] as [boolean, boolean, boolean],
  gain: 0,
  filter: 0,
});
const fake = {
  state: {
    ready: true,
    remote: null as null | { phase: string },
    decks: { a: channel(), b: channel() },
    mixer: { master: 1 },
  },
  emit() {
    for (const fn of listeners) fn();
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  onReady(hook: () => void) {
    hook();
  },
  deck(id: "a" | "b") {
    const d = fake.state.decks[id];
    const set = (name: string, mutate: () => void) => {
      calls.push(`${id}.${name}`);
      mutate();
      fake.emit();
    };
    return {
      setGain: (v: number) => set("gain", () => (d.gain = v)),
      setEq: (band: number, v: number) => set("eq", () => (d.eq[band] = v)),
      setKill: (band: number, on: boolean) =>
        set("kill", () => (d.kills[band] = on)),
      setFilter: (v: number) => set("filter", () => (d.filter = v)),
    };
  },
  setMaster(v: number) {
    calls.push("master");
    fake.state.mixer.master = v;
    fake.emit();
  },
};

vi.mock("./engine", () => ({ dj: fake }));

const { installDjPersistence } = await import("./persist");
const { djEngineAtom, djMixerByEngineAtom } = await import(
  "../../atoms/djConsole"
);

describe("installDjPersistence", () => {
  beforeEach(() => {
    calls.length = 0;
    vi.useFakeTimers();
  });

  it("restores once without re-entering itself, then follows an engine switch", () => {
    const store = getDefaultStore();
    store.set(djMixerByEngineAtom, {
      "device:pi": {
        a: { ...channel(), gain: 0.5, filter: -0.3 },
        b: channel(),
        master: 0.7,
      },
    });
    installDjPersistence();
    expect(calls.filter((c) => c === "a.gain")).toHaveLength(1);
    expect(calls.filter((c) => c === "master")).toHaveLength(1);
    const first = calls.length;

    fake.state.decks.a.gain = 0.25;
    fake.emit();
    vi.advanceTimersByTime(400);
    expect(store.get(djMixerByEngineAtom).local?.a.gain).toBe(0.25);

    store.set(djEngineAtom, { kind: "device", deviceId: "pi", name: "Pi" });
    fake.state.remote = { phase: "connecting" };
    fake.emit();
    expect(calls.length).toBe(first);

    fake.state.remote = { phase: "connected" };
    fake.emit();
    expect(fake.state.decks.a.gain).toBe(0.5);
    expect(fake.state.decks.a.filter).toBe(-0.3);
    expect(fake.state.mixer.master).toBe(0.7);
    expect(calls.filter((c) => c === "master")).toHaveLength(2);
  });
});
