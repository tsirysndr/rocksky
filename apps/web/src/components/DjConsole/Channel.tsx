import styled from "@emotion/styled";
import { useCallback, useEffect, useRef } from "react";
import { type DeckId, dj } from "../../lib/dj/engine";
import { midi } from "../../lib/dj/midi";
import Knob from "../Knob/Knob";
import { Bar, Scope, Vertical } from "./styles";
import { useAnimationFrame, useDeckState, useMidiState } from "./useDj";

const EQ_BANDS = ["High", "Mid", "Low"] as const;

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

const Peak = styled.div<{ hot: boolean }>`
  width: 100%;
  height: 8px;
  background: ${({ hot }) => (hot ? "var(--color-danger)" : "var(--dj-panel)")};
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
  &[data-midi-learning="true"] { outline: 2px dashed var(--color-warning); }
`;

const FaderColumn = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  > input { margin-top: 10px; }
`;

const KnobSlot = styled.div`
  &[data-midi-learning="true"] { outline: 2px dashed var(--color-warning); border-radius: 50%; }
`;

const percent = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`;

export function Channel({ side }: { side: DeckId }) {
  const state = useDeckState(side);
  const { learning } = useMidiState();
  const deck = () => dj.deck(side);
  const left = useRef<HTMLElement>(null);
  const right = useRef<HTMLElement>(null);
  const peak = useRef<HTMLDivElement>(null);
  const id = (name: string) => `${side}.${name}`;
  const learn = (name: string) => ({
    "data-midi": id(name),
    "data-midi-learning": learning === id(name),
  });

  useEffect(() => {
    const d = dj.deck(side);
    const key = (name: string) => `${side}.${name}`;
    const bipolar = (v: number) => v * 2 - 1;
    const offs = [
      midi.register(key("gain"), (v) => d.setGain(bipolar(v))),
      midi.register(key("eq.high"), (v) => d.setEq(0, bipolar(v))),
      midi.register(key("eq.mid"), (v) => d.setEq(1, bipolar(v))),
      midi.register(key("eq.low"), (v) => d.setEq(2, bipolar(v))),
      midi.register(
        key("kill.high"),
        (_, pressed) => pressed && d.toggleKill(0),
      ),
      midi.register(
        key("kill.mid"),
        (_, pressed) => pressed && d.toggleKill(1),
      ),
      midi.register(
        key("kill.low"),
        (_, pressed) => pressed && d.toggleKill(2),
      ),
      midi.register(key("filter"), (v) => d.setFilter(bipolar(v))),
      midi.register(key("fader"), (v) => d.setFader(v)),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [side]);

  useAnimationFrame(
    useCallback(() => {
      if (!dj.state.ready) return;
      const [l, r] = dj.deck(side).levels();
      if (left.current)
        left.current.style.height = `${Math.min(100, l * 110)}%`;
      if (right.current)
        right.current.style.height = `${Math.min(100, r * 110)}%`;
      if (peak.current)
        peak.current.style.background =
          l > 0.98 || r > 0.98 ? "var(--color-danger)" : "";
    }, [side]),
  );

  return (
    <Scope side={side}>
      <ChannelBox aria-label={`Channel ${side.toUpperCase()}`}>
        <VuColumn>
          <Peak ref={peak} hot={false} />
          <VuBars>
            <Bar tint="var(--dj-muted)" vertical>
              <i ref={left} />
            </Bar>
            <Bar tint="var(--dj-muted)" vertical>
              <i ref={right} />
            </Bar>
          </VuBars>
        </VuColumn>
        <KnobColumn>
          {EQ_BANDS.map((band, i) => (
            <div key={band} style={{ display: "contents" }}>
              <KnobSlot {...learn(`eq.${band.toLowerCase()}`)}>
                <Knob
                  value={state.eq[i]}
                  min={-1}
                  max={1}
                  step={0.01}
                  origin={0}
                  format={percent}
                  size={24}
                  readout="bubble"
                  title={band}
                  inactive={state.kills[i]}
                  onChange={(v) => deck().setEq(i as 0 | 1 | 2, v)}
                />
              </KnobSlot>
              <Kill
                type="button"
                active={state.kills[i]}
                {...learn(`kill.${band.toLowerCase()}`)}
                onClick={() => deck().toggleKill(i as 0 | 1 | 2)}
                title={`Kill ${band.toLowerCase()}`}
              >
                {band}
              </Kill>
            </div>
          ))}
          <KnobSlot {...learn("filter")}>
            <Knob
              value={state.filter}
              min={-1}
              max={1}
              step={0.01}
              origin={0}
              format={(v) =>
                Math.abs(v) < 0.02
                  ? "off"
                  : `${v < 0 ? "LP" : "HP"} ${Math.round(Math.abs(v) * 100)}%`
              }
              size={24}
              readout="bubble"
              title="Filter"
              onChange={(v) => deck().setFilter(v)}
            />
          </KnobSlot>
          <Kill
            type="button"
            active={Math.abs(state.filter) >= 0.02}
            onClick={() => deck().setFilter(0)}
            title="Reset the filter"
          >
            Filter
          </Kill>
        </KnobColumn>
        <FaderColumn>
          <KnobSlot {...learn("gain")}>
            <Knob
              value={state.gain}
              min={-1}
              max={1}
              step={0.01}
              origin={0}
              format={(v) => `${v > 0 ? "+" : ""}${(v * 12).toFixed(1)} dB`}
              size={24}
              readout="bubble"
              title="Gain"
              onChange={(v) => deck().setGain(v)}
            />
          </KnobSlot>
          <Kill type="button" title="Gain" onClick={() => deck().setGain(0)}>
            Gain
          </Kill>
          <Vertical
            type="range"
            min={0}
            max={100}
            value={Math.round(state.fader * 100)}
            onChange={(e) => deck().setFader(Number(e.target.value) / 100)}
            trackWidth={29}
            thumbHeight={16}
            thumb="var(--color-text)"
            aria-label={`Channel ${side.toUpperCase()} volume`}
            title="Channel volume"
            {...learn("fader")}
          />
        </FaderColumn>
      </ChannelBox>
    </Scope>
  );
}
