import type { ReactNode } from "react";
export type DirectoryLinkProps = {
  to: string;
  className?: string;
  children: ReactNode;
};
export type RsvpStatus =
  | "community.lexicon.calendar.rsvp#going"
  | "community.lexicon.calendar.rsvp#interested"
  | "community.lexicon.calendar.rsvp#notgoing";

/** Fields used from app.rocksky.event.defs#eventView. */
export interface ArtistEvent {
  uri: string;
  viewerRsvp?: RsvpStatus;
  name: string;
  organizerName?: string;
  organizerHandle?: string;
  organizerDid?: string;
  organizerAvatarUrl?: string;
  description?: string;
  kind?: string;
  genre?: string;
  endsAt?: string;
  imageUrl?: string;
  media?: { role: string; url: string; alt?: string }[];
  rsvpCounts?: { going: number; interested: number };
  artists?: { name: string; picture?: string; uri?: string; role?: string }[];
  startsAt?: string;
  status?: string;
  mode?: string;
  ticketsUrl?: string;
  locations: {
    name?: string;
    locality?: string;
    street?: string;
    latitude?: string;
    longitude?: string;
    uri?: string;
    postalCode?: string;
    region?: string;
    country?: string;
  }[];
  uris: { uri: string; name?: string }[];
}

export function eventLink(event: ArtistEvent) {
  const urls = [event.ticketsUrl, ...event.uris.map((link) => link.uri)];
  return urls.find((url) => url && /^https?:\/\//i.test(url));
}

export function eventDetails(event: ArtistEvent) {
  const date = event.startsAt ? new Date(event.startsAt) : undefined;
  const validDate = date && Number.isFinite(date.getTime()) ? date : undefined;
  const location = event.locations
    .map((place) =>
      [place.name, place.locality, place.region, place.country]
        .filter(Boolean)
        .join(", "),
    )
    .filter(Boolean)
    .join(" · ");
  const status = event.status?.split("#").pop();
  const venue = event.locations.find((place) => place.name)?.name;
  const city = event.locations.find((place) => place.locality)?.locality;
  const weekday = validDate?.toLocaleDateString(undefined, {
    weekday: "short",
  });
  const time = validDate?.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  return {
    city:
      city ||
      (event.mode?.endsWith("#virtual") ? "Online" : venue || event.name),
    lineup:
      event.artists?.map((artist) => artist.name).join(", ") || event.name,
    schedule: [
      validDate ? `${weekday} ${time}` : "Date to be announced",
      venue || "Venue to be announced",
    ].join(" • "),
    month:
      validDate?.toLocaleDateString(undefined, { month: "short" }) ?? "TBA",
    day: validDate?.getDate().toString() ?? "—",
    date:
      validDate?.toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      }) ?? "Date to be announced",
    location:
      location ||
      (event.mode?.endsWith("#virtual")
        ? "Online event"
        : "Venue to be announced"),
    status:
      status && ["cancelled", "postponed", "rescheduled"].includes(status)
        ? status
        : undefined,
  };
}

export type Place = ArtistEvent["locations"][number];
export type Viewer = { handle: string; did: string };
export function canCreate(viewer?: Viewer | null) {
  return (
    !!viewer &&
    ((viewer.handle === "rocksky.app" &&
      viewer.did === "did:plc:vegqomyce4ssoqs7zwqvgqty") ||
      (viewer.handle === "tsiry-sandratraina.com" &&
        viewer.did === "did:plc:7vdlgi2bflelz7mmuxoqjfcr"))
  );
}

export function posters(event: ArtistEvent, full = false) {
  const media = event.media ?? [];
  const sources = [
    ...media
      .filter((m) => m.role === (full ? "flyer" : "header"))
      .map((m) => m.url),
    event.imageUrl,
    ...media.map((m) => m.url),
    ...(event.artists?.map((a) => a.picture) ?? []),
  ];
  const urls = new Set<string>();
  for (const src of sources) {
    if (!src || !/^https?:\/\//i.test(src)) continue;
    // Ticketmaster originals can be several MB. Keep the original as a fallback.
    if (!full && /^https:\/\/s\d+\.ticketm\.net\/dam\/a\/.+_SOURCE$/.test(src))
      urls.add(src.replace(/_SOURCE$/, "_RETINA_LANDSCAPE_16_9.jpg"));
    urls.add(src);
  }
  return [...urls];
}

const normalize = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
export function matches(
  event: ArtistEvent,
  term: string,
  city: string,
  country: string,
) {
  if (
    (city || country) &&
    !event.locations.some(
      (loc) =>
        (!country || loc.country === country) &&
        (!city || normalize(loc.locality ?? "") === normalize(city)),
    )
  )
    return false;
  if (!term.trim()) return true;
  const text = normalize(
    [
      event.name,
      event.genre,
      ...(event.artists ?? []).map((a) => a.name),
      ...event.locations.flatMap((p) => [
        p.name,
        p.locality,
        p.region,
        p.country,
      ]),
    ].join(" "),
  );
  return normalize(term)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export function dateRange(when: string, now = new Date()) {
  const start = new Date(now);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  if (when === "tomorrow") {
    start.setDate(start.getDate() + 1);
    start.setHours(0, 0, 0, 0);
    end.setDate(end.getDate() + 1);
  } else if (when === "weekend") {
    const days = (7 - now.getDay()) % 7;
    end.setDate(end.getDate() + days);
    if (days > 1) {
      start.setDate(start.getDate() + days - 1);
      start.setHours(0, 0, 0, 0);
    }
  } else if (when === "week") end.setDate(end.getDate() + 6);
  return {
    from: start.toISOString(),
    to: when ? end.toISOString() : undefined,
  };
}

export function eventPath(event: ArtistEvent) {
  const [, , authority, , rkey] = event.uri.split("/");
  return (
    "/p/" +
    encodeURIComponent(event.organizerHandle || authority) +
    "/e/" +
    encodeURIComponent(rkey)
  );
}
export function placeOf(event: ArtistEvent) {
  return event.locations.find((p) => p.locality) ?? event.locations[0] ?? {};
}
export function eventLocation(event: ArtistEvent) {
  if (event.mode?.endsWith("#virtual")) return null;
  const place = placeOf(event);
  const address = [
    place.street,
    place.locality,
    place.region,
    place.postalCode,
    place.country,
  ]
    .filter(Boolean)
    .join(", ");
  const label = [place.name, address].filter(Boolean).join(", ");
  let point: string | undefined;
  let markerLink: string | undefined;
  let embed: string | undefined;
  for (const loc of event.locations) {
    if (place.name && loc.name && loc.name !== place.name) continue;
    if (!loc.latitude?.trim() || !loc.longitude?.trim()) continue;
    const lat = Number(loc.latitude);
    const lon = Number(loc.longitude);
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) continue;
    point = lat + "," + lon;
    markerLink = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;
    const bbox = [lon - 0.006, lat - 0.003, lon + 0.006, lat + 0.003];
    embed =
      "https://www.openstreetmap.org/export/embed.html?" +
      new URLSearchParams({
        bbox: bbox.join(","),
        layer: "mapnik",
        marker: point,
      });
    break;
  }
  const query = point || label;
  if (!query) return null;
  return {
    address,
    label: label || query,
    embed,
    google:
      "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(place.street && place.locality ? label : query),
    osm:
      markerLink ||
      "https://www.openstreetmap.org/search?query=" + encodeURIComponent(query),
  };
}

export const venueOf = (event: ArtistEvent) =>
  event.mode?.endsWith("#virtual")
    ? "Online"
    : [placeOf(event).name, placeOf(event).locality, placeOf(event).country]
        .filter(Boolean)
        .join(", ") || "Venue to be announced";

export function calendarFile(event: ArtistEvent, url: string) {
  const escape = (v: string) =>
    v
      .replace(/\\/g, "\\\\")
      .replace(/\r\n|\r|\n/g, "\\n")
      .replace(/([;,])/g, "\\$1");
  const date = (s: string) =>
    new Date(s).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Rocksky//Events//EN",
    "BEGIN:VEVENT",
    "UID:" + escape(event.uri),
    "DTSTAMP:" + date(new Date().toISOString()),
    "DTSTART:" + date(event.startsAt!),
    event.endsAt && "DTEND:" + date(event.endsAt),
    "SUMMARY:" + escape(event.name),
    "LOCATION:" + escape(venueOf(event)),
    "URL:" + url,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.filter(Boolean).join("\r\n") + "\r\n";
}

export type Filters = {
  q?: string;
  city?: string;
  country?: string;
  when?: string;
  genre?: string;
  kind?: string;
  mine?: string;
  scope?: "all";
};
export function parseFilters(input: Record<string, unknown>): Filters {
  const result: Filters = {};
  for (const key of [
    "q",
    "city",
    "country",
    "when",
    "genre",
    "kind",
    "mine",
  ] as const) {
    const value =
      key === "q" && typeof input[key] === "number"
        ? String(input[key])
        : input[key];
    if (typeof value === "string" && value.trim())
      result[key] = value.slice(0, 160);
  }
  if (input.scope === "all") result.scope = "all";
  if (result.country) result.country = result.country.toUpperCase();
  return result;
}

export type ReadEvents = (
  method: string,
  params: Record<string, unknown>,
  opts: { signal: AbortSignal },
) => Promise<unknown>;
