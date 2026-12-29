import { IconSparkles, IconVinyl } from "@tabler/icons-react";
import type { QueueTrack } from "../../atoms/queue";
import { loadOnDeck, queueTrackToDjTrack } from "./djTracks";
import { useAutoDj } from "./useAutoDj";
import { useDjConsole } from "./useDjConsole";

// Sheet rows styled like the library's own, so the DJ entries sit in the
// same list as Play, Play next and the rest.
function Row({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-center gap-3 px-5 py-3.5 border-none bg-transparent cursor-pointer text-left text-sm font-medium"
      style={{ color: "var(--color-text)" }}
    >
      <span style={{ color: "var(--color-text-muted)" }}>{icon}</span>
      {label}
    </button>
  );
}

/** "Load on deck A / B" for one track; opens the console. */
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
  const load = (deck: "a" | "b") => () => {
    setOpen(true);
    void loadOnDeck(deck, dj);
    onDone();
  };
  return (
    <>
      <Row icon={<IconVinyl size={16} />} label="Load on deck A" onClick={load("a")} />
      <Row icon={<IconVinyl size={16} />} label="Load on deck B" onClick={load("b")} />
    </>
  );
}

/** "Auto DJ" for a set of tracks: ordered by key and tempo, mixed by the console. */
export function AutoDjMenuItem({
  tracks,
  onDone,
}: {
  tracks: () => QueueTrack[] | Promise<QueueTrack[]>;
  onDone: () => void;
}) {
  const { enabled } = useDjConsole();
  const autoDj = useAutoDj();
  if (!enabled) return null;
  return (
    <Row
      icon={<IconSparkles size={16} />}
      label="Auto DJ"
      onClick={async () => {
        onDone();
        void autoDj(await tracks());
      }}
    />
  );
}
