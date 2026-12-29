import styled from "@emotion/styled";
import { dj } from "@rocksky/dj-engine/engine";
import { midi } from "@rocksky/dj-engine/midi";
import { IconArrowLeft } from "@tabler/icons-react";
import { useAtomValue } from "jotai";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { djEngineAtom } from "../../atoms/djConsole";
import { useLandscapeOnPhone } from "../../hooks/useLandscapeOnPhone";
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

// The DJ console on a phone: a full-screen layer, held in landscape (for
// real where the browser allows it, drawn rotated otherwise), with the
// desktop console laid out at its natural width and scaled to fit. The
// audio lives in the shared engine and keeps running when the layer closes.

/** The width the console is laid out at before scaling. */
const CONSOLE_WIDTH = 900;
/** Room above the console for the exit button. */
const BAR = 40;

const Screen = styled.dialog`
  position: fixed;
  inset: 0;
  width: 100vw;
  height: 100dvh;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: hidden;
  outline: none;
  background: var(--color-background);
  color: var(--color-text);
  touch-action: none;
  overscroll-behavior: none;
  &::backdrop { background: #000; }
  &[data-rotated="true"] {
    inset: auto;
    top: 0;
    left: 0;
    width: 100dvh;
    height: 100vw;
    transform-origin: 0 0;
    transform: rotate(90deg) translateY(-100%);
  }
`;

const Bar = styled.div`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: ${BAR}px;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  font-family: RockfordSansBold, sans-serif;
  font-size: 14px;
`;

const Exit = styled.button`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 50%;
  background: var(--color-menu-hover);
  color: var(--color-text);
  cursor: pointer;
`;

const Fit = styled.div`
  position: absolute;
  left: 0;
  top: ${BAR}px;
  width: ${CONSOLE_WIDTH}px;
  transform-origin: 0 0;
`;

export default function DjConsoleScreen() {
  const { open, setOpen } = useDjConsole();
  const dialog = useRef<HTMLDialogElement>(null);
  const landscape = useLandscapeOnPhone(open, dialog);
  const rotated = landscape === "simulated";

  useEffect(() => {
    const screen = dialog.current;
    if (!open || !screen) return;
    screen.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      screen.close();
      document.body.style.overflow = overflow;
    };
  }, [open]);

  return createPortal(
    <Screen
      ref={dialog}
      data-rotated={rotated ? "true" : undefined}
      aria-label="DJ console"
      onCancel={(event) => {
        event.preventDefault();
        setOpen(false);
      }}
    >
      {open && <Panel box={dialog} onClose={() => setOpen(false)} />}
    </Screen>,
    document.body,
  );
}

function Panel({
  box,
  onClose,
}: {
  box: RefObject<HTMLDialogElement | null>;
  onClose: () => void;
}) {
  const fit = useRef<HTMLDivElement>(null);
  const consoleRef = useRef<HTMLElement>(null);
  const { picking } = useMidiState();
  const engineChoice = useAtomValue(djEngineAtom);

  useEffect(() => {
    installDjPersistence();
    void dj.init();
  }, []);

  useEffect(() => {
    applyDjEngineChoice(engineChoice);
  }, [engineChoice]);

  // The console keeps its desktop proportions and shrinks to the box.
  useLayoutEffect(() => {
    const apply = () => {
      const b = box.current;
      const el = consoleRef.current;
      const f = fit.current;
      if (!b || !el || !f) return;
      const width = b.clientWidth;
      const height = Math.max(0, b.clientHeight - BAR);
      const natural = el.offsetHeight || 1;
      const scale = Math.min(width / CONSOLE_WIDTH, height / natural, 1.2);
      f.style.transform = `scale(${scale})`;
      f.style.left = `${Math.max(0, (width - CONSOLE_WIDTH * scale) / 2)}px`;
      f.style.top = `${BAR + Math.max(0, (height - natural * scale) / 2)}px`;
    };
    apply();
    const observer = new ResizeObserver(apply);
    if (box.current) observer.observe(box.current);
    if (consoleRef.current) observer.observe(consoleRef.current);
    window.addEventListener("resize", apply);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, [box]);

  // MIDI learn: the next console control touched becomes the one to map.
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
    <>
      <Bar>
        <Exit type="button" aria-label="Close the DJ console" onClick={onClose}>
          <IconArrowLeft size={18} />
        </Exit>
        Rocksky DJ
      </Bar>
      <Fit ref={fit}>
        <Console
          ref={consoleRef}
          aria-label="DJ console"
          style={{
            position: "relative",
            left: 0,
            right: "auto",
            width: CONSOLE_WIDTH,
            borderRadius: 8,
          }}
        >
          <Top>
            <DeckHeader side="a" />
            <MasterPanel />
            <DeckHeader side="b" />
          </Top>
          <Bottom>
            <Deck side="a" />
            <Channel side="a" />
            <Center />
            <Channel side="b" />
            <Deck side="b" />
          </Bottom>
        </Console>
      </Fit>
    </>
  );
}
