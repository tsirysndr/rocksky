import styled from "@emotion/styled";
import type { DeckId } from "@rocksky/dj-engine/engine";

export const DECK_COLOR: Record<DeckId, string> = {
  a: "var(--color-primary)",
  b: "var(--color-blue)",
};

export const Console = styled.section`
  position: fixed;
  top: 0;
  left: 12px;
  right: 12px;
  z-index: 5;
  border-radius: 0 0 8px 8px;
  overflow: visible;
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
  --font-mono: "SpaceMono", ui-monospace, "SFMono-Regular", Menlo, monospace;
`;

export const Top = styled.div`
  display: grid;
  grid-template-columns: 1fr 190px 1fr;
  gap: 10px;
  padding: 10px 10px 8px;
  border-radius: 8px 8px 0 0;
  &:last-child { border-radius: 8px; border-bottom: 0; }
  background: color-mix(in srgb, var(--color-menu-hover) 45%, var(--color-background));
  border-bottom: 1px solid var(--color-border);
`;

export const Bottom = styled.div`
  display: grid;
  grid-template-columns: minmax(186px, 360px) 76px minmax(170px, 1fr) 76px minmax(186px, 360px);
  gap: 6px;
  padding: 8px 8px 10px;
`;

export const Scope = styled.div<{ side: DeckId }>`
  --deck: ${({ side }) => DECK_COLOR[side]};
  ${({ side }) => (side === "b" ? "--color-primary: var(--color-blue);" : "")}
  display: contents;
`;

export const Button = styled.button<{ active?: boolean }>`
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
  &:disabled { opacity: 0.45; cursor: default; }
  &[data-midi-learning="true"] { outline: 2px dashed var(--color-warning); outline-offset: 1px; }
`;

export const Mini = styled(Button)`
  height: 19px;
  font-size: 11px;
  border-radius: 1px;
`;

export const Range = styled.input<{ thumb: string }>`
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
  &[data-midi-learning="true"] { outline: 2px dashed var(--color-warning); outline-offset: 1px; }
`;

export const Vertical = styled(Range)<{
  trackWidth: number;
  thumbHeight: number;
}>`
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

export const Horizontal = styled(Range)`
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

export const Bars = styled.div`
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
`;

export const Bar = styled.div<{ tint: string; vertical?: boolean }>`
  position: relative;
  height: ${({ vertical }) => (vertical ? "100%" : "8px")};
  width: ${({ vertical }) => (vertical ? "8px" : "auto")};
  background: var(--dj-panel);
  overflow: hidden;
  > i {
    position: absolute;
    left: 0;
    bottom: 0;
    background: ${({ tint }) => tint};
    width: ${({ vertical }) => (vertical ? "100%" : "0")};
    height: ${({ vertical }) => (vertical ? "0" : "100%")};
  }
`;

export const Popover = styled.div`
  position: absolute;
  z-index: 20;
  min-width: 190px;
  padding: 10px;
  border-radius: 8px;
  background: var(--color-background);
  border: 1px solid var(--color-border);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.3);
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
  select {
    width: 100%;
    font: inherit;
    padding: 4px 6px;
    border-radius: 4px;
    border: 1px solid var(--color-border);
    background: var(--dj-panel);
    color: var(--color-text);
  }
  label { color: var(--dj-muted); font-size: 11px; display: block; margin-bottom: 3px; }
`;

export const PopoverTitle = styled.div`
  font-weight: 600;
  display: flex;
  justify-content: space-between;
  align-items: center;
`;

/** Numbers read at a glance: the console's mono face with tabular digits. */
export const Numeric = styled.span`
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
`;

export const Canvas = styled.canvas`
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
`;

export const Cursor = styled.div<{ at: string }>`
  position: absolute;
  top: 0;
  bottom: 0;
  left: ${({ at }) => at};
  width: 2px;
  background: var(--color-text);
  pointer-events: none;
`;

export const formatTime = (seconds: number): string => {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export const formatBeats = (beats: number): string =>
  beats >= 1 ? String(beats) : `1/${Math.round(1 / beats)}`;
