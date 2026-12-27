import { beforeEach, describe, expect, it, vi } from "vitest";
import { DjHost, type HostPeer, peaksSlices, stateOut } from "./host";
import { decode, encode } from "./msgpack";

type Sent = { label: string; msg: Record<string, unknown> };

function fakeDeck() {
  return {
    peaks: null as null | { bins: Float32Array; sampleRate: number },
    state: {
      track: null,
      loadedAt: 0,
      loading: false,
      error: null,
      duration: 0,
      playing: false,
      pitch: 0,
      bpm: null,
      key: null,
      beatOffset: 0,
      keylock: false,
      sync: false,
      cue: 0,
      hotcues: Array(8).fill(null),
      loop: null,
      loopBeats: 4,
      jumpBeats: 4,
      fx: { kind: "echo", on: false, amount: 0.5, param: 0.4 },
      gain: 0,
      eq: [0, 0, 0],
      kills: [false, false, false],
      filter: 0,
      fader: 1,
      headphones: false,
    },
    position: () => 12.5,
    effectiveRate: () => 1.04,
    levels: () => [0.3, 0.2] as [number, number],
    load: vi.fn(async () => undefined),
    unload: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    togglePlay: vi.fn(),
    cuePress: vi.fn(),
    cueRelease: vi.fn(),
    seek: vi.fn(),
    setPitch: vi.fn(),
    setBend: vi.fn(),
    scrub: vi.fn(),
    backspin: vi.fn(),
    hotcue: vi.fn(),
    clearHotcue: vi.fn(),
    toggleLoop: vi.fn(),
    resizeLoop: vi.fn(),
    cycleJump: vi.fn(),
    beatJump: vi.fn(),
    setDownbeatHere: vi.fn(),
    sync: vi.fn(),
    setKeylock: vi.fn(),
    setFx: vi.fn(),
    setEq: vi.fn(),
    setKill: vi.fn(),
    setGain: vi.fn(),
    setFilter: vi.fn(),
    setFader: vi.fn(),
    setHeadphones: vi.fn(),
  };
}

function fakeEngine() {
  const decks = { a: fakeDeck(), b: fakeDeck() };
  const listeners = new Set<() => void>();
  const engine = {
    ctx: { sampleRate: 48000 },
    remote: null,
    state: {
      ready: true,
      decks: { a: decks.a.state, b: decks.b.state },
      remote: null,
      queue: [],
      queueIndex: -1,
      autoDj: true,
      mixing: false,
      mixer: {
        crossfader: 0.5,
        master: 1,
        masterBpm: null,
        masterMode: "auto",
        masterManualBpm: 128,
        headphoneDevice: "dev-2",
        headphoneDevices: [
          { id: "dev-1", label: "Speakers" },
          { id: "dev-2", label: "USB DAC" },
        ],
      },
    },
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    emit: () => {
      for (const fn of listeners) fn();
    },
    deck: (id: "a" | "b") => decks[id],
    masterLevels: () => 0.42,
    setCrossfader: vi.fn(),
    setMaster: vi.fn(),
    setMasterMode: vi.fn(),
    nudgeMasterBpm: vi.fn(),
    setHeadphoneDevice: vi.fn(async () => undefined),
  };
  return { engine, decks };
}

function peer(id: string): HostPeer & { sent: Sent[] } {
  const sent: Sent[] = [];
  return {
    id,
    sent,
    send: (label, bytes) => {
      sent.push({ label, msg: decode(bytes) as Record<string, unknown> });
    },
    close: vi.fn(),
  };
}

describe("DjHost", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("answers hello with welcome, state and peaks", () => {
    const { engine, decks } = fakeEngine();
    decks.a.peaks = { bins: new Float32Array([0, 0.5, 1]), sampleRate: 44100 };
    const host = new DjHost(engine as never, "Chrome on macOS");
    const p = peer("s1");
    host.attach(p);
    host.receive("s1", "ctl", encode({ t: "hello", v: 1 }));
    const types = p.sent.map((s) => s.msg.t);
    expect(types).toEqual(["welcome", "state", "peaks"]);
    expect(p.sent[0].msg.name).toBe("Chrome on macOS");
    expect(p.sent[0].msg.sampleRate).toBe(48000);
    const state = p.sent[1].msg.state as {
      mixer: { headphoneDevice: string; headphoneDevices: string[] };
    };
    expect(state.mixer.headphoneDevice).toBe("USB DAC");
    expect(state.mixer.headphoneDevices).toEqual(["Speakers", "USB DAC"]);
    expect(Array.from(p.sent[2].msg.bins as Uint8Array)).toEqual([0, 128, 255]);
    host.closeAll();
  });

  it("routes commands to the deck and mixer", () => {
    const { engine, decks } = fakeEngine();
    const host = new DjHost(engine as never, "x");
    const p = peer("s1");
    host.attach(p);
    const send = (m: Record<string, unknown>) =>
      host.receive("s1", "ctl", encode(m as never));
    send({ t: "play", deck: "a" });
    send({ t: "eq", deck: "b", band: 2, value: -0.5 });
    send({ t: "scrub", deck: "a", rate: null });
    send({ t: "crossfader", value: 0.25 });
    send({ t: "headphone_device", name: "Speakers" });
    send({ t: "master_mode", mode: "manual", bpm: 130 });
    send({
      t: "load",
      deck: "b",
      track: {
        id: "u1",
        url: "https://x/y.mp3",
        uploadId: "u1",
        trackId: "",
        title: "T",
        artist: "A",
        album: "",
        art: null,
        duration: 10,
        key: null,
        bpm: null,
      },
    });
    expect(decks.a.play).toHaveBeenCalled();
    expect(decks.b.setEq).toHaveBeenCalledWith(2, -0.5);
    expect(decks.a.scrub).toHaveBeenCalledWith(null);
    expect(engine.setCrossfader).toHaveBeenCalledWith(0.25);
    expect(engine.setHeadphoneDevice).toHaveBeenCalledWith("dev-1");
    expect(engine.nudgeMasterBpm).toHaveBeenCalledWith(2);
    expect(engine.setMasterMode).toHaveBeenCalledWith("manual");
    expect(decks.b.load).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u1", title: "T" }),
    );
    host.closeAll();
  });

  it("pushes state on change and frames on the lossy channel", () => {
    const { engine, decks } = fakeEngine();
    const host = new DjHost(engine as never, "x");
    const p = peer("s1");
    host.attach(p);
    decks.a.state.playing = true;
    engine.emit();
    vi.advanceTimersByTime(40);
    const state = p.sent.find((s) => s.msg.t === "state");
    expect(state?.label).toBe("ctl");
    expect((state?.msg.state as { a: { playing: boolean } }).a.playing).toBe(
      true,
    );
    const frame = p.sent.find((s) => s.msg.t === "frame");
    expect(frame?.label).toBe("rt");
    const a = (frame?.msg as { a: { pos: number; rate: number } }).a;
    expect(a.pos).toBe(12.5);
    expect(a.rate).toBeCloseTo(1.04);
    expect((frame?.msg as { master: number }).master).toBe(0.42);
    host.detach("s1");
    expect(p.close).toHaveBeenCalled();
  });

  it("slices long peak arrays and keeps the wire shape", () => {
    const bins = new Float32Array(40_000).fill(0.25);
    const slices = peaksSlices("a", { bins, sampleRate: 44100 }) as {
      offset: number;
      bins: Uint8Array;
      total: number;
    }[];
    expect(slices.length).toBe(3);
    expect(slices.map((s) => s.offset)).toEqual([0, 16384, 32768]);
    expect(slices[2].bins.length).toBe(40_000 - 32768);
    expect(slices[0].total).toBe(40_000);
    const state = stateOut(fakeEngine().engine.state as never);
    expect(Object.keys(state)).toEqual(["a", "b", "mixer"]);
  });
});
