import { expect, test } from "bun:test";
import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { TID, cidForCbor, jsonToIpld } from "@atproto/common";
import { ticket, discoveryFeed } from "./concert-feeds";
import { SeenShows, indexArtists, matchShow } from "./concert-sync";
import {
  ticketLinkId,
  artistRecord,
  budget,
  dailyWait,
  cooldown,
  pdsPause,
  eventWrites,
  publisher,
  recordKey,
} from "./ticketmaster-worker";

const row = {
  eventId: "vendor-id",
  legacyEventId: "23006535DBD80E3B",
  eventName: "Slipknot",
  eventStatus: "onsale",
  eventStartDateTime: "2027-07-03T18:00:00Z",
  classificationSegment: "Music",
  classificationGenre: "Metal",
  venue: { venueName: "Wembley Stadium", venueCountryCode: "GB" },
  attractions: [
    {
      attraction: {
        attractionName: "Slipknot",
        attractionId: "K8vZ9171Lz0",
        classificationGenre: "Metal",
        classificationSubGenre: "Nu Metal",
        attractionImageUrl: "https://s1.ticketm.net/photo.jpg",
      },
    },
  ],
};
const createdAt = "2027-01-02T05:00:00.000Z";

test("vendor IDs are not required to recognize an existing Slipknot event", async () => {
  const seen = new SeenShows();
  seen.add(
    {},
    ["Slipknot"],
    "2027-07-03T18:00:00.000Z",
    "Wembley Stadium",
    "GB",
  );
  expect(
    await matchShow(ticket(row), indexArtists([]), seen, 0, Infinity, true),
  ).toBe(undefined);
});
test("create-only writes link to the calendar and preserve artist metadata", async () => {
  const item = ticket(row);
  const show = await matchShow(
    item,
    indexArtists([]),
    new SeenShows(),
    0,
    Infinity,
    true,
  );
  expect(show.calendar.name).toBe("Slipknot at Wembley Stadium");
  expect(show.music.tags).toEqual(["nu metal", "stadium"]);
  expect(artistRecord("Slipknot", item, createdAt)).toMatchObject({
    name: "Slipknot",
    externalIds: { ticketmaster: "K8vZ9171Lz0" },
    pictureUrl: "https://s1.ticketm.net/photo.jpg",
    tags: ["Metal", "Nu Metal"],
  });
  const [calendar, music] = await eventWrites(show, createdAt);
  expect(calendar.rkey).toBe(recordKey(createdAt, 998));
  expect(music.value.subject).toEqual({
    uri: `at://${publisher}/community.lexicon.calendar.event/${calendar.rkey}`,
    cid: (await cidForCbor(jsonToIpld(calendar.value))).toString(),
  });
  expect(music.$type).toBe("com.atproto.repo.applyWrites#create");
  expect((await eventWrites(show, createdAt))[1].rkey).toBe(music.rkey);
});
test("do not mint artists for ticketing extras or suite events", () => {
  for (const title of [
    "Share a Suite - Belfast Giants vs Dundee Stars",
    "Abba Voyage - VIP Premium Package",
    "Slipknot Parking Pass",
  ])
    expect(ticket({ ...row, eventName: title })).toBe(undefined);
});
test("rolling write budget charges artists and both event records, even after restart", () => {
  const now = 100000000;
  const history = [
    { at: now - 3601000, points: 20400 },
    { at: now - 5000, points: 3591 },
  ];
  expect(budget(history, 3, now)).toBe("ok");
  expect(budget(history, 4, now)).toBe("daily");
  expect(budget(history.slice(1), 4, now)).toBe("hourly");
  expect(budget(history, 4, now + 86400000)).toBe("ok");
  expect(
    cooldown(
      new Headers({ "retry-after": "300", "rate-limit-reset": "100900" }),
      now,
    ),
  ).toBe(100900000);
});
test("country feed is complete and supports chunk boundaries and unicode", async () => {
  const bytes = gzipSync(
    JSON.stringify({ events: [row, { ...row, eventName: "Chanson à Paris" }] }),
  );
  const read = async (n: number) => {
    const rows = [];
    for await (const event of discoveryFeed(
      Readable.from([bytes.subarray(0, 10), bytes.subarray(10)]),
      n,
    ))
      rows.push(event);
    return rows;
  };
  expect((await read(2))[1].title).toBe("Chanson à Paris");
  await assert.rejects(read(3), /count mismatch/);
});

test("identify legacy event links and venue aliases across midnight", () => {
  expect(
    ticketLinkId(
      "https://www.ticketmaster.co.uk/event/23006535DBD80E3B?did=suppre",
    ),
  ).toBe("23006535dbd80e3b");
  const seen = new SeenShows();
  seen.add({}, ["Slipknot"], "2027-07-26T00:00:00.000Z", "Soldier Field", "US");
  expect(
    seen.add(
      {},
      ["Slipknot"],
      "2027-07-25T23:00:00.000Z",
      "The Soldier Field",
      "US",
    ),
  ).toBe(true);
  expect(
    seen.add(
      {},
      ["Slipknot"],
      "2027-07-27T00:00:00.000Z",
      "Soldier Field",
      "US",
    ),
  ).toBe(false);
});

test("all artist and event TIDs decode to the record's real createdAt millisecond", () => {
  const keys = Array.from({ length: 50 }, (_, i) =>
    recordKey(createdAt, i),
  ).concat([recordKey(createdAt, 998), recordKey(createdAt, 999)]);
  expect(new Set(keys).size).toBe(52);
  for (const key of keys)
    expect(new Date(TID.fromStr(key).timestamp() / 1000).toISOString()).toBe(
      createdAt,
    );
});

test("previous-day credits release in order without borrowing tomorrow's budget", () => {
  const hour = 3600000;
  const now = 27 * hour;
  const history = [
    { at: 4 * hour, points: 6 },
    { at: 5 * hour, points: 9 },
    { at: 25 * hour, points: 23985 },
  ];
  expect(dailyWait(history, 2, now)).toBe(hour);
  expect(dailyWait(history, 3, now)).toBe(2 * hour);
  expect(dailyWait(history, 6, now)).toBe(null);
  expect(budget([{ at: now - 2 * hour, points: 12000 }], 3, now)).toBe("ok");
});

test("PDS header guard leaves shared headroom and honors longer resets", () => {
  const now = 1800000000000;
  const h = new Headers({
    "ratelimit-limit": "5000",
    "ratelimit-remaining": "501",
    "ratelimit-reset": "1800007200",
  });
  expect(pdsPause(200, new Headers(), now)).toBe(0);
  expect(pdsPause(200, h, now)).toBe(0);
  h.set("ratelimit-remaining", "500");
  expect(pdsPause(200, h, now)).toBe(now + 7260000);
  expect(pdsPause(429, new Headers(), now)).toBe(now + 3600000);
  expect(pdsPause(429, new Headers({ "retry-after": "86400" }), now)).toBe(
    now + 86460000,
  );
});
