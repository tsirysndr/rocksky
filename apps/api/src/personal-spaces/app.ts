import { moveInput, movePlaylist, MoveError } from "./movePlaylist";
import { Hono } from "hono";
import type { Agent } from "@atproto/api";
import { z } from "zod";
import type { Database } from "../db";
import { personalSpace, SpaceError, keySchema, playlistSchema } from "./spaces";
import { privateHistory, setPrivateHistory } from "./history";

export function personalSpaces(deps: {
  db: Database;
  mirrored: (uri: string) => Promise<boolean>;
  verify: (
    token: string,
  ) => Promise<{ did?: string; type?: string; exp?: number }>;
  agent: (did: string) => Promise<Agent | null>;
}) {
  const app = new Hono<{ Variables: { did: string } }>();
  app.use("*", async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    const token = /^Bearer (\S+)$/i.exec(
      c.req.header("authorization") ?? "",
    )?.[1];
    const session = token && (await deps.verify(token).catch(() => null));
    // End-user sessions only. Public API tokens must not gain personal Spaces access.
    if (
      !session ||
      !session.did ||
      session.type ||
      !session.exp ||
      session.exp * 1000 <= Date.now()
    )
      return c.json(
        { error: "Sign in again to access your personal Spaces." },
        401,
      );
    // A different tab may have switched accounts while a draft was open.
    const expected = c.req.header("x-rocksky-account");
    if (expected && expected !== session.did)
      return c.json({ error: "Account changed. Reload this page." }, 409);
    c.set("did", session.did);
    await next();
  });
  app.onError((e, c) => {
    if (e instanceof MoveError) return c.json({ error: e.message }, 409);
    if (e instanceof SpaceError && e.code === "NotPersonal")
      return c.json(
        {
          error: "This Space has a shared policy. Private access was blocked.",
        },
        409,
      );
    return c.json(
      {
        error:
          "Could not access your personal Space. Check your PDS and reconnect with Spaces access.",
      },
      503,
    );
  });
  async function accountSpace(did: string, kind: "history" | "playlists") {
    const agent = await deps.agent(did);
    if (!agent || agent.assertDid !== did) throw new Error("Invalid session");
    return personalSpace(agent, kind);
  }

  app.get("/settings", async (c) =>
    c.json({ enabled: await privateHistory(deps.db, c.get("did")) }),
  );
  app.put("/settings", async (c) => {
    const input = z
      .object({ enabled: z.boolean() })
      .safeParse(await c.req.json().catch(() => null));
    if (!input.success)
      return c.json({ error: "Expected a privacy setting." }, 400);
    const did = c.get("did");
    if (input.data.enabled)
      await (await accountSpace(did, "history")).check(true);
    return c.json({
      enabled: await setPrivateHistory(deps.db, did, input.data.enabled),
    });
  });
  for (const kind of ["history", "playlists"] as const) {
    app.get("/" + kind, async (c) => {
      const cursor = c.req.query("cursor");
      if (cursor && cursor.length > 2048)
        return c.json({ error: "Invalid cursor." }, 400);
      return c.json(
        await (await accountSpace(c.get("did"), kind)).list(cursor),
      );
    });
    app.delete("/" + kind + "/:key", async (c) => {
      const key = keySchema.safeParse(c.req.param("key"));
      if (!key.success) return c.json({ error: "Invalid record key." }, 400);
      await (await accountSpace(c.get("did"), kind)).remove(key.data);
      return c.json({ ok: true });
    });
  }
  app.post("/playlists/move", async (c) => {
    const input = moveInput.safeParse(await c.req.json().catch(() => null));
    if (!input.success) return c.json({ error: "Invalid playlist." }, 400);
    const did = c.get("did");
    const agent = await deps.agent(did);
    if (!agent || agent.assertDid !== did) throw new Error("Invalid session");
    return c.json(await movePlaylist(agent, input.data, deps.mirrored));
  });
  app.post("/playlists", async (c) => {
    const input = playlistSchema
      .extend({ rkey: keySchema.optional() })
      .safeParse(await c.req.json().catch(() => null));
    if (!input.success)
      return c.json(
        {
          error:
            "Check the playlist name, description and songs (200 maximum).",
        },
        400,
      );
    const playlists = await accountSpace(c.get("did"), "playlists");
    return c.json(await playlists.save(input.data, input.data.rkey));
  });
  return app;
}
