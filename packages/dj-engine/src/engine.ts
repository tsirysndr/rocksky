import {
  analyzeTrack,
  beatLength,
  beatPhase,
  nearestBeat,
  type Peaks,
} from "./analysis";
import {
  CHANNEL_PROCESSOR_NAME,
  CHANNEL_WORKLET_SOURCE,
  MASTER_PROCESSOR_NAME,
} from "./channelWorklet";
import { type DspExports, fxCode, instantiateDsp, loadDspWasm } from "./dsp";
import { fetchAudio } from "./fetchAudio";
import type { FxKind } from "./fx";
import {
  type BroadcastProfile,
  type BroadcastState,
  type ConnectionPhase,
  type RemoteDeckState,
  RemoteDjSession,
  type RemoteState,
  type RemoteTrackRef,
} from "./remote";
import { readReplayGain, replayGainFactor } from "./replaygain";
import {
  decodeWithRockbox,
  guessExtension,
  pcmToAudioBuffer,
  rockboxDecoderAvailable,
} from "./rockboxDecode";
import type { Signaller } from "./signal";
import { atPhraseBoundary, planTransition, syncPitch } from "./transition";

// The DJ engine: two worklet decks through a mixer into the speakers, with a
// separate cue bus for headphones. It lives outside React as a singleton so a
// mix keeps playing while the library page is away, and publishes immutable
// snapshots for useSyncExternalStore. Playhead positions are not in the
// snapshot: they move at audio rate and are read on demand by the waveforms.

export type DeckId = "a" | "b";

export interface DjTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  albumArtist?: string;
  art: string | null;
  duration: number;
  url: string;
  key?: string | null;
  bpm?: number | null;
  /** Catalogue identity, so the miniplayer's heart knows the song. */
  sha256?: string;
  songUri?: string;
  /** A library that hands out stream URLs on demand (desktop remote sources). */
  remote?: { source: string; id: string };
}

export interface LoopState {
  start: number;
  end: number;
  beats: number;
}

export interface FxState {
  kind: FxKind;
  on: boolean;
  amount: number;
  param: number;
  controls?: number[];
}

export interface DeckState {
  track: DjTrack | null;
  /** performance.now() when the current track was loaded. */
  loadedAt: number;
  loading: boolean;
  error: string | null;
  duration: number;
  playing: boolean;
  pitch: number;
  bpm: number | null;
  key: string | null;
  beatOffset: number;
  keylock: boolean;
  sync: boolean;
  cue: number;
  hotcues: (number | null)[];
  loop: LoopState | null;
  loopBeats: number;
  jumpBeats: number;
  fx: FxState;
  gain: number;
  eq: [number, number, number];
  kills: [boolean, boolean, boolean];
  filter: number;
  fader: number;
  headphones: boolean;
  /** Track gain in dB applied from the file's tags; null when untagged. */
  replayGain: number | null;
}

export interface MixerState {
  crossfader: number;
  master: number;
  masterBpm: number | null;
  masterMode: "auto" | "manual";
  masterManualBpm: number;
  headphoneDevice: string | null;
  headphoneDevices: { id: string; label: string }[];
  /** Live broadcasting, only while a playerd engine renders the mix. */
  broadcast: BroadcastState | null;
}

export type {
  BroadcastConnection,
  BroadcastProfile,
  BroadcastState,
} from "./remote";
export { BROADCAST_BITRATES, defaultBroadcastProfile } from "./remote";

export interface BroadcastNowPlaying {
  id: string;
  artist: string;
  title: string;
  album: string;
  bpm: number | null;
}

/**
 * Live broadcasting for the engine running in this process: a host (the
 * desktop app's Rust side) that takes the master mix and streams it. The
 * engine mirrors the host's state while no playerd renders the mix.
 */
export interface BroadcastHost {
  /** Calls `listener` now and on every change. */
  subscribe(listener: (state: BroadcastState) => void): () => void;
  setEnabled(on: boolean, sampleRate: number): void;
  setProfiles(profiles: BroadcastProfile[]): void;
  /** Interleaved stereo frames of the master mix at the engine's rate. */
  pushAudio(frames: Float32Array, sampleRate: number): void;
  setNowPlaying(now: BroadcastNowPlaying | null): void;
}

const NOW_PLAYING_POLL_MS = 1000;

/** A playerd rendering the mix instead of this browser. */
export interface RemoteEngineState {
  name: string;
  /** "reconnecting": the session dropped and the next attempt is booked. */
  phase: ConnectionPhase | "reconnecting";
  rttMs: number | null;
  error: string | null;
}

export interface DjState {
  ready: boolean;
  decks: Record<DeckId, DeckState>;
  mixer: MixerState;
  /** Set while the audio runs on a remote engine; the decks here are mirrors. */
  remote: RemoteEngineState | null;
  /** The Auto DJ programme; `queueIndex` is the entry on air (-1 for none). */
  queue: DjTrack[];
  queueIndex: number;
  autoDj: boolean;
  /** A transition is under way; the queue waits for it to finish. */
  mixing: boolean;
}

export const otherDeck = (id: DeckId): DeckId => (id === "a" ? "b" : "a");

/** The deck the audience hears most: playing, weighted by crossfader and fader. */
export function leadDeckOf(state: DjState): DeckId | null {
  const { decks, mixer } = state;
  const weight = (id: DeckId) =>
    (id === "a"
      ? Math.cos((mixer.crossfader * Math.PI) / 2)
      : Math.sin((mixer.crossfader * Math.PI) / 2)) * decks[id].fader;
  const playing = (["a", "b"] as DeckId[]).filter(
    (id) => decks[id].playing && decks[id].track,
  );
  if (playing.length) return playing.sort((x, y) => weight(y) - weight(x))[0];
  const loaded = (["a", "b"] as DeckId[]).filter((id) => decks[id].track);
  if (!loaded.length) return null;
  return loaded.sort((x, y) => decks[y].loadedAt - decks[x].loadedAt)[0];
}

/** Where a new track should go: an idle deck, never the one on air. */
export function freeDeckOf(state: DjState): DeckId {
  const { decks } = state;
  if (!decks.a.track) return "a";
  if (!decks.b.track) return "b";
  if (decks.a.playing && !decks.b.playing) return "b";
  if (decks.b.playing && !decks.a.playing) return "a";
  const lead = leadDeckOf(state);
  return lead ? otherDeck(lead) : "a";
}

/** The tracks not yet in `seen`, each once, in order. */
export function uniqueTracks(
  tracks: DjTrack[],
  seen: Set<string> = new Set(),
): DjTrack[] {
  return tracks.filter((t) => {
    if (seen.has(t.id)) return false;
    seen.add(t.id);
    return true;
  });
}

/** Seconds before the end of the track on air when the next one is fetched / mixed in. */
export const PRELOAD_SECONDS = 60;
/** The mix may start up to a phrase early to land on a phrase line. */
export const PHRASE_SLACK_SECONDS = 8;
export const MANUAL_MIX_SECONDS = 4;
/** A programmed track that would not load is asked for again this many times... */
export const LOAD_RETRIES = 2;
/** ...this far apart, before Auto DJ leaves it out and carries on. */
export const LOAD_RETRY_MS = 8_000;

export const PITCH_RANGE = 16;
/** How long a track takes to ease back to its own tempo after a synced mix. */
export const PITCH_RELEASE_SECONDS = 8;
export const HOT_CUE_COUNT = 8;
export const LOOP_SIZES = [0.125, 0.25, 0.5, 1, 2, 4, 8, 16, 32];
export const JUMP_SIZES = [1, 2, 4, 8, 16, 32];

const initialDeck = (): DeckState => ({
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
  hotcues: Array(HOT_CUE_COUNT).fill(null),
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
  replayGain: null,
});

const dB = (v: number) => 10 ** (v / 20);

class Deck {
  readonly id: DeckId;
  private engine: DjEngine;
  /** The deck and its strip (trim, EQ, filter, effect, cue send, fader,
   * crossfader share): the Rust channel in wasm, see channelWorklet.ts. */
  node!: AudioWorkletNode;
  peaks: Peaks | null = null;
  sampleRate = 44100;
  private lastPos = 0;
  private lastTime = 0;
  private rateNow = 0;
  private bend = 1;
  private replay = 1;
  private cuePreview = false;
  private abort: AbortController | null = null;
  private levelPeaks: [number, number] = [0, 0];

  constructor(id: DeckId, engine: DjEngine) {
    this.id = id;
    this.engine = engine;
  }

  build(
    ctx: AudioContext,
    master: AudioNode,
    cueBus: GainNode,
    wasm: ArrayBuffer,
  ) {
    this.sampleRate = ctx.sampleRate;
    const fx = this.state.fx;
    this.node = new AudioWorkletNode(ctx, CHANNEL_PROCESSOR_NAME, {
      numberOfInputs: 0,
      numberOfOutputs: 2,
      outputChannelCount: [2, 2],
      processorOptions: {
        wasm,
        initial: {
          eq: this.state.eq,
          kills: this.state.kills,
          filter: this.state.filter,
          trim: dB(this.state.gain * 12),
          replay: this.replay,
          fader: this.state.fader,
          cross: crossfaderGain(this.id, this.engine.state.mixer.crossfader),
          cueSend: this.state.headphones,
          effect: fx.on ? fxCode(fx.kind) : -1,
          amount: fx.amount,
          param: fx.param,
          controls: fx.controls,
        },
      },
    });
    this.node.port.onmessage = (e) => this.onMessage(e.data);
    this.node.connect(master, 0);
    this.node.connect(cueBus, 1);
  }

  get state(): DeckState {
    return this.engine.state.decks[this.id];
  }

  private get remote(): RemoteDjSession | null {
    return this.engine.remote;
  }

  private cmd(
    t: string,
    args: Record<string, number | number[] | string | boolean | null> = {},
  ) {
    this.remote?.send({ t, deck: this.id, ...args });
  }

  private cmdRt(
    t: string,
    args: Record<string, number | string | boolean | null> = {},
  ) {
    this.remote?.sendRt({ t, deck: this.id, ...args });
  }

  private patch(patch: Partial<DeckState>) {
    this.engine.patchDeck(this.id, patch);
  }

  /** A message for the channel; dropped until the graph exists, which
   * `build` then seeds from the state. */
  private post(message: unknown, transfer?: Transferable[]) {
    if (!this.node) return;
    if (transfer) this.node.port.postMessage(message, transfer);
    else this.node.port.postMessage(message);
  }

  private onMessage(m: {
    type: string;
    pos?: number;
    playing?: boolean;
    levels?: [number, number];
  }) {
    // With playerd rendering, the local channel sits idle and empty; its
    // reports say nothing about the deck the console is actually driving.
    if (this.remote) return;
    if (m.type === "levels") {
      if (m.levels) this.levelPeaks = m.levels;
    } else if (m.type === "pos") {
      this.lastPos = m.pos ?? 0;
      this.lastTime = this.engine.ctx.currentTime;
      this.rateNow = m.playing ? this.effectiveRate() : 0;
      if (
        m.playing !== undefined &&
        m.playing !== this.state.playing &&
        !this.cuePreview
      ) {
        this.patch({ playing: !!m.playing });
        this.engine.recomputeMaster();
      }
    } else if (m.type === "ended") {
      this.lastPos = this.state.duration * this.sampleRate;
      this.patch({ playing: false });
      this.engine.recomputeMaster();
      this.engine.onDeckEnded(this.id);
    }
  }

  /** Playhead in seconds, extrapolated between worklet reports. */
  position(): number {
    if (this.remote) {
      const pos = this.remote.position(this.id);
      return this.state.duration ? Math.min(this.state.duration, pos) : pos;
    }
    if (!this.engine.ctx) return 0;
    const elapsed = this.state.playing
      ? this.engine.ctx.currentTime - this.lastTime
      : 0;
    const pos = this.lastPos / this.sampleRate + elapsed * this.rateNow;
    return Math.max(0, Math.min(this.state.duration, pos));
  }

  effectiveRate(): number {
    return (1 + this.state.pitch / 100) * this.bend;
  }

  effectiveBpm(): number | null {
    const { bpm } = this.state;
    return bpm ? bpm * (1 + this.state.pitch / 100) : null;
  }

  /** Post-fader peaks, as the strip last reported them. */
  levels(): [number, number] {
    if (this.remote) return this.remote.frames[this.id].levels;
    return this.levelPeaks;
  }

  async load(track: DjTrack) {
    this.abort?.abort();
    const abort = new AbortController();
    this.abort = abort;
    if (this.remote) {
      this.peaks = null;
      this.patch({
        ...this.fresh(),
        track,
        loading: true,
        key: track.key ?? null,
      });
      if (!this.remote.connected) {
        this.patch({ loading: false, error: "The player is not connected." });
        return;
      }
      this.cmd("load", { track: trackRef(track) as never });
      // The engine's state overrides the optimistic patch above, and a
      // snapshot already in flight may still show the previous track, so a
      // mismatch only counts as a refusal once the engine had time to answer.
      const sent = performance.now();
      await this.engine.waitFor(() => {
        const d = this.state;
        if (d.track?.id === track.id)
          return (!d.loading && !!d.duration) || !!d.error;
        return performance.now() - sent > 2000;
      }, 120_000);
      if (abort.signal.aborted) return;
      // Without an answer the optimistic "loading" would outlive the request;
      // the next engine snapshot still wins over this verdict.
      const d = this.state;
      if (d.track?.id === track.id && d.loading && !d.duration && !d.error) {
        this.patch({
          loading: false,
          error: "The player did not answer the load request.",
        });
      }
      return;
    }
    this.pause();
    this.post({ type: "unload" });
    this.peaks = null;
    this.lastPos = 0;
    this.patch({
      ...initialDeck(),
      gain: this.state.gain,
      eq: this.state.eq,
      kills: this.state.kills,
      filter: this.state.filter,
      fader: this.state.fader,
      fx: this.state.fx,
      headphones: this.state.headphones,
      keylock: this.state.keylock,
      loopBeats: this.state.loopBeats,
      jumpBeats: this.state.jumpBeats,
      track,
      loadedAt: performance.now(),
      loading: true,
      key: track.key ?? null,
    });
    this.engine.recomputeMaster();
    try {
      const { bytes, contentType } = await fetchAudio(track.url, abort.signal);
      if (abort.signal.aborted) return;
      // decodeAudioData detaches the buffer, so the tags are read first.
      const rg = readReplayGain(bytes);
      const buffer = await this.engine.decode(bytes, contentType, track.url);
      if (abort.signal.aborted) return;
      const { peaks, tempo } = analyzeTrack(
        this.engine.dsp,
        buffer,
        track.bpm ?? null,
      );
      const bpm = tempo?.bpm ?? null;
      const beatOffset = tempo?.offset ?? 0;
      const channels = Array.from(
        { length: Math.min(2, buffer.numberOfChannels) },
        (_, c) => buffer.getChannelData(c).slice(),
      );
      this.peaks = peaks;
      this.replay = replayGainFactor(rg);
      this.applyReplay();
      this.post(
        { type: "load", channels, bpm, beatOffset },
        channels.map((c) => c.buffer),
      );
      this.post({ type: "rate", value: this.effectiveRate() });
      this.post({ type: "keylock", on: this.state.keylock });
      this.patch({
        loading: false,
        duration: buffer.duration,
        bpm,
        beatOffset,
        replayGain: rg?.gainDb ?? null,
      });
      this.engine.recomputeMaster();
      if (this.state.sync) this.sync(true);
    } catch (cause) {
      if (abort.signal.aborted) return;
      const message = cause instanceof Error ? cause.message : String(cause);
      this.patch({ loading: false, error: `Couldn't load: ${message}` });
    }
  }

  unload() {
    this.abort?.abort();
    if (this.remote) this.cmd("unload");
    else this.post({ type: "unload" });
    this.peaks = null;
    this.replay = 1;
    if (!this.remote) this.applyReplay();
    this.patch({
      ...initialDeck(),
      gain: this.state.gain,
      eq: this.state.eq,
      fader: this.state.fader,
    });
    this.engine.recomputeMaster();
  }

  /** A cleared deck that keeps its mixer settings. */
  fresh(): DeckState {
    return {
      ...initialDeck(),
      gain: this.state.gain,
      eq: this.state.eq,
      kills: this.state.kills,
      filter: this.state.filter,
      fader: this.state.fader,
      fx: this.state.fx,
      headphones: this.state.headphones,
      keylock: this.state.keylock,
      loopBeats: this.state.loopBeats,
      jumpBeats: this.state.jumpBeats,
      loadedAt: performance.now(),
    };
  }

  private ready() {
    return !!this.state.track && !this.state.loading && !this.state.error;
  }

  play() {
    if (!this.ready()) return;
    if (this.remote) {
      this.cmd("play");
      this.patch({ playing: true });
      return;
    }
    void this.engine.ctx.resume();
    if (this.position() >= this.state.duration - 0.01) this.seek(0);
    this.post({ type: "play" });
    this.lastTime = this.engine.ctx.currentTime;
    this.rateNow = this.effectiveRate();
    this.patch({ playing: true });
    this.engine.recomputeMaster();
  }

  pause() {
    if (this.remote) {
      this.cmd("pause");
      if (this.state.playing) this.patch({ playing: false });
      return;
    }
    this.post({ type: "pause" });
    this.lastPos = this.position() * this.sampleRate;
    this.lastTime = this.engine.ctx.currentTime;
    this.rateNow = 0;
    if (this.state.playing) this.patch({ playing: false });
    this.engine.recomputeMaster();
  }

  togglePlay() {
    if (this.state.playing) this.pause();
    else this.play();
  }

  seek(seconds: number) {
    const s = Math.max(0, Math.min(this.state.duration, seconds));
    if (this.remote) {
      this.cmd("seek", { seconds: s });
      this.remote.assume(this.id, s);
      return;
    }
    this.post({ type: "seek", pos: s * this.sampleRate });
    this.lastPos = s * this.sampleRate;
    this.lastTime = this.engine.ctx.currentTime;
  }

  private quantize(seconds: number): number {
    const { bpm, beatOffset } = this.state;
    return bpm ? Math.max(0, nearestBeat(seconds, bpm, beatOffset)) : seconds;
  }

  /** Pioneer-style CUE: stops back to the cue, previews while held, or sets it. */
  cuePress() {
    if (!this.ready()) return;
    if (this.remote) {
      this.cmd("cue_press");
      return;
    }
    if (this.state.playing) {
      this.pause();
      this.seek(this.state.cue);
      return;
    }
    const at = this.position();
    if (Math.abs(at - this.state.cue) < 0.05) {
      this.cuePreview = true;
      void this.engine.ctx.resume();
      this.post({ type: "play" });
      this.lastTime = this.engine.ctx.currentTime;
      this.rateNow = this.effectiveRate();
      return;
    }
    const cue = this.quantize(at);
    this.seek(cue);
    this.patch({ cue });
  }

  cueRelease() {
    if (this.remote) {
      this.cmd("cue_release");
      return;
    }
    if (!this.cuePreview) return;
    this.cuePreview = false;
    this.post({ type: "pause" });
    this.rateNow = 0;
    this.seek(this.state.cue);
  }

  setPitch(percent: number) {
    const pitch = Math.max(-PITCH_RANGE, Math.min(PITCH_RANGE, percent));
    this.patch({ pitch, sync: false });
    if (this.remote) {
      this.cmdRt("pitch", { percent: pitch });
      return;
    }
    this.applyRate();
    this.engine.recomputeMaster();
    this.engine.resyncFollowers(this.id);
  }

  nudgePitch(delta: number) {
    this.setPitch(Math.round((this.state.pitch + delta) * 100) / 100);
  }

  /** Temporary speed-up or slow-down while a bend button is held. */
  setBend(direction: -1 | 0 | 1) {
    this.bend = direction === 0 ? 1 : direction > 0 ? 1.06 : 0.94;
    if (this.remote) {
      this.cmd("bend", { direction });
      return;
    }
    this.applyRate();
  }

  private applyRate() {
    const rate = this.effectiveRate();
    this.lastPos = this.position() * this.sampleRate;
    this.lastTime = this.engine.ctx.currentTime;
    this.rateNow = this.state.playing ? rate : 0;
    this.post({ type: "rate", value: rate });
  }

  setKeylock(on: boolean) {
    this.patch({ keylock: on });
    if (this.remote) {
      this.cmd("keylock", { on });
      return;
    }
    this.post({ type: "keylock", on });
  }

  /** Vinyl-style scratch: the jog wheel's velocity, in multiples of 1×. */
  scrub(rate: number | null) {
    if (!this.ready()) return;
    if (this.remote) {
      if (rate === null) this.cmd("scrub", { rate: null });
      else this.cmdRt("scrub", { rate });
      return;
    }
    if (rate !== null) void this.engine.ctx.resume();
    this.post({ type: "scrub", value: rate });
    if (rate === null) {
      this.lastTime = this.engine.ctx.currentTime;
      this.rateNow = this.state.playing ? this.effectiveRate() : 0;
    }
  }

  backspin() {
    if (!this.ready()) return;
    if (this.remote) {
      this.cmd("backspin");
      return;
    }
    void this.engine.ctx.resume();
    if (!this.state.playing) this.play();
    this.post({
      type: "ramp",
      from: -3,
      to: 0,
      frames: Math.round(this.sampleRate * 0.9),
      thenPause: true,
    });
  }

  hotcue(index: number) {
    if (!this.ready()) return;
    if (this.remote) {
      this.cmd("hotcue", { index });
      return;
    }
    const at = this.state.hotcues[index];
    if (at === null) {
      const hotcues = [...this.state.hotcues];
      hotcues[index] = this.quantize(this.position());
      this.patch({ hotcues });
      return;
    }
    this.seek(at);
    if (!this.state.playing) this.play();
  }

  clearHotcue(index: number) {
    if (this.remote) {
      this.cmd("hotcue_clear", { index });
      return;
    }
    const hotcues = [...this.state.hotcues];
    hotcues[index] = null;
    this.patch({ hotcues });
  }

  private sendLoop(loop: LoopState | null) {
    this.post({
      type: "loop",
      loop: loop
        ? {
            start: loop.start * this.sampleRate,
            end: loop.end * this.sampleRate,
          }
        : null,
    });
  }

  toggleLoop() {
    if (!this.ready()) return;
    if (this.remote) {
      this.cmd("loop_toggle");
      return;
    }
    if (this.state.loop) {
      this.patch({ loop: null });
      this.sendLoop(null);
      return;
    }
    const beats = this.state.loopBeats;
    const start = this.quantize(this.position());
    const length = this.state.bpm
      ? beats * beatLength(this.state.bpm)
      : beats * 0.5;
    const loop = {
      start,
      end: Math.min(this.state.duration, start + length),
      beats,
    };
    this.patch({ loop });
    this.sendLoop(loop);
  }

  resizeLoop(factor: 2 | 0.5) {
    if (this.remote) {
      this.cmd("loop_resize", { double: factor === 2 });
      return;
    }
    const index = LOOP_SIZES.indexOf(this.state.loopBeats);
    const next =
      LOOP_SIZES[
        Math.max(
          0,
          Math.min(LOOP_SIZES.length - 1, index + (factor === 2 ? 1 : -1)),
        )
      ];
    this.patch({ loopBeats: next });
    const loop = this.state.loop;
    if (!loop) return;
    const length = this.state.bpm
      ? next * beatLength(this.state.bpm)
      : next * 0.5;
    const resized = {
      start: loop.start,
      end: Math.min(this.state.duration, loop.start + length),
      beats: next,
    };
    this.patch({ loop: resized });
    this.sendLoop(resized);
    const at = this.position();
    if (at >= resized.end)
      this.seek(
        resized.start + ((at - resized.start) % (resized.end - resized.start)),
      );
  }

  cycleJump() {
    if (this.remote) {
      this.cmd("jump_cycle");
      return;
    }
    const index = JUMP_SIZES.indexOf(this.state.jumpBeats);
    this.patch({ jumpBeats: JUMP_SIZES[(index + 1) % JUMP_SIZES.length] });
  }

  beatJump(direction: -1 | 1) {
    if (!this.ready()) return;
    if (this.remote) {
      this.cmd("beat_jump", { direction });
      return;
    }
    const beats = this.state.jumpBeats;
    const step = this.state.bpm
      ? beats * beatLength(this.state.bpm)
      : beats * 0.5;
    this.seek(this.position() + direction * step);
  }

  /** Makes the playhead a beat: the grid is re-anchored here. */
  setDownbeatHere() {
    if (!this.state.bpm) return;
    if (this.remote) {
      this.cmd("downbeat_here");
      return;
    }
    const beat = beatLength(this.state.bpm);
    this.patch({ beatOffset: this.position() % beat });
    this.post({ type: "grid", beatOffset: this.state.beatOffset });
  }

  /** Matches tempo to the master and lines the beats up when both are running. */
  sync(on: boolean) {
    this.patch({ sync: on });
    if (this.remote) {
      this.cmd("sync", { on });
      return;
    }
    if (!on) return;
    const other = this.engine.deck(this.id === "a" ? "b" : "a");
    const target = this.engine.masterBpmFor(this.id);
    const mine = this.state.bpm;
    if (!target || !mine) return;
    const pitch = Math.max(
      -PITCH_RANGE,
      Math.min(PITCH_RANGE, syncPitch(target, mine)),
    );
    this.patch({ pitch });
    this.applyRate();
    this.engine.recomputeMaster();
    if (this.state.playing && other.state.playing && other.state.bpm) {
      const theirs = beatPhase(
        other.position(),
        other.state.bpm,
        other.state.beatOffset,
      );
      const ours = beatPhase(this.position(), mine, this.state.beatOffset);
      let delta = theirs - ours;
      if (delta > 0.5) delta -= 1;
      if (delta < -0.5) delta += 1;
      this.seek(this.position() + delta * beatLength(mine));
    }
  }

  setFx(patch: Partial<FxState>) {
    const fx = { ...this.state.fx, ...patch };
    if (patch.kind && patch.kind !== this.state.fx.kind && !patch.controls) {
      delete fx.controls;
    }
    if (this.remote) {
      this.patch({ fx });
      this.cmd("fx", {
        kind: fx.kind,
        on: fx.on,
        amount: fx.amount,
        param: fx.param,
        controls: fx.controls ?? [],
      });
      return;
    }
    this.post({
      type: "effect",
      kind: fx.on ? fxCode(fx.kind) : -1,
      amount: fx.amount,
      param: fx.param,
      controls: fx.controls,
    });
    this.patch({ fx });
  }

  setGain(v: number) {
    this.patch({ gain: v });
    if (this.remote) {
      this.cmdRt("gain", { value: v });
      return;
    }
    this.applyTrim();
  }

  private applyTrim() {
    this.post({
      type: "trim",
      gain: dB(this.state.gain * 12),
    });
  }

  /** The loaded track's ReplayGain, which the strip folds into the trim. */
  private applyReplay() {
    this.post({ type: "replay", factor: this.replay });
  }

  /** This deck's constant-power share for a crossfader position. */
  setCross(x: number) {
    this.post({
      type: "cross",
      gain: crossfaderGain(this.id, x),
    });
  }

  private applyEq() {
    const { eq, kills } = this.state;
    this.post({ type: "eq", eq, kills });
  }

  setEq(band: 0 | 1 | 2, v: number) {
    const eq: [number, number, number] = [...this.state.eq];
    eq[band] = v;
    this.patch({ eq });
    if (this.remote) {
      this.cmdRt("eq", { band, value: v });
      return;
    }
    this.applyEq();
  }

  toggleKill(band: 0 | 1 | 2) {
    this.setKill(band, !this.state.kills[band]);
  }

  setKill(band: 0 | 1 | 2, on: boolean) {
    if (this.state.kills[band] === on) return;
    const kills: [boolean, boolean, boolean] = [...this.state.kills];
    kills[band] = on;
    this.patch({ kills });
    if (this.remote) {
      this.cmd("kill", { band, on });
      return;
    }
    this.applyEq();
  }

  setFilter(v: number) {
    this.patch({ filter: v });
    if (this.remote) {
      this.cmdRt("filter", { value: v });
      return;
    }
    this.post({ type: "filter", value: v });
  }

  setFader(v: number) {
    this.patch({ fader: v });
    if (this.remote) {
      this.cmdRt("fader", { value: v });
      return;
    }
    this.post({ type: "fader", value: v });
  }

  setHeadphones(on: boolean) {
    this.patch({ headphones: on });
    if (this.remote) {
      this.cmd("headphones", { on });
      return;
    }
    this.post({ type: "cueSend", on });
  }
}

/** Constant-power crossfader: deck A fades out as `x` goes 0 → 1, deck B in. */
function crossfaderGain(id: DeckId, x: number): number {
  return id === "a" ? Math.cos((x * Math.PI) / 2) : Math.sin((x * Math.PI) / 2);
}

/** What a deck sends playerd so it can fetch the same audio the browser would. */
function trackRef(track: DjTrack): RemoteTrackRef {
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

interface RemoteLink {
  signaller: Signaller;
  name: string;
}

const RECONNECT_MAX_MS = 30_000;

export class DjEngine {
  ctx!: AudioContext;
  remote: RemoteDjSession | null = null;
  private remoteLink: RemoteLink | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private rttTimer: number | null = null;
  /** Gain and limiter: the Rust master bus in wasm, see channelWorklet.ts. */
  private master!: AudioWorkletNode;
  /** The main thread's own instance of the DSP, for track analysis. */
  dsp!: DspExports;
  private cueBus!: GainNode;
  private cueAudio: HTMLAudioElement | null = null;
  private decks: Record<DeckId, Deck>;
  private listeners = new Set<() => void>();
  private booting: Promise<void> | null = null;
  private readyHooks: (() => void)[] = [];
  private fadeTimer: number | null = null;
  private masterPeak = 0;
  private broadcastHost: BroadcastHost | null = null;
  private hostBroadcast: BroadcastState | null = null;
  private unsubscribeHost: (() => void) | null = null;
  private nowPlayingTimer: number | null = null;
  private lastNowPlaying = "";
  state: DjState = {
    ready: false,
    decks: { a: initialDeck(), b: initialDeck() },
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
      headphoneDevice: null,
      headphoneDevices: [],
      broadcast: null,
    },
  };

  constructor() {
    this.decks = { a: new Deck("a", this), b: new Deck("b", this) };
  }

  getSnapshot = () => this.state;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  private emit() {
    for (const fn of this.listeners) fn();
  }

  patchDeck(id: DeckId, patch: Partial<DeckState>) {
    this.state = {
      ...this.state,
      decks: {
        ...this.state.decks,
        [id]: { ...this.state.decks[id], ...patch },
      },
    };
    this.emit();
  }

  private patchMixer(patch: Partial<MixerState>) {
    this.state = { ...this.state, mixer: { ...this.state.mixer, ...patch } };
    this.emit();
  }

  deck(id: DeckId): Deck {
    return this.decks[id];
  }

  /** Resolves when `test` holds, or after `timeoutMs`. */
  waitFor(test: () => boolean, timeoutMs: number): Promise<void> {
    if (test()) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        unsubscribe();
        window.clearTimeout(timer);
        resolve();
      };
      const timer = window.setTimeout(done, timeoutMs);
      const unsubscribe = this.subscribe(() => {
        if (test()) done();
      });
    });
  }

  private patchRemote(patch: Partial<RemoteEngineState>) {
    if (!this.state.remote) return;
    this.state = { ...this.state, remote: { ...this.state.remote, ...patch } };
    this.emit();
  }

  // ── Remote engine ────────────────────────────────────────────────────────

  /**
   * Moves the mix to a playerd: the browser's decks fall silent and become
   * mirrors of the remote state, every control forwards, and the playhead
   * and meters come from its telemetry.
   */
  async connectRemote(signaller: Signaller, name: string): Promise<void> {
    this.disconnectRemote();
    const link: RemoteLink = { signaller, name };
    this.remoteLink = link;
    // The graph may still be booting when the console opens; a deck without
    // its worklet has nothing to pause.
    if (this.state.ready) {
      for (const deck of Object.values(this.decks)) deck.pause();
    }
    this.state = {
      ...this.state,
      remote: { name, phase: "connecting", rttMs: null, error: null },
    };
    this.emit();
    await this.openRemote(link);
  }

  protected createSession(signaller: Signaller): RemoteDjSession {
    return new RemoteDjSession(signaller);
  }

  /**
   * One session with the chosen engine. The engine stays chosen whatever
   * happens to the session: a drop or a refused attempt books the next try,
   * and the decks keep mirroring the engine rather than falling back to the
   * browser, so nothing plays here while the playerd is out of reach.
   */
  private async openRemote(link: RemoteLink): Promise<void> {
    const session = this.createSession(link.signaller);
    const resumed = this.remote !== null;
    this.remote = session;
    this.syncBroadcastTap();
    let settled = false;
    session
      .on("welcome", (info) => {
        this.patchRemote({
          name: info.name || link.name,
          phase: "connected",
          error: null,
        });
      })
      .on("state", (remote) => {
        this.applyRemoteState(remote);
        if (resumed && !settled) {
          settled = true;
          this.resumeProgrammeIfIdle(remote);
        }
      })
      .on("peaks", (id, peaks) => {
        this.decks[id].peaks = peaks;
        this.emit();
      })
      .on("error", (message) => this.patchRemote({ error: message }))
      .on("closed", (reason) => {
        if (this.remote !== session) return;
        this.scheduleReconnect(link, reason);
      });
    try {
      await session.connect();
      await this.waitFor(
        () => this.remote !== session || session.name !== "",
        3000,
      );
      if (this.remote === session && session.name)
        this.patchRemote({
          name: session.name,
          phase: "connected",
          error: null,
        });
    } catch (cause) {
      if (this.remote === session) {
        this.scheduleReconnect(
          link,
          cause instanceof Error ? cause.message : String(cause),
        );
        session.close();
      }
      throw cause;
    }
    this.reconnectAttempts = 0;
    this.stopRtt();
    this.rttTimer = window.setInterval(
      () => this.patchRemote({ rttMs: session.rttMs }),
      1000,
    );
  }

  /** Books the next attempt, backing off up to half a minute between tries. */
  private scheduleReconnect(link: RemoteLink, reason: string) {
    if (this.remoteLink !== link || this.reconnectTimer !== null) return;
    this.stopRtt();
    const delay = Math.min(
      RECONNECT_MAX_MS,
      1000 * 2 ** Math.min(this.reconnectAttempts, 5),
    );
    this.reconnectAttempts += 1;
    this.patchRemote({ phase: "reconnecting", error: reason, rttMs: null });
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.remoteLink !== link) return;
      void this.openRemote(link).catch(() => undefined);
    }, delay);
  }

  /**
   * After an outage the engine may have run out of music: a restarted
   * playerd comes back with empty decks, one that stayed up has finished
   * the deck it was on. Auto DJ carries the programme on either way, from
   * the interrupted entry when the engine lost it and from the next one
   * when it still holds the track it finished.
   */
  private resumeProgrammeIfIdle(remote: RemoteState) {
    const s = this.state;
    if (!s.autoDj || s.mixing || !s.queue.length) return;
    if (remote.a.playing || remote.b.playing) return;
    const current = s.queue[s.queueIndex];
    const held =
      !!current &&
      (remote.a.track?.id === current.id || remote.b.track?.id === current.id);
    const index = held
      ? this.nextIndex()
      : s.queueIndex >= 0
        ? Math.min(s.queueIndex, s.queue.length - 1)
        : 0;
    if (index !== null) void this.goTo(index, 0);
  }

  /** Back to the browser's own decks, which start out empty. */
  disconnectRemote() {
    this.remoteLink = null;
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.reconnectAttempts = 0;
    const session = this.remote;
    if (!session) return;
    this.leaveRemote();
    session.close();
    this.state = { ...this.state, remote: null };
    this.emit();
  }

  private stopRtt() {
    if (this.rttTimer !== null) window.clearInterval(this.rttTimer);
    this.rttTimer = null;
  }

  private leaveRemote() {
    this.stopRtt();
    this.remote = null;
    this.patchMixer({ broadcast: this.hostBroadcast });
    this.syncBroadcastTap();
    for (const deck of Object.values(this.decks)) {
      deck.peaks = null;
      this.patchDeck(deck.id, { ...deck.fresh(), loadedAt: 0 });
    }
    this.patchQueue({ mixing: false });
    this.recomputeMaster();
  }

  private applyRemoteState(remote: RemoteState) {
    const ended: DeckId[] = [];
    const decks = { ...this.state.decks };
    for (const id of ["a", "b"] as DeckId[]) {
      const prev = decks[id];
      const r: RemoteDeckState = remote[id];
      const sameTrack =
        !!r.track && !!prev.track && r.track.id === prev.track.id;
      const track = r.track
        ? sameTrack
          ? prev.track
          : trackFromRef(r.track)
        : null;
      if (prev.playing && !r.playing && prev.duration) {
        const at = this.remote?.position(id) ?? 0;
        if (at >= prev.duration - 0.75) ended.push(id);
      }
      decks[id] = {
        ...prev,
        track,
        loadedAt: track ? (sameTrack ? prev.loadedAt : performance.now()) : 0,
        loading: r.loading,
        error: r.error || null,
        duration: r.duration,
        playing: r.playing,
        pitch: r.pitch,
        bpm: r.bpm,
        key: r.key ?? track?.key ?? null,
        beatOffset: r.beatOffset,
        sync: r.sync,
        cue: r.cue,
        hotcues: r.hotcues,
        loop: r.loop,
        loopBeats: r.loopBeats,
        jumpBeats: r.jumpBeats,
        gain: r.gain,
        eq: r.eq,
        kills: r.kills,
        filter: r.filter,
        fader: r.fader,
        keylock: r.keylock,
        fx: r.fx as FxState,
        headphones: r.headphones,
        replayGain: r.replayGain ?? null,
      };
      if (!track) this.decks[id].peaks = null;
    }
    this.state = {
      ...this.state,
      decks,
      mixer: {
        ...this.state.mixer,
        crossfader: remote.mixer.crossfader,
        master: remote.mixer.master,
        masterBpm: remote.mixer.masterBpm,
        masterMode: remote.mixer.masterMode,
        masterManualBpm: remote.mixer.masterManualBpm,
        headphoneDevice: remote.mixer.headphoneDevice,
        headphoneDevices: remote.mixer.headphoneDevices.map((name) => ({
          id: name,
          label: name,
        })),
        broadcast: remote.mixer.broadcast ?? null,
      },
    };
    this.emit();
    this.reconcileWithDecks();
    for (const id of ended) this.onDeckEnded(id);
  }

  /** Builds the audio graph. Call from a user gesture so the context may run. */
  init(): Promise<void> {
    if (this.booting) return this.booting;
    this.booting = (async () => {
      const ctx = new AudioContext({ latencyHint: "interactive" });
      this.ctx = ctx;
      const url = URL.createObjectURL(
        new Blob([CHANNEL_WORKLET_SOURCE], {
          type: "application/javascript",
        }),
      );
      const wasm = loadDspWasm();
      try {
        await ctx.audioWorklet.addModule(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      const dsp = await wasm;
      this.dsp = instantiateDsp(dsp);
      this.master = new AudioWorkletNode(ctx, MASTER_PROCESSOR_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: {
          wasm: dsp,
          initial: { gain: this.state.mixer.master },
        },
      });
      this.master.port.onmessage = (e) => {
        if (e.data?.type === "levels") this.masterPeak = e.data.level;
        else if (e.data?.type === "pcm")
          this.broadcastHost?.pushAudio(e.data.frames, ctx.sampleRate);
      };
      this.master.connect(ctx.destination);
      this.cueBus = ctx.createGain();
      const cueDest = ctx.createMediaStreamDestination();
      this.cueBus.connect(cueDest);
      const audio = new Audio();
      audio.srcObject = cueDest.stream;
      this.cueAudio = audio;
      for (const deck of Object.values(this.decks))
        deck.build(ctx, this.master, this.cueBus, dsp);
      this.applyCrossfader(this.state.mixer.crossfader);
      this.syncBroadcastTap();
      window.setInterval(() => this.autoDjTick(), 500);
      this.state = { ...this.state, ready: true };
      this.emit();
      for (const hook of this.readyHooks) hook();
      void this.refreshHeadphoneDevices();
    })();
    return this.booting;
  }

  /** The browser's decoder first; what it refuses goes through Rockbox's codecs. */
  async decode(
    bytes: ArrayBuffer,
    contentType: string | null,
    url: string,
  ): Promise<AudioBuffer> {
    // decodeAudioData detaches its input, so the fallback needs its own copy.
    const copy = bytes.slice(0);
    try {
      return await this.ctx.decodeAudioData(bytes);
    } catch (cause) {
      if (!(await rockboxDecoderAvailable())) throw cause;
      const ext = guessExtension(contentType, copy, url);
      const pcm = await decodeWithRockbox(copy, ext);
      return pcmToAudioBuffer(this.ctx, pcm);
    }
  }

  /** Runs once the graph exists; immediately if it already does. */
  onReady(hook: () => void) {
    if (this.state.ready) hook();
    else this.readyHooks.push(hook);
  }

  /** The output peak after the limiter, as the master bus last reported it. */
  masterLevels(): number {
    if (this.remote) return this.remote.masterLevel;
    return this.masterPeak;
  }

  /** The tempo deck `id` should follow: the manual value, or the other deck. */
  masterBpmFor(id: DeckId): number | null {
    const { mixer } = this.state;
    if (mixer.masterMode === "manual") return mixer.masterManualBpm;
    const other = this.decks[id === "a" ? "b" : "a"];
    return other.effectiveBpm();
  }

  recomputeMaster() {
    const { mixer, decks } = this.state;
    if (this.remote) return;
    if (mixer.masterMode === "manual") {
      if (mixer.masterBpm !== mixer.masterManualBpm)
        this.patchMixer({ masterBpm: mixer.masterManualBpm });
      return;
    }
    const order: DeckId[] = ["a", "b"];
    const lead =
      order.find((d) => decks[d].playing && !decks[d].sync) ??
      order.find((d) => decks[d].playing) ??
      order.find((d) => decks[d].bpm !== null);
    const bpm = lead ? this.decks[lead].effectiveBpm() : null;
    const rounded = bpm ? Math.round(bpm * 100) / 100 : null;
    if (rounded !== mixer.masterBpm) this.patchMixer({ masterBpm: rounded });
  }

  /** After deck `changed` moved its tempo, synced decks follow. */
  resyncFollowers(changed: DeckId) {
    const other: DeckId = changed === "a" ? "b" : "a";
    if (this.state.decks[other].sync && !this.state.decks[changed].sync)
      this.decks[other].sync(true);
  }

  setMasterMode(mode: "auto" | "manual") {
    this.patchMixer({ masterMode: mode });
    if (this.remote) {
      this.remote.send({
        t: "master_mode",
        mode,
        bpm: this.state.mixer.masterManualBpm,
      });
      return;
    }
    this.recomputeMaster();
    for (const id of ["a", "b"] as DeckId[])
      if (this.state.decks[id].sync) this.decks[id].sync(true);
  }

  nudgeMasterBpm(delta: number) {
    const bpm = Math.max(
      40,
      Math.min(
        240,
        Math.round((this.state.mixer.masterManualBpm + delta) * 100) / 100,
      ),
    );
    this.patchMixer({ masterManualBpm: bpm, masterMode: "manual" });
    if (this.remote) {
      this.remote.send({ t: "master_mode", mode: "manual", bpm });
      return;
    }
    this.recomputeMaster();
    for (const id of ["a", "b"] as DeckId[])
      if (this.state.decks[id].sync) this.decks[id].sync(true);
  }

  setMaster(v: number) {
    this.patchMixer({ master: v });
    if (this.remote) {
      this.remote.sendRt({ t: "master", value: v });
      return;
    }
    this.master?.port.postMessage({ type: "gain", value: v });
  }

  private applyCrossfader(x: number) {
    if (this.remote) {
      this.remote.sendRt({ t: "crossfader", value: x });
      return;
    }
    if (!this.ctx) return;
    this.decks.a.setCross(x);
    this.decks.b.setCross(x);
  }

  setCrossfader(x: number) {
    if (this.fadeTimer !== null) {
      window.clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
    const v = Math.max(0, Math.min(1, x));
    this.patchMixer({ crossfader: v });
    this.applyCrossfader(v);
  }

  /** Glides the crossfader fully to one deck over a couple of seconds. */
  fadeTo(id: DeckId, seconds = 2) {
    if (this.fadeTimer !== null) window.clearInterval(this.fadeTimer);
    const from = this.state.mixer.crossfader;
    const to = id === "a" ? 0 : 1;
    const started = performance.now();
    this.fadeTimer = window.setInterval(() => {
      const t = Math.min(1, (performance.now() - started) / (seconds * 1000));
      const v = from + (to - from) * t;
      this.patchMixer({ crossfader: v });
      this.applyCrossfader(v);
      if (t >= 1 && this.fadeTimer !== null) {
        window.clearInterval(this.fadeTimer);
        this.fadeTimer = null;
      }
    }, 16);
  }

  private patchQueue(
    patch: Partial<Pick<DjState, "queue" | "queueIndex" | "autoDj" | "mixing">>,
  ) {
    this.state = { ...this.state, ...patch };
    this.emit();
  }

  // ── Queue / Auto DJ ──────────────────────────────────────────────────────

  /**
   * Brings a programme back after a reload without starting anything. The
   * entry on air is confirmed against whatever the engine turns out to be
   * playing: a remote engine kept running through the reload, so its lead
   * deck says where the set really is.
   */
  restoreProgramme(queue: DjTrack[], queueIndex: number, autoDj: boolean) {
    if (!queue.length) return;
    this.reconcileIndex = true;
    this.patchQueue({
      queue,
      queueIndex: Math.min(queueIndex, queue.length - 1),
      autoDj,
      mixing: false,
    });
    this.reconcileWithDecks();
  }

  private reconcileIndex = false;

  /** Once after a restore: the lead deck's track locates the entry on air. */
  private reconcileWithDecks() {
    if (!this.reconcileIndex) return;
    const lead = leadDeckOf(this.state);
    const track = lead ? this.state.decks[lead].track : null;
    if (!track) return;
    this.reconcileIndex = false;
    const index = this.state.queue.findIndex((t) => t.id === track.id);
    if (index >= 0 && index !== this.state.queueIndex)
      this.patchQueue({ queueIndex: index });
  }

  /** Replaces the programme and puts `startIndex` on air. */
  /**
   * Replaces the programme. A track listed twice keeps its first entry, so
   * one pass through the queue never plays the same track again; Auto DJ
   * starts over from the top once the last entry has played.
   */
  setQueue(tracks: DjTrack[], startIndex = 0) {
    this.skipped.clear();
    const queue = uniqueTracks(tracks);
    const startId = tracks[startIndex]?.id;
    const start = Math.max(
      0,
      queue.findIndex((t) => t.id === startId),
    );
    this.patchQueue({ queue, queueIndex: -1 });
    void this.goTo(start, MANUAL_MIX_SECONDS);
  }

  enqueueNext(tracks: DjTrack[]) {
    const { queue, queueIndex } = this.state;
    const fresh = uniqueTracks(tracks, new Set(queue.map((t) => t.id)));
    if (fresh.length === 0) return;
    const at = queueIndex + 1;
    this.patchQueue({
      queue: [...queue.slice(0, at), ...fresh, ...queue.slice(at)],
    });
  }

  enqueueLast(tracks: DjTrack[]) {
    const { queue } = this.state;
    const fresh = uniqueTracks(tracks, new Set(queue.map((t) => t.id)));
    if (fresh.length === 0) return;
    this.patchQueue({ queue: [...queue, ...fresh] });
  }

  removeQueued(index: number) {
    const { queue, queueIndex } = this.state;
    if (index < 0 || index >= queue.length) return;
    const next = queue.filter((_, i) => i !== index);
    this.patchQueue({
      queue: next,
      queueIndex:
        index < queueIndex
          ? queueIndex - 1
          : index === queueIndex
            ? -1
            : queueIndex,
    });
  }

  moveQueued(from: number, to: number) {
    const queue = [...this.state.queue];
    if (from < 0 || from >= queue.length || to < 0 || to >= queue.length)
      return;
    const [moved] = queue.splice(from, 1);
    queue.splice(to, 0, moved);
    let { queueIndex } = this.state;
    if (from === queueIndex) queueIndex = to;
    else if (from < queueIndex && to >= queueIndex) queueIndex -= 1;
    else if (from > queueIndex && to <= queueIndex) queueIndex += 1;
    this.patchQueue({ queue, queueIndex });
  }

  setAutoDj(on: boolean) {
    this.patchQueue({ autoDj: on });
  }

  /**
   * The entry to play after the current one, passing over tracks that would
   * not load; Auto DJ wraps to the start. The entry on air is never its own
   * successor: a one-track programme has nothing to cue up.
   */
  nextIndex(): number | null {
    const { queue, queueIndex, autoDj } = this.state;
    for (let i = queueIndex + 1; i < queue.length; i++)
      if (!this.skipped.has(queue[i].id)) return i;
    if (!autoDj) return null;
    for (let i = 0; i < Math.min(queueIndex, queue.length); i++)
      if (!this.skipped.has(queue[i].id)) return i;
    return null;
  }

  /** Tracks Auto DJ gave up loading; cleared with the programme. */
  private skipped = new Set<string>();
  private loadRetry: { trackId: string; attempts: number; at: number } | null =
    null;
  /** The track on air ran out and its successor failed to load: nothing plays. */
  private airLost = false;

  /**
   * A programmed track that would not load: asked for again after a pause,
   * a couple of times, then left out so the set carries on. With `start`
   * the retry puts it on air as well, since nothing is playing.
   */
  private retryOrSkip(deckId: DeckId, index: number, start: boolean) {
    const track = this.state.queue[index];
    if (!track) return;
    const now = Date.now();
    if (this.loadRetry?.trackId !== track.id)
      this.loadRetry = { trackId: track.id, attempts: 0, at: now };
    const retry = this.loadRetry;
    if (retry.attempts < LOAD_RETRIES) {
      if (now - retry.at < LOAD_RETRY_MS) return;
      retry.attempts += 1;
      retry.at = now;
      if (start) void this.goTo(index, 0);
      else void this.decks[deckId].load(track);
      return;
    }
    this.skipped.add(track.id);
    this.loadRetry = null;
    const following = this.nextIndex();
    if (following !== null && start) void this.goTo(following, 0);
  }

  /** Whether a deck holds queue entry `index` and failed to load it. */
  private failedDeckFor(index: number): DeckId | null {
    const track = this.state.queue[index];
    if (!track) return null;
    for (const id of ["a", "b"] as DeckId[]) {
      const d = this.state.decks[id];
      if (d.track?.id === track.id && d.error && !d.loading) return id;
    }
    return null;
  }

  hasNext(): boolean {
    return this.nextIndex() !== null;
  }

  /** Skips to the next programmed track with a short mix. */
  nextQueued() {
    const next = this.nextIndex();
    if (next !== null) void this.goTo(next, MANUAL_MIX_SECONDS);
  }

  /**
   * Puts queue entry `index` on air: loads it on a free deck and mixes into
   * it. Resolves to whether the mix happened.
   */
  async goTo(index: number, seconds: number): Promise<boolean> {
    const track = this.state.queue[index];
    if (!track || this.state.mixing) return false;
    // A deck already holding the track is used again: a failed load is
    // retried there, and a track already playing is never fetched onto the
    // other deck as well; on air it only becomes the entry on air.
    const holding = (["a", "b"] as DeckId[]).find(
      (d) => this.state.decks[d].track?.id === track.id,
    );
    if (holding && this.state.decks[holding].playing) {
      if (leadDeckOf(this.state) === holding) {
        this.patchQueue({ queueIndex: index });
        return true;
      }
      await this.mixInto(holding, index, seconds);
      return true;
    }
    const id = holding ?? freeDeckOf(this.state);
    const deck = this.decks[id];
    if (
      this.state.decks[id].track?.id !== track.id ||
      this.state.decks[id].error
    )
      await deck.load(track);
    if (
      this.state.decks[id].track?.id !== track.id ||
      this.state.decks[id].error
    )
      return false;
    await this.mixInto(id, index, seconds);
    return true;
  }

  /**
   * Hands the air over to deck `id` the way the two tracks deserve: a long
   * synced blend with the bass swapped halfway when key and tempo agree, a
   * shorter synced fade when only the tempo does, and a quick cut otherwise.
   */
  private async mixInto(id: DeckId, index: number, maxSeconds: number) {
    const from = otherDeck(id);
    const deck = this.decks[id];
    const incoming = this.state.decks[id];
    const outgoing = this.state.decks[from];
    this.patchQueue({ mixing: true, queueIndex: index });
    if (!outgoing.playing) {
      if (!incoming.playing) {
        deck.seek(incoming.cue);
        deck.play();
      }
      this.setCrossfader(id === "a" ? 0 : 1);
      this.patchQueue({ mixing: false });
      return;
    }
    const plan = planTransition(outgoing, incoming, maxSeconds);
    const wait = (seconds: number) =>
      new Promise((r) => window.setTimeout(r, seconds * 1000));
    if (plan.bassSwap) deck.setKill(2, true);
    if (!incoming.playing) {
      deck.seek(incoming.cue);
      deck.play();
    }
    if (plan.sync) deck.sync(true);
    this.fadeTo(id, plan.seconds);
    if (plan.bassSwap) {
      await wait(plan.seconds / 2);
      this.decks[from].setKill(2, true);
      deck.setKill(2, false);
      await wait(plan.seconds / 2);
    } else {
      await wait(plan.seconds);
    }
    this.decks[from].pause();
    this.decks[from].setKill(2, false);
    deck.setKill(2, false);
    if (this.state.decks[id].sync) deck.sync(false);
    // The stretch was only for the blend: with the floor to itself the
    // track eases back to its own tempo, so a set never drifts.
    if (plan.sync) this.rampPitch(id, 0, PITCH_RELEASE_SECONDS);
    this.patchQueue({ mixing: false });
  }

  private pitchRamps: Partial<Record<DeckId, ReturnType<typeof setInterval>>> =
    {};

  /** Moves deck `id`'s pitch to `to` in small steps, stopping if its track changes. */
  rampPitch(id: DeckId, to: number, seconds: number) {
    const existing = this.pitchRamps[id];
    if (existing !== undefined) clearInterval(existing);
    const deck = this.decks[id];
    const trackId = this.state.decks[id].track?.id;
    const from = this.state.decks[id].pitch;
    const steps = Math.max(1, Math.round(seconds * 10));
    let step = 0;
    const timer = setInterval(() => {
      step += 1;
      const done = step >= steps;
      if (this.state.decks[id].track?.id !== trackId || done) {
        clearInterval(timer);
        delete this.pitchRamps[id];
      }
      if (this.state.decks[id].track?.id !== trackId) return;
      deck.setPitch(from + ((to - from) * Math.min(step, steps)) / steps);
    }, 100);
    this.pitchRamps[id] = timer;
  }

  /** The track on air ran out before a mix: the programme carries straight on. */
  onDeckEnded(id: DeckId) {
    const s = this.state;
    if (!s.autoDj || s.mixing || !this.hasNext()) return;
    if (
      leadDeckOf({
        ...s,
        decks: { ...s.decks, [id]: { ...s.decks[id], playing: true } },
      }) !== id
    )
      return;
    const next = this.nextIndex();
    if (next === null) return;
    void this.goTo(next, 0).then((mixed) => {
      if (!mixed && this.failedDeckFor(next) !== null) this.airLost = true;
    });
  }

  private autoDjTick() {
    const s = this.state;
    if (!s.autoDj || s.mixing) return;
    // Nothing reaches the engine while the session is down; a mix started
    // now would advance the programme here and nowhere else.
    if (this.remote && !this.remote.connected) return;
    const nextIndex = this.nextIndex();
    if (nextIndex === null) return;
    const next = s.queue[nextIndex];
    const leadId = leadDeckOf(s);
    const lead = leadId ? s.decks[leadId] : null;
    if (!leadId || !lead || !lead.playing || !lead.duration) {
      // Silence is the listener's choice unless the air was lost to a track
      // that would not load at the end of the last one.
      if (!this.airLost) return;
      const failed = this.failedDeckFor(nextIndex);
      if (failed !== null) this.retryOrSkip(failed, nextIndex, true);
      return;
    }
    this.airLost = false;
    const remaining = lead.duration - this.decks[leadId].position();
    const otherId = otherDeck(leadId);
    const other = s.decks[otherId];
    if (other.playing) return;
    if (other.track?.id !== next.id) {
      // Cue the next track up straight away on a deck that is empty or still
      // holds something already played. A track you loaded there yourself is
      // left alone until the mix is actually due.
      const spent =
        !other.track ||
        s.queue
          .slice(0, s.queueIndex + 1)
          .some((t) => t.id === other.track?.id);
      if ((spent || remaining <= PRELOAD_SECONDS) && !other.loading)
        void this.decks[otherId].load(next);
      return;
    }
    if (other.loading) return;
    if (other.error) {
      this.retryOrSkip(otherId, nextIndex, false);
      return;
    }
    // Go when the mix is due, or a phrase early if a phrase line comes up.
    const plan = planTransition(lead, other, Math.max(2, remaining - 2));
    const due = remaining <= plan.seconds + 2;
    const soon = remaining <= plan.seconds + 2 + PHRASE_SLACK_SECONDS;
    const onPhrase = atPhraseBoundary(
      this.decks[leadId].position(),
      lead.bpm,
      lead.beatOffset,
    );
    if (due || (soon && onPhrase))
      void this.mixInto(otherId, nextIndex, Math.max(2, remaining - 2));
  }

  /** Installs (or removes) the host that broadcasts this process's mix. */
  setBroadcastHost(host: BroadcastHost | null) {
    this.unsubscribeHost?.();
    this.unsubscribeHost = null;
    this.broadcastHost = host;
    this.hostBroadcast = null;
    if (host) {
      this.unsubscribeHost = host.subscribe((state) => {
        this.hostBroadcast = state;
        if (!this.remote) this.patchMixer({ broadcast: state });
        this.syncBroadcastTap();
      });
    } else if (!this.remote) {
      this.patchMixer({ broadcast: null });
    }
    this.syncBroadcastTap();
  }

  /** Live broadcasting on or off; the engine answers with its state. */
  setBroadcasting(on: boolean) {
    if (this.remote) {
      this.remote.send({ t: "broadcast", on });
      return;
    }
    const host = this.broadcastHost;
    if (!host) return;
    const start = () => host.setEnabled(on, this.ctx?.sampleRate ?? 44100);
    // The tap needs the graph; the click that turns broadcasting on may run it.
    if (on && !this.state.ready) this.init().then(start, start);
    else start();
  }

  /** Replaces the source connections the engine keeps. */
  setBroadcastProfiles(profiles: BroadcastProfile[]) {
    if (this.remote) this.remote.send({ t: "broadcast_profiles", profiles });
    else this.broadcastHost?.setProfiles(profiles);
  }

  /** The master posts its mix only while a local broadcast is on. */
  private syncBroadcastTap() {
    const on = !this.remote && !!this.hostBroadcast?.enabled;
    if (this.state.ready) this.master.port.postMessage({ type: "tap", on });
    if (on && this.nowPlayingTimer === null) {
      this.lastNowPlaying = "";
      this.pollNowPlaying();
      this.nowPlayingTimer = window.setInterval(
        () => this.pollNowPlaying(),
        NOW_PLAYING_POLL_MS,
      );
    } else if (!on && this.nowPlayingTimer !== null) {
      window.clearInterval(this.nowPlayingTimer);
      this.nowPlayingTimer = null;
    }
  }

  /** Tells the host which track the listeners hear, when it changes. */
  private pollNowPlaying() {
    const host = this.broadcastHost;
    if (!host) return;
    const lead = leadDeckOf(this.state);
    const deck = lead ? this.state.decks[lead] : null;
    const track = deck?.playing && deck.fader > 0 ? deck.track : null;
    const key = track ? track.id : "";
    if (key === this.lastNowPlaying) return;
    this.lastNowPlaying = key;
    host.setNowPlaying(
      track
        ? {
            id: track.id,
            artist: track.artist,
            title: track.title,
            album: track.album ?? "",
            bpm: deck?.bpm ?? track.bpm ?? null,
          }
        : null,
    );
  }

  async refreshHeadphoneDevices() {
    if (this.remote) return;
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const outputs = all
        .filter((d) => d.kind === "audiooutput")
        .map((d, i) => ({
          id: d.deviceId,
          label: d.label || `Output ${i + 1}`,
        }));
      this.patchMixer({ headphoneDevices: outputs });
    } catch {
      // No device access: the cue bus simply has nowhere to go.
    }
  }

  async setHeadphoneDevice(id: string | null) {
    this.patchMixer({ headphoneDevice: id });
    if (this.remote) {
      this.remote.send({ t: "headphone_device", name: id });
      return;
    }
    const audio = this.cueAudio;
    if (!audio) return;
    if (id === null) {
      audio.pause();
      return;
    }
    if ("setSinkId" in audio) {
      try {
        await audio.setSinkId(id);
      } catch {
        this.patchMixer({ headphoneDevice: null });
        return;
      }
    }
    void this.ctx.resume();
    void audio.play();
  }
}

export const dj = new DjEngine();
