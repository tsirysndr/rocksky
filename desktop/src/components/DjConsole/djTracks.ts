import { type DeckId, type DjTrack, dj } from "@rocksky/dj-engine/engine";
import { remoteLibraries } from "../../api/remoteLibraries";
import type { QueueTrack } from "../../atoms/queue";

export const DJ_TRACK_MIME = "application/x-rocksky-dj-track";

export function queueTrackToDjTrack(t: QueueTrack): DjTrack | null {
  if (!t.streamUrl) return null;
  return {
    id: t.uploadId,
    title: t.title,
    artist: t.artist,
    album: t.album,
    albumArtist: t.albumArtist || undefined,
    art: t.albumArt,
    duration: t.duration / 1000,
    url: t.streamUrl,
    key: t.key ?? null,
    bpm: t.bpm ?? null,
    sha256: t.sha256 || undefined,
    songUri: t.songUri || undefined,
  };
}

/** Spread onto a library row so it can be dragged onto a deck. */
export function djDragProps(track: DjTrack | null) {
  if (!track) return {};
  return {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(DJ_TRACK_MIME, JSON.stringify(track));
      e.dataTransfer.effectAllowed = "copy";
    },
  };
}

export function readDroppedTrack(e: React.DragEvent): DjTrack | null {
  const raw = e.dataTransfer.getData(DJ_TRACK_MIME);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DjTrack;
  } catch {
    return null;
  }
}

export async function loadOnDeck(id: DeckId, track: DjTrack) {
  await dj.init();
  const resolved =
    !track.url && track.remote
      ? {
          ...track,
          url: await remoteLibraries.stream(
            track.remote.source,
            track.remote.id,
          ),
        }
      : track;
  await dj.deck(id).load(resolved);
}
