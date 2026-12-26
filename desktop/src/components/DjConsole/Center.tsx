import styled from "@emotion/styled";
import {
  IconChevronLeft,
  IconChevronRight,
  IconHeadphones,
  IconZoomIn,
  IconZoomOut,
} from "@tabler/icons-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { type DeckId, dj } from "../../lib/dj/engine";
import { midi } from "../../lib/dj/midi";
import { Canvas, Cursor, DECK_COLOR, Horizontal } from "./styles";
import { useAnimationFrame, useDjState, useMidiState } from "./useDj";
import { drawScrolling } from "./waveforms";

const ZOOMS = [2, 4, 8, 16, 32];

const CenterBox = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
`;

const Waves = styled.div`
  position: relative;
  flex: 1;
  min-height: 160px;
  background: var(--dj-panel);
  overflow: hidden;
`;

const Lane = styled.div`
  position: relative;
  height: 50%;
  cursor: pointer;
`;

const WaveButton = styled.button<{ corner: string; active?: boolean }>`
  position: absolute;
  ${({ corner }) => corner}
  width: 20px;
  height: 20px;
  border: 0;
  padding: 0;
  display: grid;
  place-items: center;
  background: transparent;
  color: ${({ active }) => (active ? "var(--color-text)" : "var(--dj-muted)")};
  cursor: pointer;
  &:hover { background: var(--dj-button); color: var(--color-text); }
`;

const EditTag = styled.span`
  font-size: 9px;
  letter-spacing: 0.5px;
`;

const CrossRow = styled.div`
  display: grid;
  grid-template-columns: 29px 22px 1fr 22px 29px;
  gap: 4px;
  align-items: center;
`;

const Headphone = styled.button<{ active?: boolean; side: DeckId }>`
  width: 29px;
  height: 28px;
  border: 0;
  padding: 0;
  display: grid;
  place-items: center;
  background: transparent;
  color: ${({ active, side }) => (active ? DECK_COLOR[side] : "var(--dj-muted)")};
  cursor: pointer;
  &:hover { background: var(--dj-button); }
  &[data-midi-learning="true"] { outline: 2px dashed var(--color-warning); }
`;

const Arrow = styled.button`
  width: 22px;
  height: 22px;
  border: 0;
  padding: 0;
  display: grid;
  place-items: center;
  background: transparent;
  color: var(--color-text);
  cursor: pointer;
  &:hover { background: var(--dj-button); }
  &[data-midi-learning="true"] { outline: 2px dashed var(--color-warning); }
`;

export function Center() {
  const { decks, mixer } = useDjState();
  const { learning } = useMidiState();
  const [zoom, setZoom] = useState(2);
  const laneA = useRef<HTMLCanvasElement>(null);
  const laneB = useRef<HTMLCanvasElement>(null);
  const columns = useRef(new Float32Array(0));
  const learn = (name: string) => ({
    "data-midi": `mixer.${name}`,
    "data-midi-learning": learning === `mixer.${name}`,
  });

  useEffect(() => {
    const offs = [
      midi.register("mixer.crossfader", (v) => dj.setCrossfader(v)),
      midi.register("mixer.fadeToA", (_, pressed) => pressed && dj.fadeTo("a")),
      midi.register("mixer.fadeToB", (_, pressed) => pressed && dj.fadeTo("b")),
      midi.register(
        "a.headphones",
        (_, pressed) =>
          pressed && dj.deck("a").setHeadphones(!dj.state.decks.a.headphones),
      ),
      midi.register(
        "b.headphones",
        (_, pressed) =>
          pressed && dj.deck("b").setHeadphones(!dj.state.decks.b.headphones),
      ),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, []);

  useAnimationFrame(
    useCallback(() => {
      if (!dj.state.ready) return;
      const seconds = ZOOMS[zoom];
      for (const [id, ref] of [
        ["a", laneA],
        ["b", laneB],
      ] as const) {
        const canvas = ref.current;
        if (!canvas) continue;
        if (columns.current.length < canvas.clientWidth)
          columns.current = new Float32Array(canvas.clientWidth + 64);
        drawScrolling(canvas, id, seconds, columns.current);
      }
    }, [zoom]),
  );

  const seekIn = (id: DeckId) => (e: React.MouseEvent<HTMLDivElement>) => {
    const deck = dj.deck(id);
    if (!dj.state.ready || !deck.state.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const seconds = ZOOMS[zoom];
    const offset = ((e.clientX - rect.left) / rect.width - 0.5) * seconds;
    deck.seek(deck.position() + offset);
  };

  return (
    <CenterBox>
      <Waves>
        <Lane title="Deck A: click to jump" onClick={seekIn("a")}>
          <Canvas ref={laneA} />
        </Lane>
        <Lane title="Deck B: click to jump" onClick={seekIn("b")}>
          <Canvas ref={laneB} />
        </Lane>
        <Cursor at="calc(50% - 1px)" />
        <WaveButton
          type="button"
          corner="top: 2px; left: 2px;"
          title="Zoom out"
          onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))}
        >
          <IconZoomOut size={14} />
        </WaveButton>
        <WaveButton
          type="button"
          corner="top: 2px; right: 2px;"
          title="Zoom in"
          onClick={() => setZoom((z) => Math.max(0, z - 1))}
        >
          <IconZoomIn size={14} />
        </WaveButton>
        <WaveButton
          type="button"
          corner="bottom: 2px; left: 2px;"
          title="Deck A: make the playhead a beat (re-anchor the grid)"
          onClick={() => dj.deck("a").setDownbeatHere()}
        >
          <EditTag>A</EditTag>
        </WaveButton>
        <WaveButton
          type="button"
          corner="bottom: 2px; right: 2px;"
          title="Deck B: make the playhead a beat (re-anchor the grid)"
          onClick={() => dj.deck("b").setDownbeatHere()}
        >
          <EditTag>B</EditTag>
        </WaveButton>
      </Waves>
      <CrossRow>
        <Headphone
          type="button"
          side="a"
          active={decks.a.headphones}
          data-midi="a.headphones"
          data-midi-learning={learning === "a.headphones"}
          onClick={() => dj.deck("a").setHeadphones(!decks.a.headphones)}
          title="Cue deck A in headphones"
        >
          <IconHeadphones size={18} />
        </Headphone>
        <Arrow
          type="button"
          title="Fade to deck A"
          {...learn("fadeToA")}
          onClick={() => dj.fadeTo("a")}
        >
          <IconChevronLeft size={16} />
        </Arrow>
        <Horizontal
          type="range"
          min={0}
          max={100}
          value={Math.round(mixer.crossfader * 100)}
          onChange={(e) => dj.setCrossfader(Number(e.target.value) / 100)}
          onDoubleClick={() => dj.setCrossfader(0.5)}
          thumb="var(--color-text)"
          aria-label="Crossfader"
          title="Crossfader (double-click to centre)"
          {...learn("crossfader")}
        />
        <Arrow
          type="button"
          title="Fade to deck B"
          {...learn("fadeToB")}
          onClick={() => dj.fadeTo("b")}
        >
          <IconChevronRight size={16} />
        </Arrow>
        <Headphone
          type="button"
          side="b"
          active={decks.b.headphones}
          data-midi="b.headphones"
          data-midi-learning={learning === "b.headphones"}
          onClick={() => dj.deck("b").setHeadphones(!decks.b.headphones)}
          title="Cue deck B in headphones"
        >
          <IconHeadphones size={18} />
        </Headphone>
      </CrossRow>
    </CenterBox>
  );
}
