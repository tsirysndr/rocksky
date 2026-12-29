import { shuffled } from "../../lib/shuffle";
import {
  IconArrowsShuffle,
  IconDots,
  IconDownload,
  IconHeart,
  IconMusic,
  IconPlayerPlay,
  IconPlaylist,
  IconPlus,
  IconSearch,
  IconTrash,
  IconUpload,
  IconUser,
  IconX,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import ContentLoader from "react-content-loader";
import { Link, useNavigate } from "react-router-dom";
import {
  downloadFromNavidrome,
  downloadTracksFromNavidrome,
  fetchNavidromeAlbum,
  fetchNavidromePlaylist,
  coverArtUrlOf,
  type NavidromeAlbum,
  type NavidromeArtist,
  type NavidromeCredentials,
  type NavidromePlaylist,
  type NavidromeSong,
} from "../../api/navidrome";
import type { QueueTrack } from "../../atoms/queue";
import {
  useCreatePlaylistMutation,
  useDeletePlaylistMutation,
  useNavidromeAlbumsQuery,
  useNavidromeArtistsQuery,
  useNavidromeCredentials,
  useNavidromeFavoritesQuery,
  useNavidromePlaylistsQuery,
  useNavidromeTracksQuery,
  useRenamePlaylistMutation,
  songToQueueTrack,
} from "../../hooks/useNavidrome";
import {
  useDeleteAlbumByIdMutation,
  useDeleteUploadByTrackIdMutation,
} from "../../hooks/useUploads";
import { useUploadPlayer } from "../../hooks/useUploadPlayer";
import AddToPlaylistSheet from "../../components/AddToPlaylistSheet";
import Main from "../../layouts/Main";
import { CoverFlowButton } from "./CoverFlow";
import { DjConsoleButton } from "../../components/DjConsole/DjConsoleButton";
import { AutoDjMenuItem, DjDeckMenuItems } from "../../components/DjConsole/DjDeckMenuItems";
import { useInfiniteScrollSentinel } from "../../hooks/useInfiniteScrollSentinel";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}


// ---------------------------------------------------------------------------
// Track row skeleton
// ---------------------------------------------------------------------------

function TrackSkeleton() {
  return (
    <ContentLoader
      width="100%"
      height={60}
      viewBox="0 0 360 60"
      backgroundColor="var(--color-skeleton-background)"
      foregroundColor="var(--color-skeleton-foreground)"
      style={{ display: "block" }}
    >
      <rect x="12" y="10" rx="3" ry="3" width="20" height="12" />
      <rect x="44" y="10" rx="8" ry="8" width="40" height="40" />
      <rect x="96" y="13" rx="4" ry="4" width="140" height="13" />
      <rect x="96" y="34" rx="3" ry="3" width="90" height="10" />
      <rect x="308" y="23" rx="3" ry="3" width="36" height="12" />
    </ContentLoader>
  );
}

// ---------------------------------------------------------------------------
// Bottom action sheet
// ---------------------------------------------------------------------------

function ActionSheet({
  open,
  onClose,
  children,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <>
      <div
        className="fixed inset-0 z-40"
        style={{ backgroundColor: "rgba(0,0,0,0.5)" }}
        onClick={onClose}
      />
      <div
        className="fixed left-0 right-0 bottom-0 z-50 rounded-t-2xl pb-safe"
        style={{ backgroundColor: "var(--color-surface)", borderTop: "1px solid var(--color-border)" }}
      >
        <div className="flex justify-center pt-2 pb-1">
          <div className="w-10 h-1 rounded-full" style={{ backgroundColor: "var(--color-border)" }} />
        </div>
        {children}
        <button
          onClick={onClose}
          className="w-full py-4 text-center border-none bg-transparent cursor-pointer text-sm font-semibold"
          style={{ color: "var(--color-text-muted)", borderTop: "1px solid var(--color-border)" }}
        >
          Cancel
        </button>
      </div>
    </>
  );
}

function SheetItem({
  icon,
  label,
  onClick,
  danger,
  disabled,
}: {
  icon?: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const color = danger ? "var(--color-danger)" : "var(--color-text)";
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="w-full flex items-center gap-3 px-5 py-3.5 border-none bg-transparent cursor-pointer text-left text-sm font-medium disabled:opacity-50"
      style={{ color }}
    >
      {icon && <span style={{ color: danger ? "var(--color-danger)" : "var(--color-text-muted)" }}>{icon}</span>}
      {label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------


const FAVORITES_PAGE = 50;
type Tab = "tracks" | "albums" | "artists" | "playlists" | "favorites";
const TABS: Tab[] = ["tracks", "albums", "artists", "playlists", "favorites"];

// One file per track — there is no favorites id for the server to zip. That is
// a lot of downloads to start by accident, so a large set asks first.
const DOWNLOAD_CONFIRM_THRESHOLD = 5;

function downloadFavorites(creds: NavidromeCredentials, songs: NavidromeSong[]) {
  if (songs.length === 0) return;
  if (
    songs.length > DOWNLOAD_CONFIRM_THRESHOLD &&
    !window.confirm(`Download ${songs.length} favorite tracks as ${songs.length} separate files?`)
  ) {
    return;
  }
  downloadTracksFromNavidrome(creds, songs.map((s) => s.id));
}

export default function LibraryPage() {
  const navigate = useNavigate();
  const { playNow, playNext, playLast, playNextAll, playLastAll } = useUploadPlayer();
  const [tab, setTab] = useState<Tab>("tracks");

  const { data: creds } = useNavidromeCredentials();
  const deleteTrack = useDeleteUploadByTrackIdMutation();
  const deleteAlbum = useDeleteAlbumByIdMutation();
  const createPlaylist = useCreatePlaylistMutation();
  const renamePlaylist = useRenamePlaylistMutation();
  const deletePlaylist = useDeletePlaylistMutation();

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState<string | undefined>(undefined);
  useEffect(() => {
    const trimmed = searchInput.trim();
    const timer = setTimeout(() => setSearchQuery(trimmed || undefined), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Action sheets
  // Which list the open track sheet was raised from. Its "Play" has to queue
  // that list, not whichever one the index happens to land in.
  const [sheetSong, setSheetSong] = useState<NavidromeSong | null>(null);
  const [sheetSongFrom, setSheetSongFrom] = useState<"tracks" | "favorites">("tracks");
  const [sheetAlbum, setSheetAlbum] = useState<NavidromeAlbum | null>(null);
  const [sheetPlaylist, setSheetPlaylist] = useState<NavidromePlaylist | null>(null);
  const [favoritesSheetOpen, setFavoritesSheetOpen] = useState(false);
  const [addToPlaylistSongId, setAddToPlaylistSongId] = useState<string | null>(null);

  const tracksQuery = useNavidromeTracksQuery(searchQuery);
  const albumsQuery = useNavidromeAlbumsQuery(searchQuery);
  const artistsQuery = useNavidromeArtistsQuery(searchQuery);
  const playlistsQuery = useNavidromePlaylistsQuery();
  const favoritesQuery = useNavidromeFavoritesQuery();

  const allSongs: NavidromeSong[] = useMemo(
    () => tracksQuery.data?.pages.flat() ?? [],
    [tracksQuery.data],
  );
  const albums: NavidromeAlbum[] = useMemo(
    () => albumsQuery.data?.pages.flat() ?? [],
    [albumsQuery.data],
  );
  const artists: NavidromeArtist[] = useMemo(
    () => artistsQuery.data ?? [],
    [artistsQuery.data],
  );
  const playlists: NavidromePlaylist[] = useMemo(
    () => playlistsQuery.data ?? [],
    [playlistsQuery.data],
  );

  // getStarred2 takes no query, so the search box filters this tab here instead
  // of server-side — otherwise typing would leave favorites untouched and look
  // broken next to the tabs that do respond.
  const favorites: NavidromeSong[] = useMemo(() => {
    const all = favoritesQuery.data ?? [];
    const q = searchQuery?.toLowerCase();
    if (!q) return all;
    return all.filter((s) =>
      [s.title, s.artist, s.album].some((f) => (f ?? "").toLowerCase().includes(q)),
    );
  }, [favoritesQuery.data, searchQuery]);

  // getStarred2 hands back every favorite at once; reveal them in pages so a
  // few thousand rows (and their artwork) aren't laid out in one go.
  const [favoritesVisible, setFavoritesVisible] = useState(FAVORITES_PAGE);
  const [revealedFor, setRevealedFor] = useState(searchQuery);
  if (revealedFor !== searchQuery) {
    setRevealedFor(searchQuery);
    setFavoritesVisible(FAVORITES_PAGE);
  }
  const favoritesSentinelRef = useInfiniteScrollSentinel(
    favoritesVisible < favorites.length,
    false,
    () => setFavoritesVisible((v) => v + FAVORITES_PAGE),
  );

  const tracksSentinelRef = useInfiniteScrollSentinel(
    tracksQuery.hasNextPage ?? false,
    tracksQuery.isFetchingNextPage,
    tracksQuery.fetchNextPage,
  );
  const albumsSentinelRef = useInfiniteScrollSentinel(
    albumsQuery.hasNextPage ?? false,
    albumsQuery.isFetchingNextPage,
    albumsQuery.fetchNextPage,
  );

  const coverUrl = useCallback(
    (entity?: { coverArtUrl?: string }) => coverArtUrlOf(entity),
    [creds],
  );

  const handleTrackPlay = useCallback(
    (idx: number) => {
      if (!creds) return;
      const queue = allSongs.map((s) => songToQueueTrack(s, creds, coverUrl(s)));
      playNow(queue, idx >= 0 ? idx : 0);
    },
    [allSongs, creds, coverUrl, playNow],
  );

  const fetchAlbumTracks = useCallback(
    async (album: NavidromeAlbum): Promise<QueueTrack[]> => {
      if (!creds) return [];
      const full = await fetchNavidromeAlbum(creds, album.id);
      const art = coverUrl(full ?? album);
      return (full?.song ?? []).map((s) => songToQueueTrack(s, creds, art));
    },
    [creds, coverUrl],
  );

  const fetchPlaylistTracks = useCallback(
    async (playlist: NavidromePlaylist): Promise<QueueTrack[]> => {
      if (!creds) return [];
      const full = await fetchNavidromePlaylist(creds, playlist.id);
      return (full?.entry ?? []).map((s) => songToQueueTrack(s, creds, coverUrl(s)));
    },
    [creds, coverUrl],
  );

  const favoriteTracks = useCallback((): QueueTrack[] => {
    if (!creds) return [];
    return favorites.map((s) => songToQueueTrack(s, creds, coverUrl(s)));
  }, [favorites, creds, coverUrl]);

  const playFavorites = useCallback(
    (shuffle = false, startIndex = 0) => {
      const tracks = favoriteTracks();
      if (!tracks.length) return;
      // No start index when shuffling: there is no chosen track to lead with,
      // and pinning one would leave the queue's head fixed.
      if (shuffle) playNow(shuffled(tracks));
      else playNow(tracks, startIndex);
    },
    [favoriteTracks, playNow],
  );

  const handleCreatePlaylist = useCallback(async () => {
    const name = window.prompt("New playlist name")?.trim();
    if (!name) return;
    await createPlaylist.mutateAsync({ name });
  }, [createPlaylist]);

  // Five labels no longer divide evenly across a phone, so the strip scrolls
  // rather than squeezing "Favorites" and "Playlists" into truncation.
  const tabCls = (t: Tab) =>
    `shrink-0 px-4 py-2.5 text-sm font-semibold border-none cursor-pointer transition-colors ${
      tab === t ? "border-b-2" : ""
    }`;

  const tracksLoading = !creds || tracksQuery.isLoading;

  return (
    <Main>
      <div className="px-4 pt-4 pb-2 flex items-center justify-between">
        <h1 className="text-xl font-bold m-0" style={{ color: "var(--color-text)", fontFamily: "RockfordSansBold" }}>
          My Library
        </h1>
        <div className="flex items-center gap-2">
          <DjConsoleButton />
          <CoverFlowButton />
          <Link
            to="/library/upload"
            className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold no-underline"
            style={{ backgroundColor: "var(--color-menu-hover)", color: "var(--color-text)" }}
          >
            <IconUpload size={14} />
            Upload
          </Link>
        </div>
      </div>

      {/* Search */}
      <div className="px-4 pb-2">
        <div className="relative">
          <span
            className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center"
            style={{ color: "var(--color-text-muted)" }}
          >
            <IconSearch size={15} />
          </span>
          <input
            type="text"
            placeholder="Search your library…"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="w-full box-border py-2 pl-9 pr-9 rounded-xl text-sm outline-none border-none"
            style={{ backgroundColor: "var(--color-menu-hover)", color: "var(--color-text)" }}
          />
          {searchInput && (
            <button
              onClick={() => setSearchInput("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 border-none bg-transparent cursor-pointer rounded-md flex items-center"
              style={{ color: "var(--color-text-muted)" }}
            >
              <IconX size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <style>{`.no-scrollbar::-webkit-scrollbar{display:none}.no-scrollbar{-ms-overflow-style:none;scrollbar-width:none}`}</style>
      <div
        className="flex border-b overflow-x-auto no-scrollbar sticky z-30"
        style={{ borderColor: "var(--color-border)", top: "56px", backgroundColor: "var(--color-background)" }}
      >
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={tabCls(t)}
            style={{
              backgroundColor: "transparent",
              color: tab === t ? "var(--color-primary)" : "var(--color-text-muted)",
              borderColor: tab === t ? "var(--color-primary)" : "transparent",
              borderBottomWidth: tab === t ? "2px" : "0",
              borderBottomStyle: "solid",
            }}
          >
            {t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {/* Tracks tab */}
      {tab === "tracks" && (
        <div>
          {tracksLoading && Array.from({ length: 8 }).map((_, i) => <TrackSkeleton key={i} />)}
          {!tracksLoading && allSongs.length === 0 && (
            <div className="flex flex-col items-center py-20 gap-4 px-4">
              <IconMusic size={48} color="var(--color-text-muted)" />
              <p className="text-center m-0" style={{ color: "var(--color-text-muted)" }}>
                {searchQuery ? `No results for "${searchQuery}"` : "Your library is empty. Upload music to get started."}
              </p>
              {!searchQuery && (
                <Link
                  to="/library/upload"
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold no-underline"
                  style={{ backgroundColor: "var(--color-primary)", color: "var(--color-on-primary)" }}
                >
                  Upload music
                </Link>
              )}
            </div>
          )}
          {allSongs.map((song, idx) => (
            <div
              key={song.id}
              className="flex items-center gap-3 px-4 py-2.5 active:opacity-70"
              style={{ borderBottom: "1px solid var(--color-border)" }}
              onClick={() => handleTrackPlay(idx)}
            >
              <span
                className="w-6 text-right text-xs shrink-0 tabular-nums"
                style={{ color: "var(--color-text-muted)" }}
              >
                {idx + 1}
              </span>
              <div
                className="w-10 h-10 rounded-lg shrink-0 overflow-hidden flex items-center justify-center"
                style={{ backgroundColor: "var(--color-menu-hover)" }}
              >
                {coverUrl(song) ? (
                  <img src={coverUrl(song)!} alt="" className="w-full h-full object-cover" />
                ) : (
                  <IconMusic size={16} color="var(--color-text-muted)" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate m-0" style={{ color: "var(--color-text)" }}>
                  {song.title}
                </p>
                <p className="text-xs truncate m-0" style={{ color: "var(--color-text-muted)" }}>
                  {song.artist}{song.album ? ` — ${song.album}` : ""}
                </p>
              </div>
              <span className="text-xs shrink-0" style={{ color: "var(--color-text-muted)", fontFamily: "var(--font-mono)" }}>
                {formatDuration(song.duration)}
              </span>
              <button
                className="p-1.5 border-none bg-transparent cursor-pointer rounded-lg shrink-0"
                style={{ color: "var(--color-text-muted)" }}
                onClick={(e) => { e.stopPropagation(); setSheetSongFrom("tracks"); setSheetSong(song); }}
              >
                <IconDots size={16} />
              </button>
            </div>
          ))}
          <div ref={tracksSentinelRef} />
          {tracksQuery.isFetchingNextPage && <TrackSkeleton />}
        </div>
      )}

      {/* Albums tab */}
      {tab === "albums" && (
        <div className="px-4 pt-4">
          {(albumsQuery.isLoading || !creds) && (
            <div className="grid grid-cols-2 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <ContentLoader
                  key={i}
                  width="100%"
                  height={180}
                  viewBox="0 0 160 180"
                  backgroundColor="var(--color-skeleton-background)"
                  foregroundColor="var(--color-skeleton-foreground)"
                >
                  <rect x="0" y="0" rx="12" ry="12" width="160" height="140" />
                  <rect x="0" y="148" rx="4" ry="4" width="120" height="13" />
                  <rect x="0" y="167" rx="3" ry="3" width="80" height="10" />
                </ContentLoader>
              ))}
            </div>
          )}
          {!albumsQuery.isLoading && creds && albums.length === 0 && (
            <div className="flex flex-col items-center py-20 gap-3">
              <IconMusic size={48} color="var(--color-text-muted)" />
              <p className="m-0 text-sm" style={{ color: "var(--color-text-muted)" }}>
                {searchQuery ? `No results for "${searchQuery}"` : "No albums yet"}
              </p>
            </div>
          )}
          {creds && albums.length > 0 && (
            <div className="grid grid-cols-2 gap-4 pb-6">
              {albums.map((alb) => {
                const art = coverUrl(alb);
                return (
                  <div
                    key={alb.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/library/album/${alb.id}`)}
                  >
                    <div
                      className="w-full aspect-square rounded-xl overflow-hidden flex items-center justify-center mb-2 relative"
                      style={{ backgroundColor: "var(--color-menu-hover)" }}
                    >
                      {art ? (
                        <img src={art} alt={alb.name} className="w-full h-full object-cover" />
                      ) : (
                        <IconMusic size={40} color="var(--color-text-muted)" />
                      )}
                      <button
                        className="absolute bottom-2 right-2 w-9 h-9 rounded-full border-none flex items-center justify-center cursor-pointer"
                        style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
                        onClick={(e) => { e.stopPropagation(); setSheetAlbum(alb); }}
                      >
                        <IconDots size={16} color="#fff" />
                      </button>
                    </div>
                    <p className="text-sm font-semibold truncate m-0" style={{ color: "var(--color-text)" }}>{alb.name}</p>
                    <p className="text-xs truncate m-0 mt-0.5" style={{ color: "var(--color-text-muted)" }}>{alb.artist}</p>
                  </div>
                );
              })}
            </div>
          )}
          <div ref={albumsSentinelRef} />
        </div>
      )}

      {/* Artists tab */}
      {tab === "artists" && (
        <div className="px-4 pt-4">
          {(artistsQuery.isLoading || !creds) && (
            <div className="grid grid-cols-2 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <ContentLoader
                  key={i}
                  width="100%"
                  height={130}
                  viewBox="0 0 140 130"
                  backgroundColor="var(--color-skeleton-background)"
                  foregroundColor="var(--color-skeleton-foreground)"
                >
                  <circle cx="70" cy="50" r="44" />
                  <rect x="20" y="105" rx="4" ry="4" width="100" height="13" />
                </ContentLoader>
              ))}
            </div>
          )}
          {!artistsQuery.isLoading && creds && artists.length === 0 && (
            <div className="flex flex-col items-center py-20 gap-3">
              <IconUser size={48} color="var(--color-text-muted)" />
              <p className="m-0 text-sm" style={{ color: "var(--color-text-muted)" }}>
                {searchQuery ? `No results for "${searchQuery}"` : "No artists yet"}
              </p>
            </div>
          )}
          {creds && artists.length > 0 && (
            <div className="grid grid-cols-2 gap-4 pb-6">
              {artists.map((art) => (
                <div
                  key={art.id}
                  className="flex flex-col items-center gap-2 cursor-pointer py-2"
                  onClick={() => navigate(`/library/artist/${art.id}`)}
                >
                  <div
                    className="w-16 h-16 rounded-full overflow-hidden shrink-0 flex items-center justify-center text-2xl font-bold"
                    style={{ backgroundColor: "var(--color-menu-hover)", color: "var(--color-text-muted)" }}
                  >
                    {art.artistImageUrl ? (
                      <img src={art.artistImageUrl} alt={art.name} className="w-full h-full object-cover" />
                    ) : (
                      art.name.charAt(0).toUpperCase()
                    )}
                  </div>
                  <p className="text-sm font-semibold text-center truncate m-0 w-full px-2" style={{ color: "var(--color-text)" }}>
                    {art.name}
                  </p>
                  <p className="text-xs text-center m-0" style={{ color: "var(--color-text-muted)" }}>
                    {art.albumCount} album{art.albumCount !== 1 ? "s" : ""}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Playlists tab */}
      {tab === "playlists" && (
        <div className="px-4 pt-4">
          <button
            onClick={handleCreatePlaylist}
            className="w-full flex items-center justify-center gap-2 py-2.5 mb-4 rounded-xl border-none cursor-pointer text-sm font-semibold"
            style={{ backgroundColor: "var(--color-menu-hover)", color: "var(--color-primary)" }}
          >
            <IconPlus size={16} /> New playlist
          </button>
          {(playlistsQuery.isLoading || !creds) && (
            Array.from({ length: 5 }).map((_, i) => <TrackSkeleton key={i} />)
          )}
          {!playlistsQuery.isLoading && creds && playlists.length === 0 && (
            <div className="flex flex-col items-center py-16 gap-3">
              <IconPlaylist size={48} color="var(--color-text-muted)" />
              <p className="m-0 text-sm" style={{ color: "var(--color-text-muted)" }}>No playlists yet</p>
            </div>
          )}
          {creds && playlists.map((pl) => (
            <div
              key={pl.id}
              className="flex items-center gap-3 py-3 active:opacity-70"
              style={{ borderBottom: "1px solid var(--color-border)" }}
              onClick={() => navigate(`/library/playlist/${pl.id}`)}
            >
              <div
                className="w-10 h-10 rounded-lg shrink-0 overflow-hidden flex items-center justify-center"
                style={{ backgroundColor: "var(--color-menu-hover)" }}
              >
                {coverUrl(pl) ? (
                  <img src={coverUrl(pl)!} alt="" className="w-full h-full object-cover" />
                ) : (
                  <IconPlaylist size={18} color="var(--color-text-muted)" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate m-0" style={{ color: "var(--color-text)" }}>{pl.name}</p>
                <p className="text-xs truncate m-0" style={{ color: "var(--color-text-muted)" }}>
                  {pl.songCount} track{pl.songCount !== 1 ? "s" : ""}
                </p>
              </div>
              <button
                className="p-1.5 border-none bg-transparent cursor-pointer rounded-lg shrink-0"
                style={{ color: "var(--color-text-muted)" }}
                onClick={(e) => { e.stopPropagation(); setSheetPlaylist(pl); }}
              >
                <IconDots size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Favorites tab */}
      {tab === "favorites" && (
        <div>
          {(favoritesQuery.isLoading || !creds) &&
            Array.from({ length: 8 }).map((_, i) => <TrackSkeleton key={i} />)}
          {!favoritesQuery.isLoading && creds && favorites.length === 0 && (
            <div className="flex flex-col items-center py-20 gap-3 px-4">
              <IconHeart size={48} color="var(--color-text-muted)" />
              {/* Loves on tracks with no uploaded file are left out by the
                  server, so "you have none" and "none of yours are here" look
                  the same — say which. */}
              <p className="text-center m-0 text-sm" style={{ color: "var(--color-text-muted)" }}>
                {searchQuery
                  ? `No favorites match "${searchQuery}"`
                  : "Tracks you love that are in your library show up here"}
              </p>
            </div>
          )}
          {creds && favorites.length > 0 && (
            <>
              <div className="flex items-center gap-3 px-4 py-3">
                <button
                  onClick={() => playFavorites()}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-full border-none cursor-pointer text-sm font-semibold"
                  style={{ backgroundColor: "var(--color-text)", color: "var(--color-background)" }}
                >
                  <IconPlayerPlay size={15} /> Play
                </button>
                <button
                  onClick={() => playFavorites(true)}
                  className="flex items-center gap-2 px-3 py-2.5 border-none bg-transparent cursor-pointer text-sm font-semibold"
                  style={{ color: "var(--color-text-muted)" }}
                >
                  <IconArrowsShuffle size={15} /> Shuffle
                </button>
                <button
                  onClick={() => setFavoritesSheetOpen(true)}
                  aria-label="Favorites actions"
                  className="ml-auto p-1.5 border-none bg-transparent cursor-pointer rounded-lg"
                  style={{ color: "var(--color-text-muted)" }}
                >
                  <IconDots size={18} />
                </button>
              </div>
              {favorites.slice(0, favoritesVisible).map((song, idx) => (
                <div
                  key={song.id}
                  className="flex items-center gap-3 px-4 py-2.5 active:opacity-70"
                  style={{ borderBottom: "1px solid var(--color-border)" }}
                  onClick={() => playFavorites(false, idx)}
                >
                  <span
                    className="w-6 text-right text-xs shrink-0 tabular-nums"
                    style={{ color: "var(--color-text-muted)" }}
                  >
                    {idx + 1}
                  </span>
                  <div
                    className="w-10 h-10 rounded-lg shrink-0 overflow-hidden flex items-center justify-center"
                    style={{ backgroundColor: "var(--color-menu-hover)" }}
                  >
                    {coverUrl(song) ? (
                      <img src={coverUrl(song)!} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                    ) : (
                      <IconMusic size={16} color="var(--color-text-muted)" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate m-0" style={{ color: "var(--color-text)" }}>
                      {song.title}
                    </p>
                    <p className="text-xs truncate m-0" style={{ color: "var(--color-text-muted)" }}>
                      {song.artist}{song.album ? ` — ${song.album}` : ""}
                    </p>
                  </div>
                  <span className="text-xs shrink-0" style={{ color: "var(--color-text-muted)", fontFamily: "var(--font-mono)" }}>
                    {formatDuration(song.duration)}
                  </span>
                  <button
                    className="p-1.5 border-none bg-transparent cursor-pointer rounded-lg shrink-0"
                    style={{ color: "var(--color-text-muted)" }}
                    onClick={(e) => { e.stopPropagation(); setSheetSongFrom("favorites"); setSheetSong(song); }}
                  >
                    <IconDots size={16} />
                  </button>
                </div>
              ))}
              <div ref={favoritesSentinelRef} />
            </>
          )}
        </div>
      )}

      {/* Favorites action sheet */}
      <ActionSheet open={favoritesSheetOpen} onClose={() => setFavoritesSheetOpen(false)}>
        {creds && (
          <>
            <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: "1px solid var(--color-border)" }}>
              <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 flex items-center justify-center" style={{ backgroundColor: "var(--color-menu-hover)" }}>
                <IconHeart size={18} color="var(--color-text-muted)" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate m-0" style={{ color: "var(--color-text)" }}>Favorites</p>
                <p className="text-xs truncate m-0" style={{ color: "var(--color-text-muted)" }}>
                  {favorites.length} track{favorites.length !== 1 ? "s" : ""}
                </p>
              </div>
            </div>
            <SheetItem icon={<IconPlayerPlay size={16} />} label="Play" onClick={() => { playFavorites(); setFavoritesSheetOpen(false); }} />
            <SheetItem icon={<IconArrowsShuffle size={16} />} label="Shuffle" onClick={() => { playFavorites(true); setFavoritesSheetOpen(false); }} />
            <AutoDjMenuItem tracks={() => favoriteTracks()} onDone={() => setFavoritesSheetOpen(false)} />
            <SheetItem label="Play next" onClick={() => { playNextAll(favoriteTracks()); setFavoritesSheetOpen(false); }} />
            <SheetItem label="Play last" onClick={() => { playLastAll(favoriteTracks()); setFavoritesSheetOpen(false); }} />
            <SheetItem label="Insert shuffled" onClick={() => { playNextAll(shuffled(favoriteTracks())); setFavoritesSheetOpen(false); }} />
            <SheetItem label="Insert last shuffled" onClick={() => { playLastAll(shuffled(favoriteTracks())); setFavoritesSheetOpen(false); }} />
            <SheetItem icon={<IconDownload size={16} />} label="Download" onClick={() => { downloadFavorites(creds, favorites); setFavoritesSheetOpen(false); }} />
          </>
        )}
      </ActionSheet>

      {/* Track action sheet */}
      <ActionSheet open={!!sheetSong} onClose={() => setSheetSong(null)}>
        {sheetSong && creds && (
          <>
            <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: "1px solid var(--color-border)" }}>
              <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 flex items-center justify-center" style={{ backgroundColor: "var(--color-menu-hover)" }}>
                {coverUrl(sheetSong)
                  ? <img src={coverUrl(sheetSong)!} alt="" className="w-full h-full object-cover" />
                  : <IconMusic size={16} color="var(--color-text-muted)" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate m-0" style={{ color: "var(--color-text)" }}>{sheetSong.title}</p>
                <p className="text-xs truncate m-0" style={{ color: "var(--color-text-muted)" }}>{sheetSong.artist}</p>
              </div>
            </div>
            <SheetItem
              icon={<IconPlayerPlay size={16} />}
              label="Play"
              onClick={() => {
                if (sheetSongFrom === "favorites") {
                  playFavorites(false, favorites.findIndex((s) => s.id === sheetSong.id));
                } else {
                  handleTrackPlay(allSongs.findIndex((s) => s.id === sheetSong.id));
                }
                setSheetSong(null);
              }}
            />
            <SheetItem label="Play next" onClick={() => { playNext(songToQueueTrack(sheetSong, creds, coverUrl(sheetSong))); setSheetSong(null); }} />
            <SheetItem label="Add to queue" onClick={() => { playLast(songToQueueTrack(sheetSong, creds, coverUrl(sheetSong))); setSheetSong(null); }} />
            <DjDeckMenuItems track={songToQueueTrack(sheetSong, creds, coverUrl(sheetSong))} onDone={() => setSheetSong(null)} />
            <SheetItem icon={<IconPlaylist size={16} />} label="Add to playlist" onClick={() => { setAddToPlaylistSongId(sheetSong.id); setSheetSong(null); }} />
            <SheetItem icon={<IconDownload size={16} />} label="Download" onClick={() => { downloadFromNavidrome(creds, sheetSong.id); setSheetSong(null); }} />
            {sheetSong.albumId && (
              <SheetItem label="Go to album" onClick={() => { navigate(`/library/album/${sheetSong.albumId}`); setSheetSong(null); }} />
            )}
            {sheetSong.artistId && (
              <SheetItem label="Go to artist" onClick={() => { navigate(`/library/artist/${sheetSong.artistId}`); setSheetSong(null); }} />
            )}
            <SheetItem
              icon={<IconTrash size={16} />}
              label="Delete track"
              danger
              disabled={deleteTrack.isPending}
              onClick={() => {
                if (!window.confirm(`Delete "${sheetSong.title}" from your library? This cannot be undone.`)) return;
                deleteTrack.mutate(sheetSong.id);
                setSheetSong(null);
              }}
            />
          </>
        )}
      </ActionSheet>

      {/* Album action sheet */}
      <ActionSheet open={!!sheetAlbum} onClose={() => setSheetAlbum(null)}>
        {sheetAlbum && (
          <>
            <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: "1px solid var(--color-border)" }}>
              <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 flex items-center justify-center" style={{ backgroundColor: "var(--color-menu-hover)" }}>
                {coverUrl(sheetAlbum)
                  ? <img src={coverUrl(sheetAlbum)!} alt="" className="w-full h-full object-cover" />
                  : <IconMusic size={16} color="var(--color-text-muted)" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate m-0" style={{ color: "var(--color-text)" }}>{sheetAlbum.name}</p>
                <p className="text-xs truncate m-0" style={{ color: "var(--color-text-muted)" }}>{sheetAlbum.artist}</p>
              </div>
            </div>
            <SheetItem icon={<IconPlayerPlay size={16} />} label="Play" onClick={async () => { const t = await fetchAlbumTracks(sheetAlbum); playNow(t); setSheetAlbum(null); }} />
            <SheetItem icon={<IconArrowsShuffle size={16} />} label="Shuffle" onClick={async () => { const t = await fetchAlbumTracks(sheetAlbum); playNow(shuffled(t)); setSheetAlbum(null); }} />
            <AutoDjMenuItem tracks={() => fetchAlbumTracks(sheetAlbum)} onDone={() => setSheetAlbum(null)} />
            <SheetItem label="Play next" onClick={async () => { const t = await fetchAlbumTracks(sheetAlbum); playNextAll(t); setSheetAlbum(null); }} />
            <SheetItem label="Add to queue" onClick={async () => { const t = await fetchAlbumTracks(sheetAlbum); playLastAll(t); setSheetAlbum(null); }} />
            <SheetItem label="Insert shuffled" onClick={async () => { const t = await fetchAlbumTracks(sheetAlbum); playNextAll(shuffled(t)); setSheetAlbum(null); }} />
            <SheetItem label="Insert last shuffled" onClick={async () => { const t = await fetchAlbumTracks(sheetAlbum); playLastAll(shuffled(t)); setSheetAlbum(null); }} />
            {creds && (
              <SheetItem icon={<IconDownload size={16} />} label="Download album" onClick={() => { downloadFromNavidrome(creds, sheetAlbum.id); setSheetAlbum(null); }} />
            )}
            {sheetAlbum.artistId && (
              <SheetItem label="Go to artist" onClick={() => { navigate(`/library/artist/${sheetAlbum.artistId}`); setSheetAlbum(null); }} />
            )}
            <SheetItem
              icon={<IconTrash size={16} />}
              label="Delete album"
              danger
              disabled={deleteAlbum.isPending}
              onClick={() => {
                if (!window.confirm(`Delete every track from "${sheetAlbum.name}" by ${sheetAlbum.artist}? This cannot be undone.`)) return;
                deleteAlbum.mutate(sheetAlbum.id);
                setSheetAlbum(null);
              }}
            />
          </>
        )}
      </ActionSheet>

      {/* Playlist action sheet */}
      <ActionSheet open={!!sheetPlaylist} onClose={() => setSheetPlaylist(null)}>
        {sheetPlaylist && (
          <>
            <div className="flex items-center gap-3 px-5 py-4" style={{ borderBottom: "1px solid var(--color-border)" }}>
              <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 flex items-center justify-center" style={{ backgroundColor: "var(--color-menu-hover)" }}>
                <IconPlaylist size={18} color="var(--color-text-muted)" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate m-0" style={{ color: "var(--color-text)" }}>{sheetPlaylist.name}</p>
                <p className="text-xs truncate m-0" style={{ color: "var(--color-text-muted)" }}>{sheetPlaylist.songCount} tracks</p>
              </div>
            </div>
            <SheetItem icon={<IconPlayerPlay size={16} />} label="Play" onClick={async () => { const t = await fetchPlaylistTracks(sheetPlaylist); playNow(t); setSheetPlaylist(null); }} />
            <SheetItem icon={<IconArrowsShuffle size={16} />} label="Shuffle" onClick={async () => { const t = await fetchPlaylistTracks(sheetPlaylist); playNow(shuffled(t)); setSheetPlaylist(null); }} />
            <AutoDjMenuItem tracks={() => fetchPlaylistTracks(sheetPlaylist)} onDone={() => setSheetPlaylist(null)} />
            <SheetItem label="Play next" onClick={async () => { const t = await fetchPlaylistTracks(sheetPlaylist); playNextAll(t); setSheetPlaylist(null); }} />
            <SheetItem label="Add to queue" onClick={async () => { const t = await fetchPlaylistTracks(sheetPlaylist); playLastAll(t); setSheetPlaylist(null); }} />
            <SheetItem label="Insert shuffled" onClick={async () => { const t = await fetchPlaylistTracks(sheetPlaylist); playNextAll(shuffled(t)); setSheetPlaylist(null); }} />
            <SheetItem label="Insert last shuffled" onClick={async () => { const t = await fetchPlaylistTracks(sheetPlaylist); playLastAll(shuffled(t)); setSheetPlaylist(null); }} />
            {creds && (
              <SheetItem icon={<IconDownload size={16} />} label="Download playlist" onClick={() => { downloadFromNavidrome(creds, sheetPlaylist.id); setSheetPlaylist(null); }} />
            )}
            <SheetItem
              label="Rename"
              onClick={async () => {
                const name = window.prompt("Rename playlist", sheetPlaylist.name)?.trim();
                if (name && name !== sheetPlaylist.name) await renamePlaylist.mutateAsync({ id: sheetPlaylist.id, name });
                setSheetPlaylist(null);
              }}
            />
            <SheetItem
              icon={<IconTrash size={16} />}
              label="Delete playlist"
              danger
              disabled={deletePlaylist.isPending}
              onClick={() => {
                if (!window.confirm(`Delete playlist "${sheetPlaylist.name}"? This cannot be undone.`)) return;
                deletePlaylist.mutate(sheetPlaylist.id);
                setSheetPlaylist(null);
              }}
            />
          </>
        )}
      </ActionSheet>

      {/* Add-to-playlist sheet */}
      <AddToPlaylistSheet
        open={!!addToPlaylistSongId}
        songId={addToPlaylistSongId}
        onClose={() => setAddToPlaylistSongId(null)}
      />
    </Main>
  );
}
