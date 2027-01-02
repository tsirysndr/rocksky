import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import { gzipSync } from "node:zlib";
// Preloaded only in the two preview subprocesses. All network and database I/O is local.
const root = fs.mkdtempSync(os.tmpdir() + "/rs-tm-test-");
process.env.STATE_DIRECTORY = root;
delete process.env.CONCERT_MARKET;
process.on("exit", () => fs.rmSync(root, { recursive: true, force: true }));
const require = createRequire(process.argv[1]);
const pg = require("pg");
pg.Client.prototype.connect = async () => {};
pg.Client.prototype.end = async () => {};
pg.Client.prototype.query = async (text) =>
  text.includes("from events")
    ? { rows: [{ external_ids: { ticketmaster: "US-0" }, names: [] }] }
    : { rows: [{ name: "Artist" }] };
process.env.TICKETMASTER_API_KEY = "test";
globalThis.fetch = async (url) => {
  if (url instanceof URL && url.searchParams.get("countryCode") === "JP") {
    return Response.json({
      page: { totalPages: 1, totalElements: 1 },
      _embedded: {
        events: [
          {
            id: "JP-0",
            name: "Artist",
            dates: {
              start: {
                dateTime: new Date(Date.now() + 86400000).toISOString(),
              },
              status: { code: "onsale" },
            },
            classifications: [{ segment: { name: "Music" } }],
            _embedded: {
              venues: [{ name: "Arena", country: { countryCode: "JP" } }],
              attractions: [{ name: "Artist" }],
            },
          },
        ],
      },
    });
  }
  if (String(url.url ?? url).startsWith("https://plc.directory/"))
    return Response.json({
      service: [
        {
          type: "AtprotoPersonalDataServer",
          serviceEndpoint: "https://test.invalid",
        },
      ],
    });
  if (String(url.url ?? url).startsWith("https://test.invalid/"))
    return Response.json({ records: [] });
  throw Error("Unexpected request");
};
const countries = {};
for (const code of [
  "US",
  "GB",
  "FR",
  "CA",
  "DE",
  "ES",
  "AU",
  "NL",
  "IE",
  "IT",
  "MX",
  "SE",
  "BR",
]) {
  const events = Array.from({ length: 100 }, (_, n) => ({
    eventId: code + "-" + n,
    eventName: "Artist",
    eventStatus: "onsale",
    classificationSegment: "Music",
    eventStartDateTime: new Date(Date.now() + (n + 1) * 3600000).toISOString(),
    venue: { venueName: "Arena " + n, venueCountryCode: code },
    attractions: [{ attraction: { attractionName: "Artist" } }],
  }));
  const bytes = gzipSync(JSON.stringify({ events }));
  const uri = "https://s3.amazonaws.com/example/" + code;
  countries[code] = {
    JSON: { uri, num_events: events.length, compressed_size_bytes: bytes.length },
  };
  fs.writeFileSync(root + "/" + code + ".json", JSON.stringify(uri));
  fs.writeFileSync(root + "/" + code + ".json.gz", bytes);
}
fs.writeFileSync(
  root + "/manifest.json",
  JSON.stringify({
    day: new Date().toISOString().slice(0, 10),
    data: { countries },
  }),
);
