import styled from "@emotion/styled";
import {
  IconArrowLeft,
  IconArrowsShuffle,
  IconSparkles,
  IconDots,
  IconDownload,
  IconMusic,
  IconPlayerPlay,
  IconPlaylist,
  IconPlus,
} from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  coverArtUrlOf,
  downloadFromNavidrome,
  type NavidromeCredentials,
  type NavidromePlaylist,
  type NavidromeSong,
} from "../../api/navidrome";
import {
  addLibrarySongsTargetAtom,
  editingLibraryPlaylistAtom,
  libraryPlaylistModalOpenAtom,
} from "../../atoms/libraryPlaylist";
import type { QueueTrack } from "../../atoms/queue";
import { AddToPlaylistMenu } from "../../components/AddToPlaylistMenu";
import { DjDeckMenuItems } from "../../components/DjConsole/DjDeckMenuItems";
import { useAutoDj } from "../../components/DjConsole/useAutoDj";
import { DropdownPortal } from "../../components/DropdownPortal";
import PlaylistSearch from "../../components/PlaylistSearch";
import TrackAnalysis, {
  KeyEdge,
} from "../../components/TrackAnalysis/TrackAnalysis";
import TrackArtMosaic from "../../components/TrackArtMosaic";
import { WriteToNfcMenuItem } from "../../components/WriteToNfcMenuItem";
import {
  songToQueueTrack,
  useDeletePlaylistMutation,
  useNavidromeCredentials,
  useNavidromePlaylistQuery,
  useRemoveTrackFromPlaylistMutation,
} from "../../hooks/useNavidrome";
import { useUploadPlayer } from "../../hooks/useUploadPlayer";
import { useWritable } from "../../hooks/useWritable";
import Main from "../../layouts/Main";
import { shuffled } from "../../lib/shuffle";
import { Route } from "../../routes/library/playlist/$id";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDuration(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function formatTotalSecs(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h} hr ${m} min`;
  return `${m} min`;
}

// ---------------------------------------------------------------------------
// Styled components
// ---------------------------------------------------------------------------

const Page = styled.div`
  html.dj-console-open & { margin-top: 0; }
  margin-top: 70px;
  margin-bottom: 150px;
`;

const BackBtn = styled.button`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px 6px 8px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.875rem;
  font-family: RockfordSansMedium;
  cursor: pointer;
  border-radius: 10px;
  margin-bottom: 24px;
  &:hover { background: var(--color-menu-hover); color: var(--color-text); }
`;

const Header = styled.div`
  display: flex;
  gap: 24px;
  align-items: flex-end;
  margin-bottom: 32px;
`;

const Cover = styled.div`
  width: 160px;
  height: 160px;
  border-radius: 16px;
  background: var(--color-menu-hover);
  flex-shrink: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8px 32px rgba(0,0,0,0.12);
`;

const Meta = styled.div`
  flex: 1;
  min-width: 0;
`;

const Name = styled.h1`
  margin: 0 0 8px;
  font-size: 1.75rem;
  font-family: RockfordSansBold;
  color: var(--color-text);
`;

const Stats = styled.p`
  margin: 0 0 16px;
  font-size: 0.8125rem;
  color: var(--color-text-muted);
`;

const PlayButtons = styled.div`
  display: flex;
  align-items: center;
  gap: 12px;
`;

const PlayBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 22px;
  border: none;
  background: var(--color-text);
  color: var(--color-background);
  font-size: 0.875rem;
  font-family: RockfordSansMedium;
  border-radius: 999px;
  cursor: pointer;
  &:hover { opacity: 0.85; }
  &:disabled { opacity: 0.4; cursor: default; }
`;

const ShuffleBtn = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 10px 4px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  font-size: 0.875rem;
  font-family: RockfordSansMedium;
  cursor: pointer;
  &:hover { color: var(--color-text); }
  &:disabled { opacity: 0.4; cursor: default; }
`;

const TrackList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 2px;
`;

const TrackRow = styled.div`
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px 10px 0;
  border-radius: 12px;
  cursor: pointer;
  &:hover { background: var(--color-menu-hover); }
  & .track-actions { opacity: 0; }
  &:hover .track-actions { opacity: 1; }
`;

const TrackNum = styled.span`
  width: 28px;
  text-align: right;
  font-size: 0.8125rem;
  color: var(--color-text-muted);
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
`;

const ArtworkBox = styled.div`
  width: 40px;
  height: 40px;
  border-radius: 8px;
  background: var(--color-menu-hover);
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
`;

const TrackInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const TrackTitle = styled.p`
  margin: 0;
  font-size: 0.875rem;
  font-family: RockfordSansMedium;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--color-text);
`;

const TrackMeta = styled.p`
  margin: 0;
  font-size: 0.75rem;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const Duration = styled.span`
  font-size: 0.75rem;
  color: var(--color-text-muted);
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
  font-family: var(--font-mono);
`;

const MenuWrap = styled.div`
  position: relative;
  flex-shrink: 0;
`;

const MenuBtn = styled.button`
  padding: 5px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  display: flex;
  align-items: center;
  cursor: pointer;
  &:hover { background: var(--color-menu-hover); color: var(--color-text); }
`;

const MenuHeader = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px 8px;
`;

const MenuHeaderArt = styled.div`
  width: 38px;
  height: 38px;
  border-radius: 6px;
  background: var(--color-menu-hover);
  flex-shrink: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
`;

const MenuHeaderTitle = styled.p`
  margin: 0;
  font-size: 0.8125rem;
  font-family: RockfordSansMedium;
  color: var(--color-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const MenuHeaderArtist = styled.p`
  margin: 2px 0 0;
  font-size: 0.725rem;
  color: var(--color-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

const MenuDivider = styled.div`
  height: 1px;
  background: var(--color-menu-hover);
  margin: 2px 0;
`;

const MenuItem = styled.button`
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
  &:hover { background: var(--color-menu-hover); }
`;

const DangerMenuItem = styled(MenuItem)`
  color: var(--color-danger);
  &:hover { background: color-mix(in srgb, var(--color-danger) 12%, transparent); }
`;

const Empty = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 80px 0;
  color: var(--color-text-muted);
`;

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------

const shimmer = `
  @keyframes shimmer {
    0% { background-position: -400px 0; }
    100% { background-position: 400px 0; }
  }
`;

const Shimmer = styled.div`
  ${shimmer}
  background: linear-gradient(
    90deg,
    var(--color-skeleton-background) 25%,
    var(--color-skeleton-foreground) 50%,
    var(--color-skeleton-background) 75%
  );
  background-size: 800px 100%;
  animation: shimmer 1.4s infinite linear;
  border-radius: 6px;
  flex-shrink: 0;
`;

const TrackRowSkeletonWrap = styled.div`
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 12px 10px 0;
`;

const TrackInfoSkeleton = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
`;

/**
 * Placeholder for the whole page, laid out to match what replaces it — same
 * cover box, same header block, same track rows — so nothing shifts when the
 * playlist arrives.
 */
function PlaylistSkeleton() {
  // Vary the widths so the rows don't read as mechanically identical.
  const widths: Array<[string, string]> = [
    ["55%", "35%"],
    ["70%", "40%"],
    ["48%", "30%"],
    ["62%", "38%"],
    ["50%", "32%"],
    ["68%", "42%"],
    ["58%", "34%"],
    ["52%", "36%"],
  ];
  return (
    <>
      <Header>
        <Shimmer style={{ width: 160, height: 160, borderRadius: 16 }} />
        <Meta>
          <Shimmer style={{ width: "45%", height: 30, marginBottom: 12 }} />
          <Shimmer style={{ width: "25%", height: 13, marginBottom: 20 }} />
          <div style={{ display: "flex", gap: 12 }}>
            <Shimmer style={{ width: 108, height: 38, borderRadius: 999 }} />
            <Shimmer style={{ width: 118, height: 38, borderRadius: 999 }} />
            <Shimmer style={{ width: 124, height: 38, borderRadius: 999 }} />
          </div>
        </Meta>
      </Header>
      <TrackList>
        {widths.map(([t, m], i) => (
          <TrackRowSkeletonWrap key={`${t}-${i}`}>
            <Shimmer style={{ width: 12, height: 14, borderRadius: 3 }} />
            <Shimmer style={{ width: 40, height: 40, borderRadius: 8 }} />
            <TrackInfoSkeleton>
              <Shimmer style={{ width: t, height: 14 }} />
              <Shimmer style={{ width: m, height: 12 }} />
            </TrackInfoSkeleton>
            <Shimmer style={{ width: 32, height: 14 }} />
          </TrackRowSkeletonWrap>
        ))}
      </TrackList>
    </>
  );
}

// ---------------------------------------------------------------------------
// TrackContextMenu
// ---------------------------------------------------------------------------

function TrackContextMenu({
  song,
  index,
  albumArt,
  anchorEl,
  creds,
  onPlay,
  onPlayNext,
  onPlayLast,
  onRemove,
  onClose,
}: {
  song: NavidromeSong;
  index: number;
  albumArt: string | null;
  anchorEl: HTMLElement | null;
  creds: NavidromeCredentials;
  onPlay: () => void;
  onPlayNext: (t: QueueTrack) => void;
  onPlayLast: (t: QueueTrack) => void;
  onRemove: (index: number) => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const menuRef = useRef<HTMLDivElement>(null);
  const track = songToQueueTrack(song, creds, albumArt);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node))
        onClose();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  return (
    <DropdownPortal anchorEl={anchorEl} menuRef={menuRef}>
      <MenuHeader>
        <MenuHeaderArt>
          {albumArt ? (
            <img
              src={albumArt}
              alt=""
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <IconMusic size={16} color="var(--color-text-muted)" />
          )}
        </MenuHeaderArt>
        <div style={{ flex: 1, minWidth: 0 }}>
          <MenuHeaderTitle>{song.title}</MenuHeaderTitle>
          <MenuHeaderArtist>{song.artist}</MenuHeaderArtist>
        </div>
      </MenuHeader>
      <MenuDivider />
      <MenuItem
        onClick={(e) => {
          e.stopPropagation();
          onPlay();
          onClose();
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <IconPlayerPlay size={14} /> Play
        </span>
      </MenuItem>
      <MenuItem
        onClick={(e) => {
          e.stopPropagation();
          onPlayNext(track);
          onClose();
        }}
      >
        Play next
      </MenuItem>
      <MenuItem
        onClick={(e) => {
          e.stopPropagation();
          onPlayLast(track);
          onClose();
        }}
      >
        Add to queue
      </MenuItem>
      <MenuDivider />
      <MenuItem
        onClick={(e) => {
          e.stopPropagation();
          downloadFromNavidrome(creds, song.id);
          onClose();
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <IconDownload size={14} /> Download
        </span>
      </MenuItem>
      <MenuDivider />
      <AddToPlaylistMenu songId={song.id} title={song.title} onDone={onClose} />
      <DjDeckMenuItems track={track} onDone={onClose} />
      {song.artistId && (
        <>
          <MenuDivider />
          <MenuItem
            onClick={(e) => {
              e.stopPropagation();
              navigate({
                to: "/library/artist/$id",
                params: { id: song.artistId! },
              });
              onClose();
            }}
          >
            Go to artist
          </MenuItem>
        </>
      )}
      {song.albumId && (
        <MenuItem
          onClick={(e) => {
            e.stopPropagation();
            navigate({
              to: "/library/album/$id",
              params: { id: song.albumId! },
            });
            onClose();
          }}
        >
          Go to album
        </MenuItem>
      )}
      <MenuDivider />
      <DangerMenuItem
        onClick={(e) => {
          e.stopPropagation();
          onRemove(index);
          onClose();
        }}
      >
        Remove from playlist
      </DangerMenuItem>
    </DropdownPortal>
  );
}

// ---------------------------------------------------------------------------
// PlaylistMenu
// ---------------------------------------------------------------------------

function PlaylistMenu({
  playlist,
  anchorEl,
  creds,
  onAddSongs,
  onRename,
  onDelete,
  onClose,
}: {
  playlist: NavidromePlaylist;
  anchorEl: HTMLElement | null;
  creds: NavidromeCredentials;
  onAddSongs: () => void;
  onRename: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const { playNextAll, playLastAll } = useUploadPlayer();
  const autoDj = useAutoDj();

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node))
        onClose();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  const tracks = () =>
    (playlist.entry ?? []).map((s) =>
      songToQueueTrack(s, creds, s.coverArt ? coverArtUrlOf(s) : null),
    );

  return (
    <DropdownPortal anchorEl={anchorEl} menuRef={menuRef}>
      <MenuItem
        onClick={(e) => {
          e.stopPropagation();
          playNextAll(tracks());
          onClose();
        }}
      >
        Play next
      </MenuItem>
      <MenuItem
        onClick={(e) => {
          e.stopPropagation();
          playLastAll(tracks());
          onClose();
        }}
      >
        Play last
      </MenuItem>
      <MenuItem
        onClick={(e) => {
          e.stopPropagation();
          playNextAll(shuffled(tracks()));
          onClose();
        }}
      >
        Insert shuffled
      </MenuItem>
      <MenuItem
        onClick={(e) => {
          e.stopPropagation();
          playLastAll(shuffled(tracks()));
          onClose();
        }}
      >
        Insert last shuffled
      </MenuItem>
      <MenuDivider />
      <MenuItem
        onClick={(e) => {
          e.stopPropagation();
          void autoDj(tracks());
          onClose();
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <IconSparkles size={14} /> Auto DJ
        </span>
      </MenuItem>
      <MenuDivider />
      <MenuItem
        onClick={(e) => {
          e.stopPropagation();
          onAddSongs();
          onClose();
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <IconPlus size={14} /> Add songs
        </span>
      </MenuItem>
      <MenuItem
        onClick={(e) => {
          e.stopPropagation();
          downloadFromNavidrome(creds, playlist.id);
          onClose();
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <IconDownload size={14} /> Download
        </span>
      </MenuItem>
      <WriteToNfcMenuItem
        target={{ kind: "playlist", id: playlist.id, uri: playlist.uri }}
        label={playlist.name}
        sublabel={`${playlist.songCount} tracks`}
        onDone={onClose}
      />
      <MenuItem
        onClick={(e) => {
          e.stopPropagation();
          onRename();
          onClose();
        }}
      >
        Rename
      </MenuItem>
      <MenuDivider />
      <DangerMenuItem
        onClick={(e) => {
          e.stopPropagation();
          if (
            !window.confirm(
              `Delete playlist "${playlist.name}"? This cannot be undone.`,
            )
          )
            return;
          onDelete();
          onClose();
        }}
      >
        Delete playlist
      </DangerMenuItem>
    </DropdownPortal>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function LibraryPlaylist() {
  const navigate = useNavigate();
  const { id } = Route.useParams();
  const { data: creds } = useNavidromeCredentials();
  const { playNow, playNext, playLast } = useUploadPlayer();
  const { data: playlist, isLoading } = useNavidromePlaylistQuery(id);
  const removeTrack = useRemoveTrackFromPlaylistMutation();
  const deletePlaylist = useDeletePlaylistMutation();
  const setPlaylistModalOpen = useSetAtom(libraryPlaylistModalOpenAtom);
  const setEditingPlaylist = useSetAtom(editingLibraryPlaylistAtom);
  const setAddSongsTarget = useSetAtom(addLibrarySongsTargetAtom);

  // What Shift+T writes on this page.
  useWritable(
    playlist?.id
      ? {
          target: { kind: "playlist", id: playlist.id, uri: playlist.uri },
          label: playlist.name,
          sublabel: `${playlist.songCount} tracks`,
        }
      : null,
  );

  const [openMenuIdx, setOpenMenuIdx] = useState<number | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [filter, setFilter] = useState("");
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [playlistMenuOpen, setPlaylistMenuOpen] = useState(false);
  const [playlistMenuAnchor, setPlaylistMenuAnchor] =
    useState<HTMLElement | null>(null);

  const songs: NavidromeSong[] = useMemo(
    () => playlist?.entry ?? [],
    [playlist],
  );
  // `||`, not `??`: navidrome used to hardcode duration to 0, so a deployment
  // that predates the real sum would otherwise render "0 min" forever. Both
  // sides are 0 for an empty playlist anyway.
  const totalDuration =
    playlist?.duration || songs.reduce((sum, s) => sum + s.duration, 0);

  const coverUrl = useCallback(
    (entity?: { coverArtUrl?: string }) => coverArtUrlOf(entity),
    [creds],
  );

  // Built from the entries rather than the playlist's `trackArts`: they're
  // already loaded here, and this way the mosaic uses the same cover URLs as
  // the rows below it.
  const mosaicArts = useMemo(() => {
    const seen = new Set<string>();
    const arts: string[] = [];
    for (const song of songs) {
      const url = coverUrl(song);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      arts.push(url);
      if (arts.length === 4) break;
    }
    return arts;
  }, [songs, coverUrl]);

  const visibleSongs = useMemo(() => {
    const rows = songs.map((song, idx) => ({ song, idx }));
    const q = filter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(({ song }) =>
      [song.title, song.artist, song.album].some((f) =>
        (f ?? "").toLowerCase().includes(q),
      ),
    );
  }, [songs, filter]);

  const openRenamePlaylist = useCallback(() => {
    if (!playlist) return;
    setAddSongsTarget(null);
    setEditingPlaylist({
      id: playlist.id,
      name: playlist.name,
      description: playlist.comment,
    });
    setPlaylistModalOpen(true);
  }, [playlist, setAddSongsTarget, setEditingPlaylist, setPlaylistModalOpen]);

  const openAddSongs = useCallback(() => {
    setEditingPlaylist(null);
    setAddSongsTarget({ id, name: playlist?.name ?? "" });
    setPlaylistModalOpen(true);
  }, [
    id,
    playlist?.name,
    setEditingPlaylist,
    setAddSongsTarget,
    setPlaylistModalOpen,
  ]);

  const queue = useCallback(
    (): QueueTrack[] =>
      creds ? songs.map((s) => songToQueueTrack(s, creds, coverUrl(s))) : [],
    [creds, songs, coverUrl],
  );

  const handlePlay = useCallback(() => playNow(queue()), [queue, playNow]);
  const handleShuffle = useCallback(
    () => playNow(shuffled(queue())),
    [queue, playNow],
  );
  const handleTrackPlay = useCallback(
    (idx: number) => playNow(queue(), idx),
    [queue, playNow],
  );

  if (isLoading || !creds || !playlist) {
    return (
      <Main>
        <Page>
          <BackBtn onClick={() => navigate({ to: "/library" })}>
            <IconArrowLeft size={16} /> Library
          </BackBtn>
          <PlaylistSkeleton />
        </Page>
      </Main>
    );
  }

  return (
    <Main>
      <Page>
        <BackBtn onClick={() => navigate({ to: "/library" })}>
          <IconArrowLeft size={16} /> Library
        </BackBtn>

        <Header>
          <Cover>
            {coverUrl(playlist) ? (
              <img
                src={coverUrl(playlist)!}
                alt={playlist.name}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              <TrackArtMosaic trackArts={mosaicArts} fallbackSize={56} />
            )}
          </Cover>
          <Meta>
            <Name>{playlist.name}</Name>
            <Stats>
              {songs.length} track{songs.length !== 1 ? "s" : ""} ·{" "}
              {formatTotalSecs(totalDuration)}
            </Stats>
            <PlayButtons>
              <PlayBtn onClick={handlePlay} disabled={songs.length === 0}>
                <IconPlayerPlay size={15} /> Play
              </PlayBtn>
              <ShuffleBtn onClick={handleShuffle} disabled={songs.length === 0}>
                <IconArrowsShuffle size={15} /> Shuffle
              </ShuffleBtn>
              {!searchExpanded && (
                <>
                  <ShuffleBtn onClick={openAddSongs}>
                    <IconPlus size={15} /> Add songs
                  </ShuffleBtn>
                  <ShuffleBtn
                    onClick={() => downloadFromNavidrome(creds, playlist.id)}
                    disabled={songs.length === 0}
                  >
                    <IconDownload size={15} /> Download
                  </ShuffleBtn>
                </>
              )}
              {!searchExpanded && (
                <MenuWrap>
                  <MenuBtn
                    aria-label="Playlist actions"
                    title="More"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (playlistMenuOpen) {
                        setPlaylistMenuOpen(false);
                        setPlaylistMenuAnchor(null);
                      } else {
                        setPlaylistMenuOpen(true);
                        setPlaylistMenuAnchor(e.currentTarget);
                      }
                    }}
                  >
                    <IconDots size={15} />
                  </MenuBtn>
                  {playlistMenuOpen && (
                    <PlaylistMenu
                      playlist={playlist}
                      anchorEl={playlistMenuAnchor}
                      creds={creds}
                      onAddSongs={openAddSongs}
                      onRename={openRenamePlaylist}
                      onDelete={() =>
                        deletePlaylist.mutate(playlist.id, {
                          onSuccess: () => navigate({ to: "/library" }),
                        })
                      }
                      onClose={() => {
                        setPlaylistMenuOpen(false);
                        setPlaylistMenuAnchor(null);
                      }}
                    />
                  )}
                </MenuWrap>
              )}
              <div style={{ marginLeft: "auto" }}>
                <PlaylistSearch
                  onChange={setFilter}
                  onExpandedChange={setSearchExpanded}
                />
              </div>
            </PlayButtons>
          </Meta>
        </Header>

        {songs.length === 0 ? (
          <Empty>
            <IconPlaylist size={40} />
            This playlist is empty.
          </Empty>
        ) : visibleSongs.length === 0 ? (
          <Empty>
            <IconPlaylist size={40} />
            No tracks match "{filter.trim()}".
          </Empty>
        ) : (
          <TrackList>
            {visibleSongs.map(({ song, idx }) => {
              const albumArt = coverUrl(song);
              return (
                <TrackRow
                  key={`${song.id}-${idx}`}
                  onClick={() => handleTrackPlay(idx)}
                >
                  <KeyEdge musicKey={song.key} />
                  <TrackNum>{idx + 1}</TrackNum>
                  <ArtworkBox>
                    {albumArt ? (
                      <img
                        src={albumArt}
                        alt=""
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                        }}
                      />
                    ) : (
                      <IconMusic size={18} color="var(--color-text-muted)" />
                    )}
                  </ArtworkBox>
                  <TrackInfo>
                    <TrackTitle>{song.title}</TrackTitle>
                    <TrackMeta>
                      {song.artist}
                      {song.album && ` — ${song.album}`}
                    </TrackMeta>
                  </TrackInfo>
                  <TrackAnalysis musicKey={song.key} bpm={song.bpm} />
                  <Duration>{formatDuration(song.duration)}</Duration>
                  <div
                    className="track-actions"
                    style={{ display: "flex", alignItems: "center", gap: 4 }}
                  >
                    <MenuWrap>
                      <MenuBtn
                        onClick={(e) => {
                          e.stopPropagation();
                          if (openMenuIdx === idx) {
                            setOpenMenuIdx(null);
                            setMenuAnchor(null);
                          } else {
                            setOpenMenuIdx(idx);
                            setMenuAnchor(e.currentTarget);
                          }
                        }}
                      >
                        <IconDots size={15} />
                      </MenuBtn>
                      {openMenuIdx === idx && (
                        <TrackContextMenu
                          song={song}
                          index={idx}
                          albumArt={albumArt}
                          anchorEl={menuAnchor}
                          creds={creds}
                          onPlay={() => handleTrackPlay(idx)}
                          onPlayNext={playNext}
                          onPlayLast={playLast}
                          onRemove={(i) =>
                            removeTrack.mutate({
                              playlistId: playlist.id,
                              index: i,
                            })
                          }
                          onClose={() => {
                            setOpenMenuIdx(null);
                            setMenuAnchor(null);
                          }}
                        />
                      )}
                    </MenuWrap>
                  </div>
                </TrackRow>
              );
            })}
          </TrackList>
        )}
      </Page>
    </Main>
  );
}
