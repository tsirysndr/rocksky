# Publishing a music event

`bun event -- <handle|did>` writes two records into the publisher's repo:

- a `community.lexicon.calendar.event` with the name, dates and venue, the
  same record any calendar app can read
- an `app.rocksky.event.music` that points at it and adds what is specific
  to music: the kind of event, the genre and the lineup

Jetstream indexes the pair, links every billed artist to their Rocksky
page, and the event shows up in `app.rocksky.event.getEvents`, on each
artist's `app.rocksky.artist.getArtistEvents`, and to anyone who RSVPs
with a `community.lexicon.calendar.rsvp`. A calendar event without the
music record is left alone, so other events in the same repo never show
up as concerts.

## Prerequisites

- `apps/api` configured (database and OAuth client): the script writes
  through the API's own agent
- The publisher has signed in to Rocksky at least once, so an OAuth
  session exists for their DID
- The publisher's DID is in the appview's `EVENT_PUBLISHER_DIDS` (by
  default `tsiry-sandratraina.com` and `rocksky.app`), or Jetstream ignores
  the records

## Example

The show to list:

```
Concert
Slipknot
Wembley Stadium
London, United Kingdom
Sat, Jul 3, 2027 · 7:00 PM
```

Run the script from `apps/api` with the publisher's handle or DID:

```sh
cd apps/api
bun event -- rocksky.app
```

It asks for every field in turn. Dates are ISO-8601 with an offset, so
7:00 PM in London in July (BST) is `2027-07-03T19:00:00+01:00`. Leave an
optional answer empty to skip it.

```
? Event name › Slipknot at Wembley Stadium
? Description (optional) › Slipknot headline Wembley Stadium.
? Starts at (ISO-8601) › 2027-07-03T19:00:00+01:00
? Ends at (ISO-8601, optional) › 2027-07-03T23:00:00+01:00
? Attendance mode › In person
? Status › Scheduled
? Venue name › Wembley Stadium
? Country (ISO 3166 code, e.g. FR) › GB
? City (optional) › London
? Region / state (optional) › England
? Street address (optional) › London HA9 0WS
? Postal code (optional) › HA9 0WS
? Latitude (optional) › 51.5560
? Longitude (optional) › -0.2796
? Event website (optional) › https://www.wembleystadium.com/events
? Kind of event › Concert
? Main genre (optional) › Metal
? Tags, comma-separated (optional) › nu metal, stadium
? Artist name (headliner) › Slipknot
ℹ Linked to at://did:plc:…/app.rocksky.artist/…
? Artist AT-URI (optional) › at://did:plc:…/app.rocksky.artist/…
? Role › Headliner
? Set time (ISO-8601, optional) ›
? MusicBrainz artist id (optional) › a466c2a2-6517-42fb-a160-1087c3bafd9f
? Next artist (leave empty to finish) ›
? Ticketmaster event id (optional) › 1A00ZK9GDF1234
? Songkick event id (optional) ›
? Bandsintown event id (optional) ›
? Resident Advisor event id (optional) ›
? setlist.fm event id (optional) ›
? DICE event id (optional) ›
? Eventbrite event id (optional) ›
? Tickets URL (optional) › https://www.ticketmaster.co.uk/slipknot-tickets
? Poster image URL (optional) › https://media.bandsintown.com/900x900/26140291.webp
```

When a billed name matches an artist Rocksky already knows, the script
fills in the artist's AT-URI, which is what links the event to that
artist's page. For a festival, each artist is also asked for a stage.

A poster URL is used twice: it stays on the music record as `imageUrl`,
and the image is downloaded and uploaded to the publisher's repo as a
blob in the calendar record's `media` array (role `thumbnail`, with its
aspect ratio), the shape Smoke Signal and the other calendar apps read.
The API serves it as `media[]` and falls back to it for `imageUrl`.

Both records are then printed as JSON for a last look:

```
ℹ Creating event with the following details:
{
  "$type": "community.lexicon.calendar.event",
  "name": "Slipknot at Wembley Stadium",
  "startsAt": "2027-07-03T18:00:00.000Z",
  "endsAt": "2027-07-03T22:00:00.000Z",
  "mode": "community.lexicon.calendar.event#inperson",
  "status": "community.lexicon.calendar.event#scheduled",
  "locations": [
    {
      "$type": "community.lexicon.location.address",
      "name": "Wembley Stadium",
      "country": "GB",
      "locality": "London",
      ...
    }
  ],
  ...
}
{
  "$type": "app.rocksky.event.music",
  "kind": "concert",
  "genre": "Metal",
  "artists": [{ "name": "Slipknot", "role": "headliner", ... }],
  "externalIds": { "ticketmaster": "1A00ZK9GDF1234" },
  "ticketsUrl": "https://www.ticketmaster.co.uk/slipknot-tickets",
  "imageUrl": "https://media.bandsintown.com/900x900/26140291.webp",
  ...
}
? Do you want to proceed? › yes
ℹ Downloading poster https://media.bandsintown.com/900x900/26140291.webp...
ℹ Uploaded poster: 900x900 image/webp, 61 KiB
ℹ Writing community.lexicon.calendar.event record...
ℹ Record created at: at://did:plc:…/community.lexicon.calendar.event/3m2…
ℹ Writing app.rocksky.event.music record...
✔ Event created successfully!
ℹ Record created at: at://did:plc:…/app.rocksky.event.music/3m2…
```

Within a few seconds Jetstream has indexed it:

```sh
curl "https://api.rocksky.app/xrpc/app.rocksky.event.getEvents?genre=metal"
```

If Slipknot already has an event on that day, the script says so before
publishing. Publishing anyway is allowed, but the appview folds the new
records onto the existing event as a duplicate: only the first one is
listed, and RSVPs to either count together.

## Changing or removing an event

Records are the source of truth and Jetstream mirrors every change:

- Edit the calendar record (a new date, a cancelled status, another venue)
  and the event updates. Rocksky never rewrites your records.
- Edit the music record to change the lineup, genre or external ids.
- Delete the `app.rocksky.event.music` record to take the event off
  Rocksky while keeping the calendar event for other apps. Deleting the
  calendar record removes it as well.

## Importing a tour from Bandsintown

`bun event:bandsintown -- <handle|did> <artist name>` reads the artist's
upcoming shows from the Bandsintown public API and publishes the same two
records for each one, with the Bandsintown event id in `externalIds`, the
venue address and coordinates, the lineup (the imported artist as
headliner, the rest as support, or everyone as performer at a festival)
and the first available ticket offer. Venue wall-clock times are turned
into instants with the venue's time zone, looked up from its coordinates.

```sh
cd apps/api
BANDSINTOWN_APP_ID=… bun event:bandsintown -- rocksky.app Slipknot --dry-run
BANDSINTOWN_APP_ID=… bun event:bandsintown -- rocksky.app Slipknot --genre Metal --poster --yes
```

Shows already indexed (same Bandsintown id, or the same artist on the same
day) are skipped unless `--force` is given. `--from events.json` reads a
saved API response (the array, or `{ "artist": …, "events": […] }`) instead
of calling Bandsintown, which also serves as the offline test path.
`--limit n` caps the number of shows, `--poster` uploads the artist's
Bandsintown photo as the thumbnail of every event.

The app id comes from https://artists.bandsintown.com/support/api-installation.
bandsintown.com itself sits behind Cloudflare and rejects curl and headless
browsers, so there is no page-scraping fallback.

## Discover upcoming concerts across the catalog

Run from `apps/api`. The default is a JSON preview of new shows in the next
90 days. No Bandsintown account is involved.

```sh
# Search MusicBrainz and match against Rocksky's PostgreSQL catalog
bun event:sync -- --dry-run --days 30 --limit 20

# Preview against a supplied name without any database or OAuth connection
bun event:sync -- --artist "Die Fantastischen Vier" --days 30

# Include Ticketmaster country feeds before MusicBrainz
bun event:sync -- --countries US,GB,FR --limit 50

# Inspect a saved Ticketmaster Discovery Feed file offline
bun event:sync -- --from events.json.gz --artist "Slipknot"

# Read an authorized artist or venue page without querying MusicBrainz
bun event:sync -- --page https://example.org/tour --no-musicbrainz
```

- [MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API) uses public
  event and place searches with a gap of at least 1.1 seconds between calls.
  Concerts need a time, performer, venue coordinates and identifiable country.
  Check MusicBrainz usage terms before deploying commercially.
- [Ticketmaster Discovery Feed](https://developer.ticketmaster.com/products-and-docs/apis/discovery-feed/)
  needs `TICKETMASTER_API_KEY` for live downloads. Set it in the environment
  or in `apps/api/.env`. Use comma-separated country codes. The importer
  streams JSON or gzipped JSON with an `events` array. A local `--from`
  replaces both API sources.
- Repeat `--page` for trusted public HTTPS URLs you have permission to
  import. Supply the final URL. The importer reads inline JSON-LD MusicEvent
  entries with a performer, venue, country and explicit UTC offset. It skips
  redirects, does not execute JavaScript and does not follow links.

For catalog runs, configure `XATA_WRITE_POSTGRES_URL` or `XATA_POSTGRES_URL`.
A show qualifies when at least one billed name matches a unique catalog name
case-insensitively. The full lineup stays in billing order. Repeat `--artist`
to preview selected names instead. That mode skips database duplicate checks
and cannot publish.

To enable writes, use the publisher prerequisites above and deploy the
updated Jetstream indexer for MusicBrainz ID matching. Start with a small
limit. The daily command runs immediately and then at 03:00 UTC while alive.

```sh
bun event:sync -- --publish "$PUBLISHER_DID" --limit 5
bun event:daily -- --publish "$PUBLISHER_DID" --countries US,GB
```

The importer adds new events only. Existing provider IDs or matching artist,
UTC day, venue and country are skipped. Two sets on the same day can collapse
into one. Schedule changes and cancellations require separate review.
Allow Jetstream to index writes before rerunning. If a source fails, the
other sources continue and the command exits with a failure status. Earlier
writes remain published.

## Orange Pi daily Ticketmaster publisher

The `rocksky-concerts.timer` user unit starts a one-shot job at 03:00 UTC.
The job runs under the `orangepi` user, whose user manager has lingering enabled.
It publishes as `rocksky.app` and checks that the signed-in DID is
`did:plc:vegqomyce4ssoqs7zwqvgqty` before making writes.

Doppler project `rocksky`, config `prd`, supplies `TICKETMASTER_API_KEY`,
`ROCKSKY_CONCERTS_APP_PASSWORD` and the existing PostgreSQL connection.
The dedicated app password is used because the current Rocksky OAuth scope
includes RSVP access but lacks calendar event and music event writes.
The worker never reads or changes the shared OAuth session.

The daily import gets a [Discovery Feed manifest](https://developer.ticketmaster.com/products-and-docs/apis/discovery-feed/)
and validates gzip sizes and event counts for US, GB, FR, CA, DE, ES, AU,
NL, IE, IT, MX, SE and BR. For Japan (JP), when no bulk feed is listed,
it caches a daily Discovery API music search (up to five pages of 200,
soonest first). It reads the next 90 days in date order, alternating countries. A
failed market is logged and the other markets can still run. The process
returns a failure status on partial runs. One manifest is cached per UTC
day, so a repeat run uses the same snapshot.

- The importer checks indexed events, publisher records awaiting indexing,
  current and legacy ticket IDs, Ticketmaster links, and artist/venue dates.
  Two sets on the same UTC day can collapse into one. It also treats start
  times less than six hours apart at the same venue as one show.
- New artists need a picture URL and usable genre information. The worker
  skips ambiguous or incomplete lineups. It reuses existing artists and
  fills missing metadata on newly published profiles after the PDS commit.
- Each show uses one create-only ATProto commit with stable record keys.
  The calendar, music annotation and any new artists are committed together.
  The event's Discovery ID goes in `externalIds.ticketmaster`. Artist and
  lineup entries use that property for the attraction ID when available.
- The job runs until the queue or write budget is exhausted, unless an
  explicit `--limit N` stops it earlier. It reserves three points
  per record before sending, including any artists. It uses rolling budgets
  of 3,600 points per hour and 24,000 per day to leave capacity for other
  clients. When previous-day reservations still consume the budget, it can
  wait for them to expire within the service runtime.
- This daily importer keeps the poster URL in `app.rocksky.event.music.imageUrl`.
  For calendar thumbnails it tries a blob upload first, reserving at most
  900 uploads per rolling day. An upload HTTP 429 pauses only uploads and
  the same event proceeds with the music record's URL. Calendar-only
  clients may omit the poster during that pause.
- The worker also watches reported PDS quota headroom. A non-upload PDS 429 or a low
  remaining balance saves a pause in `limits.json`. The Gleam service exits
  with code 75 and systemd rechecks every 15 minutes. During the pause
  the worker exits before database, Ticketmaster or PDS access.
- Before login or an event write, the worker checkpoints the Ticketmaster ID
  and timestamp in `attempt.json`. On retry it rebuilds the feeds, reconciles
  the database and PDS, and checks that listing first. Cancelled, expired,
  conflicting or already published events remain excluded.
  State lives in `~/.local/state/rocksky-concerts`. Preserve that
  directory across deployments and restarts.

### Removing an event

The event detail screen offers **Remove event** to the signed-in owner
when the account is `rocksky.app` or `tsiry-sandratraina.com`. The
`app.rocksky.event.deleteEvent` procedure accepts the calendar AT-URI as
`{"uri":"at://…/community.lexicon.calendar.event/…"}`. It deletes both
records in one PDS commit. Database cleanup cascades to the lineup and
indexed RSVPs. Artist records and other users’ PDS records are untouched.

Apply migration `0058_removed_ticketmaster_events` before updating the
publisher. When a rocksky.app event with a Ticketmaster ID is deleted,
the database retains that ID to prevent reimport even if Jetstream handles
the deletion first. Rebuild the importer to pick up the exclusion list.
Deploy the updated OAuth metadata and API together. Organizers with older
sessions may need to sign in again to grant delete access.

### Operations on the Pi

The installed Gleam version runs from `~/.local/share/rocksky-concerts/current`.
Keep the working directory set to the API checkout so Doppler finds the
project's service token. To preview one market when the worker is idle:

```sh
cd ~/github/rocksky/apps/api
doppler run --silent -p rocksky -c prd -- env -u NODE_OPTIONS CONCERT_MARKET=GB \
  node ~/.local/share/rocksky-concerts/current/ticketmaster.mjs --limit 5
systemctl --user list-timers rocksky-concerts.timer
systemctl --user status rocksky-concerts.service
```

Systemd retries a failed run after 15 minutes, including crashes, timeouts
and PDS pauses. A successful run waits for the next daily timer. Check
the retry count with `systemctl --user show rocksky-concerts.service -p NRestarts`.

To suspend future jobs, run `systemctl --user disable --now rocksky-concerts.timer`.
To stop a current job, use `systemctl --user stop rocksky-concerts.service`.
Previously committed events remain published.

### Gleam and PureScript entry points

Both programs control market selection, interleaving, filtering, counts, partial
failures, and termination in their own language. They use the same Node
bindings for feed parsing, database and repository access, write budgets,
and building ATProto commits. Both bundles run under Node without tsx.
From either `gleam/` or `purescript/` run `bun run build:ticketmaster`.
The Gleam output is `build/ticketmaster.mjs` and the PureScript output is
`api/dist/ticketmaster.mjs`. Both accept `--limit N` and preview by default.
After building both, run `node --test tools/concerts/ports.test.mjs` from the repository root.
Use only one live publisher. On the Pi the timer starts the Gleam bundle.

### Updating the installed version

Build the Gleam bundle from the repository root. The deployed Pi has the
workspace Node dependencies, Node 24 and the API's Doppler configuration.

```sh
(cd gleam && bun run build:ticketmaster)
```

Copy `gleam/build/ticketmaster.mjs` and both `systemd/rocksky-concerts.*`
units to the same relative paths on the host if building elsewhere. From the
checkout on the Pi, install with the following commands:

```sh
set -eu
base="$HOME/.local/share/rocksky-concerts"
units="$HOME/.config/systemd/user"
mkdir -p "$base" "$units"
release=$(mktemp -d "$base/gleam-XXXXXXXX")
install -m644 gleam/build/ticketmaster.mjs "$release/"
ln -s "$PWD/node_modules" "$release/node_modules"
ln -sfn "$release" "$base/current.new"
mv -Tf "$base/current.new" "$base/current"
install -m644 systemd/rocksky-concerts.{service,timer} "$units/"
systemctl --user daemon-reload
systemctl --user enable --now rocksky-concerts.timer
```
