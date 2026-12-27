import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DjEngine, type DjTrack } from "./engine";
import type { RemoteDjSession, RemoteSessionEvents } from "./remote";
import type { Signaller } from "./signal";

const track = (id: string): DjTrack => ({
  id,
  title: id,
  artist: "a",
  art: null,
  duration: 100,
  url: `https://x/${id}`,
});

class FakeSession {
  phase: "connecting" | "connected" | "closed" | "failed" = "connecting";
  name = "";
  rttMs = null;
  closed = false;
  handlers: Partial<RemoteSessionEvents> = {};
  constructor(private readonly accept: boolean) {}
  on<K extends keyof RemoteSessionEvents>(
    event: K,
    handler: RemoteSessionEvents[K],
  ) {
    this.handlers[event] = handler;
    return this;
  }
  async connect() {
    if (!this.accept) throw new Error("refused");
    this.phase = "connected";
    this.name = "pi";
    this.handlers.welcome?.({ name: "pi", sampleRate: 44100 });
  }
  get connected() {
    return this.phase === "connected";
  }
  drop(reason: string) {
    this.phase = "closed";
    this.handlers.closed?.(reason);
  }
  close() {
    this.closed = true;
  }
}

class Harness extends DjEngine {
  sessions: FakeSession[] = [];
  accept = true;
  protected createSession(_signaller: Signaller): RemoteDjSession {
    const s = new FakeSession(this.accept);
    this.sessions.push(s);
    return s as unknown as RemoteDjSession;
  }
}

const signaller: Signaller = {
  trickle: false,
  offer: async () => "",
};

describe("a remote engine that drops out", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("window", {
      setInterval: () => 0,
      clearInterval: () => undefined,
      setTimeout,
      clearTimeout,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("stays the chosen engine and reconnects instead of playing here", async () => {
    const e = new Harness();
    await e.connectRemote(signaller, "pi");
    expect(e.state.remote?.phase).toBe("connected");
    const first = e.sessions[0];
    first.drop("The player went away.");
    expect(e.remote).toBe(first as unknown as RemoteDjSession);
    expect(e.state.remote?.phase).toBe("reconnecting");
    expect(e.state.remote?.error).toBe("The player went away.");
    await vi.advanceTimersByTimeAsync(1000);
    expect(e.sessions).toHaveLength(2);
    expect(e.remote).toBe(e.sessions[1] as unknown as RemoteDjSession);
    expect(e.state.remote?.phase).toBe("connected");
    expect(e.state.remote?.error).toBeNull();
  });

  it("backs off between refused attempts and gives up only when told to", async () => {
    const e = new Harness();
    e.accept = false;
    await e.connectRemote(signaller, "pi").catch(() => undefined);
    expect(e.state.remote?.phase).toBe("reconnecting");
    expect(e.sessions[0].closed).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(e.sessions).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1999);
    expect(e.sessions).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(e.sessions).toHaveLength(3);
    e.disconnectRemote();
    expect(e.remote).toBeNull();
    expect(e.state.remote).toBeNull();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(e.sessions).toHaveLength(3);
  });

  it("carries Auto DJ on when the engine comes back idle", async () => {
    const e = new Harness();
    e.state = {
      ...e.state,
      queue: [track("1"), track("2")],
      queueIndex: 0,
      autoDj: true,
    };
    const gone: number[] = [];
    e.goTo = async (index: number) => {
      gone.push(index);
      return true;
    };
    await e.connectRemote(signaller, "pi");
    e.sessions[0].drop("The player stopped answering.");
    await vi.advanceTimersByTimeAsync(1000);
    const idle = {
      track: null,
      loading: false,
      error: null,
      duration: 0,
      playing: false,
      pitch: 0,
      bpm: null,
      key: null,
      beatOffset: 0,
      sync: false,
      keylock: false,
      cue: 0,
      hotcues: [],
      loop: null,
      loopBeats: 4,
      jumpBeats: 4,
      gain: 1,
      eq: [0, 0, 0] as [number, number, number],
      kills: [false, false, false] as [boolean, boolean, boolean],
      filter: 0,
      fader: 1,
      fx: { kind: "echo", on: false, amount: 0, param: 0 },
      headphones: false,
    };
    const mixer = {
      crossfader: 0.5,
      master: 1,
      masterBpm: null,
      masterMode: "auto" as const,
      masterManualBpm: 120,
      headphoneDevice: null,
      headphoneDevices: [],
    };
    // A restarted engine lost the track: the interrupted entry plays again.
    e.sessions[1].handlers.state?.({ a: idle, b: idle, mixer });
    expect(gone).toEqual([0]);
    // One that finished the track still holds it: the programme moves on.
    const finished = {
      ...idle,
      track: {
        id: "1",
        url: "",
        uploadId: "",
        trackId: "",
        title: "1",
        artist: "a",
        album: "",
        art: null,
        duration: 100,
        key: null,
        bpm: null,
      },
      duration: 100,
    };
    e.sessions[1].drop("The player went away.");
    await vi.advanceTimersByTimeAsync(1000);
    e.sessions[2].handlers.state?.({ a: finished, b: idle, mixer });
    expect(gone).toEqual([0, 1]);
  });
});
