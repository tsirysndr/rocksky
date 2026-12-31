import styled from "@emotion/styled";
import {
  type DeckId,
  dj,
  HOT_CUE_COUNT,
  PITCH_RANGE,
} from "@rocksky/dj-engine/engine";
import {
  FX_KINDS,
  fxAmountLabel,
  fxControls,
  fxParamText,
  type FxKind,
  selectFx,
} from "@rocksky/dj-engine/fx";
import { midi } from "@rocksky/dj-engine/midi";
import {
  IconChevronLeft,
  IconChevronRight,
  IconMinus,
  IconPlus,
  IconRotate2,
  IconX,
} from "@tabler/icons-react";
import { useCallback, useEffect, useRef, useState } from "react";
import Knob from "../Knob/Knob";
import { loadOnDeck, readDroppedTrack } from "./djTracks";
import {
  Button,
  formatBeats,
  Mini,
  Numeric,
  Popover,
  PopoverTitle,
  Scope,
  Vertical,
} from "./styles";
import { useAnimationFrame, useDeckState, useMidiState } from "./useDj";

const HOT_CUES = Array.from({ length: HOT_CUE_COUNT }, (_, i) => i);

const DeckBox = styled.div<{ side: DeckId }>`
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
  font-family: var(--font-mono);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
`;

const Rate = styled.div`
  font-family: var(--font-mono);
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

const Platter = styled.div<{ over: boolean }>`
  position: relative;
  width: 100%;
  max-width: 110px;
  min-width: 66px;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 6px solid var(--dj-panel);
  background: var(--dj-deep);
  cursor: grab;
  box-shadow: ${({ over }) => (over ? "0 0 0 2px var(--deck)" : "0 0 0 1px var(--color-border)")};
  display: grid;
  place-items: center;
  touch-action: none;
  &:active { cursor: grabbing; }
`;

const Spinner = styled.div`
  position: absolute;
  inset: -6px;
  pointer-events: none;
`;

const PlatterArt = styled.img`
  position: absolute;
  top: 6px;
  left: 6px;
  width: calc(100% - 12px);
  height: calc(100% - 12px);
  border-radius: 50%;
  object-fit: cover;
  pointer-events: none;
`;

const PlatterDot = styled.div`
  position: absolute;
  top: 0;
  left: calc(50% - 1.5px);
  width: 3px;
  height: 6px;
  border-radius: 1px;
  background: var(--deck);
`;

const Backspin = styled.button<{ active?: boolean }>`
  width: 50%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 0;
  padding: 0;
  display: grid;
  place-items: center;
  background: ${({ active }) => (active ? "color-mix(in srgb, var(--deck) 25%, transparent)" : "color-mix(in srgb, var(--dj-deep) 75%, transparent)")};
  color: ${({ active }) => (active ? "var(--deck)" : "var(--dj-muted)")};
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-border) 60%, transparent);
  cursor: pointer;
  &:hover {
    background: ${({ active }) => (active ? "color-mix(in srgb, var(--deck) 25%, transparent)" : "var(--dj-button)")};
    color: ${({ active }) => (active ? "var(--deck)" : "var(--color-text)")};
  }
`;

const Pads = styled.div`
  position: relative;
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

const FxPanel = styled(Popover)<{ side: DeckId }>`
  max-height: min(390px, 55vh);
  overflow-y: auto;
  top: 100%;
  margin-top: 6px;
  ${({ side }) => (side === "a" ? "left: 0;" : "right: 0;")}
  width: 230px;
`;

const KnobRow = styled.div`
  display: flex;
  justify-content: space-around;
`;

const DeckBottom = styled.div<{ side: DeckId }>`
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

const DEGREES_PER_SECOND = 200;

export function Deck({ side }: { side: DeckId }) {
  const state = useDeckState(side);
  const { learning } = useMidiState();
  const deck = () => dj.deck(side);
  const [fxOpen, setFxOpen] = useState(false);
  const [cueing, setCueing] = useState(false);
  const [over, setOver] = useState(false);
  const spinnerRef = useRef<HTMLDivElement>(null);
  const platterRef = useRef<HTMLDivElement>(null);
  const jog = useRef({ active: false, angle: 0, time: 0, moved: 0 });
  const ready =
    dj.state.ready && !!state.track && !state.loading && !state.error;
  const id = (name: string) => `${side}.${name}`;
  const learn = (name: string) => ({
    "data-midi": id(name),
    "data-midi-learning": learning === id(name),
  });

  useEffect(() => {
    const d = dj.deck(side);
    const key = (name: string) => `${side}.${name}`;
    const offs = [
      midi.register(key("play"), (_, pressed) => pressed && d.togglePlay()),
      midi.register(key("cue"), (_, pressed) =>
        pressed ? d.cuePress() : d.cueRelease(),
      ),
      midi.register(key("loop"), (_, pressed) => pressed && d.toggleLoop()),
      midi.register(
        key("loopHalf"),
        (_, pressed) => pressed && d.resizeLoop(0.5),
      ),
      midi.register(
        key("loopDouble"),
        (_, pressed) => pressed && d.resizeLoop(2),
      ),
      midi.register(key("jumpBack"), (_, pressed) => pressed && d.beatJump(-1)),
      midi.register(
        key("jumpForward"),
        (_, pressed) => pressed && d.beatJump(1),
      ),
      midi.register(
        key("fx"),
        (_, pressed) => pressed && d.setFx({ on: !d.state.fx.on }),
      ),
      midi.register(key("fxAmount"), (v) => d.setFx({ amount: v })),
      midi.register(key("fxParam"), (v) => d.setFx({ param: v })),
      midi.register(
        key("keylock"),
        (_, pressed) => pressed && d.setKeylock(!d.state.keylock),
      ),
      midi.register(key("backspin"), (_, pressed) => pressed && d.backspin()),
      midi.register(key("pitch"), (v) =>
        d.setPitch((0.5 - v) * 2 * PITCH_RANGE),
      ),
      midi.register(key("bendDown"), (_, pressed) =>
        d.setBend(pressed ? -1 : 0),
      ),
      midi.register(key("bendUp"), (_, pressed) => d.setBend(pressed ? 1 : 0)),
      ...HOT_CUES.map((n) =>
        midi.register(
          key(`hotcue.${n + 1}`),
          (_, pressed) => pressed && d.hotcue(n),
        ),
      ),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [side]);

  useAnimationFrame(
    useCallback(
      (now) => {
        const spinner = spinnerRef.current;
        if (spinner && dj.state.ready) {
          const angle = (dj.deck(side).position() * DEGREES_PER_SECOND) % 360;
          spinner.style.transform = `rotate(${angle}deg)`;
        }
        const j = jog.current;
        if (j.active && now - j.moved > 60) {
          dj.deck(side).scrub(0);
          j.moved = now;
        }
      },
      [side],
    ),
  );

  const pointerAngle = (e: React.PointerEvent) => {
    const rect = platterRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    return (
      (Math.atan2(
        e.clientY - (rect.top + rect.height / 2),
        e.clientX - (rect.left + rect.width / 2),
      ) *
        180) /
      Math.PI
    );
  };

  const onJogDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!ready || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    jog.current = {
      active: true,
      angle: pointerAngle(e),
      time: performance.now(),
      moved: performance.now(),
    };
    deck().scrub(0);
  };

  const onJogMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const j = jog.current;
    if (!j.active) return;
    const angle = pointerAngle(e);
    const now = performance.now();
    let delta = angle - j.angle;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    const dt = Math.max(1, now - j.time) / 1000;
    const rate = Math.max(-8, Math.min(8, delta / dt / DEGREES_PER_SECOND));
    deck().scrub(rate);
    jog.current = { active: true, angle, time: now, moved: now };
  };

  const onJogUp = () => {
    if (!jog.current.active) return;
    jog.current.active = false;
    deck().scrub(null);
  };

  const bpm = state.bpm
    ? (state.bpm * (1 + state.pitch / 100)).toFixed(1)
    : "0.0";
  const rate = `${state.pitch >= 0 ? "+" : ""}${state.pitch.toFixed(1)}%`;
  const fxMeta = FX_KINDS.find((f) => f.id === state.fx.kind) ?? FX_KINDS[0];
  const controls = fxControls(fxMeta.id);

  return (
    <Scope side={side}>
      <DeckBox
        side={side}
        aria-label={`Deck ${side.toUpperCase()}`}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
          if (!over) setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const track = readDroppedTrack(e);
          if (track) void loadOnDeck(side, track);
        }}
      >
        <PitchColumn>
          <Bpm title="Tempo">{bpm}</Bpm>
          <Rate>{rate}</Rate>
          <Pair>
            <Mini
              type="button"
              title="Pitch down"
              onClick={() => deck().nudgePitch(-0.1)}
            >
              <IconMinus size={11} />
            </Mini>
            <Mini
              type="button"
              title="Pitch up"
              onClick={() => deck().nudgePitch(0.1)}
            >
              <IconPlus size={11} />
            </Mini>
          </Pair>
          <Pair>
            <Mini
              type="button"
              title="Pitch bend down (hold)"
              {...learn("bendDown")}
              onPointerDown={() => deck().setBend(-1)}
              onPointerUp={() => deck().setBend(0)}
              onPointerLeave={() => deck().setBend(0)}
            >
              <IconChevronLeft size={12} />
            </Mini>
            <Mini
              type="button"
              title="Pitch bend up (hold)"
              {...learn("bendUp")}
              onPointerDown={() => deck().setBend(1)}
              onPointerUp={() => deck().setBend(0)}
              onPointerLeave={() => deck().setBend(0)}
            >
              <IconChevronRight size={12} />
            </Mini>
          </Pair>
          <Mini
            type="button"
            active={state.keylock}
            title="Keylock: keep the key while changing tempo"
            {...learn("keylock")}
            onClick={() => deck().setKeylock(!state.keylock)}
            style={{ width: "100%" }}
          >
            KEY
          </Mini>
          <Vertical
            type="range"
            min={-PITCH_RANGE}
            max={PITCH_RANGE}
            step={0.1}
            value={-state.pitch}
            onChange={(e) => deck().setPitch(-Number(e.target.value))}
            onDoubleClick={() => deck().setPitch(0)}
            trackWidth={27}
            thumbHeight={15}
            aria-label={`Deck ${side.toUpperCase()} pitch`}
            title="Pitch (double-click to reset)"
            {...learn("pitch")}
          />
        </PitchColumn>

        <PlatterArea>
          <Platter
            ref={platterRef}
            over={over}
            title="Jog wheel: drag to scratch, or drop a track here"
            onPointerDown={onJogDown}
            onPointerMove={onJogMove}
            onPointerUp={onJogUp}
            onPointerCancel={onJogUp}
          >
            <Spinner ref={spinnerRef}>
              {state.track?.art && (
                <PlatterArt src={state.track.art} alt="" draggable={false} />
              )}
              <PlatterDot />
            </Spinner>
            <Backspin
              type="button"
              title="Backspin"
              disabled={!ready}
              {...learn("backspin")}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => deck().backspin()}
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
                active={state.hotcues[n] !== null}
                disabled={!ready}
                {...learn(`hotcue.${n + 1}`)}
                onClick={(e) =>
                  e.shiftKey ? deck().clearHotcue(n) : deck().hotcue(n)
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  deck().clearHotcue(n);
                }}
                title={`Hot cue ${n + 1} (shift-click or right-click to clear)`}
              >
                <Numeric>{n + 1}</Numeric>
              </Mini>
            ))}
          </PadGrid>
          <PadGrid style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
            <Mini
              type="button"
              title="Beat jump back"
              disabled={!ready}
              {...learn("jumpBack")}
              onClick={() => deck().beatJump(-1)}
            >
              <IconMinus size={11} />
            </Mini>
            <Mini
              type="button"
              title="Beat jump length"
              onClick={() => deck().cycleJump()}
            >
              <Numeric>{state.jumpBeats}</Numeric>
            </Mini>
            <Mini
              type="button"
              title="Beat jump forward"
              disabled={!ready}
              {...learn("jumpForward")}
              onClick={() => deck().beatJump(1)}
            >
              <IconPlus size={11} />
            </Mini>
          </PadGrid>
          <Fx
            type="button"
            active={state.fx.on}
            {...learn("fx")}
            onClick={() => setFxOpen((o) => !o)}
            title="Effects"
          >
            FX
          </Fx>
          {fxOpen && (
            <FxPanel side={side}>
              <PopoverTitle>
                <span>Effects</span>
                <Mini
                  type="button"
                  onClick={() => setFxOpen(false)}
                  title="Close"
                  style={{ width: 22 }}
                >
                  <IconX size={12} />
                </Mini>
              </PopoverTitle>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <select
                  value={state.fx.kind}
                  aria-label="Deck effect"
                  style={{ minWidth: 0, flex: 1 }}
                  onChange={(e) =>
                    deck().setFx(selectFx(e.target.value as FxKind))
                  }
                >
                  {FX_KINDS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <Mini
                  type="button"
                  active={state.fx.on}
                  onClick={() => deck().setFx({ on: !state.fx.on })}
                  style={{ width: 44, height: 26 }}
                >
                  ON
                </Mini>
              </div>
              <KnobRow>
                <Knob
                  value={state.fx.amount}
                  min={0}
                  max={1}
                  step={0.01}
                  size={34}
                  label={fxAmountLabel(state.fx.kind)}
                  format={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => deck().setFx({ amount: v })}
                />
                <Knob
                  value={state.fx.param}
                  min={0}
                  max={1}
                  step={0.01}
                  size={34}
                  label={fxMeta.param}
                  defaultValue={selectFx(fxMeta.id).param}
                  format={(v) => fxParamText(state.fx.kind, v)}
                  onChange={(v) => deck().setFx({ param: v })}
                />
              </KnobRow>
              {controls.length > 0 && (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: `repeat(${Math.min(3, controls.length)}, 1fr)`,
                  }}
                >
                  {controls.map((control, i) => (
                    <Knob
                      key={control.label}
                      {...control}
                      size={28}
                      value={state.fx.controls?.[i] ?? control.defaultValue}
                      onChange={(value) => {
                        const values = controls.map(
                          (c, j) => deck().state.fx.controls?.[j] ?? c.defaultValue,
                        );
                        values[i] = value;
                        deck().setFx({ controls: values });
                      }}
                    />
                  ))}
                </div>
              )}
            </FxPanel>
          )}
        </Pads>

        <DeckBottom side={side}>
          <LoopGroup>
            <LoopMain
              type="button"
              active={!!state.loop}
              disabled={!ready}
              {...learn("loop")}
              onClick={() => deck().toggleLoop()}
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
              <Numeric>{formatBeats(state.loopBeats)}</Numeric>
            </LoopMain>
            <LoopStep
              type="button"
              title="Double the loop"
              {...learn("loopDouble")}
              onClick={() => deck().resizeLoop(2)}
            >
              <IconPlus size={11} />
            </LoopStep>
            <LoopStep
              type="button"
              title="Halve the loop"
              {...learn("loopHalf")}
              onClick={() => deck().resizeLoop(0.5)}
            >
              <IconMinus size={11} />
            </LoopStep>
          </LoopGroup>
          <Transport
            type="button"
            active={cueing}
            disabled={!ready}
            title="Cue: set, return, or hold to preview"
            {...learn("cue")}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              setCueing(true);
              deck().cuePress();
            }}
            onPointerUp={() => {
              setCueing(false);
              deck().cueRelease();
            }}
            onPointerLeave={() => {
              if (!cueing) return;
              setCueing(false);
              deck().cueRelease();
            }}
          >
            CUE
          </Transport>
          <Transport
            type="button"
            active={state.playing}
            disabled={!ready}
            {...learn("play")}
            onClick={() => deck().togglePlay()}
            title={state.playing ? "Pause" : "Play"}
            aria-label={state.playing ? "Pause" : "Play"}
          >
            {state.playing ? (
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
