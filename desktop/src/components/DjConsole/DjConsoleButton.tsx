import styled from "@emotion/styled";
import {
  IconLayoutBottombarCollapse,
  IconLayoutBottombarExpand,
  IconVinyl,
} from "@tabler/icons-react";
import { useAtom } from "jotai";
import { djConsoleCompactAtom } from "../../atoms/djConsole";
import { useDjConsole } from "./useDjConsole";

const Launch = styled.button<{ active: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  border: 0;
  border-radius: 12px;
  padding: 8px 12px;
  background: ${({ active }) =>
    active
      ? "color-mix(in srgb, var(--color-primary) 18%, transparent)"
      : "var(--color-menu-hover)"};
  color: ${({ active }) => (active ? "var(--color-primary)" : "var(--color-text)")};
  cursor: pointer;
  font: inherit;
  font-size: 0.875rem;
  font-weight: ${({ active }) => (active ? 600 : 400)};
  &:hover { background: color-mix(in srgb, var(--color-primary) 15%, transparent); }
  kbd { opacity: 0.55; font-size: 11px; }
  @media (max-width: 600px) { kbd { display: none; } }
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
      title={
        open ? "Hide the DJ console (Shift+D)" : "Show the DJ console (Shift+D)"
      }
      aria-keyshortcuts="Shift+D"
    >
      <IconVinyl size={17} /> DJ <kbd>⇧ D</kbd>
    </Launch>
  );
}

/** Folds the decks away, keeping the console's header strip. Sits by the page title. */
export function DjCompactButton() {
  const { enabled, open } = useDjConsole();
  const [compact, setCompact] = useAtom(djConsoleCompactAtom);
  if (!enabled || !open) return null;
  return (
    <Launch
      type="button"
      active={false}
      aria-pressed={compact}
      onClick={() => setCompact(!compact)}
      title={compact ? "Show the decks" : "Hide the decks, keep the header"}
      style={{ paddingInline: 10 }}
    >
      {compact ? (
        <IconLayoutBottombarExpand size={17} />
      ) : (
        <IconLayoutBottombarCollapse size={17} />
      )}
    </Launch>
  );
}
