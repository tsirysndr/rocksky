import { dj } from "@rocksky/dj-engine/engine";
import { midi } from "@rocksky/dj-engine/midi";
import { useLocation } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import { useEffect, useRef } from "react";
import { djConsoleCompactAtom, djEngineAtom } from "../../atoms/djConsole";
import { applyDjEngineChoice } from "../../lib/dj/engineLink";
import { installDjPersistence } from "../../lib/dj/persist";
import { Center } from "./Center";
import { Channel } from "./Channel";
import { Deck } from "./Deck";
import { DeckHeader } from "./DeckHeader";
import { MasterPanel } from "./MasterPanel";
import { Bottom, Console, Top } from "./styles";
import { useMidiState } from "./useDj";
import { useDjConsole } from "./useDjConsole";

// A browser DJ console laid out after Beatport DJ: two decks around a mixer,
// scrolling waveforms in the middle, master BPM and sync up top. The audio
// lives in lib/dj and keeps running when this panel is closed.

// Mounted once from the root route, so moving between library pages never
// remounts it: the pages render underneath, pushed down by its height.
export default function DjConsole() {
  const { open } = useDjConsole();
  const pathname = useLocation({ select: (l) => l.pathname });
  return open && pathname.startsWith("/library") ? <Panel /> : null;
}

// While the console is up the page gives it the top edge: the navbar hides
// and the library tabs pin under the console, both driven by this class and
// variable on <html> so the layouts need no state of their own.
function Panel() {
  const ref = useRef<HTMLElement>(null);
  const { picking } = useMidiState();
  const compact = useAtomValue(djConsoleCompactAtom);
  const engineChoice = useAtomValue(djEngineAtom);

  useEffect(() => {
    installDjPersistence();
    void dj.init();
  }, []);

  useEffect(() => {
    applyDjEngineChoice(engineChoice);
  }, [engineChoice]);

  useEffect(() => {
    const html = document.documentElement;
    const el = ref.current;
    if (!el) return;
    html.classList.add("dj-console-open");
    const measure = () =>
      html.style.setProperty("--dj-console-height", `${el.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      html.classList.remove("dj-console-open");
      html.style.removeProperty("--dj-console-height");
    };
  }, []);

  // MIDI learn: the next console control clicked becomes the one to map.
  useEffect(() => {
    if (!picking) return;
    const onDown = (e: PointerEvent) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
        "[data-midi]",
      );
      if (!target) return;
      e.preventDefault();
      e.stopPropagation();
      midi.learn(target.dataset.midi ?? null);
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [picking]);

  return (
    <Console ref={ref} aria-label="DJ console">
      <Top>
        <DeckHeader side="a" />
        <MasterPanel />
        <DeckHeader side="b" />
      </Top>
      {!compact && (
        <Bottom>
          <Deck side="a" />
          <Channel side="a" />
          <Center />
          <Channel side="b" />
          <Deck side="b" />
        </Bottom>
      )}
    </Console>
  );
}
