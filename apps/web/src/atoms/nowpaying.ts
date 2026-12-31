import { atom } from "jotai";
import { activeDeviceIdAtom, devicesAtom } from "./devices";
import { playerAtom } from "./player";
import { queueAtom, queueIndexAtom } from "./queue";

export const nowPlayingAtom = atom<{
  libraryTrackId?: string;
  title: string;
  artist: string;
  artistUri: string;
  songUri: string;
  albumUri: string;
  album?: string;
  albumArtist?: string;
  duration: number;
  progress: number;
  albumArt?: string;
  isPlaying: boolean;
  liked: boolean;
  sha256: string;
  /** Audio codec / container (e.g. "mp3", "flac"), when known. */
  codec?: string;
  /** Audio sample rate in Hz (e.g. 44100), when known. */
  sampleRate?: number;
} | null>(null);

// Subscribe to the ID alone so progress ticks don't re-render the library.
export const playingLibraryTrackIdAtom = atom((get) => {
  const player = get(playerAtom);
  if (player === "device") {
    const device = get(devicesAtom)[get(activeDeviceIdAtom) ?? ""];
    const track = device?.queue[device.queueIndex];
    return device?.nowPlaying?.isPlaying &&
      track?.title === device.nowPlaying.title
      ? track?.libraryTrackId || null
      : null;
  }
  const current = get(nowPlayingAtom);
  if (!current?.isPlaying) return null;
  if (player === "dj") return current.libraryTrackId || null;
  if (player !== "rockbox" && player !== "cast") return null;
  const track = get(queueAtom)[get(queueIndexAtom)];
  if (!track || track.title !== current.title) return null;
  // Queues restored from a previous session may only carry the stream URL.
  return (
    track.libraryTrackId ||
    (track.streamUrl?.includes("/rest/stream?") ? track.uploadId : null)
  );
});
