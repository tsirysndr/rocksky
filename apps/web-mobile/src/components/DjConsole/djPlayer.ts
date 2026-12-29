import {
  type DjState,
  type DjTrack,
  dj,
  freeDeckOf,
  leadDeckOf,
  otherDeck,
} from "@rocksky/dj-engine/engine";
import type { QueueTrack } from "../../atoms/queue";
import { queueTrackToDjTrack } from "./djTracks";

// The library's way into the console: the lead deck is the one the
// crossfader lets through, the Auto DJ programme is its queue.

export const leadDeck = (state: DjState = dj.state) => leadDeckOf(state);
export const freeDeck = (state: DjState = dj.state) => freeDeckOf(state);

const toDjTracks = (tracks: QueueTrack[]) =>
  tracks.map(queueTrackToDjTrack).filter((t): t is DjTrack => t !== null);

/** The programme as library rows. */
export function djQueueAsTracks(tracks: DjTrack[]): QueueTrack[] {
  return tracks.map((t) => ({
    uploadId: t.id,
    title: t.title,
    artist: t.artist,
    albumArtist: t.artist,
    album: t.album ?? "",
    albumArt: t.art,
    duration: Math.round(t.duration * 1000),
    sha256: t.sha256 ?? "",
    songUri: t.songUri ?? "",
    streamUrl: t.url,
    key: t.key ?? null,
    bpm: t.bpm ?? null,
  }));
}

/** "Play" from the library: the programme becomes these tracks, from the picked one. */
export async function djPlayTracks(tracks: QueueTrack[], startIndex: number) {
  await dj.init();
  const picked = tracks[startIndex];
  const converted = toDjTracks(tracks);
  if (!converted.length) return;
  const start = Math.max(
    0,
    converted.findIndex((t) => t.id === picked?.uploadId),
  );
  dj.setQueue(converted, start);
}

export async function djQueueNext(tracks: QueueTrack[]) {
  await dj.init();
  dj.enqueueNext(toDjTracks(tracks));
}

export async function djQueueLast(tracks: QueueTrack[]) {
  await dj.init();
  dj.enqueueLast(toDjTracks(tracks));
}

export const djTransport = {
  play() {
    const id = leadDeck();
    if (id) dj.deck(id).play();
  },
  pause() {
    for (const id of ["a", "b"] as const)
      if (dj.state.decks[id].playing) dj.deck(id).pause();
  },
  /** Next: the next programmed track, else hand over to the other deck. */
  next() {
    if (dj.hasNext()) {
      dj.nextQueued();
      return;
    }
    const id = leadDeck();
    if (!id) return;
    const target = otherDeck(id);
    const t = dj.state.decks[target];
    if (!t.track) return;
    if (!t.playing) dj.deck(target).play();
    dj.fadeTo(target);
  },
  previous() {
    const id = leadDeck();
    if (!id) return;
    const deck = dj.deck(id);
    if (deck.position() > 3) deck.seek(deck.state.cue);
    else {
      const target = otherDeck(id);
      if (dj.state.decks[target].track) dj.fadeTo(target);
    }
  },
  seek(ms: number) {
    const id = leadDeck();
    if (id) dj.deck(id).seek(ms / 1000);
  },
  volume(v: number) {
    if (dj.state.ready) dj.setMaster(v);
  },
};
