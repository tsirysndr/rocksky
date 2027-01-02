import assert from "node:assert/strict";
import { test } from "node:test";
import { OAuthProtectedResourceMetadataResolver } from "@atproto/oauth-client";
import { withDiscoveryRetry } from "../src/rocksky_api/atproto/oauth_discovery.mjs";

const origin = "https://phellinus.us-west.host.bsky.network";
const pds = origin + "/.well-known/oauth-protected-resource";
const issuer = "https://bsky.social/.well-known/oauth-authorization-server";
const metadata = {
  resource: origin,
  authorization_servers: ["https://bsky.social"],
};

test("a transient PDS failure can recover with the SDK origin checks intact", async () => {
  const urls = [];
  const fetch = withDiscoveryRetry(async (request) => {
    urls.push(request.url);
    assert.equal(request.redirect, "manual");
    if (urls.length === 1)
      throw new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
    return Response.json(metadata);
  });
  const resolver = new OAuthProtectedResourceMetadataResolver(new Map(), fetch);
  const result = await resolver.get(origin + "/");
  assert.deepEqual(
    result.authorization_servers,
    metadata.authorization_servers,
  );
  assert.deepEqual(urls, [pds, pds]);
});

test("authorization server outage stops after one retry", async () => {
  let calls = 0;
  const fetch = withDiscoveryRetry(async () => {
    calls++;
    return new Response(null, { status: 503 });
  });
  assert.equal((await fetch(new Request(issuer))).status, 503);
  assert.equal(calls, 2);
});

test("no retries for bad metadata, redirects, rate limits without a short retry window or TLS failures", async () => {
  let calls = 0;
  const fetch = withDiscoveryRetry(async () => {
    calls++;
    return Response.json({ ...metadata, resource: "https://other.test" });
  });
  await assert.rejects(
    new OAuthProtectedResourceMetadataResolver(new Map(), fetch).get(origin),
    /Invalid issuer/,
  );
  assert.equal(calls, 1);
  for (const status of [302, 400, 401, 403, 404, 429, 503]) {
    calls = 0;
    const response = new Response(null, {
      status,
      headers: status === 503 ? { "retry-after": "30" } : {},
    });
    const run = withDiscoveryRetry(async () => {
      calls++;
      return response;
    });
    assert.equal(await run(new Request(pds)), response);
    assert.equal(calls, 1);
  }
  calls = 0;
  const tls = new Error("certificate failure", {
    cause: { code: "CERT_HAS_EXPIRED" },
  });
  await assert.rejects(
    withDiscoveryRetry(async () => {
      calls++;
      throw tls;
    })(new Request(pds)),
    tls,
  );
  assert.equal(calls, 1);
});

test("cancellation interrupts backoff and no login POST or ordinary fetch is repeated", async () => {
  const controller = new AbortController();
  let calls = 0;
  const request = new Request(pds, { signal: controller.signal });
  const run = withDiscoveryRetry(async () => {
    calls++;
    return new Response(null, { status: 502 });
  });
  const pending = run(request);
  setTimeout(() => controller.abort(), 10);
  await assert.rejects(pending, { name: "AbortError" });
  assert.equal(calls, 1);
  for (const req of [
    new Request(issuer, { method: "POST" }),
    new Request("https://bsky.social/oauth/token", { method: "POST" }),
    new Request(origin + "/xrpc/example"),
  ]) {
    calls = 0;
    await run(req);
    assert.equal(calls, 1);
  }
});
