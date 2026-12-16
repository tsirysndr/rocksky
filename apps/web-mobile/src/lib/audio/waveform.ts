// Same shape as the native app's peaks (apps/app/native/metadata/src/waveform.rs):
// 256 RMS bins of the mono mix on a 0–255 scale, not stretched per track.
export const WAVEFORM_BINS = 256;

// Decoding resamples to this rate: plenty for an energy envelope, and a fraction
// of the memory full-rate PCM would take on a phone.
const DECODE_RATE = 8000;
const MAX_BYTES = 80 * 1024 * 1024;
const STORE_KEY = "waveforms";
const STORE_LIMIT = 300;

const memory = new Map<string, number[]>();

function readStore(): Record<string, number[]> {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function writeStore(key: string, peaks: number[]): void {
  try {
    const store = readStore();
    delete store[key];
    store[key] = peaks;
    const keys = Object.keys(store);
    for (const old of keys.slice(0, Math.max(0, keys.length - STORE_LIMIT))) delete store[old];
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // Quota or private mode: the in-memory copy still serves this session.
  }
}

export function cachedWaveform(key: string): number[] | null {
  const hit = memory.get(key) ?? readStore()[key];
  if (!Array.isArray(hit) || hit.length !== WAVEFORM_BINS) return null;
  memory.set(key, hit);
  return hit;
}

function bins(buffer: AudioBuffer): number[] {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const length = buffer.length;
  return Array.from({ length: WAVEFORM_BINS }, (_, i) => {
    const start = Math.floor((i * length) / WAVEFORM_BINS);
    const end = Math.max(start + 1, Math.floor(((i + 1) * length) / WAVEFORM_BINS));
    let squares = 0;
    for (let s = start; s < end && s < length; s++) {
      let mono = 0;
      for (const data of channels) mono += data[s];
      mono /= channels.length;
      squares += mono * mono;
    }
    const rms = Math.sqrt(squares / (end - start));
    return Math.round(Math.min(1, rms) * 255);
  });
}

export async function computeWaveform(key: string, url: string, signal: AbortSignal): Promise<number[] | null> {
  const cached = cachedWaveform(key);
  if (cached) return cached;
  const response = await fetch(url, { signal });
  if (!response.ok) return null;
  if (Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
  const bytes = await response.arrayBuffer();
  if (signal.aborted) return null;
  const context = new OfflineAudioContext(1, 1, DECODE_RATE);
  const decoded = await context.decodeAudioData(bytes);
  if (signal.aborted || decoded.length === 0) return null;
  const peaks = bins(decoded);
  memory.set(key, peaks);
  writeStore(key, peaks);
  return peaks;
}
