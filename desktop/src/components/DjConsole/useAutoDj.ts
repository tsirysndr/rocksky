import { useSetAtom } from "jotai";
import { useCallback } from "react";
import { autoDjOrder } from "../../../../apps/shared/browser/autoDj";
import { djConsoleOpenAtom } from "../../atoms/djConsole";
import { playerAtom } from "../../atoms/player";
import type { QueueTrack } from "../../atoms/queue";
import { getRockboxPlayer } from "../../lib/audio/rockbox-engine";
import { djPlayTracks } from "./djPlayer";

/**
 * "Auto DJ" on an album, playlist or favourites: the tracks are ordered so
 * each one mixes into the next by key and tempo, Rocksky DJ becomes the
 * player, the console opens and the programme starts.
 */
export function useAutoDj() {
  const setPlayer = useSetAtom(playerAtom);
  const setOpen = useSetAtom(djConsoleOpenAtom);
  return useCallback(
    async (tracks: QueueTrack[], start = 0) => {
      if (!tracks.length) return;
      const rockbox = getRockboxPlayer();
      if (rockbox.ready) rockbox.pause();
      setPlayer("dj");
      setOpen(true);
      await djPlayTracks(autoDjOrder(tracks, start), 0);
    },
    [setPlayer, setOpen],
  );
}
