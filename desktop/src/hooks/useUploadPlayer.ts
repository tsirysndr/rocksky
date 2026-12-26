import { invoke } from "@tauri-apps/api/core";
import { useAtomValue, useSetAtom } from "jotai";
import { useCallback } from "react";
import { InsertMode } from "rockbox-wasm";
import { deviceCommandAtom } from "../atoms/devices";
import {
  djPlayTracks,
  djQueueLast,
  djQueueNext,
} from "../components/DjConsole/djPlayer";
import { nowPlayingAtom } from "../atoms/nowpaying";
import { playerAtom } from "../atoms/player";
import { queueAtom, queueIndexAtom, type QueueTrack } from "../atoms/queue";
import { shuffleAtom } from "../atoms/playback";
import { shuffled, shuffledFrom } from "../lib/shuffle";
import { ensureStreamToken } from "../api/uploads";
import {
  ensureRockboxReady,
  registerTracks,
  streamUrlFor,
} from "../lib/audio/rockbox-engine";

// A QueueTrack → the descriptor the CLI's `enqueue` command expects. Library
// tracks come from Navidrome, where QueueTrack.uploadId is the Subsonic song id
// (= the CLI's trackId), so the remote player streams them via Navidrome.
function toDescriptor(t: QueueTrack) {
  return {
    url: t.audioUrl || t.streamUrl,
    trackId: t.audioUrl || t.streamUrl ? undefined : t.uploadId,
    title: t.title,
    artist: t.artist,
    album: t.album,
    album_artist: t.albumArtist,
    album_art: t.albumArt,
    duration: t.duration,
    song_uri: t.songUri || undefined,
  };
}

async function validateOnThisPlayer(tracks: QueueTrack[]) {
  // Called only after remote routing: reachability on a controller is irrelevant.
  const resolved = await Promise.all(
    tracks.map(async (track) => {
      const url = track.audioUrl || track.streamUrl;
      if (
        !url ||
        !/^https?:/i.test(url) ||
        track.uploadId.startsWith("server:")
      )
        return track;
      const m = await invoke<{
        url: string;
        cacheId: string;
        title: string;
        artist?: string;
        album?: string;
        albumArtist?: string;
        albumArt?: string;
        durationMs?: number;
      }>("player_prepare_audio_url", { url });
      return {
        ...track,
        audioUrl: m.url,
        streamUrl: m.url,
        title: m.title || track.title,
        artist: m.artist || track.artist,
        album: m.album || track.album,
        albumArtist: m.albumArtist || track.albumArtist,
        albumArt: m.albumArt || track.albumArt,
        duration: m.durationMs || track.duration,
      };
    }),
  );
  return resolved;
}

// useUploadPlayer — orchestrates the in-browser rockbox-wasm queue.
//
// Playback runs entirely in the browser now (decoders + DSP in wasm). There is
// no remote rockbox server and no HLS: these actions drive the local
// RockboxPlayer's queue directly. The queue atoms are kept in sync by the
// engine's `queue`/`status` events (see useRockboxEngine); we don't poll.
//
// The wasm queue holds URLs only, so before enqueuing we register each track in
// the metadata registry (uploadId → QueueTrack) so the UI can map queue/track
// URLs back to rich metadata.

function trackToNowPlaying(track: QueueTrack, isPlaying = true) {
  return {
    title: track.title,
    artist: track.artist,
    artistUri: "",
    songUri: track.songUri ?? "",
    albumUri: "",
    duration: track.duration,
    progress: 0,
    albumArt: track.albumArt ?? undefined,
    isPlaying,
    sha256: track.sha256,
    liked: false,
  };
}

export function useUploadPlayer() {
  const queue = useAtomValue(queueAtom);
  const queueIndex = useAtomValue(queueIndexAtom);
  const setNowPlaying = useSetAtom(nowPlayingAtom);
  const setPlayer = useSetAtom(playerAtom);
  const player = useAtomValue(playerAtom);
  // When a remote device is the active player, these actions are relayed to it
  // instead of driving the local wasm engine.
  const deviceCommand = useAtomValue(deviceCommandAtom);
  const shuffle = useAtomValue(shuffleAtom);

  const playNow = useCallback(
    // `from` is the track the user actually picked. Omitted when they asked for
    // the whole album or playlist, which is the difference shuffle turns on:
    // there is no chosen track to lead, so the queue is shuffled outright.
    async (input: QueueTrack[], from?: number) => {
      if (!input.length) return;

      // The engine's shuffle flag only governs what Rockbox does when *it*
      // starts a playlist; a queue we build and hand over is played in the
      // order we give it. So the toggle has to be applied here, or starting an
      // album, a playlist or an NFC tag would ignore it entirely.
      let tracks = shuffle
        ? from === undefined
          ? shuffled(input)
          : shuffledFrom(input, from)
        : input;
      const startIndex = shuffle ? 0 : (from ?? 0);

      if (player === "dj") {
        await djPlayTracks(tracks, startIndex);
        return;
      }
      if (deviceCommand.active) {
        deviceCommand.send("enqueue", {
          tracks: tracks.map(toDescriptor),
          mode: "now",
          startIndex,
        });
        return;
      }
      tracks = await validateOnThisPlayer(tracks);
      // Optimistic now-playing so the sticky player reacts instantly; the
      // engine's track/status events reconcile the rest.
      setNowPlaying(trackToNowPlaying(tracks[startIndex]));
      setPlayer("rockbox");

      // Boot the engine FIRST, synchronously within the click's user gesture.
      // Creating the AudioContext after an awaited network call (the stream
      // token) lands outside the gesture, and Chrome then rejects the worklet
      // load with "Unable to load a worklet's module".
      const p = await ensureRockboxReady();
      if (tracks.some((track) => !track.streamUrl)) await ensureStreamToken();

      registerTracks(tracks);
      const urls = tracks.map(streamUrlFor);
      // Start ONLY the chosen track so playback begins as fast as possible —
      // the engine downloads/decodes just this one file.
      p.setQueue([urls[startIndex]], true);
      // Then fill the rest of the queue in the background. These are URL
      // strings only: the engine fetches each subsequent track lazily when it's
      // reached, so nothing else downloads up front. insert() renumbers the
      // current index and never restarts the playing track, so the album keeps
      // its natural order with the chosen track current.
      const after = urls.slice(startIndex + 1);
      const before = urls.slice(0, startIndex);
      if (after.length) p.insert(after, InsertMode.PlayLast);
      if (before.length) p.insert(before, InsertMode.Prepend);
    },
    [setNowPlaying, setPlayer, deviceCommand, shuffle, player],
  );

  const playNext = useCallback(
    async (track: QueueTrack) => {
      if (player === "dj") return djQueueNext([track]);
      if (deviceCommand.active) {
        deviceCommand.send("enqueue", {
          tracks: [toDescriptor(track)],
          mode: "next",
        });
        return;
      }
      track = (await validateOnThisPlayer([track]))[0];
      const p = await ensureRockboxReady();
      if (!track.streamUrl) await ensureStreamToken();
      registerTracks([track]);
      p.insert(streamUrlFor(track), InsertMode.PlayNext);
    },
    [deviceCommand, player],
  );

  const playNextAll = useCallback(
    async (tracks: QueueTrack[]) => {
      if (!tracks.length) return;
      if (player === "dj") return djQueueNext(tracks);
      if (deviceCommand.active) {
        deviceCommand.send("enqueue", {
          tracks: tracks.map(toDescriptor),
          mode: "next",
        });
        return;
      }
      tracks = await validateOnThisPlayer(tracks);
      const p = await ensureRockboxReady();
      if (tracks.some((track) => !track.streamUrl)) await ensureStreamToken();
      registerTracks(tracks);
      // insert() with an array keeps the batch's order directly after the
      // current track (Rockbox's PlayNext), so no manual reversal is needed.
      p.insert(tracks.map(streamUrlFor), InsertMode.PlayNext);
    },
    [deviceCommand, player],
  );

  const playLast = useCallback(
    async (track: QueueTrack) => {
      if (player === "dj") return djQueueLast([track]);
      if (deviceCommand.active) {
        deviceCommand.send("enqueue", {
          tracks: [toDescriptor(track)],
          mode: "last",
        });
        return;
      }
      track = (await validateOnThisPlayer([track]))[0];
      const p = await ensureRockboxReady();
      if (!track.streamUrl) await ensureStreamToken();
      registerTracks([track]);
      p.insert(streamUrlFor(track), InsertMode.PlayLast);
    },
    [deviceCommand, player],
  );

  const playLastAll = useCallback(
    async (tracks: QueueTrack[]) => {
      if (!tracks.length) return;
      if (player === "dj") return djQueueLast(tracks);
      if (deviceCommand.active) {
        deviceCommand.send("enqueue", {
          tracks: tracks.map(toDescriptor),
          mode: "last",
        });
        return;
      }
      tracks = await validateOnThisPlayer(tracks);
      const p = await ensureRockboxReady();
      if (tracks.some((track) => !track.streamUrl)) await ensureStreamToken();
      registerTracks(tracks);
      p.insert(tracks.map(streamUrlFor), InsertMode.PlayLast);
    },
    [deviceCommand, player],
  );

  return {
    queue,
    queueIndex,
    playNow,
    playNext,
    playNextAll,
    playLast,
    playLastAll,
  };
}
