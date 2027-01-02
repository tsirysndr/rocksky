import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import { gzipSync } from "node:zlib";
// Preloaded only in isolated test subprocesses. All network and database I/O is local.
const root = fs.mkdtempSync(os.tmpdir() + "/rs-tm-test-");
process.env.STATE_DIRECTORY = root;
if (process.env.TEST_PDS === "paused") {
  fs.writeFileSync(
    root + "/limits.json",
    JSON.stringify({ credits: [], pds: Date.now() + 3600000, ticketmaster: 0 }),
  );
}
if (process.env.TEST_PDS === "resume") {
  fs.writeFileSync(root + "/attempt.json", JSON.stringify({ id: "SE-24" }));
}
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
process.env.ROCKSKY_CONCERTS_APP_PASSWORD = "test";
globalThis.fetch = async (url) => {
  if (process.env.TEST_PDS === "paused")
    throw Error("Unexpected network during cooldown");
  const path = String(url.url ?? url);
  if (path.includes("com.atproto.server.createSession"))
    return Response.json({
      accessJwt: "test",
      refreshJwt: "test",
      handle: "rocksky.app",
      did: "did:plc:vegqomyce4ssoqs7zwqvgqty",
    });
  if (path === "https://s1.ticketm.net/test.jpg") {
    return new Response(
      await require("sharp")({
        create: { width: 2, height: 2, channels: 3, background: "blue" },
      })
        .png()
        .toBuffer(),
    );
  }
  if (path.includes("com.atproto.repo.uploadBlob")) {
    console.log("Uploading poster");
    if (process.env.TEST_PDS === "success") {
      const data = Buffer.from(await url.arrayBuffer());
      const digest = require("node:crypto")
        .createHash("sha256")
        .update(data)
        .digest();
      const cid = require("@atproto/common").sha256RawToCid(digest);
      return Response.json({
        blob: {
          $type: "blob",
          ref: { $link: cid.toString() },
          mimeType: "image/webp",
          size: data.length,
        },
      });
    }
    return Response.json(
      { error: "RateLimitExceeded" },
      { status: 429, headers: { "retry-after": "7200" } },
    );
  }
  if (path.includes("com.atproto.repo.applyWrites")) {
    const body = await url.json();
    if (
      body.writes[1].value.imageUrl !== "https://s1.ticketm.net/test.jpg" ||
      (process.env.TEST_PDS === "success"
        ? body.writes[0].value.media?.[0]?.content?.mimeType !== "image/webp"
        : body.writes[0].value.media)
    )
      throw Error("Incorrect event image");
    const id = body.writes[1].value.externalIds.ticketmaster;
    const attempt = JSON.parse(fs.readFileSync(root + "/attempt.json", "utf8"));
    if (attempt.id !== id) throw Error("Missing checkpoint");
    console.log("Checkpoint", id);
    console.log("Image URL preserved");
    if (process.env.TEST_PDS === "success") return Response.json({});
    if (process.env.TEST_PDS === "blob") {
      const limits = JSON.parse(fs.readFileSync(root + "/limits.json", "utf8"));
      if (
        !(limits.blob > Date.now()) ||
        limits.pds ||
        limits.uploads.length !== 1
      )
        throw Error("Incorrect cooldown scope");
      return Response.json({});
    }
    return Response.json(
      { error: "RateLimitExceeded" },
      { status: 429, headers: { "retry-after": "7200" } },
    );
  }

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
    eventImageUrl: "https://s1.ticketm.net/test.jpg",
    eventStatus: "onsale",
    classificationSegment: "Music",
    eventStartDateTime: new Date(Date.now() + (n + 1) * 3600000).toISOString(),
    venue: { venueName: "Arena " + n, venueCountryCode: code },
    attractions: [{ attraction: { attractionName: "Artist" } }],
  }));
  const bytes = gzipSync(JSON.stringify({ events }));
  const uri = "https://s3.amazonaws.com/example/" + code;
  countries[code] = {
    JSON: {
      uri,
      num_events: events.length,
      compressed_size_bytes: bytes.length,
    },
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
