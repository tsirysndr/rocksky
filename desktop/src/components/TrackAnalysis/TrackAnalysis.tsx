import styled from "@emotion/styled";
import {
  camelot,
  keyColor,
  keyName,
  parseKey,
} from "../../../../apps/shared/browser/musicKey";

const Cells = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
`;

const KeyCell = styled.span`
  min-width: 36px;
  text-align: right;
  font-weight: 600;
`;

const BpmCell = styled.span`
  min-width: 30px;
  text-align: right;
  color: var(--color-text-muted);
`;

const Edge = styled.span`
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 3px;
  border-radius: 1.5px;
`;

type Props = { musicKey?: string | null; bpm?: number | null };

/** The key as a coloured bar on the row's left edge; the row must be `position: relative`. */
export function KeyEdge({ musicKey }: { musicKey?: string | null }) {
  const color = keyColor(musicKey);
  return color ? <Edge style={{ background: color }} /> : null;
}

export default function TrackAnalysis({ musicKey, bpm }: Props) {
  const key = parseKey(musicKey);
  const hasBpm = typeof bpm === "number" && bpm > 0;
  if (!key && !hasBpm) return null;
  return (
    <Cells>
      <KeyCell
        title={key ? `${keyName(key)} · Camelot ${camelot(key)}` : undefined}
        style={{ color: key ? (keyColor(musicKey) ?? undefined) : undefined }}
      >
        {key ? keyName(key) : ""}
      </KeyCell>
      <BpmCell title={hasBpm ? "Tempo" : undefined}>
        {hasBpm ? Math.round(bpm) : "-"}
      </BpmCell>
    </Cells>
  );
}
