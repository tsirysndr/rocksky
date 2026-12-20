import { css, keyframes } from "@emotion/react";
import styled from "@emotion/styled";
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

const FADE_PX = 16;

const MarqueeOuter = styled.div<{ overflowing: boolean }>`
  overflow: hidden;
  white-space: nowrap;
  max-width: 100%;
  min-width: 0;
  ${({ overflowing }) =>
    overflowing &&
    css`
      mask-image: linear-gradient(
        to right,
        transparent,
        #000 ${FADE_PX}px,
        #000 calc(100% - ${FADE_PX}px),
        transparent
      );
    `}
`;

const marqueeScroll = (distance: number) => keyframes`
  0%, 12% { transform: translateX(0); }
  88%, 100% { transform: translateX(-${distance}px); }
`;

// While scrolling, the text is inset by the fade width so its first and last
// letters come to rest outside the faded edges.
const MarqueeInner = styled.div<{ distance: number }>`
  display: inline-block;
  white-space: nowrap;
  padding: 0 ${({ distance }) => (distance > 0 ? FADE_PX : 0)}px;
  ${({ distance }) =>
    distance > 0 &&
    css`
      animation: ${marqueeScroll(distance)} ${Math.max(6, distance / 25)}s
        linear infinite alternate;
    `}
`;

// Scrolls its content back and forth (with a pause at each end) only when it
// overflows the available width; short text just renders statically.
function ScrollingText({
  children,
  className,
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [distance, setDistance] = useState(0);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    // The inset padding scrolls with the text but must not decide whether the
    // text overflows, or it would keep itself scrolling.
    const measure = () => {
      const inset = parseFloat(getComputedStyle(inner).paddingLeft) || 0;
      const overflow = inner.scrollWidth - inset * 2 - outer.clientWidth;
      setDistance(overflow > 0 ? overflow + FADE_PX * 2 : 0);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [children]);

  return (
    <MarqueeOuter ref={outerRef} className={className} style={style} overflowing={distance > 0}>
      <MarqueeInner ref={innerRef} distance={distance}>
        {children}
      </MarqueeInner>
    </MarqueeOuter>
  );
}

export default ScrollingText;
