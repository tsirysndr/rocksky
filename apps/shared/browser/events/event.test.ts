import { describe, it, expect } from "bun:test";
import {
  canCreate,
  posters,
  matches,
  eventPath,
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
