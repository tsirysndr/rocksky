import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { checkStream } from "@rocksky/actor-profile/stream.mjs";
import { stationSchema } from "@rocksky/actor-profile/schema.mjs";

const url = "http://radio.example.org:8000/live";
const station = { title: "Night Shift", url };
function reply(body, type = "text/plain", headers = {}, statusCode = 200) {
  return Object.assign(Readable.from([Buffer.from(body)]), {
    statusCode,
    headers: { "content-type": type, ...headers },
  });
}

test("station requires a public HTTP(S) link and accepts an optional title", () => {
  assert.deepEqual(
    stationSchema.parse({ title: " Night Shift ", url }),
    station,
  );
  for (const value of [
    "",
    "ftp://radio.org/live",
    "javascript:alert(1)",
    "https://user:pass@radio.org",
  ]) {
    assert.equal(
      stationSchema.safeParse({ ...station, url: value }).success,
      false,
    );
  }
  assert.deepEqual(stationSchema.parse({ url }), { url });
  assert.deepEqual(stationSchema.parse({ url, title: " " }), { url });
  assert.equal(
    stationSchema.safeParse({ url, title: "x".repeat(81) }).success,
    false,
  );
});

test("accepts extensionless direct audio and rejects fixed files, HTML and inaccessible streams", async () => {
  const audio = Buffer.alloc(8192, 0);
  audio.set([0xff, 0xfb, 0x90, 0x64]);
  assert.equal(await checkStream(url, () => reply(audio, "audio/mpeg")), true);
  assert.equal(
    await checkStream(url, () =>
      reply(audio, "audio/mpeg", { "content-length": "8192" }),
    ),
    false,
  );
  assert.equal(
    await checkStream(url + ".mp3", () =>
      reply("<html>Player</html>", "text/html"),
    ),
    false,
  );
  assert.equal(
    await checkStream(url, () => reply(audio, "audio/mpeg", {}, 404)),
    false,
  );
  assert.equal(
    await checkStream(url, () => {
      throw Error("offline");
    }),
    false,
  );
});

test("checks HLS variants, rejects ended playlists and static DASH", async () => {
  const live = "#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:5,\nsegment.ts";
  const master = "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=64000\nlow.m3u8";
  assert.equal(
    await checkStream(url, (u) =>
      reply(u.pathname === "/low.m3u8" ? live : master),
    ),
    true,
  );
  assert.equal(
    await checkStream(url, () => reply(live + "\n#EXT-X-ENDLIST")),
    false,
  );
  const dash =
    '<MPD type="dynamic"><Period><AdaptationSet mimeType="audio/mp4"><Representation id="1"><SegmentTemplate media="$Number$.m4s"/></Representation></AdaptationSet></Period></MPD>';
  assert.equal(await checkStream(url, () => reply(dash)), true);
  assert.equal(
    await checkStream(url, () => reply(dash.replace("dynamic", "static"))),
    false,
  );
});

test("blocks private addresses even through redirects", async () => {
  let calls = 0;
  const redirect = () => {
    calls++;
    return reply(
      "",
      "text/plain",
      { location: "http://127.0.0.1/internal" },
      302,
    );
  };
  assert.equal(await checkStream("http://[::1]/", redirect), false);
  assert.equal(await checkStream(url, redirect), false);
  assert.equal(calls, 1);
});

import { actorProfile } from "@rocksky/actor-profile/app.mjs";
import { Lexicons } from "@atproto/lexicon";
import { readFileSync } from "node:fs";

test("PDS profile mutations require ownership and preserve sibling fields across conflicts", async () => {
  const did = "did:plc:owner";
  const path = "/" + encodeURIComponent(did);
  const collection = "app.rocksky.actor.profile";
  const schema = JSON.parse(
    readFileSync(new URL("../lexicons/actor/profile.json", import.meta.url)),
  );
  assert.deepEqual(
    schema,
    JSON.parse(
      readFileSync(
        new URL("../../apps/api/lexicons/actor/profile.json", import.meta.url),
      ),
    ),
  );
  assert.equal(schema.defs.main.key, "literal:self");
  const lexicons = new Lexicons([schema]);
  let value,
    cid = null,
    conflict = false;
  const repo = {
    async getRecord(params) {
      assert.deepEqual(params, { repo: did, collection, rkey: "self" });
      if (!value) throw { error: "RecordNotFound" };
      return { data: { value, cid } };
    },
    async putRecord({ record, swapRecord, ...params }) {
      assert.deepEqual(params, { repo: did, collection, rkey: "self" });
      assert.equal(swapRecord, cid);
      assert.equal(record.$type, collection);
      lexicons.assertValidRecord(collection, record);
      if (conflict) {
        conflict = false;
        value = { ...value, other: "keep", theme: "light" };
        cid = "another";
        throw { error: "InvalidSwap" };
      }
      value = record;
      cid = "updated";
    },
  };
  const routes = actorProfile({
    agent: async () => ({ assertDid: did, com: { atproto: { repo } } }),
    read: async () => value ?? {},
    verify: async (token) =>
      token === "bad" ? null : { did: token, exp: Date.now() / 1000 + 60 },
    check: async (value) => value === url,
  });
  const write = (body, token = did) =>
    routes.request(path, {
      method: "PUT",
      headers: { authorization: "Bearer " + token },
      body: JSON.stringify(body),
    });
  const read = async () => (await routes.request(path)).json();
  assert.deepEqual(await read(), {});
  assert.equal((await write({ liveRadio: station }, "bad")).status, 401);
  assert.equal((await write({ theme: "light" }, "someone")).status, 403);
  assert.equal((await write({ liveRadio: { url } })).status, 200);
  assert.deepEqual(await read(), { liveRadio: { url } });
  assert.equal((await write({ liveRadio: station })).status, 200);
  assert.deepEqual(await read(), { liveRadio: station });
  assert.equal(
    (await write({ liveRadio: { ...station, url: url + "/page" } })).status,
    422,
  );
  const channel = { eq: [-120, 0, 500], kills: [true, false, false] };
  const djEq = { a: channel, b: channel };
  assert.equal((await write({ djEq: { a: channel } })).status, 400);
  assert.equal((await write({ theme: "dark", djEq })).status, 200);
  assert.deepEqual(await read(), { liveRadio: station, theme: "dark", djEq });
  assert.equal((await write({ liveRadio: { url, title: " " } })).status, 200);
  assert.deepEqual(value.liveRadio, { url });
  assert.deepEqual(await read(), { liveRadio: { url }, theme: "dark", djEq });
  conflict = true;
  assert.equal((await write({ liveRadio: null })).status, 200);
  assert.deepEqual(await read(), { theme: "light", djEq });
  assert.equal(value.other, "keep");
  assert.equal("liveRadio" in value, false);
});
