import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { ticket, discoveryFeed, type Listing } from "./concert-feeds";
import { cooldown, type Credit } from "./ticketmaster-worker";

const root =
  process.env.STATE_DIRECTORY ||
  join(homedir(), ".local/state/rocksky-concerts");
mkdirSync(root, { recursive: true, mode: 0o700 });
export function read<T>(file: string, fallback: T): T {
  const path = join(root, file);
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback;
}
export function save(file: string, data: unknown) {
  const path = join(root, file);
  writeFileSync(path + ".tmp", JSON.stringify(data), {
    mode: 0o600,
    flush: true,
  });
  renameSync(path + ".tmp", path);
}

const defaults = {
  uploads: [] as number[],
  blob: 0,
  credits: [] as Credit[],
  ticketmaster: 0,
  pds: 0,
};
export const state = { ...defaults, ...read("limits.json", defaults) };
export function persist() {
  save("limits.json", state);
}
type Manifest = {
  countries: Record<
    string,
    {
      JSON: {
        uri: string;
        compressed_size_bytes: number;
        num_events: number;
        last_updated: string;
      };
    }
  >;
};

async function download(url: URL) {
  await sleep(1500);
  if (state.ticketmaster > Date.now())
    throw Error("Ticketmaster cooldown active");
  const response = await fetch(url, {
    signal: AbortSignal.timeout(90 * 60000),
    redirect: "error",
  });
  if (
    response.status === 429 ||
    response.headers.get("rate-limit-available") === "0"
  ) {
    state.ticketmaster = Math.max(
      cooldown(response.headers, Date.now()),
      Date.now() + 3600000,
    );
    persist();
  }
  if (!response.ok || !response.body)
    throw Error("Feed HTTP " + response.status);
  return response;
}

export async function manifest() {
  const day = new Date().toISOString().slice(0, 10);
  const cache = read<{ day: string; data: Manifest }>("manifest.json", null);
  if (cache?.day === day) return cache.data;
  const key = process.env.TICKETMASTER_API_KEY;
  if (!key) throw Error("Missing TICKETMASTER_API_KEY");
  const url = new URL("https://app.ticketmaster.com/discovery-feed/v2/events");
  url.searchParams.set("apikey", key);
  const data = (await (await download(url)).json()) as Manifest;
  if (!data.countries) throw Error("Invalid feed manifest");
  save("manifest.json", { day, data });
  return data;
}

type Classification = {
  segment?: { name: string };
  genre?: { name: string };
  subGenre?: { name: string };
  type?: { name: string };
};
type SearchEvent = {
  id: string;
  name: string;
  url?: string;
  dates: {
    start: { dateTime?: string; timeTBA?: boolean; dateTBD?: boolean };
    end?: { dateTime?: string };
    status: { code: string };
  };
  classifications?: Classification[];
  _embedded?: {
    venues?: {
      name: string;
      country?: { countryCode: string };
      city?: { name: string };
      address?: { line1: string };
      postalCode?: string;
      location?: { latitude: string; longitude: string };
    }[];
    attractions?: {
      name: string;
      id: string;
      classifications?: Classification[];
      images?: { url: string; width: number; fallback: boolean }[];
    }[];
  };
};

// Japan is searchable even when omitted from the bulk manifest.
function searchTicket(e: SearchEvent) {
  const v = e._embedded?.venues?.[0],
    start = e.dates.start;
  if (
    v?.country?.countryCode !== "JP" ||
    !start.dateTime ||
    start.timeTBA ||
    start.dateTBD
  )
    return;
  const c = e.classifications?.find((x) => x.segment?.name === "Music");
  if (!c) return;
  return ticket({
    eventId: e.id,
    eventName: e.name,
    primaryEventUrl: e.url,
    eventStartDateTime: start.dateTime,
    eventEndDateTime: e.dates.end?.dateTime,
    eventStatus: e.dates.status.code,
    classificationSegment: "Music",
    classificationGenre: c.genre?.name,
    classificationType: c.type?.name,
    venue: {
      venueName: v.name,
      venueCountryCode: "JP",
      venueCity: v.city?.name,
      venueStreet: v.address?.line1,
      venueZipCode: v.postalCode,
      venueLatitude: v.location?.latitude
        ? Number(v.location.latitude)
        : undefined,
      venueLongitude: v.location?.longitude
        ? Number(v.location.longitude)
        : undefined,
    },
    attractions: e._embedded?.attractions?.map((a) => {
      const cls = a.classifications?.[0];
      return {
        attraction: {
          attractionName: a.name,
          attractionId: a.id,
          classificationSegment: cls?.segment?.name,
          classificationGenre: cls?.genre?.name,
          classificationSubGenre: cls?.subGenre?.name,
          classificationType: cls?.type?.name,
          images: a.images?.map((image) => ({ image })),
        },
      };
    }),
  });
}

async function japanSearch() {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  const cached = read<{ day: string; events: SearchEvent[] }>(
    "JP-search.json",
    null,
  );
  const events: SearchEvent[] = [];
  if (cached?.day === day) events.push(...cached.events);
  else {
    const apikey = process.env.TICKETMASTER_API_KEY;
    if (!apikey) throw Error("Missing TICKETMASTER_API_KEY");
    const url = new URL(
      "https://app.ticketmaster.com/discovery/v2/events.json",
    );
    const utc = (ms: number) =>
      new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
    url.search = new URLSearchParams({
      apikey,
      countryCode: "JP",
      classificationName: "music",
      size: "200",
      sort: "date,asc",
      startDateTime: utc(now),
      endDateTime: utc(now + 90 * 86400000),
    }).toString();
    for (let page = 0; page < 5; page++) {
      url.searchParams.set("page", String(page));
      const data = (await (await download(url)).json()) as {
        page: { totalPages: number; totalElements: number };
        _embedded?: { events: SearchEvent[] };
      };
      if (
        !Number.isInteger(data.page?.totalPages) ||
        (data.page.totalElements && !data._embedded?.events?.length)
      )
        throw Error("Invalid JP search response");
      events.push(...(data._embedded?.events ?? []));
      if (page + 1 >= data.page.totalPages) break;
    }
    save("JP-search.json", { day, events });
  }
  const items = events
    .map(searchTicket)
    .filter(
      (show): show is Listing =>
        !!show &&
        show.lineup.length <= 50 &&
        Date.parse(show.datetime) > now &&
        Date.parse(show.datetime) < now + 90 * 86400000,
    );
  console.log("JP", items.length, "upcoming concerts via Discovery search");
  return items.sort((a, b) => Date.parse(a.datetime) - Date.parse(b.datetime));
}

export async function countryFeed(
  code: string,
  info?: Manifest["countries"][string]["JSON"],
) {
  if (!info && code === "JP") return japanSearch();
  if (!info) throw Error("Missing bulk feed for " + code);
  const url = new URL(info.uri);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".amazonaws.com"))
    throw Error("Unexpected feed host");
  const path = join(root, code + ".json.gz");
  const tag = code + ".json";
  if (
    read(tag, "") !== info.uri ||
    !existsSync(path) ||
    statSync(path).size !== info.compressed_size_bytes
  ) {
    console.log("Downloading", code, info.num_events, "listings");
    const response = await download(url);
    await pipeline(
      response.body as import("node:stream/web").ReadableStream,
      createWriteStream(path + ".part", { mode: 0o600 }),
    );
    if (statSync(path + ".part").size !== info.compressed_size_bytes)
      throw Error("Incomplete feed");
    renameSync(path + ".part", path);
    save(tag, info.uri);
  }
  const items: Listing[] = [];
  const now = Date.now();
  for await (const show of discoveryFeed(
    createReadStream(path),
    info.num_events,
  )) {
    const start = Date.parse(show.datetime);
    if (
      start > now &&
      start < now + 90 * 86400000 &&
      show.venue.country === code &&
      show.lineup.length <= 50
    )
      items.push(show);
  }
  console.log(code, items.length, "upcoming concerts");
  return items.sort((a, b) => Date.parse(a.datetime) - Date.parse(b.datetime));
}
