import { createRootRoute, Outlet } from "@tanstack/react-router";
import { useAtomValue } from "jotai";
import * as React from "react";
import { themeAtom } from "../atoms/theme";
import { applyTheme, resolveTheme } from "../themes";
import AddToLibraryPlaylistPalette from "../components/AddToLibraryPlaylistPalette";
import AddToPlaylistPalette from "../components/AddToPlaylistPalette";
import CreatePlaylistModal from "../components/CreatePlaylistModal";
import KeyboardShortcuts from "../components/KeyboardShortcuts";
import GlobalCoverFlow from "../components/GlobalCoverFlow";
import LibraryPlaylistModal from "../components/LibraryPlaylistModal";
import LibraryPrefetch from "../components/LibraryPrefetch";
import ShortcutsButton from "../components/ShortcutsButton";
import DjConsole from "../components/DjConsole/DjConsole";
import StickyPlayer from "../components/StickyPlayer";
import LibrarySearchModal from "../layouts/Search/LibrarySearchModal";
import SearchModal from "../layouts/Search/SearchModal";
import { useLiveScrobbleUpdates } from "../hooks/useLiveScrobbleUpdates";
import { useThemeSync } from "../hooks/useThemeSync";

export const Route = createRootRoute({
  component: RootComponent,
});

function RootComponent() {
  useLiveScrobbleUpdates();
  useThemeSync();
  const { themeId } = useAtomValue(themeAtom);

  // Variables go on <html>, so baseui's portals (mounted on document.body,
  // outside #root) and the overscroll area are themed too.
  React.useEffect(() => {
    applyTheme(resolveTheme(themeId));
  }, [themeId]);

  return (
    <React.Fragment>
      <Outlet />
      <DjConsole />
      <StickyPlayer />
      <KeyboardShortcuts />
      <GlobalCoverFlow />
      <ShortcutsButton />
      <SearchModal />
      <LibrarySearchModal />
      <CreatePlaylistModal />
      <LibraryPlaylistModal />
      <AddToPlaylistPalette />
      <AddToLibraryPlaylistPalette />
      <LibraryPrefetch />
    </React.Fragment>
  );
}
