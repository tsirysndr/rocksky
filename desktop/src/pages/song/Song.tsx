import OnTour from "../../components/OnTour";
import UserAvatar from "../../components/UserAvatar";
import styled from "@emotion/styled";
import { uriToPath } from "../../lib/uri";
import { ExternalLink } from "@styled-icons/evaicons-solid";
import {
  Link as DefaultLink,
  useParams,
  useRouter,
} from "@tanstack/react-router";
import {
  HeadingMedium,
  HeadingXSmall,
  LabelLarge,
  LabelMedium,
} from "baseui/typography";
import dayjs from "dayjs";
import { useAtomValue, useSetAtom } from "jotai";
import numeral from "numeral";
import { useEffect, useState } from "react";
import ContentLoader from "react-content-loader";
import BackButton from "../../components/BackButton";
import DetailPage from "../../components/DetailPage";
import LikeButton from "../../components/LikeButton";
import { PillLink } from "../../components/PillButton";
import ShareOnBluesky from "../../components/ShareOnBluesky";
import { songAtom } from "../../atoms/song";
import Disc from "../../components/Icons/Disc";
import RecentListeners from "../../components/RecentListeners";
import Shout from "../../components/Shout/Shout";
import SongCover from "../../components/SongCover";
import { useScrobbleByUriQuery } from "../../hooks/useFeed";
import {
  useArtistAlbumsQuery,
  useArtistTracksQuery,
  useSongByUriQuery,
  useSongRecentListenersQuery,
} from "../../hooks/useLibrary";
import Main from "../../layouts/Main";
import Credits from "./Credits";
import PopularAlbums from "./PopularAlbums";
import PopularTracks from "./PopularTracks";
import * as R from "ramda";

const Group = styled.div`
  display: flex;
  flex-direction: row;
  margin-top: 20px;
`;

const Link = styled(DefaultLink)`
  text-decoration: none;
  color: var(--color-text);
  &:hover {
    text-decoration: underline;
  }
`;

const FirstScrobbleWhen = styled.span`
  font-family: var(--font-mono);
  margin: 0 4px;
`;

const FirstScrobbleWho = styled(Link)`
  font-family: var(--font-mono);
  margin-left: 4px;
`;

const ShowMore = styled.div`
  display: flex;
  justify-content: start;
  align-items: center;
  cursor: pointer;
  margin-top: -10px;
  width: 140px;
  &:hover {
    text-decoration: underline;
  }
`;

const Song = () => {
  const { did, rkey } = useParams({ strict: false });
  const {
    state: {
      location: { pathname },
    },
  } = useRouter();

  let uri = `at://${did}/app.rocksky.scrobble/${rkey}`;

  if (pathname.includes("/song/")) {
    uri = `at://${did}/app.rocksky.song/${rkey}`;
  }
  if (pathname.includes("/scrobble/")) {
    uri = `at://${did}/app.rocksky.scrobble/${rkey}`;
  }

  const scrobbleResult = useScrobbleByUriQuery(uri);
  const songResult = useSongByUriQuery(uri);

  const artistTracksResult = useArtistTracksQuery(
    songResult.data?.artistUri || scrobbleResult.data?.artistUri || "",
    5,
  );
  const artistAlbumResult = useArtistAlbumsQuery(
    songResult.data?.artistUri || scrobbleResult.data?.artistUri || "",
    10,
  );
  const songRecentListenersResult = useSongRecentListenersQuery(
    songResult.data?.uri || scrobbleResult.data?.uri || "",
  );

  const firstScrobble =
    songResult.data?.firstScrobble ?? scrobbleResult.data?.firstScrobble;

  const song = useAtomValue(songAtom);
  const setSong = useSetAtom(songAtom);
  const [lyricsMaxLines, setLyricsMaxLines] = useState(8);
  const [topTracks, setTopTracks] = useState<
    {
      id: string;
      title: string;
      artist: string;
      albumArtist: string;
      albumArt: string;
      uri: string;
      scrobbles: number;
      albumUri?: string;
      artistUri?: string;
    }[]
  >([]);
  const [topAlbums, setTopAlbums] = useState<
    {
      id: string;
      title: string;
      artist: string;
      albumArt: string;
      artistUri: string;
      uri: string;
    }[]
  >([]);

  const onShowMore = () => {
    if (lyricsMaxLines === 8) {
      setLyricsMaxLines(song?.lyrics?.split("\n").length || 0);
    } else {
      setLyricsMaxLines(8);
    }
  };

  useEffect(() => {
    if (!pathname.includes("/song/")) {
      return;
    }

    if (songResult.isLoading || songResult.isError) {
      return;
    }

    if (!songResult.data || !did) {
      return;
    }

    setSong(songResult.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songResult.data, songResult.isLoading, songResult.isError, did]);

  useEffect(() => {
    if (!pathname.includes("/scrobble/")) {
      return;
    }

    if (scrobbleResult.isLoading || scrobbleResult.isError) {
      return;
    }

    if (!scrobbleResult.data || !did) {
      return;
    }

    setSong(scrobbleResult.data);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrobbleResult.data, scrobbleResult.isLoading, scrobbleResult.isError]);

  useEffect(() => {
    if (artistTracksResult.isLoading || artistTracksResult.isError) {
      return;
    }

    if (!artistTracksResult.data || !did) {
      return;
    }

    setTopTracks(
      artistTracksResult.data.map((x) => ({
        id: x.id ?? "",
        title: x.title ?? "",
        artist: x.artist ?? "",
        albumArtist: x.albumArtist ?? "",
        albumArt: x.albumArt ?? "",
        uri: x.uri ?? "",
        artistUri: x.artistUri,
        albumUri: x.albumUri,
        scrobbles: x.playCount ?? 0,
      })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artistTracksResult.data, artistTracksResult.isLoading]);

  useEffect(() => {
    if (artistAlbumResult.isLoading || artistAlbumResult.isError) {
      return;
    }

    if (!artistAlbumResult.data || !did) {
      return;
    }

    setTopAlbums(
      artistAlbumResult.data.map((album) => ({
        ...album,
        id: album.id ?? "",
        title: album.title ?? "",
        artist: album.artist ?? "",
        albumArt: album.albumArt ?? "",
        artistUri: album.artistUri ?? "",
        uri: album.uri ?? "",
      })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artistAlbumResult.data, artistAlbumResult.isLoading]);

  const loading =
    songResult.isLoading ||
    scrobbleResult.isLoading ||
    artistTracksResult.isLoading ||
    artistAlbumResult.isLoading;

  const artists = R.indexBy(R.prop("name"), song?.artists || []);
  const detail = pathname.includes("/song/")
    ? songResult.data
    : scrobbleResult.data;

  return (
    <Main>
      <DetailPage
        title={detail?.title}
        subtitle={detail?.artist}
        headerReady={!loading && !!song}
        artwork={[
          detail?.cover,
          ...(detail?.artists.map((artist) => artist.picture) ?? []),
        ]}
      >
        {!loading && <BackButton />}
        {loading && (
          <ContentLoader
            backgroundColor="var(--color-skeleton-background)"
            foregroundColor="var(--color-skeleton-foreground)"
            viewBox="0 0 520 160"
            height={160}
            width={400}
          >
            <rect x="220" y="21" rx="10" ry="10" width="294" height="20" />
            <rect x="221" y="61" rx="10" ry="10" width="185" height="20" />
            <rect x="304" y="-46" rx="3" ry="3" width="350" height="6" />
            <rect x="371" y="-45" rx="3" ry="3" width="380" height="6" />
            <rect x="484" y="-45" rx="3" ry="3" width="201" height="6" />
            <rect x="48" y="21" rx="8" ry="8" width="150" height="150" />
          </ContentLoader>
        )}
        {!loading && song && (
          <>
            <Group className="detail-header-copy" data-detail-header>
              {song?.albumUri && (
                <Link to={uriToPath(song.albumUri)}>
                  {song.cover && <SongCover cover={song?.cover} size={150} />}
                  {!song.cover && (
                    <div className="w-[150px] h-[150px] mr-[12px] rounded-[8px] bg-[rgba(243, 243, 243, 0.725)] flex justify-center items-center">
                      <div className="h-[90px] w-[90px]">
                        <Disc color="rgba(66, 87, 108, 0.65)" />
                      </div>
                    </div>
                  )}
                </Link>
              )}
              {!song?.albumUri && (
                <>
                  {song.cover && <SongCover cover={song?.cover} size={150} />}
                  {!song.cover && (
                    <div className="w-[150px] h-[150px] mr-[12px] rounded-[8px] bg-[rgba(243, 243, 243, 0.725)] flex justify-center items-center">
                      <div className="w-[90px] h-[90px]">
                        <Disc color="rgba(66, 87, 108, 0.65)" />
                      </div>
                    </div>
                  )}
                </>
              )}
              <div className="ml-[20px] flex-1">
                <HeadingMedium margin={0} className="!text-[var(--color-text)]">
                  {song?.title}
                </HeadingMedium>
                {song?.artist
                  .split(",")
                  .map((name) => name.trim())
                  .filter((name) => name !== "")
                  .map((name, index, array) => (
                    <span key={index}>
                      <div className="inline-block">
                        {artists[name]?.uri ? (
                          <Link to={uriToPath(artists[name]?.uri)}>
                            <LabelLarge
                              margin={0}
                              className="!text-[var(--color-text)]"
                            >
                              {name}
                            </LabelLarge>
                          </Link>
                        ) : (
                          <LabelLarge
                            margin={0}
                            className="!text-[var(--color-text)]"
                          >
                            {name}
                          </LabelLarge>
                        )}
                      </div>
                      {index < array.length - 1 && ", "}
                    </span>
                  ))}

                {firstScrobble && (
                  <div className="flex items-center mt-[10px] gap-[6px]">
                    <UserAvatar
                      src={firstScrobble.avatar}
                      name={firstScrobble.handle}
                      size={20}
                    />
                    <LabelMedium
                      margin={0}
                      className="!text-[var(--color-text-muted)]"
                    >
                      First scrobbled
                      <FirstScrobbleWhen>
                        {dayjs(firstScrobble.timestamp).fromNow()}
                      </FirstScrobbleWhen>
                      by
                      <FirstScrobbleWho
                        to={`/profile/${firstScrobble.handle}` as string}
                        className="!text-[var(--color-primary)]"
                      >
                        @{firstScrobble.handle}
                      </FirstScrobbleWho>
                    </LabelMedium>
                  </div>
                )}

                <div className="mt-[20px] flex flex-row">
                  <div
                    style={{
                      marginRight: 20,
                    }}
                  >
                    <LabelMedium
                      margin={0}
                      className="!text-[var(--color-text-muted)]"
                    >
                      Listeners
                    </LabelMedium>
                    <HeadingXSmall
                      margin={0}
                      className="!text-[var(--color-text)]"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      {numeral(song?.listeners).format("0,0")}
                    </HeadingXSmall>
                  </div>
                  <div>
                    <LabelMedium
                      margin={0}
                      className="!text-[var(--color-text-muted)]"
                    >
                      Scrobbles
                    </LabelMedium>
                    <HeadingXSmall
                      margin={0}
                      className="!text-[var(--color-text)]"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      {numeral(song?.scrobbles).format("0,0")}
                    </HeadingXSmall>
                  </div>
                </div>
              </div>
            </Group>

            <div className="flex items-center gap-[12px] mt-[20px] mb-[10px]">
              <PillLink
                href={`https://pdsls.dev/at/${uri.replace("at://", "")}`}
                target="_blank"
              >
                <ExternalLink size={16} />
                View on PDSls
              </PillLink>
              <LikeButton
                uri={song?.trackUri ?? song?.uri}
                liked={song?.liked}
                withLabel
              />
              <ShareOnBluesky
                text={`${pathname.includes("/scrobble/") ? "Just scrobbled" : "Listening to"} ${song?.title} by ${song?.albumArtist || song?.artist} on Rocksky 🎵`}
              />
            </div>

            {(song?.tags || []).length > 0 && (
              <div>
                {(song?.tags || []).map((genre) => (
                  <Link
                    to={`/genre/${genre}` as string}
                    className="mr-[15px] !text-[var(--color-genre)] text-[13px] !no-underline"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    # {genre}
                  </Link>
                ))}
              </div>
            )}

            {song?.lyrics && (
              <>
                <HeadingXSmall
                  marginTop={"20px"}
                  marginBottom={"0px"}
                  className="!text-[var(--color-text)]"
                >
                  Lyrics
                </HeadingXSmall>
                <div className="mt-[10px] mb-[40px]">
                  {song.lyrics
                    .replace(/\[\d{2}:\d{2}\.\d{2}\]\s*/g, "")
                    .split("\n")
                    .slice(0, lyricsMaxLines)
                    .map((line: string, index: number) => (
                      <p
                        key={index}
                        style={{
                          whiteSpace: "pre-line",
                          lineHeight: "1.5",
                          fontSize: "20px",
                          margin: 0,
                        }}
                      >
                        {line}
                      </p>
                    ))}
                  <ShowMore onClick={onShowMore}>
                    <LabelMedium
                      marginTop={"20px"}
                      className="!text-[var(--color-text)] text-center"
                    >
                      {lyricsMaxLines < song.lyrics.split("\n").length
                        ? "Show More..."
                        : "Show Less..."}
                    </LabelMedium>
                  </ShowMore>
                </div>
              </>
            )}

            {
              <Credits
                composers={
                  song?.composer
                    ? song?.composer.split(",").map((x) => x.trim())
                    : null
                }
              />
            }
            <RecentListeners
              listeners={songRecentListenersResult.data}
              isLoading={songRecentListenersResult.isLoading}
            />

            <OnTour artistUri={song?.artistUri} artistName={song?.artist} />
            {song?.artistUri &&
              song?.albumArtist?.toLowerCase() !== "various artists" && (
                <>
                  <PopularTracks
                    topTracks={topTracks}
                    artist={song.albumArtist}
                  />
                  <PopularAlbums
                    topAlbums={topAlbums}
                    artist={song.albumArtist}
                  />
                </>
              )}

            <Shout type="song" />
          </>
        )}
      </DetailPage>
    </Main>
  );
};

export default Song;
