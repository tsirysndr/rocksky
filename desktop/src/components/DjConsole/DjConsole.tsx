import styled from "@emotion/styled";
import {
  IconChevronLeft,
  IconChevronRight,
  IconHeadphones,
  IconMinus,
  IconPlus,
  IconRotate2,
  IconVinyl,
  IconZoomIn,
  IconZoomOut,
} from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";
import Knob from "../Knob/Knob";
import { useDjConsole } from "./useDjConsole";

// A browser DJ console laid out after Beatport DJ (the YouDJ engine): two
// decks around a mixer, scrolling waveforms in the middle, master BPM and sync
// up top. Only the rendering for now: every control keeps its own local state
// so it lights up and moves, but nothing drives audio yet.

type Side = "a" | "b";

const DECK_COLOR: Record<Side, string> = {
  a: "var(--color-primary)",
  b: "var(--color-blue)",
};
const HOT_CUES = [1, 2, 3, 4, 5, 6, 7, 8];
const EQ_BANDS = ["High", "Mid", "Low", "Filter"];

const Console = styled.section`
  position: sticky;
  top: 0;
  z-index: 5;
  margin-bottom: 24px;
  border-radius: 8px;
  overflow: hidden;
  color: var(--color-text);
  background: var(--color-background);
  border: 1px solid var(--color-border);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
  user-select: none;
  font-size: 12px;
  line-height: 1.2;
  --dj-button: var(--color-menu-hover);
  --dj-button-hover: color-mix(in srgb, var(--color-primary) 15%, var(--color-menu-hover));
  --dj-panel: var(--color-input-background);
  --dj-deep: color-mix(in srgb, var(--color-text) 8%, var(--color-background));
  --dj-muted: var(--color-text-muted);
`;

const Top = styled.div`
  display: grid;
  grid-template-columns: 1fr 190px 1fr;
  gap: 10px;
  padding: 10px 10px 8px;
  background: color-mix(in srgb, var(--color-menu-hover) 45%, var(--color-background));
  border-bottom: 1px solid var(--color-border);
`;

const Bottom = styled.div`
  display: grid;
  grid-template-columns: minmax(186px, 1.2fr) 76px minmax(170px, 1fr) 76px minmax(186px, 1.2fr);
  gap: 6px;
  padding: 8px 8px 10px;
`;

const Scope = styled.div<{ side: Side }>`
  --deck: ${({ side }) => DECK_COLOR[side]};
  --color-primary: ${({ side }) => DECK_COLOR[side]};
  display: contents;
`;

const Button = styled.button<{ active?: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 0;
  border-radius: 2px;
  padding: 0;
  font: inherit;
  font-size: 13px;
  font-weight: ${({ active }) => (active ? 600 : 400)};
  color: ${({ active }) => (active ? "var(--deck)" : "var(--color-text)")};
  background: ${({ active }) => (active ? "color-mix(in srgb, var(--deck) 22%, transparent)" : "var(--dj-button)")};
  box-shadow: ${({ active }) => (active ? "inset 0 0 0 1px var(--deck)" : "none")};
  cursor: pointer;
  svg { stroke: currentColor; }
  &:hover { background: ${({ active }) => (active ? "color-mix(in srgb, var(--deck) 30%, transparent)" : "var(--dj-button-hover)")}; }
  &:active {
    background: color-mix(in srgb, var(--deck) 30%, transparent);
    color: var(--deck);
    box-shadow: inset 0 0 0 1px var(--deck);
  }
`;

const Mini = styled(Button)`
  height: 19px;
  font-size: 11px;
  border-radius: 1px;
`;

const Range = styled.input<{ thumb: string }>`
  appearance: none;
  margin: 0;
  background: transparent;
  cursor: pointer;
  &&::-webkit-slider-runnable-track {
    background: var(--color-border);
    border-radius: 2px;
  }
  &&::-webkit-slider-thumb {
    appearance: none;
    border: 0;
    border-radius: 1px;
    background: ${({ thumb }) => thumb};
    box-shadow: 0 0 6px rgba(0, 0, 0, 0.35);
  }
  &&::-moz-range-track {
    background: var(--color-border);
    border-radius: 2px;
  }
  &&::-moz-range-thumb {
    border: 0;
    border-radius: 1px;
    background: ${({ thumb }) => thumb};
    box-shadow: 0 0 6px rgba(0, 0, 0, 0.35);
  }
`;

const Vertical = styled(Range)<{ trackWidth: number; thumbHeight: number }>`
  writing-mode: vertical-lr;
  direction: rtl;
  width: ${({ trackWidth }) => trackWidth}px;
  flex: 1;
  min-height: 60px;
  &&::-webkit-slider-runnable-track { width: 4px; height: 100%; }
  &&::-webkit-slider-thumb {
    width: ${({ trackWidth }) => trackWidth}px;
    height: ${({ thumbHeight }) => thumbHeight}px;
    margin-left: ${({ trackWidth }) => -(trackWidth - 4) / 2}px;
    margin-top: 0;
  }
  &&::-moz-range-track { width: 4px; }
  &&::-moz-range-thumb {
    width: ${({ trackWidth }) => trackWidth}px;
    height: ${({ thumbHeight }) => thumbHeight}px;
  }
`;

const Horizontal = styled(Range)`
  width: 100%;
  height: 27px;
  &&::-webkit-slider-runnable-track {
    height: 6px;
    background: linear-gradient(90deg, ${DECK_COLOR.a}, var(--color-border) 40%, var(--color-border) 60%, ${DECK_COLOR.b});
  }
  &&::-webkit-slider-thumb { width: 16px; height: 27px; margin-top: -10.5px; }
  &&::-moz-range-track {
    height: 6px;
    background: linear-gradient(90deg, ${DECK_COLOR.a}, var(--color-border) 40%, var(--color-border) 60%, ${DECK_COLOR.b});
  }
  &&::-moz-range-thumb { width: 16px; height: 27px; }
`;

const HeaderBox = styled.div<{ side: Side }>`
  display: grid;
  grid-template-columns: ${({ side }) => (side === "a" ? "40px 1fr auto" : "auto 1fr 40px")};
  grid-template-rows: auto 36px;
  column-gap: 8px;
  row-gap: 6px;
  min-width: 0;
  text-align: ${({ side }) => (side === "a" ? "left" : "right")};
`;

const Art = styled.div<{ side: Side }>`
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  background: var(--dj-panel);
  color: var(--dj-muted);
  grid-row: 1;
  grid-column: ${({ side }) => (side === "a" ? 1 : 3)};
`;

const Meta = styled.div`
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  justify-content: center;
`;

const Song = styled.div`
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const Tag = styled.div`
  font-size: 12px;
  letter-spacing: 0.4px;
  color: var(--dj-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const Times = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  justify-content: center;
  white-space: nowrap;
`;

const Time = styled.div`
  font-size: 13px;
  font-variant-numeric: tabular-nums;
`;

const KeyText = styled.div`
  font-size: 11px;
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

const Cursor = styled.div<{ at: string }>`
  position: absolute;
  top: 0;
  bottom: 0;
  left: ${({ at }) => at};
  width: 2px;
  background: var(--color-text);
  pointer-events: none;
`;

const MasterBox = styled.div`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding-top: 2px;
`;

const MasterVu = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
`;

const MasterDot = styled.button`
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid var(--color-border);
  background: var(--dj-button);
  cursor: pointer;
  flex: none;
  padding: 0;
  &:hover { background: var(--dj-button-hover); }
  &:active { background: color-mix(in srgb, var(--color-primary) 30%, var(--dj-button)); }
`;

const Bars = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
`;

const Bar = styled.div<{ tint: string; level: number; vertical?: boolean }>`
  position: relative;
  height: ${({ vertical }) => (vertical ? "100%" : "8px")};
  width: ${({ vertical }) => (vertical ? "8px" : "auto")};
  background: var(--dj-panel);
  overflow: hidden;
  &::after {
    content: "";
    position: absolute;
    left: 0;
    bottom: 0;
    background: ${({ tint }) => tint};
    width: ${({ vertical, level }) => (vertical ? "100%" : `${level}%`)};
    height: ${({ vertical, level }) => (vertical ? `${level}%` : "100%")};
  }
`;

const SyncRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
`;

const Sync = styled(Button)`
  width: 46px;
  height: 22px;
  font-size: 12px;
`;

const BpmButton = styled.button`
  width: 90px;
  height: 36px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--color-text);
  font: inherit;
  font-size: 16px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  line-height: 1;
  gap: 3px;
  &:hover { background: var(--dj-button); }
  small {
    font-size: 8px;
    letter-spacing: 0.5px;
    color: var(--color-primary);
  }
`;

const DeckBox = styled.div<{ side: Side }>`
  display: grid;
  grid-template-columns: 34px 1fr 80px;
  grid-template-rows: 1fr 38px;
  gap: 6px 3px;
  min-width: 0;
  direction: ${({ side }) => (side === "a" ? "ltr" : "rtl")};
  > * { direction: ltr; }
`;

const PitchColumn = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  min-height: 0;
`;

const Bpm = styled.div`
  font-size: 14px;
  font-variant-numeric: tabular-nums;
`;

const Rate = styled.div`
  font-size: 11px;
  color: var(--dj-muted);
  font-variant-numeric: tabular-nums;
`;

const Pair = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1px;
  width: 100%;
`;

const PlatterArea = styled.div`
  display: grid;
  place-items: center;
`;

const Platter = styled.div`
  position: relative;
  width: 100%;
  max-width: 110px;
  min-width: 66px;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 6px solid var(--dj-panel);
  background: var(--dj-deep);
  cursor: grab;
  box-shadow: 0 0 0 1px var(--color-border);
  display: grid;
  place-items: center;
`;

const PlatterDot = styled.div`
  position: absolute;
  top: 1px;
  left: calc(50% - 1px);
  width: 2px;
  height: 8px;
  background: var(--color-text);
`;

const Backspin = styled.button<{ active?: boolean }>`
  width: 50%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 0;
  padding: 0;
  display: grid;
  place-items: center;
  background: ${({ active }) => (active ? "color-mix(in srgb, var(--deck) 25%, transparent)" : "transparent")};
  color: ${({ active }) => (active ? "var(--deck)" : "var(--dj-muted)")};
  cursor: pointer;
  &:hover {
    background: ${({ active }) => (active ? "color-mix(in srgb, var(--deck) 25%, transparent)" : "var(--dj-button)")};
    color: ${({ active }) => (active ? "var(--deck)" : "var(--color-text)")};
  }
`;

const Pads = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
`;

const PadGrid = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px;
`;

const Fx = styled(Button)`
  height: 28px;
`;

const DeckBottom = styled.div<{ side: Side }>`
  grid-column: 1 / -1;
  display: flex;
  flex-direction: ${({ side }) => (side === "a" ? "row" : "row-reverse")};
  gap: 4px;
  > * { flex: 1; }
`;

const LoopGroup = styled.div`
  display: grid;
  grid-template-columns: 1fr 18px;
  grid-template-rows: 1fr 1fr;
  gap: 1px;
  height: 38px;
  flex: 0 0 66px;
`;

const LoopMain = styled(Button)`
  grid-row: 1 / -1;
  border-radius: 1px 0 0 1px;
  font-size: 14px;
`;

const LoopStep = styled(Button)`
  border-radius: 0;
  height: auto;
`;

const Transport = styled(Button)`
  height: 38px;
  font-size: 15px;
`;

const ChannelBox = styled.div`
  display: grid;
  grid-template-columns: 12px 30px 1fr;
  gap: 2px;
  align-items: stretch;
`;

const VuColumn = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-top: 2px;
`;

const Peak = styled.div`
  width: 100%;
  height: 8px;
  background: var(--dj-panel);
`;

const VuBars = styled.div`
  flex: 1;
  display: flex;
  gap: 1px;
  width: 100%;
  > * { flex: 1; width: auto; }
`;

const KnobColumn = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
`;

const Kill = styled.button<{ active?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  padding: 0;
  background: transparent;
  font: inherit;
  font-size: 10px;
  color: ${({ active }) => (active ? "var(--color-text)" : "var(--dj-muted)")};
  cursor: pointer;
  white-space: nowrap;
  &::before {
    content: "";
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: ${({ active }) => (active ? "var(--deck)" : "var(--color-border)")};
  }
  &:hover { color: var(--color-text); }
`;

const FaderColumn = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  > input { margin-top: 10px; }
`;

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

const WaveButton = styled.button<{ corner: string }>`
  position: absolute;
  ${({ corner }) => corner}
  width: 20px;
  height: 20px;
  border: 0;
  padding: 0;
  display: grid;
  place-items: center;
  background: transparent;
  color: var(--dj-muted);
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

const Headphone = styled.button<{ active?: boolean; side: Side }>`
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
`;

function seeded(seed: number) {
  let t = seed;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function Waveform({
  seed,
  color,
  opacity = 1,
}: {
  seed: number;
  color: string;
  opacity?: number;
}) {
  const bars = useMemo(() => {
    const next = seeded(seed);
    let energy = 0.3;
    return Array.from({ length: 160 }, (_, i) => {
      energy += (next() - 0.5) * 0.25;
      energy = Math.min(0.95, Math.max(0.08, energy));
      const h = energy * (0.55 + next() * 0.45);
      return { x: i, h };
    });
  }, [seed]);
  return (
    <svg
      viewBox="0 0 160 40"
      preserveAspectRatio="none"
      width="100%"
      height="100%"
      style={{ display: "block", opacity }}
      aria-hidden
    >
      {bars.map((b) => (
        <rect
          key={b.x}
          x={b.x + 0.15}
          width={0.7}
          y={20 - b.h * 19}
          height={b.h * 38}
          style={{ fill: color }}
        />
      ))}
    </svg>
  );
}

function DeckHeader({ side }: { side: Side }) {
  const art = (
    <Art side={side}>
      <IconVinyl size={22} />
    </Art>
  );
  const times = (
    <Times>
      <Time>0:00 / 0:00</Time>
      <KeyText>Key —</KeyText>
    </Times>
  );
  return (
    <HeaderBox side={side}>
      {side === "a" ? art : times}
      <Meta>
        <Song>Deck {side.toUpperCase()}</Song>
        <Tag>Load a track from your library</Tag>
      </Meta>
      {side === "a" ? times : art}
      <Overview title="Track overview">
        <Waveform
          seed={side === "a" ? 11 : 23}
          color={DECK_COLOR[side]}
          opacity={0.35}
        />
        <Cursor at="0px" />
      </Overview>
    </HeaderBox>
  );
}

function MasterPanel() {
  const [syncA, setSyncA] = useState(false);
  const [syncB, setSyncB] = useState(false);
  const [auto, setAuto] = useState(true);
  return (
    <MasterBox>
      <MasterVu>
        <Bars>
          <Bar tint="var(--dj-muted)" level={0} />
          <Bar tint="var(--dj-muted)" level={0} />
        </Bars>
        <MasterDot
          type="button"
          title="Master volume"
          aria-label="Master volume"
        />
      </MasterVu>
      <SyncRow>
        <Scope side="a">
          <Sync
            type="button"
            active={syncA}
            onClick={() => setSyncA(!syncA)}
            title="Sync deck A to the master tempo"
          >
            SYNC
          </Sync>
        </Scope>
        <BpmButton
          type="button"
          onClick={() => setAuto(!auto)}
          title="Master BPM"
        >
          <span>- - -</span>
          {auto && <small>AUTO BPM</small>}
        </BpmButton>
        <Scope side="b">
          <Sync
            type="button"
            active={syncB}
            onClick={() => setSyncB(!syncB)}
            title="Sync deck B to the master tempo"
          >
            SYNC
          </Sync>
        </Scope>
      </SyncRow>
      <Bars style={{ width: "100%" }}>
        <Bar tint={DECK_COLOR.a} level={0} />
        <Bar tint={DECK_COLOR.b} level={0} />
      </Bars>
    </MasterBox>
  );
}

function Deck({ side }: { side: Side }) {
  const [pitch, setPitch] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [cueing, setCueing] = useState(false);
  const [looping, setLooping] = useState(false);
  const [loopBeats, setLoopBeats] = useState(4);
  const [jumpBeats, setJumpBeats] = useState(4);
  const [fx, setFx] = useState(false);
  const [cues, setCues] = useState<number[]>([]);
  const [backspin, setBackspin] = useState(false);
  const rate =
    pitch === 0 ? "+0.0%" : `${pitch > 0 ? "+" : ""}${pitch.toFixed(1)}%`;
  const toggleCue = (n: number) =>
    setCues((c) => (c.includes(n) ? c.filter((x) => x !== n) : [...c, n]));

  return (
    <Scope side={side}>
      <DeckBox side={side} aria-label={`Deck ${side.toUpperCase()}`}>
        <PitchColumn>
          <Bpm>0.00</Bpm>
          <Rate>{rate}</Rate>
          <Pair>
            <Mini
              type="button"
              title="Pitch down"
              onClick={() => setPitch((p) => Math.max(-8, p - 0.1))}
            >
              <IconMinus size={11} />
            </Mini>
            <Mini
              type="button"
              title="Pitch up"
              onClick={() => setPitch((p) => Math.min(8, p + 0.1))}
            >
              <IconPlus size={11} />
            </Mini>
          </Pair>
          <Pair>
            <Mini type="button" title="Pitch bend down">
              <IconChevronLeft size={12} />
            </Mini>
            <Mini type="button" title="Pitch bend up">
              <IconChevronRight size={12} />
            </Mini>
          </Pair>
          <Vertical
            type="range"
            min={-8}
            max={8}
            step={0.1}
            value={-pitch}
            onChange={(e) => setPitch(-Number(e.target.value))}
            onDoubleClick={() => setPitch(0)}
            trackWidth={27}
            thumbHeight={15}
            thumb="var(--color-text-muted)"
            aria-label={`Deck ${side.toUpperCase()} pitch`}
            title="Pitch"
          />
        </PitchColumn>

        <PlatterArea>
          <Platter title="Jog wheel">
            <PlatterDot />
            <Backspin
              type="button"
              active={backspin}
              title="Backspin"
              onPointerDown={() => setBackspin(true)}
              onPointerUp={() => setBackspin(false)}
              onPointerLeave={() => setBackspin(false)}
            >
              <IconRotate2 size={16} />
            </Backspin>
          </Platter>
        </PlatterArea>

        <Pads>
          <PadGrid>
            {HOT_CUES.map((n) => (
              <Mini
                key={`cue-${n}`}
                type="button"
                active={cues.includes(n)}
                onClick={() => toggleCue(n)}
                title={`Hot cue ${n}`}
              >
                {n}
              </Mini>
            ))}
          </PadGrid>
          <PadGrid style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
            <Mini
              type="button"
              title="Beat jump back"
              onClick={() => setJumpBeats((b) => Math.max(1, b / 2))}
            >
              <IconMinus size={11} />
            </Mini>
            <Mini type="button" title="Beat jump length">
              {jumpBeats}
            </Mini>
            <Mini
              type="button"
              title="Beat jump forward"
              onClick={() => setJumpBeats((b) => Math.min(32, b * 2))}
            >
              <IconPlus size={11} />
            </Mini>
          </PadGrid>
          <Fx
            type="button"
            active={fx}
            onClick={() => setFx(!fx)}
            title="Effects"
          >
            FX
          </Fx>
        </Pads>

        <DeckBottom side={side}>
          <LoopGroup>
            <LoopMain
              type="button"
              active={looping}
              onClick={() => setLooping(!looping)}
              title="Loop"
            >
              <svg
                width="22"
                height="15"
                viewBox="0 0 22 15"
                aria-hidden="true"
              >
                <path
                  d="M16,3 h3 a2,2 0 0 1 2,2 v6 a2,2 0 0 1 -2,2 h-10 a2,2 0 0 1 -2,-2 v-6 a2,2 0 0 1 2,-2 h3"
                  fill="none"
                  stroke="currentColor"
                />
                <path d="M10.5,0.5 L10.5,6 L14,3 Z" fill="currentColor" />
              </svg>
              {loopBeats}
            </LoopMain>
            <LoopStep
              type="button"
              title="Double the loop"
              onClick={() => setLoopBeats((b) => Math.min(32, b * 2))}
            >
              <IconPlus size={11} />
            </LoopStep>
            <LoopStep
              type="button"
              title="Halve the loop"
              onClick={() => setLoopBeats((b) => Math.max(0.125, b / 2))}
            >
              <IconMinus size={11} />
            </LoopStep>
          </LoopGroup>
          <Transport
            type="button"
            active={cueing}
            title="Cue"
            onPointerDown={() => setCueing(true)}
            onPointerUp={() => setCueing(false)}
            onPointerLeave={() => setCueing(false)}
          >
            CUE
          </Transport>
          <Transport
            type="button"
            active={playing}
            onClick={() => setPlaying(!playing)}
            title={playing ? "Pause" : "Play"}
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? (
              <svg
                width="14"
                height="17"
                viewBox="0 0 14 17"
                aria-hidden="true"
              >
                <rect x="1" y="1" width="4" height="15" fill="currentColor" />
                <rect x="9" y="1" width="4" height="15" fill="currentColor" />
              </svg>
            ) : (
              <svg
                width="13"
                height="17"
                viewBox="0 0 13 17"
                aria-hidden="true"
              >
                <path d="M1,1 L12,8.5 L1,16 Z" fill="currentColor" />
              </svg>
            )}
          </Transport>
        </DeckBottom>
      </DeckBox>
    </Scope>
  );
}

function Channel({ side }: { side: Side }) {
  const [gain, setGain] = useState(0);
  const [bands, setBands] = useState<number[]>([0, 0, 0, 0]);
  const [kills, setKills] = useState<boolean[]>([false, false, false, false]);
  const [volume, setVolume] = useState(100);
  const setBand = (i: number, v: number) =>
    setBands((b) => b.map((x, j) => (j === i ? v : x)));
  const toggleKill = (i: number) =>
    setKills((k) => k.map((x, j) => (j === i ? !x : x)));
  const percent = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`;

  return (
    <Scope side={side}>
      <ChannelBox aria-label={`Channel ${side.toUpperCase()}`}>
        <VuColumn>
          <Peak />
          <VuBars>
            <Bar tint="var(--dj-muted)" level={0} vertical />
            <Bar tint="var(--dj-muted)" level={0} vertical />
          </VuBars>
        </VuColumn>
        <KnobColumn>
          {EQ_BANDS.map((band, i) => (
            <div key={band} style={{ display: "contents" }}>
              <Knob
                value={bands[i]}
                min={-1}
                max={1}
                step={0.01}
                origin={0}
                format={percent}
                size={24}
                readout="bubble"
                title={band}
                inactive={kills[i]}
                onChange={(v) => setBand(i, v)}
              />
              <Kill
                type="button"
                active={kills[i]}
                onClick={() => toggleKill(i)}
                title={`Kill ${band.toLowerCase()}`}
              >
                {band}
              </Kill>
            </div>
          ))}
        </KnobColumn>
        <FaderColumn>
          <Knob
            value={gain}
            min={-1}
            max={1}
            step={0.01}
            origin={0}
            format={percent}
            size={24}
            readout="bubble"
            title="Gain"
            onChange={setGain}
          />
          <Kill type="button" title="Gain">
            Gain
          </Kill>
          <Vertical
            type="range"
            min={0}
            max={100}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            trackWidth={29}
            thumbHeight={16}
            thumb="var(--color-text)"
            aria-label={`Channel ${side.toUpperCase()} volume`}
            title="Channel volume"
          />
        </FaderColumn>
      </ChannelBox>
    </Scope>
  );
}

function Center() {
  const [cross, setCross] = useState(50);
  const [hpA, setHpA] = useState(false);
  const [hpB, setHpB] = useState(false);
  return (
    <CenterBox>
      <Waves>
        <Lane title="Deck A">
          <Waveform seed={101} color={DECK_COLOR.a} opacity={0.75} />
        </Lane>
        <Lane title="Deck B">
          <Waveform seed={202} color={DECK_COLOR.b} opacity={0.75} />
        </Lane>
        <Cursor at="calc(50% - 1px)" />
        <WaveButton
          type="button"
          corner="top: 2px; left: 2px;"
          title="Zoom out"
        >
          <IconZoomOut size={14} />
        </WaveButton>
        <WaveButton
          type="button"
          corner="top: 2px; right: 2px;"
          title="Zoom in"
        >
          <IconZoomIn size={14} />
        </WaveButton>
        <WaveButton
          type="button"
          corner="bottom: 2px; left: 2px;"
          title="Edit beat grid A"
        >
          <EditTag>A</EditTag>
        </WaveButton>
        <WaveButton
          type="button"
          corner="bottom: 2px; right: 2px;"
          title="Edit beat grid B"
        >
          <EditTag>B</EditTag>
        </WaveButton>
      </Waves>
      <CrossRow>
        <Headphone
          type="button"
          side="a"
          active={hpA}
          onClick={() => setHpA(!hpA)}
          title="Cue deck A in headphones"
        >
          <IconHeadphones size={18} />
        </Headphone>
        <Arrow type="button" title="Fade to deck A" onClick={() => setCross(0)}>
          <IconChevronLeft size={16} />
        </Arrow>
        <Horizontal
          type="range"
          min={0}
          max={100}
          value={cross}
          onChange={(e) => setCross(Number(e.target.value))}
          onDoubleClick={() => setCross(50)}
          thumb="var(--color-text)"
          aria-label="Crossfader"
          title="Crossfader"
        />
        <Arrow
          type="button"
          title="Fade to deck B"
          onClick={() => setCross(100)}
        >
          <IconChevronRight size={16} />
        </Arrow>
        <Headphone
          type="button"
          side="b"
          active={hpB}
          onClick={() => setHpB(!hpB)}
          title="Cue deck B in headphones"
        >
          <IconHeadphones size={18} />
        </Headphone>
      </CrossRow>
    </CenterBox>
  );
}

export default function DjConsole() {
  const { open } = useDjConsole();
  return open ? <Panel /> : null;
}

// While the console is up the page gives it the top edge: the navbar hides
// and the library tabs pin under the console, both driven by this class and
// variable on <html> so the layouts need no state of their own.
function Panel() {
  const ref = useRef<HTMLElement>(null);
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
  return (
    <Console ref={ref} aria-label="DJ console">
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
  );
}
