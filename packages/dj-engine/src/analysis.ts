// Everything the console wants to know about a decoded track that the audio
// graph itself does not: waveform peaks for drawing, a tempo when the library
// has none, and where the beats fall. The analysis is the Rust `tempo` module
// in crates/dj-dsp, the same one playerd runs, called through the main-thread
// wasm instance; the track is copied into its memory for the duration of the
// call. The grid helpers at the end are plain arithmetic shared with the UI.

import type { DspExports } from "./dsp";

/** Frames per waveform bin; matches `tempo::PEAK_SAMPLES`. */
export const PEAK_SAMPLES = 256;

export interface Peaks {
  /** Max absolute sample per bin of PEAK_SAMPLES samples, 0..1. */
  bins: Float32Array;
  sampleRate: number;
}

export interface Tempo {
  bpm: number;
  /** Seconds from the start of the track to a beat. */
  offset: number;
}

/** Runs `work` with the buffer interleaved into a wasm track, then frees it. */
function withTrack<T>(
  dsp: DspExports,
  buffer: AudioBuffer,
  work: (pcm: number) => T,
): T {
  const frames = buffer.length;
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left;
  const pcm = dsp.pcm_new(frames, buffer.sampleRate);
  const samples = new Float32Array(
    dsp.memory.buffer,
    dsp.pcm_samples(pcm),
    frames * 2,
  );
  for (let i = 0, j = 0; i < frames; i++, j += 2) {
    samples[j] = left[i];
    samples[j + 1] = right[i];
  }
  try {
    return work(pcm);
  } finally {
    dsp.pcm_free(pcm);
  }
}

// Views are taken after each call: the analysis allocates its curves, which
// can grow the memory and detach anything created earlier.
function peaksOf(dsp: DspExports, pcm: number, sampleRate: number): Peaks {
  const len = dsp.pcm_peaks_len(pcm);
  const out = dsp.alloc_u8(len);
  dsp.pcm_peaks(pcm, out, len);
  const bytes = new Uint8Array(dsp.memory.buffer, out, len);
  const bins = Float32Array.from(bytes, (b) => b / 255);
  dsp.free_u8(out, len);
  return { bins, sampleRate };
}

function tempoOf(dsp: DspExports, pcm: number): Tempo | null {
  const out = dsp.alloc_f32(2);
  const found = dsp.pcm_tempo(pcm, out);
  const values = new Float32Array(dsp.memory.buffer, out, 2);
  const tempo = found ? { bpm: values[0], offset: values[1] } : null;
  dsp.free_f32(out, 2);
  return tempo;
}

/** Waveform and tempo in one pass; a known `bpm` only needs its beat phase. */
export function analyzeTrack(
  dsp: DspExports,
  buffer: AudioBuffer,
  bpm: number | null,
): { peaks: Peaks; tempo: Tempo | null } {
  return withTrack(dsp, buffer, (pcm) => ({
    peaks: peaksOf(dsp, pcm, buffer.sampleRate),
    tempo:
      bpm && bpm > 0
        ? { bpm, offset: dsp.pcm_beat_offset(pcm, bpm) }
        : tempoOf(dsp, pcm),
  }));
}

export function computePeaks(dsp: DspExports, buffer: AudioBuffer): Peaks {
  return withTrack(dsp, buffer, (pcm) => peaksOf(dsp, pcm, buffer.sampleRate));
}

/**
 * Tempo by autocorrelation of an onset curve over 60–200 BPM, refined to a
 * fraction of a frame by a comb that also yields the phase; null when the
 * track is too short to tell.
 */
export function analyzeTempo(
  dsp: DspExports,
  buffer: AudioBuffer,
): Tempo | null {
  return withTrack(dsp, buffer, (pcm) => tempoOf(dsp, pcm));
}

export function estimateBpm(
  dsp: DspExports,
  buffer: AudioBuffer,
): number | null {
  return analyzeTempo(dsp, buffer)?.bpm ?? null;
}

/** The beat phase (seconds into the first period) that lines up most onsets. */
export function estimateBeatOffset(
  dsp: DspExports,
  buffer: AudioBuffer,
  bpm: number,
): number {
  return withTrack(dsp, buffer, (pcm) => dsp.pcm_beat_offset(pcm, bpm));
}

/** Peaks re-binned to `width` columns covering [from, to) seconds. */
export function peaksForRange(
  peaks: Peaks,
  from: number,
  to: number,
  width: number,
  out?: Float32Array,
): Float32Array {
  const columns = out ?? new Float32Array(width);
  const binsPerSecond = peaks.sampleRate / PEAK_SAMPLES;
  const span = ((to - from) * binsPerSecond) / width;
  for (let x = 0; x < width; x++) {
    const b0 = Math.floor(from * binsPerSecond + x * span);
    const b1 = Math.max(
      b0 + 1,
      Math.floor(from * binsPerSecond + (x + 1) * span),
    );
    let peak = 0;
    for (let b = Math.max(0, b0); b < Math.min(peaks.bins.length, b1); b++) {
      if (peaks.bins[b] > peak) peak = peaks.bins[b];
    }
    columns[x] = peak;
  }
  return columns;
}

export function beatLength(bpm: number): number {
  return 60 / bpm;
}

/** Position of the beat grid line nearest to `seconds`. */
export function nearestBeat(
  seconds: number,
  bpm: number,
  offset: number,
): number {
  const beat = beatLength(bpm);
  return offset + Math.round((seconds - offset) / beat) * beat;
}

/** 0..1 progress through the current beat. */
export function beatPhase(
  seconds: number,
  bpm: number,
  offset: number,
): number {
  const beat = beatLength(bpm);
  const p = ((seconds - offset) / beat) % 1;
  return p < 0 ? p + 1 : p;
}
