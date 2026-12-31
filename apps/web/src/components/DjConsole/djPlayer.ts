import {
  type DjState,
  type DjTrack,
  dj,
  freeDeckOf,
  leadDeckOf,
  MANUAL_MIX_SECONDS,
  otherDeck,
} from "@rocksky/dj-engine/engine";
import { RemoteController, type RemoteQueueItem } from "@rocksky/sdk/remote";
import { type ExtractAtomValue, useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import { djEngineAtom } from "../../atoms/djConsole";
import { nowPlayingAtom } from "../../atoms/nowpaying";
import { playerAtom } from "../../atoms/player";
import type { QueueTrack } from "../../atoms/queue";
import { API_URL } from "../../consts";
import { applyDjEngineChoice } from "../../lib/dj/engineLink";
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
  // The heart state and a resolved song URI are learnt after the fact (from
  // the loved set or a click), so they survive the ticks for the same track.
  const same =
    !!prev &&
    prev.title === track.title &&
    prev.artist === track.artist &&
    (!track.sha256 || !prev.sha256 || prev.sha256 === track.sha256);
  return {
    libraryTrackId: track.id,
    title: track.title,
    artist: track.artist,
    artistUri: same ? prev.artistUri : "",
    songUri: track.songUri || (same ? prev.songUri : ""),
    albumUri: same ? prev.albumUri : "",
    album: track.album,
    albumArtist: track.albumArtist,
    duration: Math.round((s.duration || track.duration) * 1000),
    progress: Math.round(deck.position() * 1000),
    albumArt: track.art ?? undefined,
    isPlaying: s.playing,
    liked: same ? prev.liked : false,
    sha256: track.sha256 || (same ? prev.sha256 : ""),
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

/** The relay device name the DJ console registers under while it is the player. */
export const DJ_DEVICE_NAME = "Rocksky DJ";

let relayDeviceId: string | null = null;

/** The relay id of this browser's "Rocksky DJ" device, so the picker can skip it. */
export const djRelayDeviceId = () => relayDeviceId;

const toRemoteQueueItem = (t: QueueTrack): RemoteQueueItem => ({
  url: t.streamUrl,
  uploadId: t.uploadId,
  title: t.title,
  artist: t.artist,
  album: t.album,
  albumArtist: t.albumArtist,
  albumArt: t.albumArt ?? undefined,
  durationMs: t.duration,
  songUri: t.songUri || undefined,
});

/**
 * A player command relayed from another client's miniplayer. Enqueuing is
 * left out: a relayed track carries no stream URL the decks could fetch.
 * Returns whether the command was one the DJ answers.
 */
export function applyDjRemoteCommand(action: string, args: unknown): boolean {
  const a = (args ?? {}) as Record<string, unknown>;
  const num = (key: string) => Number(a[key] ?? 0);
  switch (action) {
    case "play":
      djTransport.play();
      return true;
    case "pause":
      djTransport.pause();
      return true;
    case "next":
      djTransport.next();
      return true;
    case "previous":
      djTransport.previous();
      return true;
    case "seek":
      djTransport.seek(num("position"));
      return true;
    case "volume":
      djTransport.volume(num("volume"));
      return true;
    case "queue_jump":
      void dj.goTo(num("index"), MANUAL_MIX_SECONDS);
      return true;
    case "queue_remove":
      dj.removeQueued(num("index"));
      return true;
    case "queue_move":
      dj.moveQueued(num("from"), num("to"));
      return true;
    default:
      return false;
  }
}

/**
 * While the DJ is the player, this browser also registers on the relay as a
 * player named "Rocksky DJ": it pushes the lead deck as its now-playing and
 * the programme as its queue, makes itself the primary device so the profile
 * and other clients follow the set, and answers the transport and queue
 * commands another miniplayer sends it.
 */
export function useDjRelayDevice() {
  const player = useAtomValue(playerAtom);
  useEffect(() => {
    if (player !== "dj") return;
    if (!localStorage.getItem("token")) return;
    const controller = new RemoteController({
      token: () => localStorage.getItem("token") ?? undefined,
      name: DJ_DEVICE_NAME,
      url: `${API_URL.replace("https", "wss").replace("http", "ws")}/ws`,
    });
    let claimed = false;
    let lastPlaying: boolean | null = null;
    let lastQueue: DjTrack[] | null = null;
    let lastIndex = -2;
    const pushQueue = () => {
      const { queue, queueIndex } = dj.state;
      if (queue === lastQueue && queueIndex === lastIndex) return;
      lastQueue = queue;
      lastIndex = queueIndex;
      controller.pushQueue(
        queueIndex,
        djQueueAsTracks(queue).map(toRemoteQueueItem),
      );
    };
    const push = () => {
      relayDeviceId = controller.deviceId;
      const np = djNowPlaying(null);
      if (!np) return;
      controller.pushTrack({
        title: np.title,
        artist: np.artist,
        album: np.album,
        albumArtist: np.albumArtist,
        albumArt: np.albumArt,
        durationMs: np.duration,
        elapsedMs: np.progress,
        isPlaying: np.isPlaying,
      });
      if (np.isPlaying !== lastPlaying) {
        lastPlaying = np.isPlaying;
        controller.pushStatus(np.isPlaying ? "playing" : "paused");
      }
      pushQueue();
      if (!claimed && controller.deviceId) {
        claimed = true;
        controller.setPrimary(controller.deviceId);
      }
    };
    controller.on("command", ({ action, args }) => {
      if (applyDjRemoteCommand(action, args)) push();
    });
    controller.connect();
    // Two seconds, the cadence playerd uses, so the profile never sees a gap.
    const timer = window.setInterval(push, 2000);
    const off = dj.subscribe(() => {
      const np = djNowPlaying(null);
      const { queue, queueIndex } = dj.state;
      if (
        (np && np.isPlaying !== lastPlaying) ||
        queue !== lastQueue ||
        queueIndex !== lastIndex
      )
        push();
    });
    return () => {
      window.clearInterval(timer);
      off();
      controller.pushStatus("stopped");
      controller.disconnect();
      relayDeviceId = null;
    };
  }, [player]);
}

/** Keeps the miniplayer's now-playing in step with the lead deck while the DJ is the player. */
export function useDjPlayerBridge() {
  const player = useAtomValue(playerAtom);
  const setNowPlaying = useSetAtom(nowPlayingAtom);
  const engineChoice = useAtomValue(djEngineAtom);
  useEffect(() => installDjPersistence(), []);
  // The engine link belongs to the set, not to the console panel: a reload
  // with the console closed still reconnects a remote engine.
  useEffect(() => {
    if (player === "dj") applyDjEngineChoice(engineChoice);
  }, [player, engineChoice]);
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
