// Exercise each compiled REST router and durable worker against an OAuth session.
// A public repo call, including deduplication, is a test failure.
import assert from "node:assert/strict";

export async function checkSpaces({ did, sign, mount, key, secret }) {
  const writes = [];
  const records = new Map();
  const unexpected = [];
  let shared = false;
  let offline = false;
  const session = {
    did,
    async fetchHandler(path, init) {
      const url = new URL(path, "https://pds.test");
      const body = init.body && JSON.parse(init.body);
      switch (url.pathname) {
        case "/xrpc/com.atproto.space.getSpace":
          return Response.json({
            space: url.searchParams.get("space"),
            policy: {
              $type: shared ? "shared" : "com.atproto.personalspace.policy",
            },
          });
        case "/xrpc/com.atproto.space.createRecord":
        case "/xrpc/com.atproto.space.putRecord":
          if (offline) throw new Error("offline");
          writes.push(body);
          records.set(body.rkey, {
            collection: body.collection,
            rkey: body.rkey,
            value: body.record,
          });
          return Response.json({
            cid: "cid",
            uri: [body.space, did, body.collection, body.rkey].join("/"),
          });
        case "/xrpc/com.atproto.space.listRecords":
          return Response.json({
            records: Array.from(records.values()).filter(
              (x) => x.collection === url.searchParams.get("collection"),
            ),
          });
        case "/xrpc/com.atproto.space.deleteRecord":
          records.delete(body.rkey);
          return Response.json({});
        default:
          unexpected.push(path);
          throw new Error("Unexpected repo request");
      }
    },
  };
  const { routes, worker } = mount(session);
  const request = (
    path,
    method = "GET",
    body,
    token = sign({ did }),
    account = did,
  ) =>
    routes.request(path, {
      method,
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
        "x-rocksky-account": account,
      },
      body: JSON.stringify(body),
    });
  assert.equal(
    (
      await request(
        "/settings",
        "GET",
        undefined,
        sign({ did, type: "access_token" }),
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await request(
        "/settings",
        "GET",
        undefined,
        sign({ did }),
        "did:plc:other",
      )
    ).status,
    409,
  );
  const initial = await request("/settings");
  assert.equal(initial.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await initial.json(), { enabled: false });
  const toggle = (enabled) => request("/settings", "PUT", { enabled });
  shared = true;
  assert.equal((await toggle(true)).status, 409);
  shared = false;
  assert.deepEqual(await (await toggle(true)).json(), { enabled: true });
  const recordKey = key();
  assert.deepEqual(await (await toggle(false)).json(), { enabled: false });
  const submit = () =>
    worker.request("/process", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-rocksky-submissions-secret": secret,
      },
      body: JSON.stringify({
        did,
        recordKey,
        submissionId: "a".repeat(64),
        track: {
          title: "Song",
          artist: "Artist",
          album: "Album",
          albumArtist: "Artist",
          duration: 200000,
          timestamp: Math.floor(Date.now() / 1000) - 5,
        },
      }),
    });
  offline = true;
  assert.equal((await submit()).status, 503);
  offline = false;
  assert.equal((await submit()).status, 200);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].rkey, recordKey);
  assert.equal(writes[0].collection, "app.rocksky.listeningHistory");
  assert.equal(
    (await (await request("/history")).json()).items[0].value.title,
    "Song",
  );
  assert.equal((await request("/history/" + recordKey, "DELETE")).status, 200);
  const playlist = { name: "Night", songs: [] };
  const { rkey } = await (await request("/playlists", "POST", playlist)).json();
  assert.ok(rkey);
  assert.equal(
    (await request("/playlists", "POST", { ...playlist, rkey, name: "Edited" }))
      .status,
    200,
  );
  assert.equal(
    (await (await request("/playlists")).json()).items[0].value.name,
    "Edited",
  );
  assert.equal((await request("/playlists/" + rkey, "DELETE")).status, 200);
  assert.equal(records.size, 0);
  assert.deepEqual(unexpected, []);
}
