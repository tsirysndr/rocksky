import { type ExtractAtomValue, useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import { nowPlayingAtom } from "../../atoms/nowpaying";
import { playerAtom } from "../../atoms/player";
import type { QueueTrack } from "../../atoms/queue";
import {
  type DjState,
  type DjTrack,
  dj,
  freeDeckOf,
  leadDeckOf,
  otherDeck,
} from "../../lib/dj/engine";
import { installDjPersistence } from "../../lib/dj/persist";
import { queueTrackToDjTrack } from "./djTracks";

// The console as a player device ("Rocksky DJ"): what the miniplayer shows
// and controls is the lead deck, the one the crossfader is letting through,
// and its queue is the Auto DJ programme.

type NowPlaying = NonNullable<ExtractAtomValue<typeof nowPlayingAtom>>;

export const leadDeck = (state: DjState = dj.state) => leadDeckOf(state);
export const freeDeck = (state: DjState = dj.state) => freeDeckOf(state);

export function djNowPlaying(prev: NowPlaying | null): NowPlaying | null {
  const id = leadDeck();
  if (!id) return null;
  const deck = dj.deck(id);
  const s = deck.state;
  const track = s.track;
  if (!track) return null;
  return {
    title: track.title,
    artist: track.artist,
    artistUri: "",
    songUri: "",
    albumUri: "",
    album: track.album,
    albumArtist: track.albumArtist,
    duration: Math.round((s.duration || track.duration) * 1000),
    progress: Math.round(deck.position() * 1000),
    albumArt: track.art ?? undefined,
    isPlaying: s.playing,
    liked: prev?.liked ?? false,
    sha256: "",
  };
}

const toDjTracks = (tracks: QueueTrack[]) =>
  tracks.map(queueTrackToDjTrack).filter((t): t is DjTrack => t !== null);

/** The programme shown in the miniplayer's queue panel. */
export function djQueueAsTracks(tracks: DjTrack[]): QueueTrack[] {
  return tracks.map((t) => ({
    uploadId: t.id,
    title: t.title,
    artist: t.artist,
    albumArtist: t.artist,
    album: t.album ?? "",
    albumArt: t.art,
    duration: Math.round(t.duration * 1000),
    sha256: "",
    songUri: "",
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

/** Keeps the miniplayer's now-playing in step with the lead deck while the DJ is the player. */
export function useDjPlayerBridge() {
  const player = useAtomValue(playerAtom);
  const setNowPlaying = useSetAtom(nowPlayingAtom);
  useEffect(() => installDjPersistence(), []);
  useEffect(() => {
    if (player !== "dj") return;
    const update = () => setNowPlaying((prev) => djNowPlaying(prev));
    update();
    const timer = window.setInterval(update, 500);
    const off = dj.subscribe(update);
    return () => {
      window.clearInterval(timer);
      off();
    };
  }, [player, setNowPlaying]);
}
