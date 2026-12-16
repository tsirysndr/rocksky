import axios from "axios";
import { useSetAtom } from "jotai";
import { useEffect } from "react";
import {
  nowPlayingStreamAtom,
  type StreamRemote,
  type StreamSpotify,
} from "../atoms/nowPlayingStream";
import { API_URL } from "../consts";

const POLL_MS = 3000;
const STREAM_FAILURES_BEFORE_POLLING = 3;

const fetchSource = async <T>(path: string, did: string): Promise<T> => {
  try {
    const { data } = await axios.get<T>(`${API_URL}${path}`, {
      headers: { authorization: `Bearer ${localStorage.getItem("token")}` },
      params: { did },
    });
    return data || ({} as T);
  } catch {
    return {} as T;
  }
};

/** Keeps `nowPlayingStreamAtom` current from `GET /now-playing/stream`, the
 *  same server-side watcher the profile bar uses. Polls both sources only when
 *  the stream cannot be kept open. Mount once. */
export function useNowPlayingStream(): void {
  const setSample = useSetAtom(nowPlayingStreamAtom);

  useEffect(() => {
    const did = localStorage.getItem("did");
    if (!did) return;
    let stream: EventSource | null = null;
    let poll: number | undefined;
    let failures = 0;

    const refresh = async () => {
      const [remote, spotify] = await Promise.all([
        fetchSource<StreamRemote>("/now-playing", did),
        fetchSource<StreamSpotify>("/spotify/currently-playing", did),
      ]);
      setSample({ remote, spotify });
    };
    const startPolling = () => {
      if (poll !== undefined) return;
      refresh();
      poll = window.setInterval(refresh, POLL_MS);
    };

    try {
      stream = new EventSource(`${API_URL}/now-playing/stream?did=${encodeURIComponent(did)}`);
    } catch {
      startPolling();
      return () => { if (poll !== undefined) clearInterval(poll); };
    }
    stream.addEventListener("now-playing", (e) => {
      failures = 0;
      try {
        const { remote, spotify } = JSON.parse((e as MessageEvent).data);
        setSample({ remote: remote || {}, spotify: spotify || {} });
      } catch {
        // A malformed frame is skipped; the next one carries a full snapshot.
      }
    });
    stream.onerror = () => {
      failures += 1;
      if (failures < STREAM_FAILURES_BEFORE_POLLING) return;
      stream?.close();
      stream = null;
      startPolling();
    };
    return () => {
      stream?.close();
      if (poll !== undefined) clearInterval(poll);
    };
  }, [setSample]);
}
