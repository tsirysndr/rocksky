import styled from "@emotion/styled";
import { useEffect, useId, useRef, useState } from "react";

// Rotary volume knob, Mixxx-style: the value arc sweeps -135° … +135° over
// the face's own ring, a pointer bar turns with it. Drag up/right or down/left
// (120px of travel is the full range, Shift for a quarter of the speed),
// scroll in 4% steps, double-click to reset, arrow keys when focused.

const START = -135;
const SWEEP = 270;
const DRAG_RANGE_PX = 120;
const WHEEL_STEP = 0.04;
const KEY_STEP = 0.02;

const Wrap = styled.div<{ readout: "above" | "bubble" }>`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: ${({ readout }) => (readout === "above" ? "3px" : "0")};
  padding: 4px 6px;
  user-select: none;
  touch-action: none;
`;

const Readout = styled.span`
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 9px;
  line-height: 1;
  color: var(--color-primary);
  min-height: 9px;
`;

const Bubble = styled.span<{ visible: boolean }>`
  position: absolute;
  top: -14px;
  left: 50%;
  transform: translateX(-50%);
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--color-input-background);
  border: 1px solid var(--color-border);
  color: var(--color-text);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 9px;
  line-height: 1;
  white-space: nowrap;
  pointer-events: none;
  opacity: ${({ visible }) => (visible ? 1 : 0)};
  transition: opacity 120ms;
`;

const Face = styled.svg<{ active: boolean }>`
  display: block;
  cursor: ns-resize;
  border-radius: 50%;
  outline: none;
  filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.4));
  .ring {
    transition: stroke 120ms;
    stroke: ${({ active }) =>
      active
        ? "color-mix(in srgb, var(--color-primary) 45%, var(--color-border))"
        : "var(--color-border)"};
  }
  &:focus-visible .ring {
    stroke: var(--color-primary);
  }
`;

const clamp = (v: number) => Math.min(1, Math.max(0, v));

function point(norm: number, radius: number) {
  const a = ((START + norm * SWEEP) * Math.PI) / 180;
  return { x: 50 + radius * Math.sin(a), y: 50 - radius * Math.cos(a) };
}

type Props = {
  /** 0..1 */
  value: number;
  muted?: boolean;
  onChange: (value: number) => void;
  /** Face diameter in px. */
  size?: number;
  /** Where a double-click puts the knob. */
  defaultValue?: number;
  /** Permanent readout above the face, or a bubble shown while hovering or dragging. */
  readout?: "above" | "bubble";
  title?: string;
};

export default function VolumeKnob({
  value,
  muted = false,
  onChange,
  size = 36,
  defaultValue = 1,
  readout = "bubble",
  title = "Volume",
}: Props) {
  const norm = clamp(muted ? 0 : value);
  const faceRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; start: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hover, setHover] = useState(false);
  const gradientId = useId();

  // A passive wheel listener cannot stop the page from scrolling under the knob.
  useEffect(() => {
    const el = faceRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const direction = e.deltaY < 0 || e.deltaX < 0 ? 1 : -1;
      onChange(clamp(norm + direction * WHEEL_STEP));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [norm, onChange]);

  // The drag is tracked on the window, not through pointer capture: WebKit
  // does not reliably hand an SVG the release that happens off the element,
  // which left the knob following the mouse long after the button was up.
  const latest = useRef({ norm, onChange });
  latest.current = { norm, onChange };
  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || drag.current) return;
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    drag.current = { x: e.clientX, y: e.clientY, start: norm };
    setDragging(true);
    const move = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      if ((ev.buttons & 1) === 0) {
        stop();
        return;
      }
      const travel = d.y - ev.clientY + (ev.clientX - d.x);
      const speed = ev.shiftKey ? 0.25 : 1;
      latest.current.onChange(
        clamp(d.start + (travel * speed) / DRAG_RANGE_PX),
      );
    };
    const stop = () => {
      drag.current = null;
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      window.removeEventListener("blur", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    window.addEventListener("blur", stop);
  };
  const onKeyDown = (e: React.KeyboardEvent<SVGSVGElement>) => {
    const steps: Record<string, number> = {
      ArrowUp: KEY_STEP,
      ArrowRight: KEY_STEP,
      ArrowDown: -KEY_STEP,
      ArrowLeft: -KEY_STEP,
      PageUp: 0.1,
      PageDown: -0.1,
    };
    if (e.key in steps) onChange(clamp(norm + steps[e.key]));
    else if (e.key === "Home") onChange(0);
    else if (e.key === "End") onChange(1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const label = muted ? "muted" : `${Math.round(norm * 100)}%`;
  const from = point(0, 48);
  const to = point(norm, 48);
  const angle = START + norm * SWEEP;

  return (
    <Wrap readout={readout} title={title}>
      {readout === "above" ? (
        <Readout>{label}</Readout>
      ) : (
        <Bubble visible={hover || dragging}>{label}</Bubble>
      )}
      <Face
        ref={faceRef}
        active={hover || dragging}
        width={size}
        height={size}
        viewBox="0 0 100 100"
        role="slider"
        aria-label={title}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(norm * 100)}
        aria-valuetext={label}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onDoubleClick={() => onChange(clamp(defaultValue))}
        onKeyDown={onKeyDown}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-menu-hover)" />
            <stop offset="1" stopColor="var(--color-input-background)" />
          </linearGradient>
        </defs>
        <circle
          className="ring"
          cx="50"
          cy="50"
          r="48"
          fill={`url(#${gradientId})`}
          strokeWidth="4"
        />
        {norm > 0.005 && (
          <path
            d={`M ${from.x} ${from.y} A 48 48 0 ${norm > 2 / 3 ? 1 : 0} 1 ${to.x} ${to.y}`}
            fill="none"
            stroke="var(--color-primary)"
            strokeWidth="5"
            strokeLinecap="round"
          />
        )}
        <line
          x1="50"
          y1="9"
          x2="50"
          y2="38"
          stroke={muted ? "var(--color-text-muted)" : "var(--color-primary)"}
          strokeWidth="5"
          strokeLinecap="round"
          transform={`rotate(${angle} 50 50)`}
        />
        <circle
          cx="50"
          cy="50"
          r="14"
          fill="var(--color-menu-hover)"
          stroke="var(--color-border)"
          strokeWidth="1.5"
        />
      </Face>
    </Wrap>
  );
}
