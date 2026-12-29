import styled from "@emotion/styled";
import { type DeckId, dj } from "@rocksky/dj-engine/engine";
import { IconVinyl } from "@tabler/icons-react";
import { useCallback, useRef, useState } from "react";
import { loadOnDeck, readDroppedTrack } from "./djTracks";
import { Canvas, formatTime } from "./styles";
import { useAnimationFrame, useDeckState } from "./useDj";
import { drawOverview } from "./waveforms";

const HeaderBox = styled.div<{ side: DeckId; over: boolean }>`
  display: grid;
  grid-template-columns: ${({ side }) => (side === "a" ? "40px 1fr auto" : "auto 1fr 40px")};
  grid-template-rows: auto 36px;
  column-gap: 8px;
  row-gap: 6px;
  min-width: 0;
  text-align: ${({ side }) => (side === "a" ? "left" : "right")};
  border-radius: 4px;
  outline: ${({ over }) => (over ? "2px dashed var(--deck)" : "none")};
  outline-offset: 2px;
`;

const Art = styled.div<{ side: DeckId }>`
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  background: var(--dj-panel);
  color: var(--dj-muted);
  grid-row: 1;
  grid-column: ${({ side }) => (side === "a" ? 1 : 3)};
  overflow: hidden;
  img { width: 100%; height: 100%; object-fit: cover; }
`;

// Title and artist span the art's height: the title's cap line sits on the
// art's top edge and the artist's baseline near its bottom edge.
const Meta = styled.div`
  min-width: 0;
  height: 40px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 1px 0 3px;
  box-sizing: border-box;
`;

const Song = styled.div`
  font-size: 14px;
  font-weight: 500;
  line-height: 1;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const Tag = styled.div<{ error?: boolean }>`
  font-size: 12px;
  line-height: 1;
  letter-spacing: 0.4px;
  color: ${({ error }) => (error ? "var(--color-danger)" : "var(--dj-muted)")};
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const Times = styled.button`
  height: 40px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 1px 0 3px;
  box-sizing: border-box;
  white-space: nowrap;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-align: inherit;
`;

const Time = styled.div`
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1;
  font-variant-numeric: tabular-nums;
`;

const KeyText = styled.div`
  font-size: 11px;
  line-height: 1;
  color: var(--dj-muted);
`;

const Overview = styled.div`
  grid-column: 1 / -1;
  position: relative;
  height: 36px;
  background: var(--dj-panel);
  overflow: hidden;
  cursor: pointer;
`;

export function DeckHeader({ side }: { side: DeckId }) {
  const state = useDeckState(side);
  const [over, setOver] = useState(false);
  const [remaining, setRemaining] = useState(false);
  const timeRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const columns = useRef(new Float32Array(0));

  useAnimationFrame(
    useCallback(() => {
      const canvas = canvasRef.current;
      if (canvas) {
        if (columns.current.length < canvas.clientWidth)
          columns.current = new Float32Array(canvas.clientWidth + 64);
        drawOverview(canvas, side, columns.current);
      }
      const el = timeRef.current;
      if (!el) return;
      const s = dj.state.decks[side];
      const pos = dj.state.ready ? dj.deck(side).position() : 0;
      const shown = remaining
        ? `-${formatTime(s.duration - pos)}`
        : formatTime(pos);
      const text = `${shown} / ${formatTime(s.duration)}`;
      if (el.textContent !== text) el.textContent = text;
    }, [side, remaining]),
  );

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!state.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    dj.deck(side).seek(((e.clientX - rect.left) / rect.width) * state.duration);
  };

  const art = (
    <Art side={side}>
      {state.track?.art ? (
        <img src={state.track.art} alt="" />
      ) : (
        <IconVinyl size={22} />
      )}
    </Art>
  );
  const times = (
    <Times
      type="button"
      onClick={() => setRemaining((r) => !r)}
      title="Elapsed / remaining"
    >
      <Time ref={timeRef}>0:00 / 0:00</Time>
      <KeyText>Key {state.key ?? "—"}</KeyText>
    </Times>
  );
  const subtitle = state.error
    ? state.error
    : state.loading
      ? "Loading…"
      : state.track
        ? [state.track.artist, state.track.album].filter(Boolean).join(" — ")
        : "Drop a track here, or load one from its menu";

  return (
    <HeaderBox
      side={side}
      over={over}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        if (!over) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const track = readDroppedTrack(e);
        if (track) void loadOnDeck(side, track);
      }}
    >
      {side === "a" ? art : times}
      <Meta>
        <Song>{state.track?.title ?? `Deck ${side.toUpperCase()}`}</Song>
        <Tag error={!!state.error}>{subtitle}</Tag>
      </Meta>
      {side === "a" ? times : art}
      <Overview title="Track overview" onClick={seek}>
        <Canvas ref={canvasRef} />
      </Overview>
    </HeaderBox>
  );
}
