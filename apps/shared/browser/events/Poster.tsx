import { IconMusic } from "@tabler/icons-react";
import { useState } from "react";
import { type ArtistEvent, posters } from "./event";

export function Poster({
  event,
  full = false,
}: {
  event: ArtistEvent;
  full?: boolean;
}) {
  const urls = posters(event, full);
  return <Artwork key={urls.join("|")} event={event} urls={urls} full={full} />;
}

function Artwork({
  event,
  urls,
  full,
}: {
  event: ArtistEvent;
  urls: string[];
  full: boolean;
}) {
  const [index, next] = useState(0);
  const [portrait, setPortrait] = useState(false);
  const src = urls[index];
  const alt = event.media?.find((m) => m.url === src)?.alt;
  return (
    <span className={"rs-poster" + (full ? " rs-poster-full" : "")}>
      {src ? (
        <img
          key={src}
          loading={full ? "eager" : "lazy"}
          decoding="async"
          alt={full ? alt || event.name : ""}
          src={src}
          onLoad={({ currentTarget: img }) =>
            setPortrait(img.naturalHeight > img.naturalWidth)
          }
          className={portrait ? "ev-portrait" : undefined}
          onError={() => next(index + 1)}
        />
      ) : (
        <IconMusic size={40} aria-hidden />
      )}
    </span>
  );
}
