import { describe, it, expect } from "bun:test";
import {
  canCreate,
  canRemoveEvent,
  happeningNow,
  posters,
  matches,
  eventPath,
  eventLocation,
  dateRange,
  calendarFile,
  type ArtistEvent,
} from "./event";

const show: ArtistEvent = {
  uri: "at://did:plc:xyz/community.lexicon.calendar.event/abc",
  organizerHandle: "rocksky.app",
  name: "Live, tonight",
  startsAt: "2027-01-03T20:00:00Z",
  locations: [{ name: "Théâtre", locality: "Montréal", country: "CA" }],
  uris: [],
  artists: [{ name: "Björk", picture: "https://example.org/artist.jpg" }],
  imageUrl: "https://s1.ticketm.net/dam/a/poster_SOURCE",
  media: [{ role: "flyer", url: "https://example.org/flyer.jpg" }],
};

describe("event directory", () => {
  it("maps the matching venue even when the address and coordinates are separate", () => {
    const location = eventLocation({
      ...show,
      locations: [
        ...show.locations,
        { name: "Other", latitude: "10", longitude: "20" },
        { name: "Théâtre", latitude: "0", longitude: "-73.56" },
      ],
    });
    expect(new URL(location!.embed!).searchParams.get("marker")).toBe(
      "0,-73.56",
    );
    expect(location?.address).toBe("Montréal, CA");
    expect(location?.osm).toContain("#map=16/0/-73.56");
  });
  it("keeps address links without a pin and hides empty and virtual locations", () => {
    const location = eventLocation({
      ...show,
      locations: [...show.locations, { latitude: "91", longitude: "12" }],
    });
    expect(location?.embed).toBeUndefined();
    expect(new URL(location!.google).searchParams.get("query")).toBe(
      "Théâtre, Montréal, CA",
    );
    expect(eventLocation({ ...show, locations: [] })).toBeNull();
    expect(
      eventLocation({
        ...show,
        mode: "community.lexicon.calendar.event#virtual",
      }),
    ).toBeNull();
  });
  it("only exposes creation to the two configured identities", () => {
    const rocksky = {
      handle: "rocksky.app",
      did: "did:plc:vegqomyce4ssoqs7zwqvgqty",
    };
    const tsiry = {
      handle: "tsiry-sandratraina.com",
      did: "did:plc:7vdlgi2bflelz7mmuxoqjfcr",
    };
    expect(canCreate(rocksky)).toBe(true);
    expect(canCreate(tsiry)).toBe(true);
    expect(canCreate({ ...tsiry, did: rocksky.did })).toBe(false);
    expect(canCreate(null)).toBe(false);
  });
  it("matches artist, venue and city together and distinguishes countries", () => {
    expect(matches(show, "bjork theatre", "Montreal", "CA")).toBe(true);
    expect(matches(show, "Live", "Montréal", "US")).toBe(false);
    expect(matches(show, "Paris", "", "")).toBe(false);
  });
  it("keeps flyer and thumbnail fallback URLs ordered and unique", () => {
    expect(posters(show, true)[0]).toBe("https://example.org/flyer.jpg");
    expect(posters(show)).toEqual([
      "https://s1.ticketm.net/dam/a/poster_RETINA_LANDSCAPE_16_9.jpg",
      show.imageUrl,
      "https://example.org/flyer.jpg",
      "https://example.org/artist.jpg",
    ]);
    expect(
      posters({
        ...show,
        imageUrl: "javascript:void(0)",
        media: [],
        artists: [],
      }),
    ).toEqual([]);
  });
  it("uses the calendar key and falls back to the DID", () => {
    expect(eventPath(show)).toBe("/p/rocksky.app/e/abc");
    expect(eventPath({ ...show, organizerHandle: undefined })).toBe(
      "/p/did%3Aplc%3Axyz/e/abc",
    );
  });
  it("computes weekend boundaries in local time", () => {
    const result = dateRange("weekend", new Date(2027, 0, 1, 23));
    expect(result.from).toBe(new Date(2027, 0, 2).toISOString());
    expect(result.to).toBe(new Date(2027, 0, 3, 23, 59, 59, 999).toISOString());
  });
  it("escapes calendar content and preserves UTC times", () => {
    const file = calendarFile(
      { ...show, name: "Live, tonight\nEND:VEVENT" },
      "https://rocksky.app/events",
    );
    expect(file).toContain("DTSTART:20270103T200000Z");
    expect(file).toContain("SUMMARY:Live\\, tonight\\nEND:VEVENT");
  });
});

describe("Happening Now", () => {
  const start = Date.parse(show.startsAt!);
  const hour = 3600000;
  it("includes the start, respects long shows and excludes the exact end", () => {
    const event = { ...show, endsAt: new Date(start + 5 * hour).toISOString() };
    expect(happeningNow(event, start - 1)).toBe(false);
    expect(happeningNow(event, start)).toBe(true);
    expect(happeningNow(event, start + 4 * hour)).toBe(true);
    expect(happeningNow(event, start + 5 * hour)).toBe(false);
  });
  it("limits estimates to three hours when the end is unknown", () => {
    expect(happeningNow(show, start + hour)).toBe(true);
    expect(happeningNow(show, start + 3 * hour)).toBe(false);
  });
  it("skips cancelled, postponed, undated and invalid shows", () => {
    for (const patch of [
      { status: "community.lexicon.calendar.event#cancelled" },
      { status: "postponed" },
      { startsAt: undefined },
      { endsAt: "invalid" },
    ]) {
      expect(happeningNow({ ...show, ...patch }, start)).toBe(false);
    }
  });
});

it("only offers removal to the approved owner of the displayed record", () => {
  const did = "did:plc:vegqomyce4ssoqs7zwqvgqty";
  const other = "did:plc:7vdlgi2bflelz7mmuxoqjfcr";
  const event = {
    ...show,
    organizerDid: did,
    uri: `at://${did}/community.lexicon.calendar.event/test`,
  };
  expect(canRemoveEvent(event, did)).toBe(true);
  expect(canRemoveEvent(event, other)).toBe(false);
  expect(canRemoveEvent(event, null)).toBe(false);
  expect(
    canRemoveEvent({ ...event, organizerHandle: "elsewhere.test" }, did),
  ).toBe(false);
  expect(canRemoveEvent({ ...event, uri: show.uri }, did)).toBe(false);
});
