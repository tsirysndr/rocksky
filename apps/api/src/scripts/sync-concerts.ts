import "dotenv/config";
import { createReadStream } from "node:fs";
import { parseArgs } from "node:util";
import pg from "pg";
import { website } from "./lib/concert-website";
import {
  musicbrainz,
  ticketmaster,
  readTickets,
  type Listing,
} from "./lib/concert-feeds";
import {
  indexArtists,
  matchShow,
  SeenShows,
  type ArtistRow,
} from "./lib/concert-sync";
import { publish } from "./lib/publish-concert";

const { values } = parseArgs({
  options: {
    countries: { type: "string" },
    page: { type: "string", multiple: true },
    days: { type: "string", default: "90" },
    limit: { type: "string" },
    from: { type: "string" },
    artist: { type: "string", multiple: true },
    publish: { type: "string" },
    "dry-run": { type: "boolean" },
    "no-musicbrainz": { type: "boolean" },
    help: { type: "boolean" },
  },
});
if (values.help) {
  console.log(
    "bun event:sync -- [--countries US,GB] [--page URL] [--days 90] [--limit N] [--no-musicbrainz] [--from tickets.json.gz] [--artist NAME] [--dry-run | --publish DID]",
  );
  process.exit(0);
}
const days = Number(values.days),
  limit = values.limit === undefined ? Infinity : Number(values.limit);
const countries = values.countries?.toUpperCase().split(",") ?? [];
const apiKey = process.env.TICKETMASTER_API_KEY;
const publisher = values.publish;
const now = Date.now(),
  until = now + days * 86400000;
const seen = new SeenShows();
const db = new pg.Client({
  connectionString:
    process.env.XATA_WRITE_POSTGRES_URL || process.env.XATA_POSTGRES_URL,
  connectionTimeoutMillis: 5000,
  statement_timeout: 30000,
});

async function loadExisting() {
  const result = await db.query(
    `
 SELECT e.external_ids, e.starts_at, e.locations->0->>'name' AS venue,
 e.locations->0->>'country' AS country, array_remove(array_agg(a.name),NULL) AS names
 FROM events e LEFT JOIN event_artists a ON a.event_id=e.xata_id
 WHERE e.starts_at BETWEEN now() AND $1 OR e.external_ids ?| array['ticketmaster','musicbrainz']
 GROUP BY e.xata_id`,
    [new Date(until)],
  );
  for (const row of result.rows)
    seen.add(
      row.external_ids,
      row.names,
      row.starts_at?.toISOString(),
      row.venue,
      row.country,
    );
}
async function lookup(batch: Listing[]) {
  if (values.artist)
    return indexArtists(values.artist.map((name) => ({ name })));
  const names = [
    ...new Set(
      batch.flatMap((s) => s.lineup.map((n) => n.trim().toLowerCase())),
    ),
  ];
  const rows = await db.query<ArtistRow>(
    "SELECT name, uri FROM artists WHERE lower(name) = ANY($1::text[])",
    [names],
  );
  return indexArtists(rows.rows);
}
async function agentFor(did: string) {
  const { ctx } = await import("context");
  const { createAgent } = await import("lib/agent");
  return createAgent(ctx.oauthClient, did);
}
let agent: Awaited<ReturnType<typeof agentFor>>;
let matched = 0,
  scanned = 0;
async function processBatch(batch: Listing[]) {
  const artists = await lookup(batch);
  for (const item of batch) {
    const show = await matchShow(item, artists, seen, now, until);
    if (!show) continue;
    if (publisher) {
      agent ??= await agentFor(publisher);
      console.log(await publish(agent, show));
    } else
      console.log(
        JSON.stringify({ calendar: show.calendar, music: show.music }),
      );
    if (++matched >= limit) break;
  }
}
async function run() {
  if (
    !Number.isInteger(days) ||
    days < 1 ||
    days > 365 ||
    (values.limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1))
  )
    throw Error("Expected 1–365 days and a positive integer limit");
  if (
    values.publish !== undefined &&
    (!publisher.startsWith("did:") || values.artist || values["dry-run"])
  )
    throw Error(
      "--publish requires a DID and cannot be combined with --artist or --dry-run",
    );
  if (
    countries.some((c) => !/^([A-Z]{2})$/.test(c)) ||
    (countries.length && !apiKey)
  )
    throw Error("Provide two-letter countries and TICKETMASTER_API_KEY");
  if (values.from && countries.length)
    throw Error("Choose either --from or --countries");
  const feeds = new Map<string, AsyncIterable<Listing>>();
  if (values.from)
    feeds.set("file", readTickets(createReadStream(values.from)));
  for (const country of countries)
    feeds.set(country, ticketmaster(country, apiKey));
  if (!values.from && !values["no-musicbrainz"])
    feeds.set("MusicBrainz", musicbrainz(days));
  for (const page of values.page ?? []) feeds.set(page, website(page));
  if (!feeds.size) throw Error("No sources selected");
  if (!values.artist) {
    if (!process.env.XATA_WRITE_POSTGRES_URL && !process.env.XATA_POSTGRES_URL)
      throw Error(
        "Configure XATA_POSTGRES_URL or use --artist NAME for a standalone preview",
      );
    await db.connect().catch((error) => {
      throw Error(
        "Could not connect to Rocksky PostgreSQL: " +
          (error.message || error.code),
      );
    });
    if (publisher) {
      const lock = await db.query(
        "SELECT pg_try_advisory_lock(hashtext('rocksky.concert-sync')) AS acquired",
      );
      if (!lock.rows[0].acquired) throw Error("Concert sync already running");
    }
    await loadExisting();
  }
  let failed = false;
  for (const [name, feed] of feeds) {
    const batch: Listing[] = [];
    // Isolate provider outages. Database and publication errors must stop the run.
    const iterator = feed[Symbol.asyncIterator]();
    try {
      while (matched < limit) {
        const next = await iterator.next().catch((error) => {
          console.error(name, error.message);
          failed = true;
          return undefined;
        });
        if (!next || next.done) break;
        scanned++;
        batch.push(next.value);
        if (batch.length === (values.artist ? Math.min(2000, limit) : 2000))
          await processBatch(batch.splice(0));
      }
      if (batch.length && matched < limit) await processBatch(batch);
    } finally {
      await iterator.return?.();
    }
    if (matched >= limit) break;
  }
  console.error(
    `${publisher ? "Published" : "Dry run"}: ${matched} new shows from ${scanned} eligible listings.`,
  );
  if (failed) throw Error("One or more concert sources failed");
}
run()
  .then(
    () => 0,
    (error) => {
      console.error(error.message || error.code);
      return 1;
    },
  )
  .then(async (code) => {
    await db.end();
    process.exit(code);
  });
