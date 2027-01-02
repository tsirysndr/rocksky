import { expect, test } from "bun:test";
import type { EventView } from "lexicon/types/app/rocksky/event/defs";
import { eventMetadata, eventUri } from "../src/opengraph/event";

const organizerDid = "did:plc:vegqomyce4ssoqs7zwqvgqty";
const event = {
  uri: `at://${organizerDid}/community.lexicon.calendar.event/key`,
  organizerDid,
  name: "Live",
  locations: [],
  artists: [],
} as EventView;

test("accepts handles and encoded DIDs but rejects invalid record paths", () => {
  expect(eventUri("/p/rocksky.app/e/key/")).toBe(
    "at://rocksky.app/community.lexicon.calendar.event/key",
  );
  expect(eventUri(new URL(eventMetadata(event).url).pathname)).toBe(event.uri);
  expect(eventUri("/p/rocksky.app/e/a%2Fb")).toBeNull();
  expect(eventUri("/p/%zz/e/key")).toBeNull();
});

test("uses the canonical record, a landscape poster and one venue", () => {
  const card = eventMetadata({
    ...event,
    organizerHandle: "rocksky.app",
    startsAt: "2027-01-02T09:00:00Z",
    locations: [
      { type: "geo", name: "Hall" },
      { type: "address", name: "Hall", locality: "Paris", country: "FR" },
    ],
    imageUrl: "https://s1.ticketm.net/dam/a/abc_SOURCE",
  });
  expect(card.url).toBe("https://rocksky.app/p/rocksky.app/e/key");
  expect(card.description).toContain("UTC · Hall, Paris, FR");
  expect(card.image).toBe(
    "https://s1.ticketm.net/dam/a/abc_RETINA_LANDSCAPE_16_9.jpg",
  );
  expect(card.twitterCard).toBe("summary_large_image");
});

test("flags postponements and falls back safely without a poster or date", () => {
  const card = eventMetadata({
    ...event,
    status: "community.lexicon.calendar.event#postponed",
    mode: "community.lexicon.calendar.event#virtual",
    imageUrl: "javascript:alert(1)",
  });
  expect(card.description).toBe("POSTPONED · Date to be announced · Online");
  expect(card.image).toBe("https://rocksky.app/icon-512x512.png");
  expect(card.twitterCard).toBe("summary");
});
