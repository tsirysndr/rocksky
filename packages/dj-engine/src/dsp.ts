// The Rust signal chain (crates/dj-dsp) compiled to wasm with a flat C ABI:
// crates/dj-dsp-wasm. The binary is committed under wasm/ and rebuilt with
// `bun run wasm`; CI fails when the two drift apart. This module is the typed
// edge over its exports, used on the main thread for tests and tooling; the
// AudioWorklet in channelWorklet.ts drives the same exports from its own scope.

import { FX_KINDS, type FxKind } from "./fx";

export const DSP_WASM_URL = new URL("../wasm/dj_dsp.wasm", import.meta.url);

export interface DspExports {
  memory: WebAssembly.Memory;
  alloc_f32(len: number): number;
  free_f32(ptr: number, len: number): void;
  glide_coeff(frames: number, rate: number): number;
  strip_new(rate: number): number;
  strip_free(strip: number): void;
  strip_set_eq(strip: number, band: number, value: number): void;
  strip_set_kill(strip: number, band: number, on: number): void;
  strip_set_filter(strip: number, value: number): void;
  strip_set_trim(strip: number, gain: number): void;
  strip_set_replay(strip: number, factor: number): void;
  strip_set_fader(strip: number, value: number): void;
  strip_set_cross(strip: number, gain: number): void;
  strip_set_cue_send(strip: number, on: number): void;
  strip_set_effect(
    strip: number,
    kind: number,
    amount: number,
    param: number,
  ): void;
  strip_settle(strip: number, coeff: number): void;
  strip_set_controls(strip: number, values: number, len: number): void;
  strip_sync_effect(
    strip: number,
    deck: number,
    bpm: number,
    offset: number,
  ): void;
  strip_process(
    strip: number,
    left: number,
    right: number,
    cueLeft: number,
    cueRight: number,
    frames: number,
  ): void;
  strip_peak(strip: number, ch: number): number;
  alloc_u8(len: number): number;
  free_u8(ptr: number, len: number): void;
  pcm_new(frames: number, sampleRate: number): number;
  pcm_samples(pcm: number): number;
  pcm_free(pcm: number): void;
  pcm_peaks_len(pcm: number): number;
  pcm_peaks(pcm: number, out: number, len: number): void;
  pcm_tempo(pcm: number, out: number): number;
  pcm_beat_offset(pcm: number, bpm: number): number;
  deck_new(): number;
  deck_free(deck: number): void;
  deck_load(deck: number, pcm: number, outputRate: number): void;
  deck_unload(deck: number): void;
  deck_set_playing(deck: number, on: number): void;
  deck_playing(deck: number): number;
  deck_pos(deck: number): number;
  deck_frames(deck: number): number;
  deck_seek(deck: number, frames: number): void;
  deck_set_rate(deck: number, rate: number): void;
  deck_set_scrub(deck: number, held: number, rate: number): void;
  deck_set_loop(deck: number, on: number, start: number, end: number): void;
  deck_set_keylock(deck: number, on: number): void;
  deck_ramp(
    deck: number,
    from: number,
    to: number,
    frames: number,
    thenPause: number,
  ): void;
  deck_take_ended(deck: number): number;
  deck_render(deck: number, left: number, right: number, frames: number): void;
  master_new(rate: number): number;
  master_free(master: number): void;
  master_set_gain(master: number, value: number): void;
  master_settle(master: number, coeff: number): void;
  master_process(
    master: number,
    left: number,
    right: number,
    frames: number,
  ): void;
  master_peak(master: number): number;
}

/** Fetches the committed binary; the bytes are what a worklet node receives. */
export async function loadDspWasm(): Promise<ArrayBuffer> {
  const response = await fetch(DSP_WASM_URL);
  if (!response.ok) {
    throw new Error(`dsp wasm: ${response.status} ${response.statusText}`);
  }
  return response.arrayBuffer();
}

export function instantiateDsp(
  source: WebAssembly.Module | BufferSource,
): DspExports {
  const module =
    source instanceof WebAssembly.Module
      ? source
      : new WebAssembly.Module(source);
  return new WebAssembly.Instance(module, {}).exports as unknown as DspExports;
}

/** The wasm side's effect code: FX_KINDS order, -1 for bypass. */
export function fxCode(kind: FxKind | null): number {
  return kind ? FX_KINDS.findIndex((k) => k.id === kind) : -1;
}

/** One channel strip with block buffers in wasm memory. */
export class DspStrip {
  readonly frames: number;
  private readonly dsp: DspExports;
  private readonly strip: number;
  private readonly controlsPtr: number;
  private readonly ptr: [number, number, number, number];
  private views: Float32Array[] = [];
  private buffer: ArrayBuffer | null = null;
  private readonly coeff: number;

  constructor(dsp: DspExports, rate: number, frames = 128) {
    this.dsp = dsp;
    this.frames = frames;
    this.strip = dsp.strip_new(rate);
    this.controlsPtr = dsp.alloc_f32(8);
    this.coeff = dsp.glide_coeff(frames, rate);
    this.ptr = [
      dsp.alloc_f32(frames),
      dsp.alloc_f32(frames),
      dsp.alloc_f32(frames),
      dsp.alloc_f32(frames),
    ];
  }

  // Memory can grow when an effect allocates its delay lines; views over
  // the old buffer go dead, so they are rebuilt whenever the buffer changed.
  private view(i: number): Float32Array {
    const buffer = this.dsp.memory.buffer;
    if (buffer !== this.buffer) {
      this.buffer = buffer;
      this.views = this.ptr.map(
        (p) => new Float32Array(buffer, p, this.frames),
      );
    }
    return this.views[i];
  }

  setEq(eq: readonly number[], kills: readonly boolean[]) {
    for (let band = 0; band < 3; band++) {
      this.dsp.strip_set_eq(this.strip, band, eq[band] ?? 0);
      this.dsp.strip_set_kill(this.strip, band, kills[band] ? 1 : 0);
    }
  }

  setFilter(value: number) {
    this.dsp.strip_set_filter(this.strip, value);
  }

  setTrim(gain: number) {
    this.dsp.strip_set_trim(this.strip, gain);
  }

  setReplay(factor: number) {
    this.dsp.strip_set_replay(this.strip, factor);
  }

  setFader(value: number) {
    this.dsp.strip_set_fader(this.strip, value);
  }

  setCross(gain: number) {
    this.dsp.strip_set_cross(this.strip, gain);
  }

  setCueSend(on: boolean) {
    this.dsp.strip_set_cue_send(this.strip, on ? 1 : 0);
  }

  setEffect(
    kind: FxKind | null,
    amount: number,
    param: number,
    controls: number[] = [],
  ) {
    this.dsp.strip_set_effect(this.strip, fxCode(kind), amount, param);
    const len = Math.min(8, controls.length);
    const values = new Float32Array(
      this.dsp.memory.buffer,
      this.controlsPtr,
      8,
    );
    for (let i = 0; i < len; i++) values[i] = controls[i];
    this.dsp.strip_set_controls(this.strip, this.controlsPtr, len);
  }

  /** Glides the controls; `coeff` defaults to the block's 15 ms glide and 1 jumps. */
  settle(coeff = this.coeff) {
    this.dsp.strip_settle(this.strip, coeff);
  }

  /** One block in place; `cue` receives the pre-fader send when given. */
  process(
    left: Float32Array,
    right: Float32Array,
    cue?: [Float32Array, Float32Array],
  ) {
    const n = Math.min(this.frames, left.length);
    this.view(0).set(left.subarray(0, n));
    this.view(1).set(right.subarray(0, n));
    this.dsp.strip_process(
      this.strip,
      this.ptr[0],
      this.ptr[1],
      cue ? this.ptr[2] : 0,
      cue ? this.ptr[3] : 0,
      n,
    );
    left.set(this.view(0).subarray(0, n));
    right.set(this.view(1).subarray(0, n));
    if (cue) {
      cue[0].set(this.view(2).subarray(0, n));
      cue[1].set(this.view(3).subarray(0, n));
    }
  }

  peak(ch: 0 | 1): number {
    return this.dsp.strip_peak(this.strip, ch);
  }

  dispose() {
    for (const p of this.ptr) this.dsp.free_f32(p, this.frames);
    this.dsp.free_f32(this.controlsPtr, 8);
    this.dsp.strip_free(this.strip);
  }
}
