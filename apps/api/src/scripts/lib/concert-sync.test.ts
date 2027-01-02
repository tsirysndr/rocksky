import assert from "node:assert/strict";
import { test, expect } from "bun:test";
import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";
import { brainzShow, readTickets, ticket, type Listing } from "./concert-feeds";
import { indexArtists, matchShow, SeenShows } from "./concert-sync";

const row = {
  eventId: "123",
  eventName: "Show",
  eventStatus: "onsale",
  classificationSegment: "Music",
  eventStartDateTime: "2030-02-15T19:00:00Z",
  primaryEventUrl: "https://example.org/tickets",
  venue: { venueName: "Arena", venueCountryCode: "DE" },
  attractions: [
    { attraction: { attractionName: "Headliner" } },
    { attraction: { attractionName: "Opener" } },
  ],
};
const mb = {
  id: "456",
  name: "Show",
  type: "Concert",
  "life-span": { begin: "2030-02-15" },
  time: "20:00:00",
  relations: [
    { type: "main performer", artist: { name: "Headliner", id: "artist-1" } },
  ],
};
const place = {
  id: "p",
  name: "Arena",
  address: "Mannheim, Germany",
  coordinates: { latitude: "49.46", longitude: "8.51" },
};
const artists = indexArtists([
  { name: "opener", uri: "at://test" },
  { name: "Headliner" },
]);
const match = (s: Listing, seen = new SeenShows()) =>
  matchShow(s, artists, seen, 0, Infinity);

test("read both raw and compressed feeds across chunk boundaries", async () => {
  const data = Buffer.from(
    JSON.stringify({
      events: [row, { ...row, eventStatus: "cancelled" }, row],
    }),
  );
  for (const bytes of [data, gzipSync(data)]) {
    const result = [];
    for await (const item of readTickets(
      Readable.from([bytes.subarray(0, 1), bytes.subarray(1)]),
    ))
      result.push(item.id);
    expect(result).toEqual(["123", "123"]);
  }
});
test("reject broken feeds", async () => {
  const read = async () => {
    for await (const item of readTickets(Readable.from(['{"events":['])))
      throw Error(item.id);
  };
  await assert.rejects(read());
});
test("ignore non-music, postponed, undated and cancelled events", () => {
  expect(ticket({ ...row, classificationSegment: "Film" })).toBe(undefined);
  expect(ticket({ ...row, eventStatus: "postponed" })).toBe(undefined);
  expect(brainzShow({ ...mb, time: undefined }, place)).toBe(undefined);
  expect(brainzShow({ ...mb, cancelled: true }, place)).toBe(undefined);
  expect(brainzShow(mb, { ...place, coordinates: undefined })).toBe(undefined);
});
test("matching support does not replace headliner", async () => {
  const result = await matchShow(
    ticket(row),
    indexArtists([{ name: "OPENER", uri: "at://test" }]),
    new SeenShows(),
    0,
    Infinity,
  );
  expect(result.music.artists[0].name).toBe("Headliner");
  expect(result.music.artists[1].uri).toBe("at://test");
  expect(result.music.externalIds).toEqual({ ticketmaster: "123" });
  expect(result.music.ticketsUrl).toBe(row.primaryEventUrl);
  expect(result.calendar.uris[0].name).toBe("Ticketmaster");
});
test("skip ambiguous artists, unrelated artists and dates outside window", async () => {
  const s = ticket(row);
  expect(
    await matchShow(
      s,
      indexArtists([{ name: "OPENER" }, { name: "Opener" }, { name: "Other" }]),
      new SeenShows(),
      0,
      Infinity,
    ),
  ).toBe(undefined);
  expect(await matchShow(s, artists, new SeenShows(), 0, 1)).toBe(undefined);
  expect(
    await matchShow(
      s,
      artists,
      new SeenShows(),
      Date.parse(row.eventStartDateTime),
      Infinity,
    ),
  ).toBe(undefined);
});
test("local MusicBrainz times and identifiers survive conversion", async () => {
  const result = await match(brainzShow(mb, place));
  expect(result.calendar.startsAt).toBe("2030-02-15T19:00:00.000Z");
  expect(result.music.externalIds).toEqual({ musicbrainz: "456" });
  expect(result.music.artists[0].mbid).toBe("artist-1");
  expect(result.music.ticketsUrl).toBe(undefined);
});
test("dedupe across providers, stored IDs and repeats while retaining different venues", async () => {
  const seen = new SeenShows();
  assert.ok(await match(ticket(row), seen));
  expect(await match(brainzShow(mb, place), seen)).toBe(undefined);
  expect(
    await match(
      ticket({ ...row, venue: { ...row.venue, venueName: "Other" } }),
      seen,
    ),
  ).toBe(undefined);
  assert.ok(
    await match(
      ticket({
        ...row,
        eventId: "789",
        venue: { ...row.venue, venueName: "Other" },
      }),
      seen,
    ),
  );
});

import { parsePage } from "./concert-website";
test("website graphs only import scheduled music events with explicit offsets", async () => {
  const event = {
    "@type": "MusicEvent",
    performer: [{ name: "Headliner" }],
    startDate: "2030-02-15T20:00:00+01:00",
    location: { name: "Arena", address: { addressCountry: "Germany" } },
    offers: { url: "/buy" },
  };
  const graph = {
    "@graph": [
      event,
      { ...event, eventStatus: "https://schema.org/EventCancelled" },
      { ...event, startDate: "2030-02-15" },
      { ...event, "@type": "SportsEvent" },
    ],
  };
  const shows = parsePage(
    '<script type="application/ld+json">bad</script><script type="application/ld+json">' +
      JSON.stringify(graph) +
      "</script>",
    "https://example.org/tour",
  );
  expect(shows).toHaveLength(1);
  const result = await match(shows[0]);
  expect(result.calendar.startsAt).toBe("2030-02-15T19:00:00.000Z");
  expect(result.music.ticketsUrl).toBe("https://example.org/buy");
  expect(result.music.externalIds).toEqual({});
});
