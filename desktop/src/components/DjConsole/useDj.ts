import { type DeckId, type DjState, dj } from "@rocksky/dj-engine/engine";
import { type MidiHandler, midi } from "@rocksky/dj-engine/midi";
import { useEffect, useSyncExternalStore } from "react";

export function useDjState(): DjState {
  return useSyncExternalStore(dj.subscribe, dj.getSnapshot, dj.getSnapshot);
}

export function useDeckState(id: DeckId) {
  return useDjState().decks[id];
}

export function useMidiState() {
  return useSyncExternalStore(
    midi.subscribe,
    midi.getSnapshot,
    midi.getSnapshot,
  );
}

/** Binds a console control to whatever MIDI message was learnt for `id`. */
export function useMidiControl(id: string, handler: MidiHandler) {
  useEffect(() => midi.register(id, handler), [id, handler]);
}

/** Runs `draw` every animation frame while mounted, for playhead-driven canvases. */
export function useAnimationFrame(draw: (now: number) => void) {
  useEffect(() => {
    let frame = 0;
    const tick = (now: number) => {
      draw(now);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [draw]);
}
