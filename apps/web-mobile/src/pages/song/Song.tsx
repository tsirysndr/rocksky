import OnTour from "../../components/OnTour";
import RecordingMetadata from "../../components/RecordingMetadata";
import { useParams } from "react-router-dom";
import { Link } from "react-router-dom";
import ContentLoader from "react-content-loader";
import dayjs from "dayjs";
import numeral from "numeral";
import { IconBrandSpotify, IconMusic } from "@tabler/icons-react";
import { useArtistAlbumsQuery, useArtistTracksQuery, useSongByUriQuery, useSongRecentListenersQuery } from "../../hooks/useLibrary";
import { useScrobbleByUriQuery } from "../../hooks/useScrobble";
import Main from "../../layouts/Main";
import LikeButton from "../../components/LikeButton";
import ShareOnBluesky from "../../components/ShareOnBluesky";
import FloatingShoutBar from "../../components/FloatingShoutBar";
import RecentListeners from "../../components/RecentListeners";

export default function Song() {
  const { did, rkey } = useParams<{ did: string; rkey: string }>();
  const isScrobble = window.location.pathname.split("/")[2] === "scrobble";

  const scrobbleUri = `at://${did}/app.rocksky.scrobble/${rkey}`;
  const songUri = `at://${did}/app.rocksky.song/${rkey}`;

  const { data: scrobble, isLoading: scrobbleLoading } = useScrobbleByUriQuery(
    isScrobble ? scrobbleUri : "",
  );
  const { data: songData, isLoading: songLoading } = useSongByUriQuery(
    !isScrobble ? songUri : "",
  );

  const song = isScrobble ? scrobble : songData;
  const isLoading = isScrobble ? scrobbleLoading : songLoading;

  const { data: tracks } = useArtistTracksQuery(song?.artistUri || "", 8);
  const { data: albums } = useArtistAlbumsQuery(song?.artistUri || "", 6);
  const {
    data: recentListeners,
    isLoading: recentListenersLoading,
  } = useSongRecentListenersQuery(song?.uri || "");

  const albumHref = song?.albumUri
    ? `/${song.albumUri.split("at://")[1].replace("app.rocksky.", "")}`
    : null;
  const artistHref = song?.artistUri
    ? `/${song.artistUri.split("at://")[1].replace("app.rocksky.", "")}`
    : null;

  const shoutUri = isScrobble ? scrobbleUri : songUri;
  const shoutTitle = song?.title;

  return (
    <Main>
      <div className="px-4 pt-4" style={{ paddingBottom: "calc(24px + var(--nav-height) + env(safe-area-inset-bottom))" }}>
        {isLoading && (
          <ContentLoader
            width="100%"
            height={300}
            viewBox="0 0 400 300"
            backgroundColor="var(--color-skeleton-background)"
            foregroundColor="var(--color-skeleton-foreground)"
          >
            <rect x="100" y="0" rx="16" ry="16" width="200" height="200" />
            <rect x="50" y="220" rx="4" ry="4" width="300" height="20" />
            <rect x="80" y="252" rx="4" ry="4" width="240" height="14" />
            <rect x="100" y="278" rx="4" ry="4" width="80" height="12" />
          </ContentLoader>
        )}

        {!isLoading && song && (
          <>
            {/* Album art */}
            <div className="flex justify-center mb-6">
              {albumHref ? (
                <Link to={albumHref} className="no-underline block">
                  {song.cover ? (
                    <img
                      src={song.cover}
                      alt={song.title}
                      className="w-56 h-56 rounded-2xl shadow-2xl object-cover"
                    />
                  ) : (
                    <div
                      className="w-56 h-56 rounded-2xl flex items-center justify-center"
                      style={{ backgroundColor: "var(--color-surface-2)" }}
                    >
                      <IconMusic size={72} stroke={1.5} color="var(--color-text-muted)" />
                    </div>
                  )}
                </Link>
              ) : song.cover ? (
                <img src={song.cover} alt={song.title} className="w-56 h-56 rounded-2xl shadow-2xl object-cover" />
              ) : (
                <div className="w-56 h-56 rounded-2xl flex items-center justify-center" style={{ backgroundColor: "var(--color-surface-2)" }}>
                  <IconMusic size={72} stroke={1.5} color="var(--color-text-muted)" />
                </div>
              )}
            </div>

            {/* Title & artist */}
            <div className="text-center mb-6">
              <h1 className="text-2xl font-bold m-0 mb-2" style={{ color: "var(--color-text)" }}>
                {song.title}
              </h1>
              {artistHref ? (
                <Link to={artistHref} className="text-base no-underline font-medium" style={{ color: "var(--color-primary)" }}>
                  {song.albumArtist || song.artist}
                </Link>
              ) : (
                <p className="text-base m-0 font-medium" style={{ color: "var(--color-text-muted)" }}>
                  {song.albumArtist || song.artist}
                </p>
              )}
              {albumHref && song.album && (
                <Link to={albumHref} className="text-sm no-underline block mt-1" style={{ color: "var(--color-text-muted)" }}>
                  {song.album}
                </Link>
              )}
            </div>

            {/* First scrobble */}
            {song.firstScrobble && (
              <div className="flex items-center justify-center gap-2 mb-4">
                {song.firstScrobble.avatar && (
                  <img
                    src={song.firstScrobble.avatar}
                    alt={song.firstScrobble.handle}
                    className="w-5 h-5 rounded-full object-cover shrink-0"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                  />
                )}
                <p className="text-xs m-0" style={{ color: "var(--color-text-muted)" }}>
                  First scrobbled <span style={{ fontFamily: "var(--font-mono)" }}>{dayjs(song.firstScrobble.timestamp).fromNow()}</span> by{" "}
                  <Link
                    to={`/profile/${song.firstScrobble.handle}`}
                    className="no-underline font-medium"
                    style={{ color: "var(--color-primary)", fontFamily: "var(--font-mono)" }}
                  >
                    @{song.firstScrobble.handle}
                  </Link>
                </p>
              </div>
            )}

            {/* Stats */}
            <div
              className="flex justify-center gap-10 py-4 mb-6 rounded-2xl"
              style={{ backgroundColor: "var(--color-surface-2)" }}
            >
              <div className="text-center">
                <p className="font-bold text-lg m-0" style={{ color: "var(--color-text)", fontFamily: "var(--font-mono)" }}>
                  {numeral(song.listeners).format("0,0")}
                </p>
                <p className="text-xs m-0" style={{ color: "var(--color-text-muted)" }}>Listeners</p>
              </div>
              <div className="text-center">
                <p className="font-bold text-lg m-0" style={{ color: "var(--color-text)", fontFamily: "var(--font-mono)" }}>
                  {numeral(song.scrobbles).format("0,0")}
                </p>
                <p className="text-xs m-0" style={{ color: "var(--color-text-muted)" }}>Scrobbles</p>
              </div>
            </div>

            {/* Tags */}
            {song.tags && song.tags.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-6">
                {song.tags.map((tag: string) => (
                  <Link
                    key={tag}
                    to={`/genre/${tag}`}
                    className="text-xs px-3 py-1 rounded-full no-underline"
                    style={{ backgroundColor: "var(--color-surface-2)", color: "var(--color-genre)", fontFamily: "var(--font-mono)" }}
                  >
                    #{tag}
                  </Link>
                ))}
              </div>
            )}

            {/* Links */}
            <div className="mb-6 flex flex-col gap-3">
              <LikeButton uri={song.trackUri ?? song.uri} liked={song.liked} withLabel />
              <ShareOnBluesky
                text={`${isScrobble ? "Just scrobbled" : "Listening to"} ${song.title} by ${song.albumArtist || song.artist} on Rocksky 🎵\n${window.location.href}`}
              />
              {song.spotifyLink && (
                <a
                  href={song.spotifyLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 py-3 rounded-2xl no-underline font-semibold text-sm"
                  style={{ backgroundColor: "#1DB954", color: "#fff" }}
                >
                  <IconBrandSpotify size={18} />
                  Listen on Spotify
                </a>
              )}
            </div>

            <RecordingMetadata mbId={song?.mbId} isrc={song?.isrc} />

            {/* Lyrics */}
            {song.lyrics && (
              <div className="mb-6">
                <h3 className="font-semibold text-base mb-3" style={{ color: "var(--color-text)" }}>Lyrics</h3>
                <p
                  className="text-sm leading-8 m-0"
                  style={{ color: "var(--color-text-muted)", whiteSpace: "pre-line" }}
                >
                  {song.lyrics.replace(/\[\d{2}:\d{2}\.\d{2}\]\s*/g, "")}
                </p>
              </div>
            )}

            {/* Recent Listeners */}
            <RecentListeners
              listeners={recentListeners}
              isLoading={recentListenersLoading}
            />

            <div className="px-4"><OnTour artistUri={song?.artistUri} artistName={song?.artist} /></div>
            {/* Popular Tracks by Artist */}
            {tracks && tracks.length > 0 && (
              <div className="mb-6">
                {artistHref ? (
                  <Link to={artistHref} className="no-underline block mb-3">
                    <p className="text-sm m-0" style={{ color: "var(--color-text-muted)" }}>Popular Tracks by</p>
                    <p className="text-lg font-bold m-0" style={{ color: "var(--color-text)" }}>{song.albumArtist || song.artist}</p>
                  </Link>
                ) : (
                  <div className="mb-3">
                    <p className="text-sm m-0" style={{ color: "var(--color-text-muted)" }}>Popular Tracks by</p>
                    <p className="text-lg font-bold m-0" style={{ color: "var(--color-text)" }}>{song.albumArtist || song.artist}</p>
                  </div>
                )}
                {(tracks as any[]).map((track: any, i: number) => {
                  const trackUri = track.uri as string;
                  const trackHref = trackUri ? `/${trackUri.split("at://")[1].replace("app.rocksky.", "")}` : null;
                  return (
                    <div key={track.id || i} className="flex items-center gap-3 py-2">
                      <span className="text-xs w-5 text-center opacity-40" style={{ color: "var(--color-text)" }}>{i + 1}</span>
                      <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0" style={{ backgroundColor: "var(--color-surface-2)" }}>
                        {(track.albumArt || track.album_art) ? (
                          <img src={track.albumArt || track.album_art} alt={track.title} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center"><IconMusic size={22} stroke={1.5} color="var(--color-text-muted)" /></div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        {trackHref ? (
                          <Link to={trackHref} className="no-underline font-medium text-sm truncate block" style={{ color: "var(--color-text)" }}>{track.title}</Link>
                        ) : (
                          <p className="font-medium text-sm truncate m-0" style={{ color: "var(--color-text)" }}>{track.title}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Popular Albums by Artist */}
            {albums && albums.length > 0 && (
              <div className="mb-6">
                <p className="text-sm m-0" style={{ color: "var(--color-text-muted)" }}>Popular Albums by</p>
                <p className="text-lg font-bold mb-3" style={{ color: "var(--color-text)" }}>{song.albumArtist || song.artist}</p>
                <div className="grid grid-cols-2 gap-3">
                  {(albums as any[]).map((album: any) => {
                    const albumUri = album.uri as string;
                    const albumItemHref = albumUri ? `/${albumUri.split("at://")[1].replace("app.rocksky.", "")}` : null;
                    return albumItemHref ? (
                      <Link key={album.id || album.uri} to={albumItemHref} className="no-underline block">
                        <div className="aspect-square rounded-xl overflow-hidden mb-2" style={{ backgroundColor: "var(--color-surface-2)" }}>
                          {(album.albumArt || album.album_art) ? (
                            <img src={album.albumArt || album.album_art} alt={album.title} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center"><span className="text-4xl opacity-20">💿</span></div>
                          )}
                        </div>
                        <p className="font-semibold text-sm m-0 truncate" style={{ color: "var(--color-text)" }}>{album.title}</p>
                      </Link>
                    ) : (
                      <div key={album.id || album.uri}>
                        <div className="aspect-square rounded-xl overflow-hidden mb-2" style={{ backgroundColor: "var(--color-surface-2)" }}>
                          {(album.albumArt || album.album_art) ? (
                            <img src={album.albumArt || album.album_art} alt={album.title} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center"><span className="text-4xl opacity-20">💿</span></div>
                          )}
                        </div>
                        <p className="font-semibold text-sm m-0 truncate" style={{ color: "var(--color-text)" }}>{album.title}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {!isLoading && !song && (
          <div className="flex flex-col items-center py-20 text-center">
            <IconMusic size={60} stroke={1.5} color="var(--color-text-muted)" className="mb-4" />
            <p className="text-sm" style={{ color: "var(--color-text-muted)" }}>Song not found</p>
          </div>
        )}
      </div>
      <FloatingShoutBar uri={shoutUri} type={isScrobble ? "scrobble" : "song"} title={shoutTitle} />
    </Main>
  );
}
