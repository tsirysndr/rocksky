// One bounded, Ticketmaster-only sweep. Run with --publish to write to rocksky.app.
import { AtpAgent, jsonToLex } from "@atproto/api";
import { createServer } from "node:net";
import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import sharp from "sharp";
import { EVENT_MUSIC, CALENDAR_EVENT, type Prepared } from "./concert";
import { type Listing } from "./concert-feeds";
import { SeenShows, indexArtists, matchShow } from "./concert-sync";
import {
  manifest,
  countryFeed,
  state,
  persist,
  save,
  read,
} from "./ticketmaster-cache";
import {
  markets,
  ticketLinkId,
  artistCollection,
  publisher,
  artistRecord,
  recordKey,
  create,
  eventWrites,
  hash,
  budget,
  dailyWait,
  pdsPause,
  type Profile,
} from "./ticketmaster-worker";

export { markets };
export type Options = { publish: boolean; limit: number; market: string };
export function options(args: string[]): Options {
  const { values } = parseArgs({
    args,
    options: {
      publish: { type: "boolean" },
      limit: { type: "string" },
    },
  });
  const limit = Number(values.limit ?? 2_147_483_647); // PureScript Int maximum
  const market = process.env.CONCERT_MARKET ?? "";
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 2_147_483_647)
    throw Error("Expected --limit 1..2147483647");
  if (market && !markets.includes(market))
    throw Error("Invalid CONCERT_MARKET");
  return { publish: !!values.publish, limit, market };
}
const db = new pg.Client({
  connectionString:
    process.env.XATA_WRITE_POSTGRES_URL || process.env.XATA_POSTGRES_URL,
  connectionTimeoutMillis: 15000,
  statement_timeout: 60000,
});
const seen = new SeenShows();
const ids = new Set<string>();
const publishedArtists = new Map<string, { uri: string; profile: Profile }>();
const normalized = (s: string) => s.trim().toLowerCase();

function remember(id: string, links: string[]) {
  if (id) ids.add(id.toLowerCase());
  for (const url of links) {
    const match = ticketLinkId(url);
    if (match) ids.add(match);
  }
}

async function indexed() {
  const { rows } =
    await db.query(`select e.music_uri,e.external_ids,e.starts_at,e.locations,e.tickets_url,e.uris,
 array_remove(array_agg(a.name),NULL) as names from events e
 left join event_artists a on a.event_id=e.xata_id group by e.xata_id`);
  for (const e of rows) {
    const venue = e.locations?.find((l) => l.country && l.name);
    seen.add(
      e.external_ids,
      e.names,
      e.starts_at?.toISOString(),
      venue?.name,
      venue?.country,
    );
    remember(e.external_ids?.ticketmaster, [
      e.tickets_url,
      ...(e.uris ?? []).map((u) => u.uri),
    ]);
  }
  // Read exclusions last so a concurrent delete cannot fall between snapshots.
  const removed = await db.query(
    "select ticketmaster_id from removed_ticketmaster_events",
  );
  for (const row of removed.rows) ids.add(row.ticketmaster_id);
  return new Set(rows.map((e) => e.music_uri));
}

// Include already committed records while Jetstream is catching up.
async function repository(index: Set<string>) {
  const doc = await fetch("https://plc.directory/" + publisher, {
    signal: AbortSignal.timeout(30000),
  });
  if (!doc.ok) throw Error("DID lookup failed");
  const service = (
    (await doc.json()) as {
      service: { type: string; serviceEndpoint: string }[];
    }
  ).service.find((s) => s.type === "AtprotoPersonalDataServer").serviceEndpoint;
  const repo = new AtpAgent({ service, fetch: pdsFetch }).com.atproto.repo;
  for (const collection of [artistCollection, EVENT_MUSIC]) {
    let cursor: string | undefined;
    do {
      await sleep(400);
      const { data } = await repo.listRecords({
        repo: publisher,
        collection,
        limit: 100,
        cursor,
      });
      for (const { uri, value } of data.records) {
        const v = value as any;
        if (collection === artistCollection) {
          publishedArtists.set(normalized(v.name), { uri, profile: v });
          continue;
        }
        const tm = v.externalIds?.ticketmaster;
        if (index.has(uri)) continue;
        remember(tm, [v.ticketsUrl]);
        if (!v.subject?.uri?.startsWith(`at://${publisher}/${CALENDAR_EVENT}/`))
          continue;
        const rkey = v.subject.uri.split("/").pop();
        await sleep(400);
        const calendar = (
          await repo.getRecord({
            repo: publisher,
            collection: CALENDAR_EVENT,
            rkey,
          })
        ).data.value as any;
        const venue = calendar.locations?.find((l) => l.country && l.name);
        seen.add(
          v.externalIds,
          v.artists.map((a) => a.name),
          calendar.startsAt,
          venue?.name,
          venue?.country,
        );
        remember(
          tm,
          (calendar.uris ?? []).map((u) => u.uri),
        );
      }
      cursor = data.cursor;
    } while (cursor);
  }
}

// The artist indexer records the picture but drops the tags. Only fill missing
// fields on our own newly published artists, including after a process restart.
type Pending = { uri: string; profile: Profile };
async function fillArtists(records: Pending[]) {
  for (const { uri, profile } of records) {
    await db.query(
      `insert into artists(name,sha256,uri,picture,genres) values($1,$2,$3,$4,$5)
 on conflict (sha256) do update set
 uri=coalesce(artists.uri,excluded.uri),picture=coalesce(artists.picture,excluded.picture),
 genres=case when coalesce(cardinality(artists.genres),0)=0 then excluded.genres else artists.genres end
 where artists.uri is null or artists.uri=excluded.uri`,
      [profile.name, hash(profile.name), uri, profile.pictureUrl, profile.tags],
    );
  }
  if (records.length) save("pending.json", []);
}

let agent: AtpAgent;
async function login() {
  const password = process.env.ROCKSKY_CONCERTS_APP_PASSWORD;
  if (!password) throw Error("Missing ROCKSKY_CONCERTS_APP_PASSWORD");
  agent = new AtpAgent({ service: "https://bsky.social", fetch: pdsFetch });
  await agent.login({ identifier: "rocksky.app", password });
  if (agent.assertDid !== publisher) throw Error("Publisher DID mismatch");
}

let retry = false;
export function failureCode() {
  return retry ? 75 : 1;
}
function checkCooldown() {
  if (state.pds > Date.now()) {
    retry = true;
    throw Error(
      "PDS requests paused until " + new Date(state.pds).toISOString(),
    );
  }
}

// Check before each PDS call, including automatic session refreshes. Keep
// successful responses intact so the final accepted commit is reconciled.
const pdsFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  checkCooldown();
  const res = await fetch(input, init);
  const path = new URL(input instanceof Request ? input.url : String(input))
    .pathname;
  const blob = path.endsWith("/com.atproto.repo.uploadBlob");
  const until = pdsPause(res.status, res.headers, Date.now(), blob);
  if (until) {
    const scope = blob ? "blob" : "pds";
    state[scope] = Math.max(state[scope], until);
    persist();
    console.warn(
      "PDS",
      path,
      res.status,
      "paused until",
      new Date(state[scope]).toISOString(),
    );
    if (!blob && res.status === 429) retry = true;
  }
  return res;
}) as typeof fetch;

async function poster(show: Prepared) {
  const url = show.music.imageUrl;
  const now = Date.now();
  if (!url || state.blob > now) return;
  // Blob uploads have their own 1,000/day quota. Leave room for other apps.
  state.uploads = state.uploads.filter((at) => at > now - 86400000);
  if (state.uploads.length >= 900) return;
  let data: Awaited<ReturnType<typeof posterBytes>>;
  try {
    data = await posterBytes(url);
  } catch {
    console.warn("Image unavailable for", show.source.id);
    return;
  }
  if (!data) return;
  checkCooldown();
  state.uploads.push(Date.now());
  persist();
  let result;
  try {
    result = await agent.com.atproto.repo.uploadBlob(data.data, {
      encoding: "image/webp",
    });
  } catch (error) {
    // A refreshSession 429 is account-wide. Only degrade for uploadBlob itself.
    if (
      state.blob > Date.now() &&
      (error.status === 429 || error.error === "RateLimitExceeded")
    ) {
      console.warn("Using poster URL for", show.source.id);
      return;
    }
    throw error;
  }
  const { blob } = result.data;
  show.calendar.media = [
    {
      $type: "community.lexicon.calendar.event#media",
      role: "thumbnail",
      alt: show.calendar.name,
      content: blob,
      aspect_ratio: { width: data.info.width, height: data.info.height },
    },
  ];
}
async function posterBytes(url: string) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok || Number(response.headers.get("content-length")) > 8000000)
    return;
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > 8000000) return;
  return sharp(bytes, { limitInputPixels: 25000000 })
    .resize(900, 900, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer({ resolveWithObject: true });
}

// Leave an hour of margin before the service's 16-hour timeout.
const deadline = Date.now() + 15 * 3600000;
async function reserve(creates: number, startsAt: number) {
  for (;;) {
    checkCooldown();
    const now = Date.now();
    state.credits = state.credits.filter((c) => c.at > now - 86400000);
    const status = budget(state.credits, creates, now);
    if (status === "daily") {
      const delay = dailyWait(state.credits, creates, now);
      if (delay === null || now + delay >= deadline) return false;
      if (delay > 60000)
        console.log(
          "Waiting for PDS credits until",
          new Date(now + delay).toISOString(),
        );
      await sleep(delay);
      continue;
    }
    const last = state.credits.at(-1);
    const wait = Math.max(
      state.pds - now,
      last ? last.at + last.points * 1100 - now : 0,
    );
    if (status === "hourly" || wait > 0) {
      await sleep(Math.max(wait, 1000));
      continue;
    }
    if (now >= startsAt) return "expired";
    state.credits.push({ at: now, points: creates * 3 });
    persist();
    return true;
  }
}

type Attempt = { id: string; createdAt?: string };
let attempt: Attempt | null = null;

// Rebuild from the current feeds so cancellations and edits are respected.
// The interrupted item still goes through all normal eligibility checks.
export function prioritize(queue: Listing[]) {
  if (!attempt) return queue;
  const index = queue.findIndex((item) => item.id === attempt.id);
  if (index < 0) return queue;
  console.log("Checking interrupted Ticketmaster event", attempt.id);
  return [queue[index], ...queue.slice(0, index), ...queue.slice(index + 1)];
}

export async function submit(item: Listing, publish: boolean, count: number) {
  const show = await matchShow(
    item,
    artists,
    seen,
    Date.now(),
    Date.now() + 90 * 86400000,
    true,
  );
  if (!show) return "duplicate";
  if (publish) {
    const newArtists = show.music.artists.filter(
      (a) =>
        !artists.has(normalized(a.name)) &&
        !publishedArtists.has(normalized(a.name)),
    );
    const reserved = await reserve(
      newArtists.length + 2,
      Date.parse(show.calendar.startsAt),
    );
    if (!reserved) return "budget";
    if (reserved === "expired") return "duplicate";
  }
  // If the process died during applyWrites, repository() reconciles a successful
  // commit first. Otherwise repeat the exact creation time and keys for a retry.
  const createdAt =
    (attempt?.id === item.id && attempt.createdAt) || new Date().toISOString();
  if (publish) {
    attempt = { id: item.id, createdAt };
    save("attempt.json", attempt);
    if (!agent) await login();
    await poster(show);
  }
  const writes: ReturnType<typeof create>[] = [];
  const missing: Pending[] = [];
  for (const a of show.music.artists) {
    const key = normalized(a.name);
    const attractionId = item.profiles.get(a.name)?.ticketmasterId;
    if (attractionId) a.externalIds = { ticketmaster: attractionId };
    if (artists.has(key)) continue;
    const previous = publishedArtists.get(key);
    if (previous) {
      a.uri = previous.uri;
      missing.push(previous);
      continue;
    }
    const profile = artistRecord(a.name, item, createdAt);
    const rkey = recordKey(createdAt, writes.length);
    a.uri = `at://${publisher}/${artistCollection}/${rkey}`;
    writes.push(create(artistCollection, rkey, profile));
    missing.push({ uri: a.uri, profile });
  }
  if (publish) {
    writes.push(...(await eventWrites(show, createdAt)));
    // A single create-only commit contains both halves and any missing artists.
    const receipt = await agent.com.atproto.repo.applyWrites({
      repo: publisher,
      writes: writes.map((w) => ({
        ...w,
        value: jsonToLex(w.value) as object,
      })),
    });
    if (missing.length) {
      save("pending.json", missing);
      await fillArtists(missing);
    }
    const calendar = receipt.data.results?.[writes.length - 2];
    if (calendar && calendar.cid !== writes.at(-1).value.subject.cid)
      throw Error("Calendar CID mismatch");
    attempt = null;
    save("attempt.json", null);
    console.log(
      "Published",
      item.id,
      show.calendar.name,
      missing.length,
      "new artists",
    );
  } else if (count < markets.length)
    console.log(
      "Preview",
      item.id,
      show.calendar.name,
      show.calendar.startsAt,
      missing.length,
      "new artists",
    );
  for (const artist of missing) {
    artists.set(normalized(artist.profile.name), artist.uri);
    publishedArtists.set(normalized(artist.profile.name), artist);
  }
  remember(item.id, [item.url]);
  return "accepted";
}
let artists: Map<string, string>;
let ambiguous: Set<string>;
const feeds = new Map<string, Listing[]>();
let catalog: Awaited<ReturnType<typeof manifest>>;

// The Pi uses transaction pooling. Session advisory locks can leak back
// into the pool, so guard the local timer and manual runs with an OS lock.
const guard = createServer();
export async function open(publish: boolean) {
  await new Promise<void>((resolve, reject) => {
    guard.once("error", reject);
    const socket =
      process.platform === "linux"
        ? "\0rocksky-concerts-" + publisher
        : "/tmp/rocksky-concerts-" + process.getuid() + ".sock";
    guard.listen(socket, resolve);
  });
  checkCooldown();
  await db.connect();
  db.on("error", () => {
    console.error("PostgreSQL disconnected");
    process.exit(1);
  });
  if (publish) {
    attempt = read<Attempt | null>("attempt.json", null);
    await fillArtists(read<Pending[]>("pending.json", []));
  }
  catalog = await manifest();
}
export async function load(code: string) {
  const rows = await countryFeed(code, catalog.countries[code]?.JSON);
  feeds.set(code, rows);
  return rows;
}
export async function index() {
  const listings = [...feeds.values()].flat();
  await repository(await indexed());
  const names = [
    ...new Set(listings.flatMap((item) => item.lineup.map(normalized))),
  ];
  const matchedRows = (
    await db.query(
      "select name,uri from artists where lower(name)=any($1::text[])",
      [names],
    )
  ).rows;
  artists = indexArtists(matchedRows);
  ambiguous = new Set(
    matchedRows
      .map((row) => normalized(row.name))
      .filter((name) => !artists.has(name)),
  );
}
export function inspect(item: Listing) {
  const known =
    ids.has(ticketLinkId(item.url)) ||
    ids.has(item.id.toLowerCase()) ||
    ids.has(item.legacyId?.toLowerCase());
  let conflict = false,
    incomplete = false;
  for (const name of item.lineup) {
    const key = normalized(name);
    const previous =
      publishedArtists.get(key)?.profile.externalIds?.ticketmaster;
    const profile = item.profiles.get(name);
    if (
      ambiguous.has(key) ||
      (previous &&
        profile?.ticketmasterId &&
        previous !== profile.ticketmasterId)
    )
      conflict = true;
    if (
      !artists.has(key) &&
      !publishedArtists.has(key) &&
      (!profile?.pictureUrl || !profile.tags.length)
    )
      incomplete = true;
  }
  return { known, conflict, incomplete };
}

export async function guarded<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error.status === 429 || error.error === "RateLimitExceeded") {
      state.pds = Math.max(
        state.pds,
        pdsPause(429, new Headers(error.headers ?? {}), Date.now()),
      );
      persist();
      retry = true;
    }
    throw new Error(
      String(
        error.error ??
          error.message ??
          error.code ??
          "Ticketmaster worker failed",
      ),
    );
  }
}
export async function close() {
  if (guard.listening) guard.close();
  await db.end();
}
