import { atom } from "jotai";

/** `GET /now-playing` — the signed-in user's primary remote device. */
export type StreamRemote = {
  title?: string;
  artist?: string;
  album?: string;
  album_artist?: string;
  length?: number;
  elapsed?: number;
  is_playing?: boolean;
  device_name?: string | null;
  waveform?: number[];
  waveform_status?: "pending" | "ready" | "unavailable";
};

/** `GET /spotify/currently-playing` — Spotify's payload plus Rocksky's URIs. */
export type StreamSpotify = {
  item?: {
    name: string;
    duration_ms: number;
    artists: { name: string }[];
    album?: { images?: { url: string }[] };
  };
  progress_ms?: number;
  is_playing?: boolean;
  liked?: boolean;
  sha256?: string;
  songUri?: string;
  artistUri?: string;
  albumUri?: string;
};

export type NowPlayingSample = { remote: StreamRemote; spotify: StreamSpotify };

// The latest sample of `GET /now-playing/stream` for the signed-in user. One
// connection feeds every consumer.
export const nowPlayingStreamAtom = atom<NowPlayingSample | null>(null);
