import { type ExtractAtomValue, useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import { nowPlayingAtom } from "../../atoms/nowpaying";
import { playerAtom } from "../../atoms/player";
import type { QueueTrack } from "../../atoms/queue";
import { type DeckId, type DjState, dj } from "../../lib/dj/engine";
import { loadOnDeck, queueTrackToDjTrack } from "./djTracks";

// The console as a player device ("Rocksky DJ"): what the miniplayer shows
// and controls is the lead deck, the one the crossfader is letting through.

type NowPlaying = NonNullable<ExtractAtomValue<typeof nowPlayingAtom>>;

const other = (id: DeckId): DeckId => (id === "a" ? "b" : "a");

/** The deck the audience hears most: playing, weighted by crossfader and fader. */
export function leadDeck(state: DjState = dj.state): DeckId | null {
  const { decks, mixer } = state;
  const weight = (id: DeckId) =>
    (id === "a"
      ? Math.cos((mixer.crossfader * Math.PI) / 2)
      : Math.sin((mixer.crossfader * Math.PI) / 2)) * decks[id].fader;
  const playing = (["a", "b"] as DeckId[]).filter(
    (id) => decks[id].playing && decks[id].track,
  );
  if (playing.length) return playing.sort((x, y) => weight(y) - weight(x))[0];
  const loaded = (["a", "b"] as DeckId[]).filter((id) => decks[id].track);
  if (!loaded.length) return null;
  return loaded.sort((x, y) => decks[y].loadedAt - decks[x].loadedAt)[0];
}

/** Where a new track should go: an idle deck, never the one on air. */
export function freeDeck(state: DjState = dj.state): DeckId {
  const { decks } = state;
  if (!decks.a.track) return "a";
  if (!decks.b.track) return "b";
  if (decks.a.playing && !decks.b.playing) return "b";
  if (decks.b.playing && !decks.a.playing) return "a";
  const lead = leadDeck(state);
  return lead ? other(lead) : "a";
}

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
    duration: Math.round((s.duration || track.duration) * 1000),
    progress: Math.round(deck.position() * 1000),
    albumArt: track.art ?? undefined,
    isPlaying: s.playing,
    liked: prev?.liked ?? false,
    sha256: "",
  };
}

/** "Play" from the library: the picked track goes on a free deck and starts. */
export async function djPlayTracks(tracks: QueueTrack[], startIndex: number) {
  const track = queueTrackToDjTrack(tracks[startIndex] ?? tracks[0]);
  if (!track) return;
  const id = freeDeck();
  await loadOnDeck(id, track);
  if (dj.state.decks[id].track?.id === track.id) dj.deck(id).play();
}

/** "Play next" / "Add to queue": cue the track up on the idle deck, paused. */
export async function djQueueTrack(queued: QueueTrack) {
  const track = queueTrackToDjTrack(queued);
  if (!track) return;
  await loadOnDeck(freeDeck(), track);
}

export const djTransport = {
  play() {
    const id = leadDeck();
    if (id) dj.deck(id).play();
  },
  pause() {
    for (const id of ["a", "b"] as DeckId[])
      if (dj.state.decks[id].playing) dj.deck(id).pause();
  },
  /** Next: hand over to the other deck, starting it if it is cued and paused. */
  next() {
    const id = leadDeck();
    if (!id) return;
    const target = other(id);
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
      const target = other(id);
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
