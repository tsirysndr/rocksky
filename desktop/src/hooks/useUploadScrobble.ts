import { consola } from "consola";
import dayjs from "dayjs";
import { useAtomValue } from "jotai";
import { useEffect, useRef } from "react";
import { submitScrobble } from "../api/scrobbles";
import { nowPlayingAtom } from "../atoms/nowpaying";
import { playerAtom } from "../atoms/player";
import { queueAtom, queueIndexAtom } from "../atoms/queue";
import { isTauri } from "../lib/tauri";

// Submit scrobble when the user has listened to at least 50% of the track
// or 4 minutes, whichever comes first — mirrors the Last.fm scrobble spec.
const SCROBBLE_MIN_MS = 4 * 60 * 1000; // 4 minutes cap

const LAST_SCROBBLE_KEY = "scrobble:last";

/**
 * The last play scrobbled by this browser, while that play can still be
 * going. Both the hash and the title::artist form are kept, since a library
 * track's hash is only resolved a moment after it starts.
 */
function readLastScrobble(): { keys: string[] } | null {
  try {
    const raw = localStorage.getItem(LAST_SCROBBLE_KEY);
    if (!raw) return null;
    const { keys, until } = JSON.parse(raw) as {
      keys: string[];
      until: number;
    };
    return Array.isArray(keys) && Date.now() < until ? { keys } : null;
  } catch {
    return null;
  }
}

function rememberLastScrobble(keys: string[], durationMs: number) {
  try {
    // Shield lasts the rest of the track plus a margin, then expires on its own.
    const until = Date.now() + Math.max(durationMs, SCROBBLE_MIN_MS) + 60_000;
    localStorage.setItem(LAST_SCROBBLE_KEY, JSON.stringify({ keys, until }));
  } catch {
    // Storage unavailable: the in-memory guard still covers this session.
  }
}

export function useUploadScrobble() {
  const player = useAtomValue(playerAtom);
  const nowPlaying = useAtomValue(nowPlayingAtom);
  const queue = useAtomValue(queueAtom);
  const queueIndex = useAtomValue(queueIndexAtom);

  // sha256 of the last track for which we submitted a scrobble. Seeded from
  // storage so a reload mid-track (the DJ keeps its programme, a remote engine
  // keeps playing) does not scrobble the same play a second time.
  const scrobbledRef = useRef<string | null>(null);
  const shieldRef = useRef<string[]>(readLastScrobble()?.keys ?? []);
  const progressRef = useRef(0);
  progressRef.current = nowPlaying?.progress ?? 0;
  // timestamp when playback of the current track started (for the scrobble timestamp)
  const startedAtRef = useRef<number>(Date.now());

  // Reset the "started at" clock every time the playing track changes so each
  // scrobble is stamped with the actual play time.
  //
  // We can't key on sha256 alone: pollRockbox in StickyPlayerWithData writes
  // sha256: "" on every poll (rockbox GraphQL doesn't expose a sha256), and
  // `"" !== ""` is always false — so the effect would only fire once (on the
  // first non-null → "" transition) and every subsequent track would inherit
  // the same startedAt. Result: all scrobbles landed with the same timestamp.
  //
  // Mirror the dedup key from the submit effect below (sha256 || title::artist)
  // so an empty sha256 falls through to a value that actually changes per
  // track.
  const currentTrackKey = nowPlaying
    ? nowPlaying.sha256 || `${nowPlaying.title}::${nowPlaying.artist}`
    : null;
  const prevTrackKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (currentTrackKey !== prevTrackKeyRef.current) {
      prevTrackKeyRef.current = currentTrackKey;
      // A track already under way when this mounts (reload) started earlier.
      startedAtRef.current = Date.now() - progressRef.current;
      // Don't reset scrobbledRef here — it tracks what was already submitted
    }
  }, [currentTrackKey]);

  useEffect(() => {
    // Under Tauri the native session owns this (src-tauri/src/session.rs): it
    // reads the engine directly, so it still scrobbles when the window is
    // backgrounded and this effect's `progress` has stopped advancing.
    if (isTauri()) return;
    if ((player !== "rockbox" && player !== "dj") || !nowPlaying) return;

    const { sha256, title, artist, albumArt, duration, progress } = nowPlaying;
    // The queue atoms belong to the regular player; the DJ decks keep their own
    // programme, so their scrobbles must not borrow a stale queue entry.
    const queued = player === "dj" ? undefined : queue[queueIndex];
    const album = queued?.album ?? nowPlaying.album;
    const albumArtist = queued?.albumArtist ?? nowPlaying.albumArtist ?? artist;

    // Use sha256 when available, otherwise fall back to title+artist for dedup
    const dedupeKey = sha256 || `${title}::${artist}`;
    const titleKey = `${title}::${artist}`;
    if (scrobbledRef.current === dedupeKey) return;
    // The play that was already scrobbled before a reload.
    if (
      shieldRef.current.includes(dedupeKey) ||
      shieldRef.current.includes(titleKey)
    ) {
      scrobbledRef.current = dedupeKey;
      return;
    }

    const threshold = Math.min(duration * 0.5, SCROBBLE_MIN_MS);
    if (progress < threshold) return;

    scrobbledRef.current = dedupeKey;
    shieldRef.current = [dedupeKey, titleKey];
    rememberLastScrobble(shieldRef.current, duration);

    submitScrobble({
      title,
      artist,
      albumArtist,
      album,
      albumArt,
      duration,
      timestamp: Math.floor(startedAtRef.current / 1000),
      trackNumber: queued?.trackNumber ?? undefined,
      copyrightMessage: queued?.copyrightMessage ?? undefined,
      genres: queued?.genre ? [queued.genre] : undefined,
      releaseDate: queued?.releaseDate
        ? dayjs(queued.releaseDate).format("YYYY-MM-DD")
        : undefined,
      year: queued?.year ?? undefined,
    }).catch((err) => {
      consola.error("[scrobble] failed to submit scrobble", err);
      // Allow retry on next render by resetting the flag
      scrobbledRef.current = null; // allow retry
    });
  }, [player, nowPlaying, queue, queueIndex]);
}
