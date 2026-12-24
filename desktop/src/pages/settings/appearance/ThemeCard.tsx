import styled from "@emotion/styled";
import { IconCheck } from "@tabler/icons-react";
import { SWATCHES, type Theme } from "../../../themes";

// Each card is painted with its own theme, the way a terminal's theme picker
// shows every theme in its own colours: background, a line of sample text and
// the palette as a strip of swatches.
const Card = styled.button<{
  $selected: boolean;
  $bg: string;
  $border: string;
}>`
  all: unset;
  box-sizing: border-box;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 14px;
  background: ${({ $bg }) => $bg};
  border: 2px solid
    ${({ $selected, $border }) => ($selected ? "var(--color-primary)" : $border)};
  box-shadow: ${({ $selected }) =>
    $selected
      ? "0 0 0 4px color-mix(in srgb, var(--color-primary) 25%, transparent)"
      : "none"};
  transition:
    transform 0.12s ease,
    box-shadow 0.12s ease;
  &:hover {
    transform: translateY(-2px);
  }
  &:focus-visible {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }
`;

const Head = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`;

const Name = styled.span<{ $color: string }>`
  font-family: RockfordSansMedium;
  font-size: 0.95rem;
  color: ${({ $color }) => $color};
`;

const Base = styled.span<{ $color: string; $bg: string }>`
  font-family: var(--font-mono);
  font-size: 0.65rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 2px 8px;
  border-radius: 999px;
  color: ${({ $color }) => $color};
  background: ${({ $bg }) => $bg};
`;

const Sample = styled.div<{ $bg: string }>`
  font-family: var(--font-mono);
  font-size: 0.8rem;
  line-height: 1.5;
  padding: 10px 12px;
  border-radius: 8px;
  background: ${({ $bg }) => $bg};
  white-space: nowrap;
  overflow: hidden;
`;

const Strip = styled.div`
  display: grid;
  grid-template-columns: repeat(13, 1fr);
  gap: 4px;
`;

const Swatch = styled.span<{ $color: string; $outline: string }>`
  display: block;
  aspect-ratio: 1;
  border-radius: 4px;
  background: ${({ $color }) => $color};
  box-shadow: inset 0 0 0 1px ${({ $outline }) => $outline};
`;

const Check = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--color-primary);
  color: var(--color-on-primary);
`;

export function ThemeCard({
  theme,
  selected,
  onSelect,
}: {
  theme: Theme;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const c = theme.colors;
  const outline = `color-mix(in srgb, ${c["--color-text"]} 18%, transparent)`;
  return (
    <Card
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={`${theme.name}, ${theme.base} theme`}
      $selected={selected}
      $bg={c["--color-background"]}
      $border={c["--color-border"]}
      onClick={() => onSelect(theme.id)}
    >
      <Head>
        <Name $color={c["--color-text"]}>{theme.name}</Name>
        {selected ? (
          <Check>
            <IconCheck size={12} stroke={3} />
          </Check>
        ) : (
          <Base
            $color={c["--color-text-muted"]}
            $bg={c["--color-input-background"]}
          >
            {theme.base}
          </Base>
        )}
      </Head>
      <Sample $bg={c["--color-input-background"]}>
        <span style={{ color: c["--color-primary"] }}>♪ </span>
        <span style={{ color: c["--color-text"] }}>Now playing </span>
        <span style={{ color: c["--color-text-muted"] }}>— </span>
        <span style={{ color: c["--color-purple"] }}>Wreckage</span>
        <span style={{ color: c["--color-text-muted"] }}> · </span>
        <span style={{ color: c["--color-blue"] }}>Gorgon City</span>
      </Sample>
      <Strip aria-hidden>
        {SWATCHES.map((token) => (
          <Swatch
            key={token}
            $color={c[token]}
            $outline={outline}
            title={token}
          />
        ))}
      </Strip>
    </Card>
  );
}
