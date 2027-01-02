import {
  ensureValidDid,
  ensureValidHandle,
  ensureValidRecordKey,
} from "@atproto/syntax";
import type { EventView } from "lexicon/types/app/rocksky/event/defs";

export function eventUri(path: string) {
  const match = path.match(/^\/p\/([^/]+)\/e\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    const authority = decodeURIComponent(match[1]);
    const key = decodeURIComponent(match[2]);
    if (authority.startsWith("did:")) ensureValidDid(authority);
    else ensureValidHandle(authority);
    ensureValidRecordKey(key);
    return `at://${authority}/community.lexicon.calendar.event/${key}`;
  } catch {
    return null;
  }
}

// The calendar record supplies an instant but no venue time zone.
const schedule = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function eventMetadata(event: EventView) {
  const starts = Date.parse(event.startsAt ?? "");
  const date = Number.isFinite(starts)
    ? `${schedule.format(starts)} UTC`
    : "Date to be announced";
  const place = event.locations.find((p) => p.locality) ?? event.locations[0];
  const venue = event.mode?.endsWith("#virtual")
    ? "Online"
    : [place?.name, place?.locality, place?.region, place?.country]
        .filter(Boolean)
        .join(", ");
  const status = event.status?.split("#").pop();
  const notice =
    status && ["cancelled", "postponed", "rescheduled"].includes(status)
      ? status.toUpperCase()
      : undefined;
  const media = event.media ?? [];
  const poster = [
    media.find((m) => m.role === "header")?.url,
    event.imageUrl,
    ...media.map((m) => m.url),
    ...event.artists.map((a) => a.picture),
  ].find((src) => src && /^https?:\/\//i.test(src) && URL.canParse(src));
  const image = poster?.replace(
    /^(https:\/\/s\d+\.ticketm\.net\/dam\/a\/.+)_SOURCE$/,
    "$1_RETINA_LANDSCAPE_16_9.jpg",
  );
  const handle = encodeURIComponent(
    event.organizerHandle || event.organizerDid,
  );
  const key = encodeURIComponent(event.uri.split("/").pop()!);
  return {
    title: `${event.name} on Rocksky`,
    description: [notice, date, venue].filter(Boolean).join(" · "),
    image: image || "https://rocksky.app/icon-512x512.png",
    url: `https://rocksky.app/p/${handle}/e/${key}`,
    type: "website",
    twitterCard: image ? "summary_large_image" : "summary",
  };
}
