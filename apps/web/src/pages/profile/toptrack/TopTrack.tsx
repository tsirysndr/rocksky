import { Link, useParams } from "@tanstack/react-router";
import { IconMusic } from "@tabler/icons-react";
import ScrollingText from "../../../components/ScrollingText/ScrollingText";
import { useTracksQuery } from "../../../hooks/useLibrary";
import { getLastDays } from "../../../lib/date";

function TopTrack() {
  const { did } = useParams({ strict: false });
  const { data, isLoading } = useTracksQuery(did!, 0, 1, ...getLastDays(7));
  const { data: allTimeTopTracks, isLoading: allTimeTopTracksLoading } =
    useTracksQuery(did!, 0, 1);

  return (
    <>
      {!isLoading &&
        !allTimeTopTracksLoading &&
        ((data?.length ?? 0) > 0 || (allTimeTopTracks?.length ?? 0) > 0) && (
          <div className="flex min-w-0 max-w-full">
            <div className="flex flex-col items-end pr-[15px] min-w-0 max-w-[500px]">
              <h4
                className="text-[12px] opacity-60 m-[0px]"
                style={{ fontWeight: "bold" }}
              >
                TOP TRACK
              </h4>
              <ScrollingText className="max-w-full">
                <Link
                  to={(data?.[0] || allTimeTopTracks?.[0])?.uri
                    ?.split("at:/")[1]
                    ?.replace("app.rocksky.", "")}
                  className="!text-[var(--color-text)] no-underline hover:underline"
                >
                  <b className="text-[18px]">
                    {(data?.[0] || allTimeTopTracks?.[0])?.title}
                  </b>
                </Link>
              </ScrollingText>

              <ScrollingText className="max-w-full">
                <Link
                  to={(data?.[0] || allTimeTopTracks?.[0])?.artistUri
                    ?.split("at:/")[1]
                    ?.replace("app.rocksky.", "")}
                  className="text-[var(--color-text)] no-underline hover:underline"
                >
                  <span className="opacity-90 text-[18px]">
                    {(data?.[0] || allTimeTopTracks?.[0])?.albumArtist}
                  </span>
                </Link>
              </ScrollingText>
            </div>
            <Link
              className="shrink-0"
              to={(data?.[0] || allTimeTopTracks?.[0])?.albumUri
                ?.split("at:/")[1]
                ?.replace("app.rocksky.", "")}
            >
              {(data?.[0] || allTimeTopTracks?.[0])?.albumArt
                ? <img src={(data?.[0] || allTimeTopTracks?.[0])?.albumArt} alt="album art" className="w-[70px] h-[70px] rounded shrink-0" />
                : <div className="w-[70px] h-[70px] shrink-0 rounded bg-[var(--color-menu-hover)] flex items-center justify-center text-[var(--color-text-muted)]"><IconMusic size={24} /></div>}
            </Link>
          </div>
        )}
    </>
  );
}

export default TopTrack;
