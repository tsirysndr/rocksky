import styled from "@emotion/styled";
import { useNavigate } from "@tanstack/react-router";
import { Modal, ModalBody, ModalHeader } from "baseui/modal";
import { DURATION, useSnackbar } from "baseui/snackbar";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useEffect, useRef } from "react";
import { createPlaylistModalOpenAtom } from "../../atoms/createPlaylist";
import { fullscreenPlayerAtom } from "../../atoms/fullscreenPlayer";
import { libraryPlaylistModalOpenAtom } from "../../atoms/libraryPlaylist";
import { nfcWriteTargetAtom } from "../../atoms/nfc";
import { nowPlayingAtom } from "../../atoms/nowpaying";
import { playerControlsAtom } from "../../atoms/playerControls";
import { djConsoleEnabled } from "../../../../apps/shared/browser/featureFlags";
import { djConsoleOpenAtom } from "../../atoms/djConsole";
import { profileAtom } from "../../atoms/profile";
import { rightPaneHiddenAtom } from "../../atoms/rightPane";
import {
  librarySearchOpenAtom,
  type SearchScope,
  searchModalOpenAtom,
  searchModalScopeAtom,
} from "../../atoms/searchModal";
import { shortcutsHelpOpenAtom } from "../../atoms/shortcuts";
import {
  cycleThemeAtom,
  randomThemeAtom,
  themeAtom,
  toggleDarkAtom,
} from "../../atoms/theme";
import { writableTargetAtom } from "../../atoms/writable";
import { payloadsForTarget } from "../WriteToNfcMenuItem";

// ── Shortcut catalogue (also drives the help modal) ─────────────────────────

type Shortcut = { keys: string[]; label: string; dj?: boolean };
type Group = { title: string; items: Shortcut[] };

// `g`-prefixed navigation targets (GitHub / Linear style).
const GO_ROUTES: Record<string, string> = {
  h: "/",
  l: "/library",
  c: "/charts",
  r: "/recommendations",
  w: "/wrapped",
};

// Single-key shortcuts that open the search palette pre-scoped to one type.
const SEARCH_SCOPE_KEYS: Record<string, SearchScope> = {
  s: "tracks",
  a: "artists",
  l: "albums",
  u: "users",
};

const GROUPS: Group[] = [
  {
    title: "General",
    items: [
      { keys: ["?"], label: "Show this help" },
      { keys: ["Esc"], label: "Close dialog / search" },
      { keys: ["t"], label: "Toggle light / dark theme" },
      { keys: ["]"], label: "Next theme" },
      { keys: ["["], label: "Previous theme" },
      { keys: ["⇧", "R"], label: "Random theme" },
      {
        keys: ["T"],
        label: "Write this album, playlist or favorites to an NFC tag or card",
      },
      { keys: ["\\"], label: "Show / hide the side panel" },
      { keys: ["f"], label: "Toggle the fullscreen player" },
      { keys: ["⇧", "F"], label: "Album Cover Flow" },
      { keys: ["e"], label: "Equalizer (audio settings)" },
      { keys: ["c"], label: "Create a playlist" },
    ],
  },
  {
    title: "Search",
    items: [
      { keys: ["/"], label: "Search everything" },
      { keys: ["s"], label: "Search songs" },
      { keys: ["a"], label: "Search artists" },
      { keys: ["l"], label: "Search albums" },
      { keys: ["u"], label: "Search people" },
      { keys: ["⇧", "L"], label: "Search your library" },
      { keys: ["⇧", "D"], label: "Show / hide the DJ console", dj: true },
    ],
  },
  {
    title: "Go to",
    items: [
      { keys: ["g", "h"], label: "Home" },
      { keys: ["g", "l"], label: "Library" },
      { keys: ["g", "c"], label: "Charts" },
      { keys: ["g", "p"], label: "Your profile" },
      { keys: ["g", "r"], label: "Recommendations" },
      { keys: ["g", "w"], label: "Wrapped" },
    ],
  },
  {
    title: "Playback",
    items: [
      { keys: ["k"], label: "Play / pause" },
      { keys: ["n"], label: "Next track" },
      { keys: ["b"], label: "Previous track" },
      { keys: ["m"], label: "Mute / unmute" },
      { keys: ["↑"], label: "Volume up 5%" },
      { keys: ["↓"], label: "Volume down 5%" },
      { keys: ["←"], label: "Seek back 10s" },
      { keys: ["→"], label: "Seek forward 10s" },
    ],
  },
];

// ── Styling ─────────────────────────────────────────────────────────────────

const Title = styled.h2`
  font-family: RockfordSansBold;
  font-size: 20px;
  margin: 0;
  color: var(--color-text);
`;

const Columns = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 32px;
  padding: 4px 4px 24px;

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
    gap: 24px;
  }
`;

const GroupTitle = styled.div`
  font-family: RockfordSansBold;
  font-size: 12px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-text-muted);
  margin-bottom: 12px;
`;

const Row = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 7px 0;
`;

const RowLabel = styled.span`
  font-size: 14px;
  color: var(--color-text);
`;

const Keys = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
`;

const Kbd = styled.kbd`
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1;
  min-width: 22px;
  padding: 5px 7px;
  text-align: center;
  color: var(--color-text);
  background-color: var(--color-input-background);
  border: 1px solid rgba(128, 128, 128, 0.3);
  border-radius: 6px;
  box-shadow: 0 1px 0 rgba(0, 0, 0, 0.12);
`;

function KeyCombo({ keys }: { keys: string[] }) {
  return (
    <Keys>
      {keys.map((k, i) => (
        <Kbd key={`${k}-${i}`}>{k}</Kbd>
      ))}
    </Keys>
  );
}

// ── Component ───────────────────────────────────────────────────────────────

function isEditableTarget(target: EventTarget | null): boolean {
  const node = target as HTMLElement | null;
  if (!node) return false;
  const tag = node.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    node.isContentEditable
  );
}

function KeyboardShortcuts() {
  const navigate = useNavigate();
  const profile = useAtomValue(profileAtom);
  const [djOpen, setDjOpen] = useAtom(djConsoleOpenAtom);
  const djEnabled = djConsoleEnabled(profile?.handle);
  const controls = useAtomValue(playerControlsAtom);
  const { darkMode } = useAtomValue(themeAtom);
  const toggleDark = useSetAtom(toggleDarkAtom);
  const cycleTheme = useSetAtom(cycleThemeAtom);
  const randomTheme = useSetAtom(randomThemeAtom);
  const { enqueue: announce } = useSnackbar();
  const [helpOpen, setHelpOpen] = useAtom(shortcutsHelpOpenAtom);
  const [paneHidden, setPaneHidden] = useAtom(rightPaneHiddenAtom);
  const [fullscreenOpen, setFullscreenOpen] = useAtom(fullscreenPlayerAtom);
  const nowPlaying = useAtomValue(nowPlayingAtom);
  const [searchOpen, setSearchOpen] = useAtom(searchModalOpenAtom);
  const setSearchScope = useSetAtom(searchModalScopeAtom);
  const setLibrarySearchOpen = useSetAtom(librarySearchOpenAtom);
  const [createPlaylistOpen, setCreatePlaylistOpen] = useAtom(
    createPlaylistModalOpenAtom,
  );
  const [libraryPlaylistOpen, setLibraryPlaylistOpen] = useAtom(
    libraryPlaylistModalOpenAtom,
  );
  // What the page on screen can write, and where a write is parked once armed.
  const writable = useAtomValue(writableTargetAtom);
  const setNfcWriteTarget = useSetAtom(nfcWriteTargetAtom);

  // The keydown listener is installed once; read the latest values through a
  // ref so it never closes over stale state.
  const stateRef = useRef({
    navigate,
    profile,
    controls,
    darkMode,
    toggleDark,
    cycleTheme,
    randomTheme,
    announce,
    helpOpen,
    setHelpOpen,
    paneHidden,
    setPaneHidden,
    fullscreenOpen,
    setFullscreenOpen,
    nowPlaying,
    searchOpen,
    setSearchOpen,
    setSearchScope,
    setLibrarySearchOpen,
    createPlaylistOpen,
    setCreatePlaylistOpen,
    libraryPlaylistOpen,
    setLibraryPlaylistOpen,
    djOpen,
    setDjOpen,
    writable,
    setNfcWriteTarget,
  });
  stateRef.current = {
    navigate,
    profile,
    controls,
    darkMode,
    toggleDark,
    cycleTheme,
    randomTheme,
    announce,
    helpOpen,
    setHelpOpen,
    paneHidden,
    setPaneHidden,
    fullscreenOpen,
    setFullscreenOpen,
    nowPlaying,
    searchOpen,
    setSearchOpen,
    setSearchScope,
    setLibrarySearchOpen,
    createPlaylistOpen,
    setCreatePlaylistOpen,
    libraryPlaylistOpen,
    setLibraryPlaylistOpen,
    djOpen,
    setDjOpen,
    writable,
    setNfcWriteTarget,
  };

  useEffect(() => {
    // Timestamp of the last `g` press, for the `g`-prefixed navigation combos.
    let pendingGoAt = 0;

    const toggleTheme = () => stateRef.current.toggleDark();
    // The name matters more than the colours flashing past when cycling.
    const announceTheme = (theme: { name: string }) =>
      stateRef.current.announce(
        { message: `Theme: ${theme.name}` },
        DURATION.short,
      );

    const onKeyDown = (e: KeyboardEvent) => {
      const s = stateRef.current;

      // Escape closes any open overlay (baseui also closes on Escape, but this
      // covers focus edge-cases and keeps the pending `g` state clean).
      if (e.key === "Escape") {
        if (s.fullscreenOpen) s.setFullscreenOpen(false);
        if (s.helpOpen) s.setHelpOpen(false);
        if (s.searchOpen) s.setSearchOpen(false);
        if (s.createPlaylistOpen) s.setCreatePlaylistOpen(false);
        if (s.libraryPlaylistOpen) s.setLibraryPlaylistOpen(false);
        s.setLibrarySearchOpen(false);
        pendingGoAt = 0;
        return;
      }

      // Never hijack typing, and ignore browser/OS chords.
      if (isEditableTarget(e.target)) return;
      // A modal that owns the screen owns the keyboard too: without this, `c`
      // pressed with focus outside its inputs stacks the ATProto playlist
      // modal on top of the library one.
      if (s.libraryPlaylistOpen) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // Second key of a `g …` navigation combo.
      if (pendingGoAt && e.timeStamp - pendingGoAt < 1200) {
        pendingGoAt = 0;
        if (e.key === "p") {
          if (s.profile?.handle) {
            e.preventDefault();
            s.navigate({
              to: "/profile/$did",
              params: { did: s.profile.handle },
            });
          }
          return;
        }
        const to = GO_ROUTES[e.key];
        if (to) {
          e.preventDefault();
          s.navigate({ to });
        }
        return;
      }

      // Single-key shortcuts that open the palette scoped to one type.
      const scope = SEARCH_SCOPE_KEYS[e.key];
      if (scope) {
        e.preventDefault();
        s.setSearchScope(scope);
        s.setSearchOpen(true);
        return;
      }

      switch (e.key) {
        case "/":
          e.preventDefault();
          s.setSearchScope("all");
          s.setSearchOpen(true);
          break;
        // Shift+L → quick-search the signed-in user's own library.
        case "L":
          if (s.profile?.handle) {
            e.preventDefault();
            s.setLibrarySearchOpen(true);
          }
          break;
        // Shift+D → the DJ console, opening the library on the way if needed.
        case "D":
          if (djConsoleEnabled(s.profile?.handle)) {
            e.preventDefault();
            const inLibrary = window.location.pathname.startsWith("/library");
            if (inLibrary && s.djOpen) {
              s.setDjOpen(false);
            } else {
              s.setDjOpen(true);
              if (!inLibrary) s.navigate({ to: "/library" });
            }
          }
          break;
        case "c":
          if (s.profile?.handle) {
            e.preventDefault();
            s.setCreatePlaylistOpen(true);
          }
          break;
        case "?":
          e.preventDefault();
          s.setHelpOpen(!s.helpOpen);
          break;
        case "g":
          pendingGoAt = e.timeStamp;
          break;
        case "t":
          e.preventDefault();
          toggleTheme();
          break;
        case "]":
          e.preventDefault();
          announceTheme(s.cycleTheme(1));
          break;
        case "[":
          e.preventDefault();
          announceTheme(s.cycleTheme(-1));
          break;
        // Shift+R → a random theme (Shift+T writes NFC tags here).
        case "R":
          e.preventDefault();
          announceTheme(s.randomTheme());
          break;
        // Shift+T → write what this page is showing to a tag or card. The
        // pages publish their subject (see useWritable); a page with nothing
        // writable leaves this inert rather than acting on a stale one.
        //
        // One key rather than the TUI's two: an armed write here is taken by
        // whichever medium turns up, so a tap and an insert are the same
        // gesture as far as the app is concerned.
        case "T": {
          const w = s.writable;
          if (!w) break;
          e.preventDefault();
          const { payloads, portable } = payloadsForTarget(w.target);
          if (!payloads.length) break;
          s.setNfcWriteTarget({
            payloads,
            label: w.label,
            sublabel: w.sublabel,
            portable,
          });
          break;
        }
        case "\\":
          e.preventDefault();
          s.setPaneHidden(!s.paneHidden);
          break;
        case "f":
          // Nothing to show fullscreen without a track, and the player that
          // hosts the overlay does not render at all in that case.
          if (!s.nowPlaying) break;
          e.preventDefault();
          s.setFullscreenOpen(!s.fullscreenOpen);
          break;
        case "e":
          e.preventDefault();
          s.navigate({ to: "/settings/audio" });
          break;
        case "k":
          if (s.controls) {
            e.preventDefault();
            s.controls.toggle();
          }
          break;
        case "n":
          if (s.controls) {
            e.preventDefault();
            s.controls.next();
          }
          break;
        case "b":
          if (s.controls) {
            e.preventDefault();
            s.controls.previous();
          }
          break;
        case "m":
          if (s.controls) {
            e.preventDefault();
            s.controls.toggleMute();
          }
          break;
        case "ArrowRight":
          if (s.controls) {
            e.preventDefault();
            s.controls.seekBy(10_000);
          }
          break;
        case "ArrowLeft":
          if (s.controls) {
            e.preventDefault();
            s.controls.seekBy(-10_000);
          }
          break;
        case "ArrowUp":
        case "ArrowDown":
          if (s.controls) {
            e.preventDefault();
            const level = s.controls.volumeBy(
              e.key === "ArrowUp" ? 0.05 : -0.05,
            );
            s.announce(
              { message: `Volume: ${Math.round(level * 100)}%` },
              DURATION.short,
            );
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <Modal
      size="auto"
      isOpen={helpOpen}
      onClose={() => setHelpOpen(false)}
      overrides={{
        Root: { style: { zIndex: 1000 } },
        Dialog: {
          style: {
            backgroundColor: "var(--color-background)",
            maxWidth: "640px",
            width: "90vw",
          },
        },
        Close: { style: { color: "var(--color-text-muted)" } },
      }}
    >
      <ModalHeader className="!mx-[24px] !mt-[24px] !mb-[8px]">
        <Title>Keyboard shortcuts</Title>
      </ModalHeader>
      <ModalBody className="!mx-[24px]">
        <Columns>
          {GROUPS.map((group) => (
            <div key={group.title}>
              <GroupTitle>{group.title}</GroupTitle>
              {group.items
                .filter((item) => !item.dj || djEnabled)
                .map((item) => (
                  <Row key={item.label}>
                    <RowLabel>{item.label}</RowLabel>
                    <KeyCombo keys={item.keys} />
                  </Row>
                ))}
            </div>
          ))}
        </Columns>
      </ModalBody>
    </Modal>
  );
}

export default KeyboardShortcuts;
