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
