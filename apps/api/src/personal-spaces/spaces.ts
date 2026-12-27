import type { Agent } from "@atproto/api";
import { TID } from "@atproto/common";
import { z } from "zod";
import type { Track } from "../types/track";

export const collections = {
  history: "app.rocksky.listeningHistory",
  playlists: "app.rocksky.privatePlaylist",
} as const;
export type Kind = keyof typeof collections;
export const spaceScopes = Object.values(collections).map(
  (type) =>
    `space:${type}?authority=self&skey=self&manage=create&collection=${type}&action=read_self&action=create&action=update&action=delete`,
);
const policy = "com.atproto.personalspace.policy";
export const keySchema = z
  .string()
  .regex(/^[234567ab][234567abcdefghijklmnopqrstuvwxyz]{12}$/);
const song = z.object({
  uri: z
    .string()
    .max(512)
    .regex(
      /^at:\/\/did:[a-z]+:[a-zA-Z0-9.:%_-]+\/app\.rocksky\.song\/[a-zA-Z0-9._~:-]+$/,
    ),
  title: z.string().trim().min(1).max(512),
  artist: z.string().trim().min(1).max(512),
});
export const playlistSchema = z.object({
  name: z.string().trim().min(1).max(512),
  description: z.string().trim().max(256).default(""),
  songs: z.array(song).max(200),
});
const listen = z.object({
  title: z.string(),
  artist: z.string(),
  album: z.string(),
  duration: z.number().int(),
  playedAt: z.string().datetime(),
});

export class SpaceError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
  ) {
    super("Personal space unavailable");
  }
}

// Go through the session manager for DPoP, nonce retries and token refresh.
// The older generated API client doesn't know the space XRPC methods yet.
export function personalSpace(agent: Agent, kind: Kind) {
  const repo = agent.assertDid;
  const collection = collections[kind];
  const space = `at:space/${repo}/${collection}/self`;
  const target = { repo, space, collection };
  async function request(
    method: string,
    params: Record<string, string>,
    body?: object,
  ) {
    const query = body ? "" : "?" + new URLSearchParams(params);
    const response = await agent.sessionManager.fetchHandler(
      "/xrpc/com.atproto.space." + method + query,
      {
        method: body ? "POST" : "GET",
        redirect: "error",
        signal: AbortSignal.timeout(20000),
        ...(body
          ? {
              headers: { "content-type": "application/json" },
              body: JSON.stringify(body),
            }
          : {}),
      },
    );
    const text = await response.text();
    const data = text ? JSON.parse(text) : {};
    if (!response.ok) throw new SpaceError(data.error, response.status);
    return data;
  }

  async function check(create = false): Promise<boolean> {
    let result;
    try {
      result = await request("getSpace", { space });
    } catch (e) {
      if (!(e instanceof SpaceError && e.code === "SpaceNotFound")) throw e;
      if (!create) return false;
      try {
        await request(
          "createSpace",
          {},
          { spaceType: collection, skey: "self", policy: { $type: policy } },
        );
      } catch (error) {
        if (
          !(error instanceof SpaceError && error.code === "SpaceAlreadyExists")
        )
          throw error;
      }
      result = await request("getSpace", { space });
    }
    if (result.space !== space || result.policy?.$type !== policy)
      throw new SpaceError("NotPersonal", 409);
    return true;
  }

  return {
    check,
    async list(cursor?: string) {
      if (!(await check())) return { items: [] };
      const page = await request("listRecords", {
        ...target,
        limit: "25",
        ...(cursor ? { cursor } : {}),
      });
      const items = z
        .array(
          z.object({
            rkey: keySchema,
            collection: z.literal(collection),
            value: kind === "history" ? listen : playlistSchema,
          }),
        )
        .parse(page.records);
      return { items, cursor: z.string().optional().parse(page.cursor) };
    },
    async save(value: unknown, key?: string) {
      const record = (kind === "history" ? listen : playlistSchema).parse(
        value,
      );
      const rkey = keySchema.parse(key ?? TID.nextStr());
      if (!(await check(kind === "playlists" && !key)))
        throw new SpaceError("SpaceNotFound", 404);
      const written = await request(
        key ? "putRecord" : "createRecord",
        {},
        {
          ...target,
          rkey,
          validate: false,
          record: { $type: collection, ...record },
        },
      );
      if (
        written.uri !== `${space}/${repo}/${collection}/${rkey}` ||
        typeof written.cid !== "string" ||
        !written.cid
      )
        throw new SpaceError("UnconfirmedWrite", 502);
      return { rkey };
    },
    async remove(key: string) {
      const rkey = keySchema.parse(key);
      if (await check()) await request("deleteRecord", {}, { ...target, rkey });
    },
  };
}

export async function saveListen(agent: Agent, track: Track, rkey: string) {
  await personalSpace(agent, "history").save(
    {
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: Math.round(track.duration),
      playedAt: new Date(track.timestamp! * 1000).toISOString(),
    },
    rkey,
  );
}
