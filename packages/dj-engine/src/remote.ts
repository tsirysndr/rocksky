// A session with a playerd DJ engine over WebRTC data channels. `ctl` is
// reliable and ordered and carries commands, state and waveform peaks;
// `rt` is unreliable and unordered and carries the continuous controls one
// way and the 30 Hz telemetry frames the other. Only the latest value of
// either matters, so a lost datagram costs nothing.

import type { Peaks } from "./analysis";
import { decode, encode, type Packable } from "./msgpack";
import type { Signaller } from "./signal";

export const REMOTE_PROTOCOL_VERSION = 1;

export interface RemoteTrackRef {
  id: string;
  url: string;
  uploadId: string;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  art: string | null;
  duration: number;
  key: string | null;
  bpm: number | null;
}

export interface RemoteDeckState {
  track: RemoteTrackRef | null;
  loading: boolean;
  error: string | null;
  duration: number;
  playing: boolean;
  pitch: number;
  bpm: number | null;
  key: string | null;
  beatOffset: number;
  sync: boolean;
  keylock: boolean;
  cue: number;
  hotcues: (number | null)[];
  loop: { start: number; end: number; beats: number } | null;
  loopBeats: number;
  jumpBeats: number;
  gain: number;
  eq: [number, number, number];
  kills: [boolean, boolean, boolean];
  filter: number;
  fader: number;
  fx: {
    kind: string;
    on: boolean;
    amount: number;
    param: number;
    controls?: number[];
  };
  headphones: boolean;
  replayGain?: number | null;
}

export type BroadcastServerType = "icecast2" | "shoutcast" | "icecast1";
export type BroadcastFormat = "mp3" | "ogg" | "opus";
export type BroadcastChannels = "auto" | "mono" | "stereo";
export type BroadcastStatus =
  | "unconnected"
  | "connecting"
  | "connected"
  | "failure";
export type BroadcastOverall = BroadcastStatus | "warning";

/** A live broadcasting source connection, as the engine stores it. */
export type BroadcastProfile = {
  name: string;
  enabled: boolean;
  serverType: BroadcastServerType;
  host: string;
  port: number;
  mount: string;
  login: string;
  password: string;
  streamName: string;
  streamDescription: string;
  streamGenre: string;
  streamWebsite: string;
  streamPublic: boolean;
  format: BroadcastFormat;
  bitrate: number;
  channels: BroadcastChannels;
  reconnect: boolean;
  reconnectFirstDelay: number;
  reconnectPeriod: number;
  limitReconnects: boolean;
  maximumRetries: number;
  metadataFormat: string;
  staticMetadata: boolean;
  customArtist: string;
  customTitle: string;
  oggDynamicUpdate: boolean;
};

export type BroadcastConnection = {
  name: string;
  status: BroadcastStatus;
  error: string | null;
  retries: number;
};

/** Live broadcasting as the engine reports it. */
export type BroadcastState = {
  enabled: boolean;
  status: BroadcastOverall;
  connections: BroadcastConnection[];
  profiles: BroadcastProfile[];
  /** The engine's built-in Icecast server, when it runs one. */
  server?: { url: string; listeners: number } | null;
};

export const BROADCAST_BITRATES = [
  320, 256, 224, 192, 160, 128, 112, 96, 80, 64, 48, 32,
] as const;

/** The engine's defaults for a new source connection. */
export const defaultBroadcastProfile = (name: string): BroadcastProfile => ({
  name,
  enabled: false,
  serverType: "icecast2",
  host: "",
  port: 8000,
  mount: "",
  login: "source",
  password: "",
  streamName: "Rocksky",
  streamDescription: "This stream is online for testing purposes!",
  streamGenre: "Live Mix",
  streamWebsite: "https://rocksky.app",
  streamPublic: false,
  format: "mp3",
  bitrate: 128,
  channels: "stereo",
  reconnect: true,
  reconnectFirstDelay: 0,
  reconnectPeriod: 5,
  limitReconnects: true,
  maximumRetries: 10,
  metadataFormat: "$artist - $title",
  staticMetadata: false,
  customArtist: "",
  customTitle: "",
  oggDynamicUpdate: false,
});

export interface RemoteState {
  a: RemoteDeckState;
  b: RemoteDeckState;
  mixer: {
    crossfader: number;
    master: number;
    masterBpm: number | null;
    masterMode: "auto" | "manual";
    masterManualBpm: number;
    headphoneDevice: string | null;
    headphoneDevices: string[];
    /** Absent from engines that predate live broadcasting. */
    broadcast?: BroadcastState;
  };
}

export interface DeckFrame {
  pos: number;
  playing: boolean;
  rate: number;
  levels: [number, number];
  /** performance.now() when the frame arrived. */
  at: number;
}

export type RemoteCommand = { t: string } & Record<string, Packable>;

export interface RemoteSessionEvents {
  state(state: RemoteState): void;
  peaks(deck: "a" | "b", peaks: Peaks): void;
  welcome(info: { name: string; sampleRate: number }): void;
  error(message: string): void;
  closed(reason: string): void;
}

export type ConnectionPhase = "connecting" | "connected" | "failed" | "closed";

const PING_INTERVAL_MS = 2000;
const CONNECT_TIMEOUT_MS = 20000;
// Telemetry flows at 30 Hz and pongs every 2 s, so a connection that has
// carried nothing for this long is dead whatever the ICE layer still thinks.
const SILENCE_LIMIT_MS = 10000;
// "disconnected" mostly heals within seconds (a Wi-Fi hiccup, a laptop
// waking); only one that lasts ends the session.
const DISCONNECT_GRACE_MS = 12000;
// A frame's position is as stale as the engine's last audio block plus the
// network, so taken literally the playhead would jump back and forth by tens
// of milliseconds thirty times a second. The playhead runs on its own clock
// and is only steered toward what the frames report; a larger disagreement
// is a seek or a transport change and is taken at once.
const SNAP_SECONDS = 0.2;
const STEER_FRACTION = 0.1;

interface Anchor {
  pos: number;
  at: number;
  rate: number;
  playing: boolean;
}

export class RemoteDjSession {
  readonly id = Math.random().toString(36).slice(2, 10);
  phase: ConnectionPhase = "connecting";
  name = "";
  sampleRate = 44100;
  /** Round trip over the data channel, milliseconds, smoothed. */
  rttMs: number | null = null;
  frames: Record<"a" | "b", DeckFrame> = {
    a: { pos: 0, playing: false, rate: 0, levels: [0, 0], at: 0 },
    b: { pos: 0, playing: false, rate: 0, levels: [0, 0], at: 0 },
  };
  masterLevel = 0;
  private anchors: Record<"a" | "b", Anchor | null> = { a: null, b: null };
  private pc: RTCPeerConnection | null = null;
  private ctl: RTCDataChannel | null = null;
  private rt: RTCDataChannel | null = null;
  private handlers: Partial<RemoteSessionEvents> = {};
  private pingTimer: number | null = null;
  private graceTimer: number | null = null;
  private lastHeardAt = 0;
  private peakBuffers: Record<
    "a" | "b",
    { total: number; bins: Float32Array; rate: number } | null
  > = {
    a: null,
    b: null,
  };
  private unIce: (() => void) | null = null;

  constructor(private signaller: Signaller) {}

  on<K extends keyof RemoteSessionEvents>(
    event: K,
    handler: RemoteSessionEvents[K],
  ) {
    this.handlers[event] = handler;
    return this;
  }

  async connect(): Promise<void> {
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    this.pc = pc;
    const ctl = pc.createDataChannel("ctl", { ordered: true });
    const rt = pc.createDataChannel("rt", {
      ordered: false,
      maxRetransmits: 0,
    });
    ctl.binaryType = "arraybuffer";
    rt.binaryType = "arraybuffer";
    this.ctl = ctl;
    this.rt = rt;
    ctl.onmessage = (e) => this.receive(e.data as ArrayBuffer);
    rt.onmessage = (e) => this.receive(e.data as ArrayBuffer);
    const opened = new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(
        () => reject(new Error("Connection timed out.")),
        CONNECT_TIMEOUT_MS,
      );
      ctl.onopen = () => {
        window.clearTimeout(timer);
        resolve();
      };
      const gone = () => {
        window.clearTimeout(timer);
        reject(new Error("The player went away."));
        this.teardown("The player went away.");
      };
      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === "connected") {
          if (this.graceTimer !== null) window.clearTimeout(this.graceTimer);
          this.graceTimer = null;
        } else if (state === "failed" || state === "closed") {
          gone();
        } else if (state === "disconnected" && this.graceTimer === null) {
          this.graceTimer = window.setTimeout(() => {
            this.graceTimer = null;
            gone();
          }, DISCONNECT_GRACE_MS);
        }
      };
    });
    if (this.signaller.trickle) {
      pc.onicecandidate = (e) => {
        if (e.candidate) this.signaller.ice?.(this.id, e.candidate.toJSON());
      };
      this.unIce =
        this.signaller.onIce?.(this.id, (c) => {
          void pc.addIceCandidate(c).catch(() => undefined);
        }) ?? null;
    }
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    if (!this.signaller.trickle) await this.gathered(pc);
    const local = pc.localDescription?.sdp;
    if (!local) throw new Error("No local description.");
    const answer = await this.signaller.offer(this.id, local);
    await pc.setRemoteDescription({ type: "answer", sdp: answer });
    await opened;
    this.phase = "connected";
    this.lastHeardAt = performance.now();
    this.send({ t: "hello", v: REMOTE_PROTOCOL_VERSION });
    this.pingTimer = window.setInterval(() => this.ping(), PING_INTERVAL_MS);
    this.ping();
  }

  private gathered(pc: RTCPeerConnection) {
    if (pc.iceGatheringState === "complete") return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = window.setTimeout(resolve, 2500);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === "complete") {
          window.clearTimeout(timer);
          resolve();
        }
      };
    });
  }

  private ping() {
    if (performance.now() - this.lastHeardAt > SILENCE_LIMIT_MS) {
      this.teardown("The player stopped answering.");
      return;
    }
    this.sendRt({ t: "ping", sent: performance.now() });
  }

  get connected() {
    return this.phase === "connected" && this.ctl?.readyState === "open";
  }

  /** Reliable path: anything that must arrive, in order. */
  send(cmd: RemoteCommand) {
    if (this.ctl?.readyState !== "open") return;
    this.ctl.send(encode(cmd));
  }

  /** Lossy path for continuous controls; falls back to `ctl` until `rt` opens. */
  sendRt(cmd: RemoteCommand) {
    if (this.rt?.readyState === "open") this.rt.send(encode(cmd));
    else this.send(cmd);
  }

  /** The deck's playhead now, run forward from its steered anchor. */
  position(deck: "a" | "b"): number {
    const a = this.anchors[deck];
    if (!a) return 0;
    const elapsed = a.playing ? (performance.now() - a.at) / 1000 : 0;
    return Math.max(0, a.pos + elapsed * a.rate);
  }

  /** A seek issued here shows at once rather than a frame later. */
  assume(deck: "a" | "b", pos: number) {
    const at = performance.now();
    this.frames[deck] = { ...this.frames[deck], pos, at };
    const a = this.anchors[deck];
    this.anchors[deck] = {
      pos,
      at,
      rate: a?.rate ?? this.frames[deck].rate,
      playing: a?.playing ?? this.frames[deck].playing,
    };
  }

  private steer(deck: "a" | "b", f: DeckFrame) {
    const a = this.anchors[deck];
    const snap = (): Anchor => ({
      pos: f.pos,
      at: f.at,
      rate: f.rate,
      playing: f.playing,
    });
    if (!a || a.playing !== f.playing || !f.playing) {
      this.anchors[deck] = snap();
      return;
    }
    const elapsed = (f.at - a.at) / 1000;
    const predicted = a.pos + elapsed * a.rate;
    const err = f.pos - predicted;
    if (Math.abs(err) > SNAP_SECONDS || Math.abs(f.rate - a.rate) > 0.02) {
      this.anchors[deck] = snap();
      return;
    }
    // Never further than half the ground covered since the last frame, so
    // the playhead slows or hurries but never visibly stalls or reverses.
    const bound = Math.max(0, elapsed * a.rate * 0.5);
    const nudge = Math.max(-bound, Math.min(bound, err * STEER_FRACTION));
    this.anchors[deck] = {
      pos: predicted + nudge,
      at: f.at,
      rate: f.rate,
      playing: true,
    };
  }

  private receive(data: ArrayBuffer) {
    let msg: Packable;
    try {
      msg = decode(data);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
    this.lastHeardAt = performance.now();
    const m = msg as Record<string, Packable>;
    switch (m.t) {
      case "welcome": {
        this.name = String(m.name ?? "");
        this.sampleRate = Number(m.sampleRate ?? 44100);
        this.handlers.welcome?.({
          name: this.name,
          sampleRate: this.sampleRate,
        });
        break;
      }
      case "state":
        this.handlers.state?.(m.state as unknown as RemoteState);
        break;
      case "frame": {
        const at = performance.now();
        for (const id of ["a", "b"] as const) {
          const d = m[id] as Record<string, Packable>;
          this.frames[id] = {
            pos: Number(d.pos),
            playing: !!d.playing,
            rate: Number(d.rate),
            levels: d.levels as [number, number],
            at,
          };
          this.steer(id, this.frames[id]);
        }
        this.masterLevel = Number(m.master ?? 0);
        break;
      }
      case "peaks": {
        const deck = m.deck as "a" | "b";
        const total = Number(m.total);
        const offset = Number(m.offset);
        const bins = m.bins as Uint8Array;
        const rate = Number(m.sampleRate);
        let buffer = this.peakBuffers[deck];
        if (!buffer || buffer.total !== total || buffer.rate !== rate) {
          buffer = { total, rate, bins: new Float32Array(total) };
          this.peakBuffers[deck] = buffer;
        }
        for (let i = 0; i < bins.length && offset + i < total; i++)
          buffer.bins[offset + i] = bins[i] / 255;
        if (offset + bins.length >= total) {
          this.peakBuffers[deck] = null;
          this.handlers.peaks?.(deck, { bins: buffer.bins, sampleRate: rate });
        }
        break;
      }
      case "pong": {
        const rtt = performance.now() - Number(m.sent);
        this.rttMs = this.rttMs === null ? rtt : this.rttMs * 0.8 + rtt * 0.2;
        break;
      }
      case "error":
        this.handlers.error?.(String(m.message ?? "Unknown error"));
        break;
      default:
        break;
    }
  }

  close() {
    this.signaller.close?.(this.id);
    this.teardown("Disconnected.");
  }

  private teardown(reason: string) {
    if (this.phase === "closed" || this.phase === "failed") return;
    // The playheads stop where they were last seen instead of running on.
    for (const id of ["a", "b"] as const) {
      const a = this.anchors[id];
      if (!a) continue;
      const pos = this.position(id);
      const at = performance.now();
      this.anchors[id] = { ...a, pos, at, playing: false };
      this.frames[id] = { ...this.frames[id], pos, at, playing: false };
    }
    this.phase = this.phase === "connected" ? "closed" : "failed";
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.pingTimer = null;
    if (this.graceTimer !== null) window.clearTimeout(this.graceTimer);
    this.graceTimer = null;
    this.unIce?.();
    this.unIce = null;
    try {
      this.ctl?.close();
      this.rt?.close();
      this.pc?.close();
    } catch {
      // Already gone.
    }
    this.handlers.closed?.(reason);
  }
}
