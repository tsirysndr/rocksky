import { Avatar } from "baseui/avatar";
import { useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import { useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import ContentLoader from "react-content-loader";
import { Link } from "react-router-dom";
import { feedGeneratorUriAtom, followingFeedAtom } from "../../../atoms/feed";
import { IconCloudOff, IconMusic, IconUser } from "@tabler/icons-react";
import {
  useFeedInfiniteQuery,
  useScrobbleInfiniteQuery,
} from "../../../hooks/useFeed";
import { useInfiniteScrollSentinel } from "../../../hooks/useInfiniteScrollSentinel";
import { WS_URL } from "../../../consts";
import FeedGenerators from "../../../components/FeedGenerators";
import Stories from "../../../components/Stories";
import Heart from "../../../components/Icons/Heart";
import HeartOutline from "../../../components/Icons/HeartOutline";
import useLike from "../../../hooks/useLike";
import { redirectToSignIn } from "../../../../../shared/browser-session";

dayjs.extend(relativeTime);

function SongCard({ song }: { song: Record<string, unknown> }) {
  const songUri = song.uri as string;
  const cover = song.cover as string;
  const title = song.title as string;
  const artist = song.artist as string;
  const user = song.user as string;
  const userDisplayName = song.userDisplayName as string;
  const userAvatar = song.userAvatar as string;
  const date = song.date as string;
  const tags = (song.tags as string[]) || [];
  const [liked, setLiked] = useState(!!song.liked);
  const [likesCount, setLikesCount] = useState((song.likesCount as number) || 0);
  const { like, unlike } = useLike();

  const href = songUri
    ? `/${songUri.split("at://")[1].replace("app.rocksky.", "")}`
    : null;

  const [pending, setPending] = useState(false);
  useEffect(() => {
    setLiked(!!song.liked);
    setLikesCount((song.likesCount as number) || 0);
  }, [songUri, song.liked, song.likesCount]);

  const handleLike = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!localStorage.getItem("token")) {
      redirectToSignIn();
      return;
    }
    if (!songUri || pending) return;
    setPending(true);
    setLiked(!liked);
    setLikesCount(Math.max(0, likesCount + (liked ? -1 : 1)));
    try {
      await (liked ? unlike(songUri) : like(songUri));
    } catch {
      setLiked(liked);
      setLikesCount(likesCount);
    } finally {
      setPending(false);
    }
  };

  const coverContent = cover ? (
    <img src={cover} alt={title} className="w-full h-full object-cover" />
  ) : (
    <div className="w-full h-full flex items-center justify-center">
      <IconMusic size={48} stroke={1.5} color="var(--color-text-muted)" />
    </div>
  );

  const heartOverlay = (
    <div
      className="absolute bottom-0 left-0 right-0 flex items-end p-2"
      style={{
        height: "60px",
        background: "linear-gradient(to top, rgba(0,0,0,0.55) 0%, transparent 100%)",
        pointerEvents: "none",
      }}
    >
      <button
        onClick={handleLike}
        style={{
          background: "none",
          border: "none",
          cursor: "pointer",
          padding: 0,
          display: "flex",
          alignItems: "center",
          gap: "3px",
          pointerEvents: "all",
        }}
      >
        {liked ? <Heart color="#fff" size={18} /> : <HeartOutline color="#fff" size={18} />}
        {likesCount > 0 && (
          <span style={{ color: "#fff", fontSize: "11px", lineHeight: 1 }}>{likesCount}</span>
        )}
      </button>
    </div>
  );

  return (
    <div className="flex flex-col">
      {href ? (
        <Link to={href} className="no-underline block">
          <div
            className="relative w-full aspect-square rounded-xl overflow-hidden mb-2"
            style={{ backgroundColor: "var(--color-surface-2)" }}
          >
            {coverContent}
            {heartOverlay}
          </div>
          <p className="font-semibold text-sm m-0 mb-0.5 truncate" style={{ color: "var(--color-text)" }}>{title}</p>
          <p className="text-xs m-0 truncate" style={{ color: "var(--color-text-muted)" }}>{artist}</p>
        </Link>
      ) : (
        <>
          <div className="relative w-full aspect-square rounded-xl overflow-hidden mb-2" style={{ backgroundColor: "var(--color-surface-2)" }}>
            {coverContent}
            {heartOverlay}
          </div>
          <p className="font-semibold text-sm m-0 mb-0.5 truncate" style={{ color: "var(--color-text)" }}>{title}</p>
          <p className="text-xs m-0 truncate" style={{ color: "var(--color-text-muted)" }}>{artist}</p>
        </>
      )}

      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-1">
          {tags.slice(0, 2).map((genre) => (
            <Link key={genre} to={`/genre/${genre}`} className="text-[10px] no-underline" style={{ color: "var(--color-genre)", fontFamily: "var(--font-mono)" }}>
              #{genre}
            </Link>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1.5 mt-1.5">
        {userAvatar && !userAvatar.endsWith("/@jpeg") ? (
          <Avatar src={userAvatar} name={userDisplayName} size="14px" />
        ) : (
          <div className="w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: "var(--color-avatar-background)" }}>
            <IconUser size={7} color="var(--color-on-avatar)" />
          </div>
        )}
        <Link to={`/profile/${user}`} className="text-[10px] no-underline truncate" style={{ color: "var(--color-primary)" }}>
          {userDisplayName || user}
        </Link>
        <span className="text-[10px] shrink-0" style={{ color: "var(--color-text-muted)" }}>
          · <span style={{ fontFamily: "var(--font-mono)" }}>{dayjs(date).fromNow()}</span>
        </span>
      </div>
    </div>
  );
}

function FeedSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 px-4 pt-2">
      {Array.from({ length: 6 }).map((_, i) => (
        <ContentLoader
          key={i}
          width="100%"
          height={200}
          viewBox="0 0 180 200"
          backgroundColor="var(--color-skeleton-background)"
          foregroundColor="var(--color-skeleton-foreground)"
        >
          <rect x="0" y="0" rx="12" ry="12" width="180" height="140" />
          <rect x="0" y="152" rx="4" ry="4" width="130" height="12" />
          <rect x="0" y="172" rx="4" ry="4" width="90" height="10" />
        </ContentLoader>
      ))}
    </div>
  );
}

export default function Feed() {
  const queryClient = useQueryClient();
  const socketRef = useRef<WebSocket | null>(null);
  const heartbeatRef = useRef<number | null>(null);
  const feedUri = useAtomValue(feedGeneratorUriAtom);
  const followingFeed = useAtomValue(followingFeedAtom);
  const did = localStorage.getItem("did") || "";

  const {
    data,
    isLoading,
    isError,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useFeedInfiniteQuery(feedUri, 20);

  const {
    data: scrobbleData,
    isLoading: scrobbleLoading,
    isError: scrobbleError,
    refetch: scrobbleRefetch,
    fetchNextPage: scrobbleFetchNextPage,
    hasNextPage: scrobbleHasNextPage,
    isFetchingNextPage: scrobbleIsFetchingNextPage,
  } = useScrobbleInfiniteQuery(did, true, 20, followingFeed);

  const sentinelRef = useInfiniteScrollSentinel(
    followingFeed ? scrobbleHasNextPage : hasNextPage,
    followingFeed ? scrobbleIsFetchingNextPage : isFetchingNextPage,
    followingFeed ? scrobbleFetchNextPage : fetchNextPage,
  );

  const allSongs = followingFeed
    ? scrobbleData?.pages.flatMap((p) => p.scrobbles) || []
    : data?.pages.flatMap((p) => p.feed) || [];

  // Real-time feed updates via WebSocket
  useEffect(() => {
    const ws = new WebSocket(`${WS_URL.replace("http", "ws")}`);
    socketRef.current = ws;
    ws.onopen = () => {
      heartbeatRef.current = window.setInterval(() => ws.send("ping"), 3000);
    };
    ws.onmessage = async (event) => {
      if (event.data === "pong") return;
      await queryClient.invalidateQueries({ queryKey: ["infiniteFeed", feedUri] });
    };
    return () => {
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      ws.close();
    };
  }, [queryClient, feedUri]);


  const loading = followingFeed ? scrobbleLoading : isLoading;
  const failed =
    (followingFeed ? scrobbleError : isError) && allSongs.length === 0;
  const retry = followingFeed ? scrobbleRefetch : refetch;

  return (
    <div>
      <Stories />
      <FeedGenerators />

      {loading && <FeedSkeleton />}

      {!loading && failed && (
        <div className="flex flex-col items-center justify-center py-24 px-8 text-center">
          <IconCloudOff size={60} stroke={1.5} color="var(--color-text-muted)" className="mb-4" />
          <p className="text-sm m-0" style={{ color: "var(--color-text-muted)" }}>
            Couldn't load the feed. Check your connection and try again.
          </p>
          <button
            onClick={() => retry()}
            className="mt-4 px-5 py-2 rounded-full text-sm font-semibold"
            style={{
              backgroundColor: "var(--color-primary)",
              color: "var(--color-on-primary)",
              border: "none",
              cursor: "pointer",
            }}
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !failed && allSongs.length === 0 && (
        <div className="flex flex-col items-center justify-center py-24 px-8 text-center">
          <IconMusic size={60} stroke={1.5} color="var(--color-text-muted)" className="mb-4" />
          <p className="text-sm m-0" style={{ color: "var(--color-text-muted)" }}>
            {followingFeed
              ? "No scrobbles from people you follow yet. Start following users!"
              : "No songs in feed yet."}
          </p>
        </div>
      )}

      {!loading && allSongs.length > 0 && (
        <div className="grid grid-cols-2 gap-3 px-4">
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {allSongs.map((song: any, i: number) => (
            <SongCard key={song.id || song.uri || i} song={song} />
          ))}
        </div>
      )}

      <div ref={sentinelRef} className="h-10 flex items-center justify-center mt-2">
        {(followingFeed ? scrobbleIsFetchingNextPage : isFetchingNextPage) && (
          <div
            className="w-5 h-5 rounded-full border-2 animate-spin"
            style={{ borderColor: "var(--color-primary)", borderTopColor: "transparent" }}
          />
        )}
      </div>
    </div>
  );
}
