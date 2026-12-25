// Imports an artist's upcoming shows from the Bandsintown public API and
// publishes each one as the community.lexicon.calendar.event +
// app.rocksky.event.music pair that `bun event` writes by hand.
//
//   bun event:bandsintown -- <publisher handle|did> <artist name> [options]
//
//   --from <file.json>  read a saved API response instead of calling Bandsintown
//   --dry-run           show what would be published and stop
//   --yes               publish without asking
//   --limit <n>         only the first n upcoming shows
//   --genre <name>      main genre written on every event
//   --poster            use the artist's Bandsintown photo as the poster
//   --force             publish shows that look like duplicates too
//
// Live fetches need BANDSINTOWN_APP_ID, the app id Bandsintown hands out at
// https://artists.bandsintown.com/support/api-installation. The site itself is
// behind Cloudflare and refuses headless browsers, so there is no scraping path.

import { readFile } from "node:fs/promises";
import chalk from "chalk";
import { consola } from "consola";
import { ctx } from "context";
import { and, eq, isNull, sql } from "drizzle-orm";
import type * as EventMusic from "lexicon/types/app/rocksky/event/music";
import { createAgent } from "lib/agent";
import prompts from "prompts";
import tables from "schema";
import sharp from "sharp";
import {
  type BitArtist,
  type BitEvent,
  CALENDAR_EVENT,
  type CalendarRecord,
  EVENT_MUSIC,
  type EventMedia,
  type Prepared,
  prepare,
} from "./lib/bandsintown";

const API = "https://rest.bandsintown.com";

// --- arguments ---------------------------------------------------------------

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  args.splice(i, 1);
  return true;
};
const option = (name: string) => {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const [, value] = args.splice(i, 2);
  return value;
};

const dryRun = flag("--dry-run") ?? false;
const yes = flag("--yes") ?? false;
const poster = flag("--poster") ?? false;
const force = flag("--force") ?? false;
const from = option("--from");
const genre = option("--genre");
const limit = Number(option("--limit") ?? Infinity);
const [publisher, ...nameParts] = args;
const artistName = nameParts.join(" ").trim();

if (!publisher || !artistName) {
  consola.error(
    "Usage: bun event:bandsintown -- <handle|did> <artist name> [--from file.json] [--dry-run] [--yes] [--limit n] [--genre name] [--poster] [--force]",
  );
  process.exit(1);
}

// --- Bandsintown --------------------------------------------------------------

async function bandsintown<T>(path: string): Promise<T> {
  const appId = process.env.BANDSINTOWN_APP_ID;
  if (!appId) {
    consola.error(
      "BANDSINTOWN_APP_ID is not set. Request one at https://artists.bandsintown.com/support/api-installation or pass --from <file.json>.",
    );
    process.exit(1);
  }
  const url = `${API}${path}${path.includes("?") ? "&" : "?"}app_id=${encodeURIComponent(appId)}`;
  const response = await fetch(url, {
    headers: { accept: "application/json" },
  });
  if (!response.ok) {
    consola.error(
      `Bandsintown answered ${response.status} for ${path}: ${(await response.text()).slice(0, 200)}`,
    );
    process.exit(1);
  }
  return (await response.json()) as T;
}

async function loadEvents(): Promise<{
  events: BitEvent[];
  artist?: BitArtist;
}> {
  const slug = encodeURIComponent(artistName.replace(/\//g, "%252F"));
  if (from) {
    const parsed = JSON.parse(await readFile(from, "utf8"));
    const events: BitEvent[] = Array.isArray(parsed)
      ? parsed
      : (parsed.events ?? []);
    return {
      events,
      artist: Array.isArray(parsed) ? events[0]?.artist : parsed.artist,
    };
  }
  const [artist, events] = await Promise.all([
    bandsintown<BitArtist | { error?: string }>(`/artists/${slug}`),
    bandsintown<BitEvent[] | { error?: string }>(
      `/artists/${slug}/events?date=upcoming`,
    ),
  ]);
  if (!Array.isArray(events)) {
    consola.error(
      `Bandsintown has no events for "${artistName}": ${JSON.stringify(events)}`,
    );
    process.exit(1);
  }
  return { events, artist: "name" in artist ? artist : undefined };
}

async function artistUri(name: string) {
  const row = await ctx.db
    .select({ uri: tables.artists.uri })
    .from(tables.artists)
    .where(sql`lower(${tables.artists.name}) = lower(${name})`)
    .limit(1)
    .then((rows) => rows[0]);
  return row?.uri ?? undefined;
}

// --- duplicates ---------------------------------------------------------------

async function alreadyPublished(
  prepared: Prepared,
): Promise<string | undefined> {
  const byId = await ctx.db
    .select({ uri: tables.events.uri })
    .from(tables.events)
    .where(
      sql`${tables.events.externalIds}->>'bandsintown' = ${String(prepared.source.id)}`,
    )
    .limit(1)
    .then((rows) => rows[0]);
  if (byId) return `same Bandsintown id → ${byId.uri}`;
  const sameDay = await ctx.db
    .select({ name: tables.events.name, uri: tables.events.uri })
    .from(tables.events)
    .innerJoin(
      tables.eventArtists,
      eq(tables.eventArtists.eventId, tables.events.id),
    )
    .where(
      and(
        isNull(tables.events.duplicateOf),
        sql`lower(${tables.eventArtists.name}) = lower(${artistName})`,
        sql`to_char(${tables.events.startsAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD') = ${prepared.day}`,
      ),
    )
    .limit(1)
    .then((rows) => rows[0]);
  if (sameDay)
    return `${artistName} already plays on ${prepared.day} → ${sameDay.uri}`;
  return undefined;
}

// --- publishing ---------------------------------------------------------------

async function uploadPoster(
  agent: Awaited<ReturnType<typeof createAgent>>,
  url: string,
  alt: string,
): Promise<EventMedia | undefined> {
  const response = await fetch(url);
  if (!response.ok) {
    consola.warn(
      `Poster download failed (${response.status}); publishing without it.`,
    );
    return undefined;
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const { width, height, format } = await sharp(bytes).metadata();
  if (!width || !height || !format) return undefined;
  const mimeType =
    response.headers.get("content-type")?.split(";")[0].trim() ||
    `image/${format === "jpg" ? "jpeg" : format}`;
  const upload = await agent.com.atproto.repo.uploadBlob(bytes, {
    encoding: mimeType,
  });
  return {
    $type: "community.lexicon.calendar.event#media",
    role: "thumbnail",
    alt,
    content: upload.data.blob,
    aspect_ratio: { width, height },
  };
}

async function publish(
  agent: Awaited<ReturnType<typeof createAgent>>,
  prepared: Prepared,
  media?: EventMedia,
) {
  const createdAt = new Date().toISOString();
  const calendarRecord: CalendarRecord = { ...prepared.calendar, createdAt };
  if (media) calendarRecord.media = [media];
  const calendar = await agent.com.atproto.repo.createRecord({
    repo: agent.assertDid,
    collection: CALENDAR_EVENT,
    record: calendarRecord,
  });
  const musicRecord: EventMusic.Record = {
    ...prepared.music,
    subject: { uri: calendar.data.uri, cid: calendar.data.cid },
    createdAt,
  };
  const music = await agent.com.atproto.repo.createRecord({
    repo: agent.assertDid,
    collection: EVENT_MUSIC,
    record: musicRecord,
  });
  return music.data.uri;
}

// --- main ---------------------------------------------------------------------

const { events, artist } = await loadEvents();
const upcoming = events
  .filter(
    (e) =>
      new Date(e.starts_at ?? e.datetime).getTime() > Date.now() - 86_400_000,
  )
  .sort((a, b) =>
    (a.starts_at ?? a.datetime).localeCompare(b.starts_at ?? b.datetime),
  )
  .slice(0, limit);
consola.info(
  `${chalk.cyan(artistName)}: ${events.length} shows on Bandsintown, ${upcoming.length} upcoming${from ? ` (from ${from})` : ""}`,
);

const queue: Prepared[] = [];
for (const event of upcoming) {
  const prepared = await prepare(event, artist, {
    artistName,
    genre,
    poster,
    artistUri,
  });
  if (!prepared) continue;
  const duplicate = await alreadyPublished(prepared);
  const where = prepared.calendar.locations
    ?.filter((l) => l.$type === "community.lexicon.location.address")
    .map((l) => [l.name, l.locality, l.country].filter(Boolean).join(", "))[0];
  const line = `${prepared.calendar.startsAt.slice(0, 16).replace("T", " ")}  ${prepared.calendar.name}  ${chalk.dim(where ?? "")}`;
  if (duplicate && !force) {
    console.log(`${chalk.yellow("skip")}  ${line}  ${chalk.dim(duplicate)}`);
    continue;
  }
  console.log(
    `${chalk.green(" new")}  ${line}${duplicate ? `  ${chalk.yellow(duplicate)}` : ""}`,
  );
  queue.push(prepared);
}

if (queue.length === 0) {
  consola.info("Nothing to publish.");
  process.exit(0);
}
if (dryRun) {
  console.log(
    JSON.stringify(
      queue.map((p) => ({ calendar: p.calendar, music: p.music })),
      null,
      2,
    ),
  );
  consola.info(`Dry run: ${queue.length} event(s) would be published.`);
  process.exit(0);
}
if (!yes) {
  const { ok } = await prompts({
    type: "confirm",
    name: "ok",
    message: `Publish ${queue.length} event(s) as ${publisher}?`,
    initial: true,
  });
  if (!ok) {
    consola.info("Cancelled.");
    process.exit(0);
  }
}

let publisherDid = publisher;
if (!publisherDid.startsWith("did:")) {
  publisherDid = await ctx.baseIdResolver.handle.resolve(publisherDid);
}
const agent = await createAgent(ctx.oauthClient, publisherDid);

let media: EventMedia | undefined;
const posterUrl = queue[0].music.imageUrl;
if (posterUrl) media = await uploadPoster(agent, posterUrl, artistName);

let published = 0;
for (const prepared of queue) {
  try {
    const uri = await publish(agent, prepared, media);
    published += 1;
    consola.success(`${prepared.calendar.name} → ${chalk.cyan(uri)}`);
  } catch (error) {
    consola.error(`${prepared.calendar.name}: ${(error as Error).message}`);
  }
}
consola.info(
  `${published}/${queue.length} event(s) published. Delete the ${EVENT_MUSIC} record to remove one from Rocksky.`,
);
process.exit(0);
