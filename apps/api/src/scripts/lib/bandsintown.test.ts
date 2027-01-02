import { describe, expect, test } from "bun:test";
import {
  type ArtistInfo,
  type Concert,
  countryCode,
  instant,
  prepare,
} from "./concert";

const slipknot: ArtistInfo = {
  id: "16",
  name: "Slipknot",
  image_url: "https://photos.bandsintown.com/large/16.jpeg",
  mbid: "a466c2a2-6517-42fb-a160-1087c3bafd9f",
};

const wembley: Concert = {
  id: "1034567890",
  url: "https://www.bandsintown.com/e/1034567890",
  datetime: "2027-07-03T19:00:00",
  title: "",
  venue: {
    name: "Wembley Stadium",
    city: "London",
    region: "England",
    country: "United Kingdom",
    postal_code: "HA9 0WS",
    latitude: "51.5560",
    longitude: "-0.2796",
  },
  lineup: ["Bring Me The Horizon", "Slipknot"],
  offers: [
    { type: "VIP", url: "https://example.com/vip", status: "available" },
    {
      type: "Tickets",
      url: "https://www.bandsintown.com/t/1034567890",
      status: "available",
    },
  ],
};

const hellfest: Concert = {
  id: "1034567891",
  datetime: "2027-06-18T22:30:00",
  title: "Hellfest Open Air 2027",
  festival_start_date: "2027-06-17",
  festival_end_date: "2027-06-20",
  venue: {
    name: "Hellfest Open Air",
    city: "Clisson",
    country: "France",
    latitude: "47.0975",
    longitude: "-1.2714",
  },
  lineup: ["Slipknot", "Gojira", "Meshuggah"],
  offers: [],
};

const options = {
  provider: "bandsintown" as const,
  artistName: "Slipknot",
  genre: "Metal",
  poster: true,
  artistUri: async (name: string) =>
    name === "Slipknot"
      ? "at://did:plc:pub/app.rocksky.artist/slipknot"
      : undefined,
};

describe("instant", () => {
  test("venue wall-clock time becomes an instant in the venue's zone", () => {
    expect(instant("2027-07-03T19:00:00", wembley.venue)).toBe(
      "2027-07-03T18:00:00.000Z",
    );
    expect(instant("2027-01-03T19:00:00", wembley.venue)).toBe(
      "2027-01-03T19:00:00.000Z",
    );
    expect(instant("2027-06-18T22:30:00", hellfest.venue)).toBe(
      "2027-06-18T20:30:00.000Z",
    );
  });
  test("an explicit offset wins over the coordinates", () => {
    expect(instant("2027-07-03T19:00:00-05:00", wembley.venue)).toBe(
      "2027-07-04T00:00:00.000Z",
    );
  });
  test("a venue zone wins over the coordinates", () => {
    expect(
      instant("2027-07-03T19:00:00", {
        ...wembley.venue,
        timezone: "America/New_York",
      }),
    ).toBe("2027-07-03T23:00:00.000Z");
  });
});

describe("countryCode", () => {
  test("names, aliases and codes", () => {
    expect(countryCode("United Kingdom")).toBe("GB");
    expect(countryCode("France")).toBe("FR");
    expect(countryCode("United States")).toBe("US");
    expect(countryCode("USA")).toBe("US");
    expect(countryCode("Czech Republic")).toBe("CZ");
    expect(countryCode("de")).toBe("DE");
    expect(countryCode("Atlantis")).toBe(undefined);
  });
});

describe("prepare", () => {
  test("a concert", async () => {
    const prepared = await prepare(wembley, slipknot, options);
    if (!prepared) throw new Error("skipped");
    expect(prepared.day).toBe("2027-07-03");
    expect(prepared.calendar.name).toBe("Slipknot at Wembley Stadium");
    expect(prepared.calendar.startsAt).toBe("2027-07-03T18:00:00.000Z");
    expect(prepared.calendar.mode).toBe(
      "community.lexicon.calendar.event#inperson",
    );
    expect(prepared.calendar.locations).toEqual([
      {
        $type: "community.lexicon.location.address",
        name: "Wembley Stadium",
        country: "GB",
        locality: "London",
        region: "England",
        street: undefined,
        postalCode: "HA9 0WS",
      },
      {
        $type: "community.lexicon.location.geo",
        name: "Wembley Stadium",
        latitude: "51.5560",
        longitude: "-0.2796",
      },
    ]);
    expect(prepared.calendar.uris).toEqual([
      { uri: wembley.url, name: "Bandsintown" },
    ]);
    expect(prepared.music.kind).toBe("concert");
    expect(prepared.music.genre).toBe("Metal");
    expect(prepared.music.externalIds).toEqual({ bandsintown: "1034567890" });
    expect(prepared.music.ticketsUrl).toBe(
      "https://www.bandsintown.com/t/1034567890",
    );
    expect(prepared.music.imageUrl).toBe(slipknot.image_url);
    expect(
      prepared.music.artists.map((a) => [a.name, a.role, a.uri, a.mbid]),
    ).toEqual([
      [
        "Slipknot",
        "headliner",
        "at://did:plc:pub/app.rocksky.artist/slipknot",
        slipknot.mbid,
      ],
      ["Bring Me The Horizon", "support", undefined, undefined],
    ]);
  });

  test("a festival keeps its title and bills everyone as performer", async () => {
    const prepared = await prepare(hellfest, slipknot, {
      ...options,
      poster: false,
    });
    if (!prepared) throw new Error("skipped");
    expect(prepared.calendar.name).toBe("Hellfest Open Air 2027");
    expect(prepared.music.kind).toBe("festival");
    expect(prepared.music.imageUrl).toBe(undefined);
    expect(prepared.music.artists.map((a) => a.role)).toEqual([
      "performer",
      "performer",
      "performer",
    ]);
    expect(prepared.calendar.locations?.[0]).toMatchObject({
      country: "FR",
      locality: "Clisson",
    });
  });

  test("an unknown country is skipped", async () => {
    const prepared = await prepare(
      { ...wembley, venue: { ...wembley.venue, country: "Atlantis" } },
      slipknot,
      options,
    );
    expect(prepared).toBe(undefined);
  });
});
