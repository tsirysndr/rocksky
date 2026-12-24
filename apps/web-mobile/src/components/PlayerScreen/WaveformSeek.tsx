import styled from "@emotion/styled";
import { ProgressBar } from "baseui/progress-bar";
import { useEffect, useRef, useState } from "react";

// Same look as apps/app's WaveformSeek: primary for what has played,
// translucent white for the rest.
const PLAYED = "var(--color-primary)";
const UNPLAYED = "rgba(255, 255, 255, 0.3)";
const HEIGHT = 88;
const MAX_BAR = 80;

const Container = styled.div<{ bar: boolean }>`
  position: relative;
  width: 100%;
  height: ${(p) => (p.bar ? "auto" : `${HEIGHT}px`)};
  /* A larger touch target around the thin bar. */
  padding: ${(p) => (p.bar ? "10px 0" : "0")};
`;

// The web miniplayer's progress bar (apps/web StickyPlayer styles), verbatim.
const progressBarOverrides = {
  BarContainer: { style: { marginLeft: 0, marginRight: 0 } },
  BarProgress: { style: () => ({ backgroundColor: "var(--color-primary)" }) },
  Bar: { style: () => ({ backgroundColor: "color-mix(in srgb, var(--color-text) 22%, transparent)" }) },
};

const Bars = styled.div`
  position: absolute;
  inset: 4px 0;
  display: flex;
  align-items: center;
  gap: 2px;
  pointer-events: none;
`;

const Bar = styled.div`
  flex: 1;
  border-radius: 2px;
`;

// The native range input does the seeking (drag, tap, keyboard, a11y); what is
// drawn underneath is decoration.
const Range = styled.input`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  opacity: 0;
  cursor: pointer;
  touch-action: none;
`;

/** Pool energy, not maxima: one loud transient must not fill a whole bar. */
function levels(peaks: readonly number[], count: number): number[] {
  return Array.from({ length: count }, (_, i) => {
    const start = Math.floor((i * peaks.length) / count);
    const end = Math.max(start + 1, Math.floor(((i + 1) * peaks.length) / count));
    const values = peaks.slice(start, end);
    return Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);
  });
}

interface Props {
  peaks: number[] | null;
  duration: number;
  position: number;
  onStart: () => void;
  onChange: (value: number) => void;
  onCommit: (value: number) => void;
}

export default function WaveformSeek({ peaks, duration, position, onStart, onChange, onCommit }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const fraction = duration > 0 ? Math.max(0, Math.min(1, position / duration)) : 0;
  const count = Math.max(32, Math.min(128, Math.floor(width / 4)));

  return (
    <Container ref={ref} bar={!peaks}>
      {peaks ? (
        <Bars>
          {levels(peaks, count).map((level, i) => (
            <Bar
              key={i}
              style={{
                height: Math.max(3, (level / 255) * MAX_BAR),
                background: (i + 0.5) / count <= fraction ? PLAYED : UNPLAYED,
              }}
            />
          ))}
        </Bars>
      ) : (
        <ProgressBar value={fraction * 100} overrides={progressBarOverrides} />
      )}
      <Range
        type="range"
        aria-label="Playback position"
        min={0}
        max={duration || 1}
        step={1000}
        value={position}
        onPointerDown={onStart}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => onCommit(Number(e.currentTarget.value))}
        onPointerCancel={(e) => onCommit(Number(e.currentTarget.value))}
        onKeyUp={(e) => onCommit(Number(e.currentTarget.value))}
      />
    </Container>
  );
}
