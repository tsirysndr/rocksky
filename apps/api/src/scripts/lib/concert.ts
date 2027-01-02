// Shared concert input follows the Bandsintown v3 field names.
import { consola } from "consola";
import type * as EventMusic from "lexicon/types/app/rocksky/event/music";
import type * as CalendarEvent from "lexicon/types/community/lexicon/calendar/event";
import tzlookup from "tz-lookup";

export const CALENDAR_EVENT = "community.lexicon.calendar.event";
export const EVENT_MUSIC = "app.rocksky.event.music";

export type EventMedia = {
  $type: "community.lexicon.calendar.event#media";
  role: "thumbnail" | "header";
  alt?: string;
  content: unknown;
  aspect_ratio: { width: number; height: number };
};
export type CalendarRecord = CalendarEvent.Record & { media?: EventMedia[] };

// The subset of Bandsintown's v3 payloads this script reads.
export type ArtistInfo = {
  id?: string;
  name: string;
  url?: string;
  image_url?: string;
  thumb_url?: string;
  mbid?: string;
  upcoming_event_count?: number;
};
export type Venue = {
  name?: string;
  location?: string;
  city?: string;
  region?: string;
  country?: string;
  street_address?: string;
  postal_code?: string;
  latitude?: string | number;
  longitude?: string | number;
  timezone?: string;
};
type Offer = { type?: string; url?: string; status?: string };
export type Concert = {
  id: string;
  url?: string;
  datetime: string;
  starts_at?: string;
  ends_at?: string;
  title?: string;
  description?: string;
  festival_start_date?: string;
  festival_end_date?: string;
  venue: Venue;
  lineup?: string[];
  offers?: Offer[];
  artist?: ArtistInfo;
};

// --- conversions --------------------------------------------------------------

// Bandsintown gives wall-clock times at the venue with no offset. The venue's
// coordinates give its zone, and the zone gives the instant.
export function instant(local: string, venue: Venue): string {
  if (/(?:Z|[+-]\d{2}:?\d{2})$/.test(local))
    return new Date(local).toISOString();
  const lat = Number(venue.latitude);
  const lon = Number(venue.longitude);
  const zone =
    venue.timezone ??
    (Number.isFinite(lat) && Number.isFinite(lon)
      ? tzlookup(lat, lon)
      : undefined);
  if (!zone) {
    consola.warn(
      `No coordinates for ${venue.name ?? "venue"}; treating ${local} as UTC.`,
    );
    return new Date(`${local}Z`).toISOString();
  }
  const naive = new Date(`${local}Z`).getTime();
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const wallClock = (ms: number) => {
    const p = Object.fromEntries(
      format.formatToParts(new Date(ms)).map((x) => [x.type, x.value]),
    );
    return Date.UTC(
      +p.year,
      +p.month - 1,
      +p.day,
      +p.hour,
      +p.minute,
      +p.second,
    );
  };
  // Two passes settle the guess on either side of a DST change.
  let guess = naive - (wallClock(naive) - naive);
  guess = naive - (wallClock(guess) - guess);
  return new Date(guess).toISOString();
}

const COUNTRY_ALIASES: Record<string, string> = {
  uk: "GB",
  "united kingdom": "GB",
  england: "GB",
  scotland: "GB",
  wales: "GB",
  "northern ireland": "GB",
  usa: "US",
  "united states of america": "US",
  "czech republic": "CZ",
  russia: "RU",
  "south korea": "KR",
  "korea, republic of": "KR",
  vietnam: "VN",
  taiwan: "TW",
  macedonia: "MK",
  "north macedonia": "MK",
  türkiye: "TR",
  turkey: "TR",
  "ivory coast": "CI",
};
const COUNTRY_CODES = (() => {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  // Retired codes that ICU still names after a current country (FX = France).
  const retired = new Set([
    "AN",
    "BU",
    "CS",
    "DD",
    "FX",
    "NT",
    "SU",
    "TP",
    "YD",
    "YU",
    "ZR",
  ]);
  const map = new Map<string, string>();
  for (let a = 65; a <= 90; a++) {
    for (let b = 65; b <= 90; b++) {
      const code = String.fromCharCode(a, b);
      if (retired.has(code)) continue;
      const name = names.of(code)?.toLowerCase();
      if (name && name !== code.toLowerCase() && !map.has(name))
        map.set(name, code);
    }
  }
  return map;
})();

export function countryCode(country: string | undefined): string | undefined {
  if (!country) return undefined;
  const key = country.trim().toLowerCase();
  if (/^[a-z]{2}$/.test(key)) return key.toUpperCase();
  return COUNTRY_ALIASES[key] ?? COUNTRY_CODES.get(key);
}

const clean = (value: string | undefined) => {
  const v = value?.trim();
  return v ? v : undefined;
};

export type MusicInput = {
  $type: typeof EVENT_MUSIC;
  kind: "concert" | "festival";
  artists: EventMusic.Artist[];
  genre?: string;
  tags?: string[];
  externalIds: EventMusic.ExternalIds;
  ticketsUrl?: string;
  imageUrl?: string;
};
export type Prepared = {
  source: Concert;
  calendar: CalendarRecord;
  music: MusicInput;
  day: string;
};

const sources = {
  bandsintown: "Bandsintown",
  ticketmaster: "Ticketmaster",
  musicbrainz: "MusicBrainz",
  website: "Event website",
};
export type PrepareOptions = {
  provider: keyof typeof sources;
  artistName: string;
  genre?: string;
  poster?: boolean;
  artistUri: (name: string) => Promise<string | undefined>;
};

export async function prepare(
  event: Concert,
  artist: ArtistInfo | undefined,
  { provider, artistName, genre, poster, artistUri }: PrepareOptions,
): Promise<Prepared | undefined> {
  const venue = event.venue ?? {};
  const country = countryCode(venue.country);
  if (!country) {
    consola.warn(
      `Skipping ${event.id}: unknown country "${venue.country}" for ${venue.name}.`,
    );
    return undefined;
  }
  const startsAt = instant(event.starts_at ?? event.datetime, venue);
  const endsAt = event.ends_at ? instant(event.ends_at, venue) : undefined;
  const festival =
    Boolean(event.festival_start_date) ||
    /festival|fest\b/i.test(event.title ?? "");
  const venueName = clean(venue.name);
  const place = [
    clean(venue.city),
    country === "US" ? clean(venue.region) : undefined,
  ]
    .filter(Boolean)
    .join(", ");
  const title = clean(event.title) ?? `${artistName} at ${venueName ?? place}`;

  const locations: CalendarEvent.Record["locations"] = [
    {
      $type: "community.lexicon.location.address",
      name: venueName,
      country,
      locality: clean(venue.city),
      region: clean(venue.region),
      street: clean(venue.street_address),
      postalCode: clean(venue.postal_code),
    },
  ];
  const lat = Number(venue.latitude);
  const lon = Number(venue.longitude);
  if (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    venue.latitude != null &&
    venue.longitude != null
  ) {
    locations.push({
      $type: "community.lexicon.location.geo",
      name: venueName,
      latitude: String(venue.latitude),
      longitude: String(venue.longitude),
    });
  }

  const uris: CalendarEvent.Record["uris"] = [];
  if (event.url) uris.push({ uri: event.url, name: sources[provider] });

  const billed = (event.lineup?.length ? event.lineup : [artistName])
    .map((n) => n.trim())
    .filter(Boolean);
  if (!billed.some((n) => n.toLowerCase() === artistName.toLowerCase()))
    billed.unshift(artistName);
  const artists: EventMusic.Artist[] = [];
  for (const name of billed) {
    const headliner = name.toLowerCase() === artistName.toLowerCase();
    artists.push({
      name,
      uri: await artistUri(name),
      role: festival ? "performer" : headliner ? "headliner" : "support",
      mbid: headliner ? clean(artist?.mbid) : undefined,
    });
  }
  // The imported artist leads the billing even when Bandsintown lists openers first.
  artists.sort(
    (a, b) =>
      Number(b.name.toLowerCase() === artistName.toLowerCase()) -
      Number(a.name.toLowerCase() === artistName.toLowerCase()),
  );

  const tickets =
    event.offers?.find(
      (o) =>
        o.type?.toLowerCase() === "tickets" &&
        o.status?.toLowerCase() === "available" &&
        o.url,
    ) ?? event.offers?.find((o) => o.url);

  return {
    source: event,
    day: startsAt.slice(0, 10),
    calendar: {
      $type: CALENDAR_EVENT,
      name: title,
      description: clean(event.description),
      createdAt: "",
      startsAt,
      endsAt,
      mode: "community.lexicon.calendar.event#inperson",
      status: "community.lexicon.calendar.event#scheduled",
      locations,
      uris,
    },
    music: {
      $type: EVENT_MUSIC,
      kind: festival ? "festival" : "concert",
      artists,
      genre: clean(genre),
      externalIds:
        provider === "website" ? {} : { [provider]: String(event.id) },
      ticketsUrl: clean(tickets?.url),
      imageUrl: poster
        ? clean(artist?.image_url ?? artist?.thumb_url)
        : undefined,
    },
  };
}
