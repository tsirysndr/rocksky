import styled from "@emotion/styled";
import { useEffect, useId, useRef, useState } from "react";

// Rotary knob, Mixxx-style: the value arc sweeps -135° … +135° over the
// face's own ring, anchored at `origin` so a bipolar control (bass, balance)
// grows out of its neutral centre instead of filling from the far left. Drag
// up/right or down/left (120px of travel is the full range, Shift for a
// quarter of the speed), scroll in steps, double-click to reset, arrow keys
// when focused.

const START = -135;
const SWEEP = 270;
const DRAG_RANGE_PX = 120;
const RING = 47.5;

const Wrap = styled.div<{ disabled: boolean }>`
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 4px 6px;
  user-select: none;
  touch-action: none;
  opacity: ${({ disabled }) => (disabled ? 0.4 : 1)};
  pointer-events: ${({ disabled }) => (disabled ? "none" : "auto")};
`;

const Readout = styled.span`
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10px;
  line-height: 1;
  color: var(--color-primary);
  min-height: 10px;
  font-variant-numeric: tabular-nums;
`;

const Caption = styled.span`
  font-family: RockfordSansMedium, sans-serif;
  font-size: 11px;
  line-height: 1;
  color: var(--color-text-muted);
  white-space: nowrap;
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
  html.dark & {
    filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.4));
  }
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

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function point(norm: number, radius: number) {
  const a = ((START + norm * SWEEP) * Math.PI) / 180;
  return { x: 50 + radius * Math.sin(a), y: 50 - radius * Math.cos(a) };
}

export type KnobProps = {
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Where a double-click puts the knob. Defaults to `origin`. */
  defaultValue?: number;
  /** Value the arc grows from. Defaults to `min`; use 0 for a ± control. */
  origin?: number;
  format?: (value: number) => string;
  /** Overrides `format`, e.g. "muted". */
  valueText?: string;
  label?: string;
  /** Face diameter in px. */
  size?: number;
  disabled?: boolean;
  /** Grey pointer while still interactive (a muted volume). */
  inactive?: boolean;
  /** Permanent readout above the face, or a bubble while hovering or dragging. */
  readout?: "above" | "bubble";
  title?: string;
  onChange: (value: number) => void;
};

export default function Knob({
  value,
  min,
  max,
  step = 1,
  defaultValue,
  origin = min,
  format = (v) => String(v),
  valueText,
  label,
  size = 54,
  disabled = false,
  inactive = false,
  readout = "above",
  title,
  onChange,
}: KnobProps) {
  const range = max - min || 1;
  const toNorm = (v: number) => clamp01((v - min) / range);
  const toValue = (norm: number) => {
    const raw = min + clamp01(norm) * range;
    const snapped = min + Math.round((raw - min) / step) * step;
    const decimals = (String(step).split(".")[1] ?? "").length;
    return Math.min(max, Math.max(min, Number(snapped.toFixed(decimals))));
  };
  const norm = toNorm(value);
  const originNorm = toNorm(origin);
  // Fine controls get a visible nudge per wheel notch / key press.
  const wheelStep = Math.max(step, range * 0.04);
  const keyStep = Math.max(step, range * 0.02);

  const faceRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; y: number; start: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hover, setHover] = useState(false);
  const gradientId = useId();
  const latest = useRef({ value, onChange, toValue });
  latest.current = { value, onChange, toValue };

  // A passive wheel listener cannot stop the page from scrolling under the knob.
  useEffect(() => {
    const el = faceRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const direction = e.deltaY < 0 || e.deltaX < 0 ? 1 : -1;
      const { value, onChange, toValue } = latest.current;
      onChange(toValue(toNorm(value + direction * wheelStep)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  // The drag is tracked on the window, not through pointer capture: WebKit
  // does not reliably hand an SVG the release that happens off the element.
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
      const { onChange, toValue } = latest.current;
      onChange(toValue(d.start + (travel * speed) / DRAG_RANGE_PX));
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
      ArrowUp: keyStep,
      ArrowRight: keyStep,
      ArrowDown: -keyStep,
      ArrowLeft: -keyStep,
      PageUp: range * 0.1,
      PageDown: -range * 0.1,
    };
    if (e.key in steps) onChange(toValue(toNorm(value + steps[e.key])));
    else if (e.key === "Home") onChange(min);
    else if (e.key === "End") onChange(max);
    else return;
    e.preventDefault();
    // Keep app-wide single-key shortcuts from acting on the same press.
    e.stopPropagation();
  };

  const text = valueText ?? format(value);
  const from = point(originNorm, RING);
  const to = point(norm, RING);
  const angle = START + norm * SWEEP;
  const showArc = Math.abs(norm - originNorm) > 0.005;
  const pointerColor = inactive
    ? "var(--color-text-muted)"
    : "var(--color-primary)";

  return (
    <Wrap disabled={disabled} title={title ?? label}>
      {readout === "above" ? (
        <Readout>{text}</Readout>
      ) : (
        <Bubble visible={hover || dragging}>{text}</Bubble>
      )}
      <Face
        ref={faceRef}
        active={hover || dragging}
        width={size}
        height={size}
        viewBox="0 0 100 100"
        role="slider"
        aria-label={title ?? label ?? "Value"}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={text}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        onPointerDown={onPointerDown}
        onPointerEnter={() => setHover(true)}
        onPointerLeave={() => setHover(false)}
        onDoubleClick={() => onChange(toValue(toNorm(defaultValue ?? origin)))}
        onKeyDown={onKeyDown}
      >
        <defs>
          <radialGradient id={`${gradientId}-face`} cx="38%" cy="30%" r="78%">
            <stop
              offset="0"
              style={{
                stopColor:
                  "color-mix(in srgb, var(--color-text) 24%, var(--color-menu-hover))",
              }}
            />
            <stop
              offset="0.55"
              style={{ stopColor: "var(--color-menu-hover)" }}
            />
            <stop
              offset="1"
              style={{
                stopColor:
                  "color-mix(in srgb, var(--color-text) 10%, var(--color-input-background))",
              }}
            />
          </radialGradient>
          <linearGradient id={`${gradientId}-cap`} x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0"
              style={{
                stopColor:
                  "color-mix(in srgb, var(--color-text) 20%, var(--color-menu-hover))",
              }}
            />
            <stop
              offset="1"
              style={{ stopColor: "var(--color-input-background)" }}
            />
          </linearGradient>
        </defs>
        <circle
          className="ring"
          cx="50"
          cy="50"
          r={RING}
          fill={`url(#${gradientId}-face)`}
          strokeWidth="5"
        />
        <circle
          cx="50"
          cy="50"
          r="43"
          fill="none"
          stroke="rgba(0, 0, 0, 0.28)"
          strokeWidth="2"
        />
        <circle
          cx="50"
          cy="50"
          r="41.5"
          fill="none"
          stroke="rgba(255, 255, 255, 0.07)"
          strokeWidth="1"
        />
        {showArc && (
          <path
            d={`M ${from.x} ${from.y} A ${RING} ${RING} 0 ${Math.abs(norm - originNorm) > 2 / 3 ? 1 : 0} ${norm >= originNorm ? 1 : 0} ${to.x} ${to.y}`}
            fill="none"
            stroke="var(--color-primary)"
            strokeWidth="6"
            strokeLinecap="round"
          />
        )}
        <line
          x1="50"
          y1="11"
          x2="50"
          y2="37"
          stroke={pointerColor}
          strokeWidth="6"
          strokeLinecap="round"
          transform={`rotate(${angle} 50 50)`}
        />
        <circle
          cx="50"
          cy="50"
          r="16"
          fill={`url(#${gradientId}-cap)`}
          stroke="var(--color-border)"
          strokeWidth="2"
        />
        <circle
          cx="50"
          cy="50"
          r="12"
          fill="none"
          stroke="rgba(255, 255, 255, 0.08)"
          strokeWidth="1"
        />
      </Face>
      {label && <Caption>{label}</Caption>}
    </Wrap>
  );
}
