import { movePlaylist } from "../src/personal-spaces/movePlaylist";
import { describe, expect, it } from "bun:test";
import { Database as SQLite } from "bun:sqlite";
import { Agent } from "@atproto/api";
import { TID } from "@atproto/common";
import { Kysely, SqliteDialect } from "kysely";
import type { DatabaseSchema } from "../src/db";
import { personalSpaces } from "../src/personal-spaces/app";
import {
  deliverListen,
  historyTable,
  privateHistory,
  setPrivateHistory,
} from "../src/personal-spaces/history";
import {
  personalSpace,
  saveListen,
  spaceScopes,
  collections,
} from "../src/personal-spaces/spaces";

const did = "did:plc:alice";
const personal = "com.atproto.personalspace.policy";
const playlist = {
  name: "Night shift",
  description: "For me",
  songs: [
    {
      uri: "at://did:plc:artist/app.rocksky.song/one",
      title: "One",
      artist: "Artist",
    },
  ],
};
const track = {
  title: "First",
  artist: "Artist",
  album: "Album",
  albumArtist: "Artist",
  duration: 200000,
  timestamp: 1700000000,
};

async function setup() {
  const db = new Kysely<DatabaseSchema>({
    dialect: new SqliteDialect({ database: new SQLite(":memory:") }),
  });
  await historyTable(db);
  const spaces = new Map<string, string>();
  const records = new Map<string, Map<string, unknown>>();
  const calls: string[] = [];
  const agent = new Agent({
    did,
    async fetchHandler(path, init) {
      const url = new URL(path, "https://pds.test");
      calls.push(url.pathname);
      const op = url.pathname.replace("/xrpc/com.atproto.space.", "");
      const p = init?.body
        ? JSON.parse(String(init.body))
        : Object.fromEntries(url.searchParams);
      if (op === "createSpace") {
        const space = "at:space/" + did + "/" + p.spaceType + "/" + p.skey;
        spaces.set(space, p.policy.$type);
        records.set(space, new Map());
        return Response.json({ space });
      }
      const space = p.space;
      if (!spaces.has(space))
        return Response.json({ error: "SpaceNotFound" }, { status: 400 });
      if (op === "getSpace")
        return Response.json({ space, policy: { $type: spaces.get(space) } });
      if (
        p.repo !== did ||
        space !== "at:space/" + did + "/" + p.collection + "/self"
      )
        throw new Error("Unexpected target");
      const data = records.get(space)!;
      if (op === "createRecord" || op === "putRecord") {
        if (p.record.$type !== p.collection)
          throw new Error("Wrong record type");
        data.set(p.rkey, p.record);
        return Response.json({
          cid: "cid",
          uri: space + "/" + did + "/" + p.collection + "/" + p.rkey,
        });
      }
      if (op === "listRecords")
        return Response.json({
          records: [...data].map(([rkey, value]) => ({
            rkey,
            collection: p.collection,
            value,
          })),
          cursor: p.cursor,
        });
      if (op === "deleteRecord") {
        data.delete(p.rkey);
        return new Response("");
      }
      throw new Error("Unexpected method");
    },
  });
  const app = personalSpaces({
    mirrored: async () => false,
    db,
    verify: async (token) => ({
      did: token === "bob" ? "did:plc:bob" : did,
      exp: token === "expired" ? 1 : Date.now() / 1000 + 300,
      type: token === "api" ? "access_token" : undefined,
    }),
    agent: async () => agent,
  });
  const call = (
    path: string,
    method = "GET",
    body?: unknown,
    token = "alice",
  ) =>
    app.request("/" + path, {
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      method,
      body: body ? JSON.stringify(body) : undefined,
    });
  return { db, spaces, records, agent, call, calls };
}

describe("Personal Spaces", () => {
  it("requires an unexpired account session, rejects token substitution and never caches responses", async () => {
    const { call, calls } = await setup();
    for (const token of ["", "expired", "api"])
      expect((await call("playlists", "GET", undefined, token)).status).toBe(
        401,
      );
    expect((await call("playlists", "GET", undefined, "bob")).status).toBe(503);
    expect((await call("history")).headers.get("cache-control")).toContain(
      "no-store",
    );
    expect(calls).toEqual(["/xrpc/com.atproto.space.getSpace"]);
  });
  it("creates, edits, lists and removes a playlist without a public record", async () => {
    const { call, calls, spaces } = await setup();
    const created = await call("playlists", "POST", {
      ...playlist,
      repo: "did:plc:bob",
      space: "other",
    });
    expect(created.status).toBe(200);
    const { rkey } = await created.json();
    expect([...spaces.values()]).toEqual([personal]);
    const edited = {
      ...playlist,
      name: "Evening",
      songs: [...playlist.songs, ...playlist.songs],
    };
    expect((await call("playlists", "POST", { ...edited, rkey })).status).toBe(
      200,
    );
    expect(await (await call("playlists?cursor=a%2Fb")).json()).toMatchObject({
      items: [{ rkey, value: edited }],
      cursor: "a/b",
    });
    expect((await call("playlists/" + rkey, "DELETE")).status).toBe(200);
    expect(await (await call("playlists")).json()).toEqual({ items: [] });
    expect(calls.every((c) => c.startsWith("/xrpc/com.atproto.space."))).toBe(
      true,
    );
  });
  it("blocks invalid inputs, shared Spaces and privacy changes when provisioning fails", async () => {
    const { call, calls, spaces, db } = await setup();
    expect(
      (
        await call("playlists", "POST", {
          ...playlist,
          songs: [{ ...playlist.songs[0], uri: "https://other.example" }],
        })
      ).status,
    ).toBe(400);
    expect((await call("history/bad", "DELETE")).status).toBe(400);
    expect(calls).toHaveLength(0);
    spaces.set(
      "at:space/" + did + "/" + collections.history + "/self",
      "com.atproto.memberspace.policy",
    );
    expect((await call("settings", "PUT", { enabled: true })).status).toBe(409);
    expect(await privateHistory(db, did)).toBe(false);
    expect(calls).toHaveLength(1);
  });
  it("keeps queue retries private across opt-out and uses one stable PDS key", async () => {
    const { agent, call, db } = await setup();
    expect(await privateHistory(db, did)).toBe(false);
    expect(
      await (await call("settings", "PUT", { enabled: true })).json(),
    ).toEqual({ enabled: true });
    const rkey = TID.nextStr();
    await saveListen(agent, track, rkey);
    await setPrivateHistory(db, did, false);
    expect(await privateHistory(db, did)).toBe(false);
    expect(await privateHistory(db, did, rkey)).toBe(true);
    expect(await privateHistory(db, "did:plc:bob", rkey)).toBe(false);
    expect(
      await privateHistory(
        db,
        did,
        TID.fromTime((Date.now() + 5000) * 1000, 1).toString(),
      ),
    ).toBe(false);
    await saveListen(agent, track, rkey);
    const { items } = await (await call("history")).json();
    expect(items).toHaveLength(1);
    expect(items[0].value).toEqual({
      title: "First",
      artist: "Artist",
      album: "Album",
      duration: 200000,
      playedAt: "2023-11-14T22:13:20.000Z",
    });
    await call("history/" + rkey, "DELETE");
    expect(await personalSpace(agent, "history").list()).toEqual({ items: [] });
  });
  it("limits both OAuth grants to a personal space and matching collection", () => {
    for (const type of Object.values(collections)) {
      const grant = spaceScopes.find((scope) =>
        scope.startsWith("space:" + type + "?"),
      )!;
      const params = new URLSearchParams(grant.split("?")[1]);
      expect(params.get("authority")).toBe("self");
      expect(params.get("skey")).toBe("self");
      expect(params.getAll("collection")).toEqual([type]);
      expect(params.getAll("manage")).toEqual(["create"]);
      expect(params.getAll("action")).toEqual([
        "read_self",
        "create",
        "update",
        "delete",
      ]);
    }
  });

  it("never falls back to public delivery on private write or database errors", async () => {
    const { db } = await setup();
    const routes: string[] = [];
    const handlers = {
      publish: async () => {
        routes.push("publish");
      },
      personal: async () => {
        routes.push("private");
        throw new Error("PDS offline");
      },
    };
    await deliverListen(db, did, TID.nextStr(), handlers);
    await setPrivateHistory(db, did, true);
    const key = TID.nextStr();
    await expect(deliverListen(db, did, key, handlers)).rejects.toThrow(
      "PDS offline",
    );
    await setPrivateHistory(db, did, false);
    await expect(deliverListen(db, did, key, handlers)).rejects.toThrow(
      "PDS offline",
    );
    await db.schema.dropTable("private_history").execute();
    await expect(deliverListen(db, did, key, handlers)).rejects.toThrow();
    expect(routes).toEqual(["publish", "private", "private"]);
  });
  it("rejects a draft when a different account signed in", async () => {
    const { db, agent } = await setup();
    const app = personalSpaces({
      mirrored: async () => false,
      db,
      agent: async () => agent,
      verify: async () => ({ did, exp: Date.now() / 1000 + 300 }),
    });
    const result = await app.request("/settings", {
      method: "PUT",
      headers: {
        authorization: "Bearer valid",
        "x-rocksky-account": "did:plc:bob",
      },
      body: JSON.stringify({ enabled: true }),
    });
    expect(result.status).toBe(409);
    expect(await privateHistory(db, did)).toBe(false);
  });
  it("advertises the exact opt-in scopes in all hosted metadata variants", async () => {
    for (const file of [
      "apps/app-proxy/src/index.ts",
      "gleam/app-proxy/src/rocksky_app_proxy/metadata.gleam",
      "purescript/app-proxy/src/Rocksky/AppProxy/Metadata.purs",
    ]) {
      const metadata = await Bun.file(
        new URL("../../../" + file, import.meta.url),
      ).text();
      for (const scope of spaceScopes) expect(metadata).toContain(scope);
    }
  });

  it("does not acknowledge a write without a matching Space URI and CID", async () => {
    const agent = new Agent({
      did,
      async fetchHandler(path) {
        if (path.includes("getSpace"))
          return Response.json({
            space: "at:space/" + did + "/" + collections.history + "/self",
            policy: { $type: personal },
          });
        return Response.json({
          uri: "at://" + did + "/app.rocksky.scrobble/public",
          cid: "wrong",
        });
      },
    });
    await expect(saveListen(agent, track, TID.nextStr())).rejects.toMatchObject(
      { code: "UnconfirmedWrite" },
    );
  });
});

describe("Making a profile playlist private", () => {
  const uri = "at://" + did + "/app.rocksky.playlist/list";
  const input = { uri, name: "Mix", description: "" };
  const entry = "at://" + did + "/app.rocksky.playlist.song/";
  async function fixture(failure?: string) {
    const { agent } = await setup();
    const calls: string[] = [];
    const writes: unknown[] = [];
    const fake = {
      assertDid: did,
      sessionManager: {
        fetchHandler: async (path: string, init: RequestInit) => {
          if (path.endsWith("createRecord")) {
            calls.push("save");
            if (failure === "save") throw new Error("Offline");
          }
          return agent.sessionManager.fetchHandler(path, init);
        },
      },
      com: {
        atproto: {
          sync: {
            getLatestCommit: async () => ({ data: { cid: "original-head" } }),
          },
          repo: {
            getRecord: async () => ({
              data: { uri, value: { $type: "app.rocksky.playlist" } },
            }),
            listRecords: async ({ cursor }: { cursor?: string }) => ({
              data: {
                cursor: cursor ? undefined : "second",
                records: [
                  {
                    uri: entry + "unrelated",
                    value: { playlist: { uri: uri + "2" } },
                  },
                  {
                    uri: entry + (cursor ? "b" : "a"),
                    value: {
                      playlist: { uri },
                      song: { uri: playlist.songs[0].uri },
                      title: "Song",
                      artist: "Artist",
                    },
                  },
                ],
              },
            }),
            applyWrites: async (body: unknown) => {
              calls.push("remove");
              writes.push(body);
              if (failure === "remove") throw new Error("Swap conflict");
            },
          },
        },
      },
    } as unknown as Agent;
    return { fake, agent, calls, writes };
  }
  it("copies all owner entries first and removes only the matching public records in one guarded commit", async () => {
    const { fake, agent, calls, writes } = await fixture();
    await movePlaylist(fake, input, async () => false);
    expect(calls).toEqual(["save", "remove"]);
    expect(writes).toMatchObject([
      {
        repo: did,
        swapCommit: "original-head",
        writes: [
          { collection: "app.rocksky.playlist.song", rkey: "a" },
          { collection: "app.rocksky.playlist.song", rkey: "b" },
          { collection: "app.rocksky.playlist", rkey: "list" },
        ],
      },
    ]);
    const page = await personalSpace(agent, "playlists").list();
    expect(page.items[0].value).toMatchObject({
      name: "Mix",
      songs: [{ title: "Song" }, { title: "Song" }],
    });
  });
  it("leaves My Library, other accounts and failed copies untouched", async () => {
    const { fake, calls } = await fixture("save");
    await expect(movePlaylist(fake, input, async () => true)).rejects.toThrow(
      "My Library",
    );
    await expect(
      movePlaylist(
        fake,
        { ...input, uri: uri.replace("alice", "bob") },
        async () => false,
      ),
    ).rejects.toThrow("owner");
    expect(calls).toEqual([]);
    await expect(movePlaylist(fake, input, async () => false)).rejects.toThrow(
      "Offline",
    );
    expect(calls).toEqual(["save"]);
  });
  it("warns if removing the public records is not confirmed", async () => {
    const { fake } = await fixture("remove");
    await expect(movePlaylist(fake, input, async () => false)).rejects.toThrow(
      "public removal was not confirmed",
    );
  });
});
