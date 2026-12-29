import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type BroadcastHost, DjEngine } from "./engine";
import type {
  BroadcastState,
  RemoteCommand,
  RemoteDjSession,
  RemoteSessionEvents,
  RemoteState,
} from "./remote";
import { defaultBroadcastProfile } from "./remote";
import type { Signaller } from "./signal";

const deck = (): RemoteState["a"] => ({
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
  gain: 0,
  eq: [0, 0, 0],
  kills: [false, false, false],
  filter: 0,
  fader: 1,
  fx: { kind: "echo", on: false, amount: 0.5, param: 0.4 },
  headphones: false,
});

const state = (broadcast?: BroadcastState): RemoteState => ({
  a: deck(),
  b: deck(),
  mixer: {
    crossfader: 0.5,
    master: 1,
    masterBpm: null,
    masterMode: "auto",
    masterManualBpm: 128,
    headphoneDevice: null,
    headphoneDevices: [],
    ...(broadcast ? { broadcast } : {}),
  },
});

class FakeSession {
  phase: "connecting" | "connected" | "closed" | "failed" = "connecting";
  name = "";
  rttMs = null;
  sent: RemoteCommand[] = [];
  handlers: Partial<RemoteSessionEvents> = {};
  on<K extends keyof RemoteSessionEvents>(
    event: K,
    handler: RemoteSessionEvents[K],
  ) {
    this.handlers[event] = handler;
    return this;
  }
  async connect() {
    this.phase = "connected";
    this.name = "pi";
    this.handlers.welcome?.({ name: "pi", sampleRate: 44100 });
  }
  get connected() {
    return this.phase === "connected";
  }
  send(cmd: RemoteCommand) {
    this.sent.push(cmd);
  }
  sendRt(cmd: RemoteCommand) {
    this.sent.push(cmd);
  }
  position() {
    return 0;
  }
  close() {
    this.phase = "closed";
  }
}

class Harness extends DjEngine {
  session: FakeSession | null = null;
  protected createSession(_signaller: Signaller): RemoteDjSession {
    this.session = new FakeSession();
    return this.session as unknown as RemoteDjSession;
  }
}

const signaller: Signaller = { trickle: false, offer: async () => "" };

describe("live broadcasting through a remote engine", () => {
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

  it("mirrors the engine's broadcast state and clears it when leaving", async () => {
    const e = new Harness();
    expect(e.state.mixer.broadcast).toBeNull();
    await e.connectRemote(signaller, "pi");
    const session = e.session as FakeSession;
    session.handlers.state?.(state());
    expect(e.state.mixer.broadcast).toBeNull();
    const broadcast: BroadcastState = {
      enabled: true,
      status: "connected",
      connections: [
        { name: "Radio", status: "connected", error: null, retries: 0 },
      ],
      profiles: [{ ...defaultBroadcastProfile("Radio"), enabled: true }],
    };
    session.handlers.state?.(state(broadcast));
    expect(e.state.mixer.broadcast).toEqual(broadcast);
    e.disconnectRemote();
    expect(e.state.mixer.broadcast).toBeNull();
  });

  it("mirrors a local host while no playerd renders the mix", async () => {
    const e = new Harness();
    const calls: string[] = [];
    const slot: { push?: (s: BroadcastState) => void } = {};
    const host: BroadcastHost = {
      subscribe(listener) {
        slot.push = listener;
        listener({
          enabled: false,
          status: "unconnected",
          connections: [],
          profiles: [],
        });
        return () => undefined;
      },
      setEnabled: (on, rate) => calls.push(`enable ${on} ${rate}`),
      setProfiles: (p) => calls.push(`profiles ${p.length}`),
      pushAudio: () => undefined,
      setNowPlaying: () => undefined,
    };
    e.setBroadcastHost(host);
    expect(e.state.mixer.broadcast?.status).toBe("unconnected");
    e.setBroadcasting(true);
    await Promise.resolve();
    await Promise.resolve();
    e.setBroadcastProfiles([defaultBroadcastProfile("Radio")]);
    expect(calls).toEqual(["enable true 44100", "profiles 1"]);
    const live: BroadcastState = {
      enabled: true,
      status: "connected",
      connections: [],
      profiles: [],
    };
    slot.push?.(live);
    expect(e.state.mixer.broadcast).toEqual(live);
    await e.connectRemote(signaller, "pi");
    (e.session as FakeSession).handlers.state?.(state());
    expect(e.state.mixer.broadcast).toBeNull();
    e.disconnectRemote();
    expect(e.state.mixer.broadcast).toEqual(live);
  });

  it("sends the toggle and the profiles as commands", async () => {
    const e = new Harness();
    await e.connectRemote(signaller, "pi");
    const session = e.session as FakeSession;
    e.setBroadcasting(true);
    const profile = defaultBroadcastProfile("Radio");
    e.setBroadcastProfiles([profile]);
    expect(session.sent).toEqual([
      { t: "broadcast", on: true },
      { t: "broadcast_profiles", profiles: [profile] },
    ]);
  });
});
