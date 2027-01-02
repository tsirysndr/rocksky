import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { createGunzip } from "node:zlib";
import Parser from "stream-json/Parser.js";
import Pick from "stream-json/filters/Pick.js";
import StreamArray from "stream-json/streamers/StreamArray.js";
import { countryCode, type Concert } from "./concert";

export type Listing = Concert & {
  provider: "ticketmaster" | "musicbrainz" | "website";
  lineup: string[];
  genre?: string;
  legacyId?: string;
  profiles?: Map<
    string,
    { ticketmasterId?: string; pictureUrl?: string; tags: string[] }
  >;
  imageUrl?: string;
  mbids?: Map<string, string>;
};

type Ticket = {
  eventId: string;
  eventName: string;
  eventStartDateTime: string;
  eventStatus: string;
  eventEndDateTime?: string;
  legacyEventId?: string;
  eventImageUrl?: string;
  eventStartLocalTime?: string;
  classificationType?: string;
  classificationSubType?: string;
  primaryEventUrl?: string;
  classificationSegment: string;
  classificationGenre?: string;
  attractions?: {
    attraction: {
      attractionName: string;
      attractionId?: string;
      attractionImageUrl?: string;
      classificationSegment?: string;
      classificationGenre?: string;
      classificationSubGenre?: string;
      classificationType?: string;
      images?: { image: { url: string; fallback: boolean; width: number } }[];
      externalLinks?: { musicbrainz_id?: string };
    };
  }[];
  venue?: {
    venueName: string;
    venueCity?: string;
    venueCountryCode: string;
    venueStateCode?: string;
    venueStreet?: string;
    venueZipCode?: string;
    venueLatitude?: number;
    venueLongitude?: number;
  };
};

function imageUrl(url?: string) {
  return typeof url === "string" &&
    /^https:\/\/([a-z0-9-]+\.)*(ticketm\.net|ticketmaster\.com)\//i.test(url) &&
    !/fallback|default_image|\/dam\/c\//i.test(url)
    ? url
    : undefined;
}

export function ticket(row: Ticket): Listing | undefined {
  const v = row.venue;
  if (
    !row.eventId ||
    !v?.venueName ||
    !v.venueCountryCode ||
    row.classificationSegment !== "Music" ||
    /^(parking|upsell|upgrade|merchandise|package|special entry)$/i.test(
      row.classificationType ?? "",
    ) ||
    /\b(parking|vip (premium |experience )?(package|upgrade)|packages?|share a suite|hospitality|golden ticket|suite rental|fast lane|premium seating|soundcheck upgrade|vip access|meet (and|&) greet|early entry upgrade|not (an? )?(event |concert )?ticket|add[- ]on|club access|ticket insurance)\b/i.test(
      row.eventName,
    ) ||
    !/^(onsale|offsale|rescheduled)$/i.test(row.eventStatus) ||
    !/(Z|[+-]\d\d:?\d\d)$/.test(row.eventStartDateTime) ||
    !Number.isFinite(Date.parse(row.eventStartDateTime))
  )
    return;
  const mbids = new Map<string, string>();
  const profiles: Listing["profiles"] = new Map();
  const names = new Set<string>();
  const uniqueNames = new Set<string>();
  for (const entry of row.attractions ?? []) {
    const name = entry.attraction?.attractionName?.trim();
    const a = entry.attraction;
    if (
      !name ||
      name.length > 256 ||
      (a.classificationSegment && a.classificationSegment !== "Music") ||
      /^(Festival|Venue|Event|Tour)$/i.test(a.classificationType ?? "")
    )
      continue;
    const pictureUrl =
      a.images
        ?.map((i) => i.image)
        .filter((i) => i && !i.fallback && imageUrl(i.url))
        .sort((a, b) => b.width - a.width)[0]?.url ??
      imageUrl(a.attractionImageUrl);
    const tags = [
      ...new Set(
        [a.classificationGenre, a.classificationSubGenre].filter(
          (t) => t && !/^(undefined|other|miscellaneous)$/i.test(t),
        ),
      ),
    ];
    profiles.set(name, {
      ticketmasterId: a.attractionId,
      pictureUrl,
      tags: tags.length
        ? tags
        : [row.classificationGenre].filter(
            (t) => t && !/^(undefined|other|miscellaneous)$/i.test(t),
          ),
    });
    if (uniqueNames.has(name.toLowerCase())) continue;
    uniqueNames.add(name.toLowerCase());
    names.add(name);
    const id = entry.attraction.externalLinks?.musicbrainz_id;
    if (typeof id === "string" && id) mbids.set(name, id);
  }
  if (!names.size) return;
  const url = /^https?:\/\//i.test(row.primaryEventUrl ?? "")
    ? row.primaryEventUrl
    : undefined;
  return {
    provider: "ticketmaster",
    id: row.eventId,
    title: row.eventName,
    legacyId: row.legacyEventId ? String(row.legacyEventId) : undefined,
    ends_at:
      row.eventEndDateTime &&
      /(?:Z|[+-]\d\d:?\d\d)$/.test(row.eventEndDateTime) &&
      Date.parse(row.eventEndDateTime) > Date.parse(row.eventStartDateTime)
        ? row.eventEndDateTime
        : undefined,
    datetime: row.eventStartDateTime,
    profiles,
    imageUrl:
      imageUrl(row.eventImageUrl) ?? profiles.get([...names][0])?.pictureUrl,
    genre:
      row.classificationGenre &&
      !/^(undefined|other|miscellaneous)$/i.test(row.classificationGenre)
        ? row.classificationGenre
        : profiles.get([...names][0])?.tags[0],
    lineup: [...names],
    mbids,
    url,
    offers: url ? [{ url }] : [],
    venue: {
      name: v.venueName,
      city: v.venueCity,
      country: v.venueCountryCode,
      region: v.venueStateCode,
      street_address: v.venueStreet,
      postal_code: v.venueZipCode,
      latitude: v.venueLatitude,
      longitude: v.venueLongitude,
    },
  };
}

// Fetch may already have decoded Content-Encoding. The raw feed can also be a .gz file.
export async function* readTickets(input: Readable) {
  const chunks = input[Symbol.asyncIterator]();
  const prefix: Buffer[] = [];
  let size = 0;
  while (size < 2) {
    const next = await chunks.next();
    if (next.done) throw Error("Empty Ticketmaster feed");
    const chunk = Buffer.from(next.value);
    prefix.push(chunk);
    size += chunk.length;
  }
  const data = Readable.from(
    (async function* () {
      yield* prefix;
      yield* chunks;
    })(),
  );
  const gzip = Buffer.concat(prefix, 2).readUInt16BE() === 0x1f8b;
  const rows = new StreamArray();
  const done = pipeline([
    data,
    ...(gzip ? [createGunzip()] : []),
    new Parser(),
    new Pick({ filter: "events" }),
    rows,
  ]).catch((error) => {
    rows.destroy(error);
    return error;
  });
  try {
    let count = 0;
    for await (const { value } of rows) {
      count++;
      const show = ticket(value);
      if (show) yield show;
    }
    const error = await done;
    if (error) throw error;
    if (!count) throw Error("Missing or empty Ticketmaster events array");
  } finally {
    rows.destroy();
    input.destroy();
  }
}

export async function* ticketmaster(country: string, key: string) {
  const url = new URL(
    "https://app.ticketmaster.com/discovery-feed/v2/events.json",
  );
  url.searchParams.set("countryCode", country);
  url.searchParams.set("apikey", key);
  const response = await fetch(url, { signal: AbortSignal.timeout(600000) });
  if (!response.ok || !response.body)
    throw Error(`Ticketmaster ${country} HTTP ${response.status}`);
  yield* readTickets(
    Readable.fromWeb(response.body as import("node:stream/web").ReadableStream),
  );
}

type Place = {
  id: string;
  name: string;
  address?: string;
  coordinates?: { latitude: string; longitude: string };
  area?: { name: string; type: string; "iso-3166-1-codes"?: string[] };
};
type Show = {
  id: string;
  type: string;
  name: string;
  cancelled?: boolean;
  time?: string;
  "life-span"?: { begin?: string };
  relations?: {
    type: string;
    artist?: { name: string; id: string };
    place?: { id: string };
  }[];
};

function venueId(show: Show) {
  return show.relations?.find((r) => r.type === "held at")?.place?.id;
}
export function brainzShow(show: Show, place?: Place): Listing | undefined {
  const date = show["life-span"]?.begin;
  const coords = place?.coordinates;
  const country =
    place?.area?.["iso-3166-1-codes"]?.[0] ??
    countryCode(place?.address?.split(",").pop());
  if (
    !show.id ||
    show.cancelled ||
    show.type !== "Concert" ||
    !place?.name ||
    !country ||
    !coords ||
    !coords.latitude ||
    !coords.longitude ||
    !Number.isFinite(+coords.latitude) ||
    !Number.isFinite(+coords.longitude) ||
    Math.abs(+coords.latitude) > 90 ||
    Math.abs(+coords.longitude) > 180 ||
    !date ||
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    !show.time ||
    !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(show.time)
  )
    return;
  const mbids = new Map<string, string>();
  for (const role of ["main performer", "support act", "performer", "DJ"]) {
    for (const r of show.relations ?? [])
      if (r.type === role && r.artist?.name)
        mbids.set(r.artist.name, r.artist.id);
  }
  if (!mbids.size) return;
  return {
    provider: "musicbrainz",
    id: show.id,
    title: show.name,
    url: `https://musicbrainz.org/event/${show.id}`,
    datetime: date + "T" + show.time,
    lineup: [...mbids.keys()],
    mbids,
    venue: {
      name: place.name,
      city: place.area?.type === "City" ? place.area.name : undefined,
      country,
      ...coords,
    },
  };
}

let nextCall = 0;
async function search<T>(
  entity: string,
  query: string,
  offset = 0,
): Promise<T> {
  const params = new URLSearchParams({
    query,
    fmt: "json",
    limit: "100",
    offset: String(offset),
  });
  for (let attempt = 0; ; attempt++) {
    await sleep(Math.max(0, nextCall - Date.now()));
    nextCall = Date.now() + 1100;
    const response = await fetch(
      `https://musicbrainz.org/ws/2/${entity}/?${params}`,
      {
        headers: { "User-Agent": "Rocksky/1.0 (https://rocksky.app)" },
        signal: AbortSignal.timeout(30000),
      },
    );
    if (response.ok) return (await response.json()) as T;
    await response.body?.cancel();
    if (attempt >= 3 || ![429, 502, 503, 504].includes(response.status))
      throw Error(`MusicBrainz ${entity} HTTP ${response.status}`);
    await sleep(
      Math.max(
        2000 * 2 ** attempt,
        Number(response.headers.get("retry-after")) * 1000 || 0,
      ),
    );
  }
}

export async function* musicbrainz(days: number) {
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const query = `begin:[${day(-1)} TO ${day(days)}]`;
  const places = new Map<string, Place>();
  for (let offset = 0; ; offset += 100) {
    const page = await search<{ events: Show[]; count: number }>(
      "event",
      query,
      offset,
    );
    const shows = page.events.filter(
      (e) => e.type === "Concert" && e.time && !e.cancelled,
    );
    const ids = [
      ...new Set(shows.map(venueId).filter((id) => id && !places.has(id))),
    ];
    while (ids.length) {
      const batch = ids.splice(0, 25);
      const result = await search<{ places: Place[] }>(
        "place",
        batch.map((id) => "pid:" + id).join(" OR "),
      );
      for (const place of result.places) places.set(place.id, place);
    }
    for (const show of shows) {
      const item = brainzShow(show, places.get(venueId(show)));
      if (item) yield item;
    }
    if (!page.events.length || offset + 100 >= page.count) break;
  }
}

// Discovery's multi-GB exports put eventId first on each event. Decode one
// object at a time with native JSON.parse on small boards. The caller discards
// the entire market on a malformed boundary or a manifest count mismatch.
export async function* discoveryFeed(input: Readable, expected: number) {
  const stream = createGunzip({ chunkSize: 256 * 1024 }).setEncoding("utf8");
  const done = pipeline(input, stream).catch((error) => {
    stream.destroy(error);
    return error;
  });
  let pending = "",
    count = 0;
  function decode(value: string) {
    if (count === 0) {
      const prefix = /^\s*\{\s*"events"\s*:\s*\[/;
      if (!prefix.test(value)) throw Error("Invalid events array");
      value = value.replace(prefix, "");
    }
    const row = JSON.parse(value);
    if (!row.eventId) throw Error("Invalid event");
    count++;
    return ticket(row);
  }
  try {
    for await (const chunk of stream) {
      pending += chunk;
      const boundary = /}\s*,\s*(?=\{\s*"eventId"\s*:)/g;
      let start = 0;
      for (let m = boundary.exec(pending); m; m = boundary.exec(pending)) {
        const show = decode(pending.slice(start, m.index + 1));
        if (show) yield show;
        start = boundary.lastIndex;
      }
      pending = pending.slice(start);
      if (pending.length > 8 * 1024 * 1024)
        throw Error("Unsupported Discovery feed structure");
    }
    const error = await done;
    if (error) throw error;
    const last = decode(pending.replace(/\]\s*\}\s*$/, ""));
    if (last) yield last;
    if (count !== expected)
      throw Error(
        "Discovery feed count mismatch: " + count + " of " + expected,
      );
  } finally {
    stream.destroy();
    input.destroy();
  }
}
