// This browser as a DJ engine for another console on the account. The host
// answers the same protocol playerd speaks (see playerd/DJ-PROTOCOL.md):
// offers arrive through the relay, commands come in over the data channels
// and drive the local Web Audio engine, and state, peaks and telemetry go
// back out. The transport is kept behind a small peer interface so the
// protocol logic is testable without WebRTC.

import type { Peaks } from "./analysis";
import {
  type DeckId,
  type DeckState,
  type DjEngine,
  type DjState,
  type DjTrack,
  type FxState,
} from "./engine";
import { decode, encode, type Packable } from "./msgpack";
import {
  REMOTE_PROTOCOL_VERSION,
  type RemoteDeckState,
  type RemoteState,
  type RemoteTrackRef,
} from "./remote";

export interface HostPeer {
  id: string;
  send(label: "ctl" | "rt", bytes: Uint8Array): void;
  close(): void;
}

export interface HostLink {
  /** Sends a `dj.signal` frame to the account's clients. */
  signal(payload: Record<string, Packable>): void;
}

const FRAME_INTERVAL_MS = 33;
const STATE_INTERVAL_MS = 33;
const PEAKS_SLICE = 16 * 1024;
const DECKS: DeckId[] = ["a", "b"];

function deckRef(track: DjTrack): RemoteTrackRef {
  return {
    id: track.id,
    url: track.url,
    uploadId: track.remote ? "" : track.id,
    trackId: "",
    title: track.title,
    artist: track.artist,
    album: track.album ?? "",
    art: track.art,
    duration: track.duration,
    key: track.key ?? null,
    bpm: track.bpm ?? null,
  };
}

function trackFromRef(ref: RemoteTrackRef): DjTrack {
  return {
    id: ref.id || ref.uploadId || ref.url,
    title: ref.title,
    artist: ref.artist,
    album: ref.album || undefined,
    art: ref.art,
    duration: ref.duration,
    url: ref.url,
    key: ref.key,
    bpm: ref.bpm,
  };
}

function deckOut(d: DeckState): RemoteDeckState {
  return {
    track: d.track ? deckRef(d.track) : null,
    loading: d.loading,
    error: d.error,
    duration: d.duration,
    playing: d.playing,
    pitch: d.pitch,
    bpm: d.bpm,
    key: d.key,
    beatOffset: d.beatOffset,
    sync: d.sync,
    keylock: d.keylock,
    cue: d.cue,
    hotcues: d.hotcues,
    loop: d.loop,
    loopBeats: d.loopBeats,
    jumpBeats: d.jumpBeats,
    gain: d.gain,
    eq: d.eq,
    kills: d.kills,
    filter: d.filter,
    fader: d.fader,
    fx: d.fx,
    headphones: d.headphones,
    replayGain: d.replayGain,
  };
}

export function stateOut(s: DjState): RemoteState {
  const devices = s.mixer.headphoneDevices;
  const selected = devices.find((d) => d.id === s.mixer.headphoneDevice);
  return {
    a: deckOut(s.decks.a),
    b: deckOut(s.decks.b),
    mixer: {
      crossfader: s.mixer.crossfader,
      master: s.mixer.master,
      masterBpm: s.mixer.masterBpm,
      masterMode: s.mixer.masterMode,
      masterManualBpm: s.mixer.masterManualBpm,
      headphoneDevice: selected?.label ?? null,
      headphoneDevices: devices.map((d) => d.label),
    },
  };
}

export function peaksSlices(deck: DeckId, peaks: Peaks): Packable[] {
  const total = peaks.bins.length;
  const bytes = new Uint8Array(total);
  for (let i = 0; i < total; i++)
    bytes[i] = Math.round(Math.max(0, Math.min(1, peaks.bins[i])) * 255);
  const out: Packable[] = [];
  let offset = 0;
  do {
    const end = Math.min(total, offset + PEAKS_SLICE);
    out.push({
      t: "peaks",
      deck,
      sampleRate: peaks.sampleRate,
      total,
      offset,
      bins: bytes.subarray(offset, end),
    });
    offset = end;
  } while (offset < total);
  return out;
}

export class DjHost {
  private peers = new Map<string, HostPeer>();
  private frameTimer: ReturnType<typeof setInterval> | null = null;
  private stateTimer: ReturnType<typeof setInterval> | null = null;
  private stateDirty = false;
  private sentPeaks: Record<DeckId, Peaks | null> = { a: null, b: null };
  private unsubscribe: (() => void) | null = null;

  constructor(
    private engine: DjEngine,
    public name: string,
  ) {}

  get peerCount() {
    return this.peers.size;
  }

  /** The audio graph exists and this engine is not itself remote-controlled. */
  get available() {
    return this.engine.state.ready && !this.engine.remote;
  }

  attach(peer: HostPeer) {
    this.peers.set(peer.id, peer);
    if (!this.unsubscribe) {
      this.unsubscribe = this.engine.subscribe(() => {
        this.stateDirty = true;
      });
    }
    if (this.frameTimer === null)
      this.frameTimer = setInterval(() => this.sendFrame(), FRAME_INTERVAL_MS);
    if (this.stateTimer === null)
      this.stateTimer = setInterval(() => this.flushState(), STATE_INTERVAL_MS);
  }

  detach(id: string) {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    peer.close();
    if (this.peers.size === 0) this.idle();
  }

  private idle() {
    if (this.frameTimer !== null) clearInterval(this.frameTimer);
    if (this.stateTimer !== null) clearInterval(this.stateTimer);
    this.frameTimer = null;
    this.stateTimer = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  closeAll() {
    for (const id of [...this.peers.keys()]) this.detach(id);
  }

  private broadcast(label: "ctl" | "rt", msg: Packable) {
    const bytes = encode(msg);
    for (const peer of this.peers.values()) peer.send(label, bytes);
  }

  private sendState(peer?: HostPeer) {
    const msg: Packable = {
      t: "state",
      state: stateOut(this.engine.state) as unknown as Packable,
    };
    if (peer) peer.send("ctl", encode(msg));
    else this.broadcast("ctl", msg);
  }

  private flushState() {
    if (this.stateDirty) {
      this.stateDirty = false;
      this.sendState();
    }
    for (const id of DECKS) {
      const peaks = this.engine.deck(id).peaks;
      if (peaks !== this.sentPeaks[id]) {
        this.sentPeaks[id] = peaks;
        if (peaks)
          for (const slice of peaksSlices(id, peaks))
            this.broadcast("ctl", slice);
      }
    }
  }

  private sendFrame() {
    const frame = (id: DeckId) => {
      const deck = this.engine.deck(id);
      const s = deck.state;
      return {
        pos: deck.position(),
        playing: s.playing,
        rate: s.playing ? deck.effectiveRate() : 0,
        levels: deck.levels(),
      };
    };
    this.broadcast("rt", {
      t: "frame",
      clock: performance.now() / 1000,
      a: frame("a"),
      b: frame("b"),
      master: this.engine.masterLevels(),
    });
  }

  /** A message from `peer` on channel `label`. */
  receive(
    peerId: string,
    label: "ctl" | "rt",
    bytes: ArrayBuffer | Uint8Array,
  ) {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    let msg: Packable;
    try {
      msg = decode(bytes);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
    this.handle(peer, label, msg as Record<string, Packable>);
  }

  private handle(
    peer: HostPeer,
    label: "ctl" | "rt",
    m: Record<string, Packable>,
  ) {
    const deckId = m.deck === "a" || m.deck === "b" ? (m.deck as DeckId) : null;
    const deck = deckId ? this.engine.deck(deckId) : null;
    const num = (v: Packable) => (typeof v === "number" ? v : Number(v ?? 0));
    const band = (v: Packable): 0 | 1 | 2 => {
      const n = Math.max(0, Math.min(2, Math.round(num(v))));
      return n as 0 | 1 | 2;
    };
    switch (m.t) {
      case "hello":
        peer.send(
          "ctl",
          encode({
            t: "welcome",
            v: REMOTE_PROTOCOL_VERSION,
            name: this.name,
            sampleRate: this.engine.ctx?.sampleRate ?? 44100,
          }),
        );
        this.sendState(peer);
        for (const id of DECKS) {
          const peaks = this.engine.deck(id).peaks;
          if (peaks)
            for (const slice of peaksSlices(id, peaks))
              peer.send("ctl", encode(slice));
        }
        break;
      case "ping":
        peer.send(
          label,
          encode({
            t: "pong",
            sent: m.sent as number,
            clock: performance.now() / 1000,
          }),
        );
        break;
      case "load":
        if (
          deck &&
          m.track &&
          typeof m.track === "object" &&
          !Array.isArray(m.track)
        )
          void deck.load(trackFromRef(m.track as unknown as RemoteTrackRef));
        break;
      case "unload":
        deck?.unload();
        break;
      case "play":
        deck?.play();
        break;
      case "pause":
        deck?.pause();
        break;
      case "toggle":
        deck?.togglePlay();
        break;
      case "cue_press":
        deck?.cuePress();
        break;
      case "cue_release":
        deck?.cueRelease();
        break;
      case "seek":
        deck?.seek(num(m.seconds));
        break;
      case "pitch":
        deck?.setPitch(num(m.percent));
        break;
      case "bend":
        deck?.setBend(Math.sign(num(m.direction)) as -1 | 0 | 1);
        break;
      case "scrub":
        deck?.scrub(
          m.rate === null || m.rate === undefined ? null : num(m.rate),
        );
        break;
      case "backspin":
        deck?.backspin();
        break;
      case "hotcue":
        deck?.hotcue(num(m.index));
        break;
      case "hotcue_clear":
        deck?.clearHotcue(num(m.index));
        break;
      case "loop_toggle":
        deck?.toggleLoop();
        break;
      case "loop_resize":
        deck?.resizeLoop(m.double ? 2 : 0.5);
        break;
      case "jump_cycle":
        deck?.cycleJump();
        break;
      case "beat_jump":
        deck?.beatJump(num(m.direction) < 0 ? -1 : 1);
        break;
      case "downbeat_here":
        deck?.setDownbeatHere();
        break;
      case "sync":
        deck?.sync(!!m.on);
        break;
      case "keylock":
        deck?.setKeylock(!!m.on);
        break;
      case "fx":
        deck?.setFx({
          kind: String(m.kind) as FxState["kind"],
          on: !!m.on,
          amount: num(m.amount),
          param: num(m.param),
          controls: Array.isArray(m.controls)
            ? m.controls.slice(0, 8).map((v) => num(v))
            : [],
        });
        break;
      case "eq":
        deck?.setEq(band(m.band), num(m.value));
        break;
      case "kill":
        deck?.setKill(band(m.band), !!m.on);
        break;
      case "gain":
        deck?.setGain(num(m.value));
        break;
      case "filter":
        deck?.setFilter(num(m.value));
        break;
      case "fader":
        deck?.setFader(num(m.value));
        break;
      case "headphones":
        deck?.setHeadphones(!!m.on);
        break;
      case "headphone_device": {
        const name =
          m.name === null || m.name === undefined ? null : String(m.name);
        const device = name
          ? this.engine.state.mixer.headphoneDevices.find(
              (d) => d.label === name,
            )
          : null;
        void this.engine.setHeadphoneDevice(device ? device.id : null);
        break;
      }
      case "crossfader":
        this.engine.setCrossfader(num(m.value));
        break;
      case "master":
        this.engine.setMaster(num(m.value));
        break;
      case "master_mode": {
        const bpm = num(m.bpm);
        if (m.mode === "manual") {
          if (bpm > 0)
            this.engine.nudgeMasterBpm(
              bpm - this.engine.state.mixer.masterManualBpm,
            );
          this.engine.setMasterMode("manual");
        } else this.engine.setMasterMode("auto");
        break;
      }
      default:
        break;
    }
  }
}

/** Answers a console's WebRTC offer and wires the data channels to `host`. */
export class RtcAnswerer {
  private pcs = new Map<string, RTCPeerConnection>();

  constructor(
    private host: DjHost,
    private link: HostLink,
  ) {}

  async offer(session: string, sdp: string) {
    if (!this.host.available) {
      this.link.signal({
        session,
        kind: "error",
        message: "That browser's DJ console is not ready.",
      });
      return;
    }
    this.close(session);
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    this.pcs.set(session, pc);
    const channels: Partial<Record<"ctl" | "rt", RTCDataChannel>> = {};
    const peer: HostPeer = {
      id: session,
      send: (label, bytes) => {
        const dc = channels[label] ?? channels.ctl;
        if (dc?.readyState === "open") dc.send(bytes);
      },
      close: () => {
        try {
          pc.close();
        } catch {
          // Already gone.
        }
        this.pcs.delete(session);
      },
    };
    pc.ondatachannel = (e) => {
      const dc = e.channel;
      const label = dc.label === "rt" ? "rt" : "ctl";
      channels[label] = dc;
      dc.binaryType = "arraybuffer";
      dc.onmessage = (ev) =>
        this.host.receive(session, label, ev.data as ArrayBuffer);
    };
    pc.onicecandidate = (e) => {
      if (e.candidate)
        this.link.signal({
          session,
          kind: "ice",
          candidate: e.candidate.toJSON() as unknown as Packable,
        });
    };
    pc.onconnectionstatechange = () => {
      if (
        pc.connectionState === "failed" ||
        pc.connectionState === "closed" ||
        pc.connectionState === "disconnected"
      )
        this.host.detach(session);
    };
    this.host.attach(peer);
    try {
      await pc.setRemoteDescription({ type: "offer", sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.link.signal({ session, kind: "answer", sdp: answer.sdp ?? "" });
    } catch (cause) {
      this.host.detach(session);
      this.link.signal({
        session,
        kind: "error",
        message: cause instanceof Error ? cause.message : String(cause),
      });
    }
  }

  async ice(session: string, candidate: RTCIceCandidateInit) {
    const pc = this.pcs.get(session);
    if (!pc) return;
    try {
      await pc.addIceCandidate(candidate);
    } catch {
      // A candidate for a connection that already settled.
    }
  }

  close(session: string) {
    this.host.detach(session);
  }
}

/** A label like "Chrome on macOS" for the engine picker on other machines. */
export function hostLabel(): string {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  const os = /Mac OS X/.test(ua)
    ? "macOS"
    : /Windows/.test(ua)
      ? "Windows"
      : /Android/.test(ua)
        ? "Android"
        : /iPhone|iPad/.test(ua)
          ? "iOS"
          : /Linux/.test(ua)
            ? "Linux"
            : "this computer";
  return `${browser} on ${os}`;
}
