import styled from "@emotion/styled";
import { IconVinyl } from "@tabler/icons-react";
import { useDjConsole } from "./useDjConsole";

const Launch = styled.button<{ active: boolean }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 12px;
  padding: 0;
  background: ${({ active }) =>
    active
      ? "color-mix(in srgb, var(--color-primary) 18%, transparent)"
      : "var(--color-menu-hover)"};
  color: ${({ active }) => (active ? "var(--color-primary)" : "var(--color-text)")};
  cursor: pointer;
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
`;

export function DjConsoleButton() {
  const { enabled, open, setOpen } = useDjConsole();
  if (!enabled) return null;
  return (
    <Launch
      type="button"
      active={open}
      aria-pressed={open}
      onClick={() => setOpen(!open)}
      title={open ? "Hide the DJ console" : "Open the DJ console"}
      aria-label={open ? "Hide the DJ console" : "Open the DJ console"}
    >
      <IconVinyl size={18} />
    </Launch>
  );
}
