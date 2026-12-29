import assert from "node:assert/strict";
import test from "node:test";

test("visitors read the public self record without a session, including before creation", async (t) => {
  const did = "did:plc:abcdefghijklmnopqrstuvwx";
  const collection = "app.rocksky.actor.profile";
  const liveRadio = {
    title: "Night Shift",
    url: "https://radio.example.org/live",
  };
  // The safe fetch wrapper captures the transport when the module loads.
  const transport = t.mock.method(globalThis, "fetch", async (input) => {
    const req = new Request(input);
    const url = new URL(req.url);
    assert.equal(req.headers.get("authorization"), null);
    assert.equal(url.hostname, "pds.rocksky.app");
    assert.equal(url.pathname, "/xrpc/com.atproto.repo.getRecord");
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      repo: did,
      collection,
      rkey: "self",
    });
    return Response.json({
      uri: `at://${did}/${collection}/self`,
      value: { $type: collection, liveRadio, theme: "dark" },
    });
  });
  const { app } = await import(
    "../build/dev/javascript/rocksky_api/rocksky_api/actor_profile.mjs"
  );
  const routes = app({
    resolver: {
      did: {
        resolveAtprotoData: async () => ({ pds: "https://pds.rocksky.app" }),
      },
    },
    env: { jwt_secret: "isolated-test" },
  });
  const get = async () =>
    (await routes.request("/" + encodeURIComponent(did))).json();
  assert.deepEqual(await get(), { liveRadio, theme: "dark" });
  transport.mock.mockImplementation(async () =>
    Response.json({ error: "RecordNotFound" }, { status: 400 }),
  );
  assert.deepEqual(await get(), {});
  assert.equal(transport.mock.callCount(), 2);
});
