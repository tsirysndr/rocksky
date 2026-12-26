import styled from "@emotion/styled";
import { IconVinyl } from "@tabler/icons-react";
import type { QueueTrack } from "../../atoms/queue";
import { loadOnDeck, queueTrackToDjTrack } from "./djTracks";
import { useDjConsole } from "./useDjConsole";

const Item = styled.button`
  width: 100%;
  text-align: left;
  padding: 8px 12px;
  border: none;
  background: transparent;
  color: var(--color-text);
  font-size: 0.8125rem;
  font-family: RockfordSansMedium;
  border-radius: 8px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
  &:hover { background: var(--color-menu-hover); }
`;

const Divider = styled.div`
  height: 1px;
  background: var(--color-border);
  margin: 4px 0;
`;

export function DjDeckMenuItems({
  track,
  onDone,
}: {
  track: QueueTrack;
  onDone: () => void;
}) {
  const { enabled, setOpen } = useDjConsole();
  const dj = queueTrackToDjTrack(track);
  if (!enabled || !dj) return null;
  const load = (deck: "a" | "b") => (e: React.MouseEvent) => {
    e.stopPropagation();
    setOpen(true);
    void loadOnDeck(deck, dj);
    onDone();
  };
  return (
    <>
      <Divider />
      <Item type="button" onClick={load("a")}>
        <IconVinyl size={14} /> Load on deck A
      </Item>
      <Item type="button" onClick={load("b")}>
        <IconVinyl size={14} /> Load on deck B
      </Item>
    </>
  );
}
