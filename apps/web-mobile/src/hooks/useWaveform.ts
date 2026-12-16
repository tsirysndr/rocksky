import { useEffect, useState } from "react";
import { cachedWaveform, computeWaveform } from "../lib/audio/waveform";

// The decoder worker downloads the track itself and the stream is cacheable for
// an hour; waiting lets that download land in the HTTP cache first, so reading
// the file again for peaks usually costs no network.
const ANALYSIS_DELAY_MS = 5000;

export function useWaveform(key: string | undefined, url: string | undefined): number[] | null {
  const [peaks, setPeaks] = useState<number[] | null>(() => (key ? cachedWaveform(key) : null));

  useEffect(() => {
    if (!key || !url) {
      setPeaks(null);
      return;
    }
    const cached = cachedWaveform(key);
    setPeaks(cached);
    if (cached) return;
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      computeWaveform(key, url, abort.signal)
        .then((result) => { if (!abort.signal.aborted) setPeaks(result); })
        .catch(() => {});
    }, ANALYSIS_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [key, url]);

  return peaks;
}
