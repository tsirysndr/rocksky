import { JoseKey } from "@atproto/jwk-jose";
import type {
  AuthorizationServerMetadataCache,
  ProtectedResourceMetadataCache,
  RuntimeLock,
} from "@atproto/oauth-client-node";
import Redis from "ioredis";
import Redlock from "redlock";
import type { Database } from "../db";
import { env } from "../lib/env";
import { pdsProxyFetch } from "../lib/pdsProxy";
import { withDiscoveryRetry } from "@rocksky/api-gleam/src/rocksky_api/atproto/oauth_discovery.mjs";
import { CustomOAuthClient } from "./oauth-client";
import { SessionStore, StateStore } from "./storage";
import { spaceScopes } from "../personal-spaces/spaces";

export const EVENT_SCOPES = "repo:community.lexicon.calendar.event?action=create&action=delete repo:app.rocksky.event.music?action=create&action=delete blob:image/jpeg".split(" ");

export const SCOPES = [
  "atproto",
  "repo:app.rocksky.album",
  "repo:app.rocksky.artist",
  "repo:app.rocksky.graph.follow",
  "repo:app.rocksky.like",
  "repo:app.rocksky.playlist",
  "repo:app.rocksky.playlist.song",
  "repo:app.rocksky.scrobble",
  "repo:app.rocksky.shout",
  "repo:app.rocksky.song",
  "repo:app.rocksky.feed.generator",
  "repo:fm.teal.feed.play",
  "repo:fm.teal.actor.status",
  "repo:fm.teal.alpha.feed.play",
  "repo:fm.teal.alpha.actor.status",
  "repo:app.rocksky.actor.status",
  "repo:app.rocksky.actor.profile",
  "repo:app.rocksky.rockbox.audio.settings",
  "repo:app.rocksky.equalizer",
  "repo:community.lexicon.calendar.rsvp",
];

// The library defaults these caches to 60s, so nearly every login refetched the
// PDS's two metadata documents (~1s each through the proxy). The documents are
// served with max-age=300 and change only on PDS upgrades.
const METADATA_TTL_MS = 10 * 60e3;

type CachedValue<S extends { get(key: string): unknown }> = NonNullable<
  Awaited<ReturnType<S["get"]>>
>;

const ttlStore = <V>(ttl: number, max = 1000) => {
  const entries = new Map<string, { value: V; expires: number }>();
  return {
    get(key) {
      const hit = entries.get(key);
      if (!hit) return undefined;
      if (hit.expires <= Date.now()) {
        entries.delete(key);
        return undefined;
      }
      return hit.value;
    },
    set(key, value) {
      entries.delete(key);
      entries.set(key, { value, expires: Date.now() + ttl });
      if (entries.size > max)
        entries.delete(entries.keys().next().value as string);
    },
    del(key) {
      entries.delete(key);
    },
  };
};

export const createClient = async (db: Database) => {
  const publicUrl = env.PUBLIC_URL;
  const url = publicUrl.includes("localhost")
    ? `http://127.0.0.1:${env.PORT}`
    : publicUrl;
  const enc = encodeURIComponent;

  const redis = new Redis(env.REDIS_URL);
  const redlock = new Redlock([redis]);

  const requestLock: RuntimeLock = async (key, fn) => {
    const lock = await redlock.acquire([key], 45e3); // 45 seconds
    try {
      return await fn();
    } finally {
      await lock.release();
    }
  };

  return new CustomOAuthClient({
    clientMetadata: {
      client_name: "Rocksky",
      client_id: !publicUrl.includes("localhost")
        ? `${url}/oauth-client-metadata.json`
        : `http://localhost?redirect_uri=${enc(
            `${url}/oauth/callback`,
          )}&scope=${enc([...SCOPES, ...spaceScopes, ...EVENT_SCOPES].join(" "))}`,
      client_uri: url,
      redirect_uris: [`${url}/oauth/callback`],
      scope: [...SCOPES, ...spaceScopes, ...EVENT_SCOPES].join(" "),
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      application_type: "web",
      token_endpoint_auth_method: url.startsWith("https")
        ? "private_key_jwt"
        : "none",
      token_endpoint_auth_signing_alg: url.startsWith("https")
        ? "ES256"
        : undefined,
      dpop_bound_access_tokens: true,
      jwks_uri: url.startsWith("https") ? `${url}/jwks.json` : undefined,
    },
    keyset: url.startsWith("https")
      ? await Promise.all([
          JoseKey.fromImportable(env.PRIVATE_KEY_1),
          JoseKey.fromImportable(env.PRIVATE_KEY_2),
          JoseKey.fromImportable(env.PRIVATE_KEY_3),
        ])
      : undefined,
    stateStore: new StateStore(db),
    sessionStore: new SessionStore(db),
    authorizationServerMetadataCache:
      ttlStore<CachedValue<AuthorizationServerMetadataCache>>(METADATA_TTL_MS),
    protectedResourceMetadataCache:
      ttlStore<CachedValue<ProtectedResourceMetadataCache>>(METADATA_TTL_MS),
    requestLock,
    // Metadata resolution, PAR/token calls and every DPoP-signed XRPC request
    // made through a restored session go through this. It only changes the host
    // we connect to for PDSes listed in PDS_HOST_OVERRIDES.
    fetch: withDiscoveryRetry(pdsProxyFetch),
  });
};
