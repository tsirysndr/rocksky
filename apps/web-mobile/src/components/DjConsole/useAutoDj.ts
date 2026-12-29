import { useSetAtom } from "jotai";
import { useCallback } from "react";
import { autoDjOrder } from "../../../../shared/browser/autoDj";
import { djConsoleOpenAtom } from "../../atoms/djConsole";
import type { QueueTrack } from "../../atoms/queue";
import { getRockboxPlayer } from "../../lib/audio/rockbox-engine";
import { djPlayTracks } from "./djPlayer";

/**
 * "Auto DJ" on an album, playlist or favourites: the tracks are ordered so
 * each one mixes into the next by key and tempo, the regular player pauses,
 * the console opens and the programme starts.
 */
export function useAutoDj() {
  const setOpen = useSetAtom(djConsoleOpenAtom);
  return useCallback(
    async (tracks: QueueTrack[]) => {
      if (!tracks.length) return;
      const rockbox = getRockboxPlayer();
      if (rockbox.ready) rockbox.pause();
      setOpen(true);
      await djPlayTracks(autoDjOrder(tracks), 0);
    },
    [setOpen],
  );
}
