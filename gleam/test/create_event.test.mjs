import assert from "node:assert/strict";
import { test } from "node:test";
import { cidForCbor } from "@atproto/common";
import { BlobRef, lexToIpld } from "@atproto/lexicon";
import sharp from "sharp";
import {
  publishEvent,
  canPublish,
} from "../build/dev/javascript/rocksky_api/rocksky_api/atproto/event_publisher.mjs";
import {
  register,
  create,
} from "../build/dev/javascript/rocksky_api/rocksky_api/xrpc/app/rocksky/event/create_event.mjs";
import { Credentials } from "../build/dev/javascript/rocksky_api/rocksky_api/node/xrpc_server.mjs";
import {
  Some,
  None,
} from "../build/dev/javascript/gleam_stdlib/gleam/option.mjs";
import { Ok } from "../build/dev/javascript/rocksky_api/gleam.mjs";

const did = "did:plc:vegqomyce4ssoqs7zwqvgqty",
  handle = "rocksky.app";
const other = "did:plc:7vdlgi2bflelz7mmuxoqjfcr";
const input = {
  name: "Example concert",
  kind: "concert",
  mode: "hybrid",
  status: "scheduled",
  startsAt: "2028-03-12T12:00:00Z",
  venue: "Theatre",
  locality: "Paris",
  country: "FR",
  latitude: "0",
  longitude: "2.35",
  streamUrl: "https://example.org/live",
  ticketmaster: "123",
  artists: [
    {
      name: "Example band",
      role: "headliner",
      uri: "at://did:plc:example/app.rocksky.artist/artist",
    },
  ],
};
const ctx = {
  db: { pool: { query: async () => ({ rows: [[handle]], rowCount: 1 }) } },
};
test("the XRPC handler requires authentication and a matching organizer profile", async () => {
  const endpoints = new Map();
  register(
    {
      method: (name, config) => {
        endpoints.set(name, config);
      },
    },
    ctx,
  );
  for (const method of ["createEvent", "deleteEvent"]) {
    const endpoint = endpoints.get("app.rocksky.event." + method);
    const invoke = (credentials) =>
      endpoint.handler({ auth: { credentials }, input: { body: input } });
    assert.equal((await invoke(undefined)).status, 401);
    for (const id of ["did:plc:other", other]) {
      const res = await invoke(
        new Credentials(new Some(id), new None(), new None()),
      );
      assert.equal(res.status, 403, JSON.stringify(res));
    }
  }
  assert.equal(canPublish(did, "tsiry-sandratraina.com"), false);
  assert.equal(canPublish(other, "tsiry-sandratraina.com"), true);
  assert.equal(
    (await publishEvent({ did: other }, did, handle, input)).status,
    401,
  );
});
test("calendar and lineup are created atomically with a matching blob and subject CID", async () => {
  const jpeg = await sharp({
    create: { width: 320, height: 160, channels: 3, background: "blue" },
  })
    .jpeg()
    .toBuffer();
  const writes = [];
  const repo = {
    uploadBlob: async (bytes, opts) => {
      assert.equal(opts.encoding, "image/jpeg");
      return {
        data: {
          blob: new BlobRef(
            await cidForCbor(bytes),
            "image/jpeg",
            bytes.length,
          ),
        },
      };
    },
    applyWrites: async (request) => writes.push(request),
  };
  const agent = { did, com: { atproto: { repo } } };
  const result = await create(
    ctx,
    did,
    { ...input, poster: jpeg.toString("base64") },
    async () => new Ok(new Some(agent)),
  );
  assert.ok(result instanceof Ok, JSON.stringify(result));
  assert.equal(writes.length, 1);
  assert.equal(writes[0].repo, did);
  const [calendar, music] = writes[0].writes;
  assert.equal(calendar.collection, "community.lexicon.calendar.event");
  assert.equal(music.collection, "app.rocksky.event.music");
  assert.equal(calendar.value.locations.length, 3);
  assert.equal(calendar.value.media[0].aspect_ratio.width, 320);
  assert.equal(
    music.value.subject.cid,
    (await cidForCbor(lexToIpld(calendar.value))).toString(),
  );
  assert.equal(result[0].uri, music.value.subject.uri);
  assert.equal(music.value.externalIds.ticketmaster, "123");
  assert.deepEqual(music.value.artists, input.artists);
});
test("invalid or spoofed payloads never write, and 429 is not retried", async () => {
  let attempts = 0;
  const agent = {
    did,
    com: {
      atproto: {
        repo: {
          applyWrites: async () => {
            attempts++;
            throw { status: 429 };
          },
        },
      },
    },
  };
  for (const bad of [
    { artists: [] },
    {
      artists: [
        {
          ...input.artists[0],
          uri: "at://did:plc:example/app.rocksky.song/abc",
        },
      ],
    },
    { latitude: "91" },
    { endsAt: input.startsAt },
    { streamUrl: "javascript:alert(1)" },
    { did: other },
    { imageUrl: "file:///test" },
    { venue: " " },
    { poster: "AAAA" },
  ])
    assert.equal(
      (await publishEvent(agent, did, handle, { ...input, ...bad })).status,
      400,
    );
  assert.equal(attempts, 0);
  assert.equal((await publishEvent(agent, did, handle, input)).status, 429);
  assert.equal(attempts, 1);
});
