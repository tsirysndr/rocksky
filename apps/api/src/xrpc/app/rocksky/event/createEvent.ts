import type { Context } from "context";
import { eq } from "drizzle-orm";
import type { Server } from "lexicon";
import { viewerDid } from "lib/eventView";
import users from "schema/users";
import {
  canPublish,
  publishEvent,
} from "../../../../../../../gleam/src/rocksky_api/atproto/event_publisher.mjs";

export default function (server: Server, ctx: Context) {
  server.xrpc.method("app.rocksky.event.createEvent", {
    auth: ctx.authVerifier,
    handler: async ({ input, auth }) => {
      const did = viewerDid(auth);
      if (!did) return { status: 401, message: "Sign in to publish events." };
      const [user] = await ctx.db
        .select({ handle: users.handle })
        .from(users)
        .where(eq(users.did, did))
        .limit(1);
      if (!user || !canPublish(did, user.handle))
        return { status: 403, message: "Event publishing is restricted." };
      const { createAgent } = await import("lib/agent");
      const agent = await createAgent(ctx.oauthClient, did);
      const result = await publishEvent(agent, did, user.handle, input?.body);
      if ("status" in result) return result;
      return { encoding: "application/json" as const, body: result };
    },
  });
}
