// Everything the console wants to know about a decoded track that the audio
// graph itself does not: waveform peaks for drawing, a tempo when the library
// has none, and where the beats fall.

export const PEAK_SAMPLES = 256;

export interface Peaks {
  /** Max absolute sample per bin of PEAK_SAMPLES samples. */
  bins: Float32Array;
  sampleRate: number;
}

export function computePeaks(buffer: AudioBuffer): Peaks {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) =>
    buffer.getChannelData(c),
  );
  const count = Math.ceil(buffer.length / PEAK_SAMPLES);
  const bins = new Float32Array(count);
  for (let b = 0; b < count; b++) {
    const start = b * PEAK_SAMPLES;
    const end = Math.min(buffer.length, start + PEAK_SAMPLES);
    let peak = 0;
    for (const ch of channels) {
      for (let i = start; i < end; i++) {
        const v = Math.abs(ch[i]);
        if (v > peak) peak = v;
      }
    }
    bins[b] = peak;
  }
  return { bins, sampleRate: buffer.sampleRate };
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

const HOP = 512;
const ANALYSIS_SECONDS = 90;

interface Onsets {
  curve: Float32Array;
  /** Frames per second of the curve. */
  rate: number;
}

/** Half-wave rectified energy flux at HOP resolution: a cheap onset curve. */
function onsetCurve(buffer: AudioBuffer): Onsets {
  const frames = Math.min(buffer.length, buffer.sampleRate * ANALYSIS_SECONDS);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) =>
    buffer.getChannelData(c),
  );
  const count = Math.floor(frames / HOP);
  const energy = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    let sum = 0;
    const start = f * HOP;
    for (const ch of channels) {
      for (let i = start; i < start + HOP; i++) sum += ch[i] * ch[i];
    }
    energy[f] = Math.sqrt(sum / (HOP * channels.length));
  }
  const curve = new Float32Array(count);
  for (let f = 1; f < count; f++) {
    const d = energy[f] - energy[f - 1];
    curve[f] = d > 0 ? d : 0;
  }
  return { curve, rate: buffer.sampleRate / HOP };
}

function interpolated(curve: Float32Array, x: number): number {
  const i = Math.floor(x);
  if (i < 0 || i + 1 >= curve.length) return 0;
  return curve[i] + (curve[i + 1] - curve[i]) * (x - i);
}

/**
 * How well a grid of `period` frames starting at `phase` lands on onsets. A
 * fractional period only tells over many beats, which is exactly what the
 * comb accumulates — unlike a single-lag autocorrelation, which cannot see
 * past the frame grid.
 */
function combScore(curve: Float32Array, period: number, phase: number): number {
  let sum = 0;
  for (let t = phase; t < curve.length; t += period)
    sum += interpolated(curve, t);
  return sum;
}

function bestPhase(
  curve: Float32Array,
  period: number,
): { phase: number; score: number } {
  let best = { phase: 0, score: -1 };
  for (let phase = 0; phase < period; phase += 0.5) {
    const score = combScore(curve, period, phase);
    if (score > best.score) best = { phase, score };
  }
  return best;
}

export interface Tempo {
  bpm: number;
  /** Seconds from the start of the track to a beat. */
  offset: number;
}

/**
 * Tempo by autocorrelation of the onset curve over 60–200 BPM (nudged toward
 * 90–150, where a stray half or double period is the likelier mistake),
 * refined to a fraction of a frame by the comb, which also yields the phase.
 */
export function analyzeTempo(buffer: AudioBuffer): Tempo | null {
  const { curve, rate } = onsetCurve(buffer);
  if (curve.length < rate * 10) return null;
  const minLag = Math.floor((rate * 60) / 200);
  const maxLag = Math.ceil((rate * 60) / 60);
  let best = 0;
  let bestLag = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    for (let i = lag; i < curve.length; i++) sum += curve[i] * curve[i - lag];
    const bpm = (rate * 60) / lag;
    const weight = bpm >= 90 && bpm <= 150 ? 1 : 0.85;
    const score = (sum / (curve.length - lag)) * weight;
    if (score > best) {
      best = score;
      bestLag = lag;
    }
  }
  if (!bestLag) return null;
  let fine = { period: bestLag, phase: 0, score: -1 };
  for (let period = bestLag - 1; period <= bestLag + 1; period += 0.01) {
    const { phase, score } = bestPhase(curve, period);
    if (score > fine.score) fine = { period, phase, score };
  }
  return {
    bpm: Math.round(((rate * 60) / fine.period) * 100) / 100,
    offset: fine.phase / rate,
  };
}

export function estimateBpm(buffer: AudioBuffer): number | null {
  return analyzeTempo(buffer)?.bpm ?? null;
}

/** The beat phase (seconds into the first period) that lines up most onsets. */
export function estimateBeatOffset(buffer: AudioBuffer, bpm: number): number {
  const { curve, rate } = onsetCurve(buffer);
  return bestPhase(curve, (rate * 60) / bpm).phase / rate;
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
