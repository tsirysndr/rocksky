import { AtpAgent } from "@atproto/api";
import type { HandlerAuth } from "@atproto/xrpc-server";
import { consola } from "consola";
import type { Context } from "context";
import { eq } from "drizzle-orm";
import { Effect, pipe } from "effect";
import type { Server } from "lexicon";
import type { SettingsView } from "lexicon/types/app/rocksky/theme/defs";
import type { QueryParams } from "lexicon/types/app/rocksky/theme/getThemeSettings";
import * as ThemeSettings from "lexicon/types/app/rocksky/theme/settings";
import { createAgent } from "lib/agent";
import extractPdsFromDid from "lib/extractPdsFromDid";
import tables from "schema";

const COLLECTION = "app.rocksky.theme.settings";

export default function (server: Server, ctx: Context) {
  const getThemeSettings = (params: QueryParams, auth: HandlerAuth) =>
    pipe(
      {
        ctx,
        params,
        did: (auth as any).credentials?.did as string | undefined,
      },
      resolveDid,
      Effect.flatMap(retrieve),
      Effect.timeout("10 seconds"),
      Effect.catchAll((err) => {
        consola.error("[getThemeSettings]", err);
        return Effect.succeed(emptyView());
      }),
    );

  server.app.rocksky.theme.getThemeSettings({
    auth: ctx.authVerifier,
    handler: async ({ params, auth }) => {
      if (!params.did && !(auth as any).credentials?.did) {
        return {
          status: 401,
          error: "AuthRequired",
          message:
            "Provide a `did` param for public access or include an auth token.",
        } as any;
      }
      const result = await Effect.runPromise(getThemeSettings(params, auth));
      return { encoding: "application/json" as const, body: result };
    },
  });
}

const resolveDid = ({
  ctx,
  params,
  did: callerDid,
}: {
  ctx: Context;
  params: QueryParams;
  did: string | undefined;
}): Effect.Effect<{ ctx: Context; did: string }, Error> =>
  Effect.tryPromise({
    try: async () => {
      const did = params.did ?? callerDid;
      if (!did) throw new Error("No DID");
      if (!did.startsWith("did:")) {
        const [user] = await ctx.db
          .select({ did: tables.users.did })
          .from(tables.users)
          .where(eq(tables.users.handle, did))
          .limit(1);
        if (!user) throw new Error(`Handle not found: ${did}`);
        return { ctx, did: user.did };
      }
      return { ctx, did };
    },
    catch: (error) => new Error(`Failed to resolve DID: ${error}`),
  });

const retrieve = ({
  ctx,
  did,
}: {
  ctx: Context;
  did: string;
}): Effect.Effect<SettingsView, Error> =>
  Effect.tryPromise({
    try: async () => {
      let agent: { com: AtpAgent["com"] } | null = await createAgent(
        ctx.oauthClient,
        did,
      );
      if (!agent) {
        const pds = await extractPdsFromDid(did);
        agent = new AtpAgent({ service: new URL(pds) });
      }
      try {
        const { data } = await (agent as AtpAgent).com.atproto.repo.getRecord({
          repo: did,
          collection: COLLECTION,
          rkey: "self",
        });
        if (!ThemeSettings.isRecord(data.value)) return emptyView();
        const rec = data.value;
        return {
          currentTheme: rec.currentTheme,
          themes: rec.themes,
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
        } satisfies SettingsView;
      } catch (err: unknown) {
        const status = (err as { status?: number })?.status;
        if (status === 400 || status === 404) return emptyView();
        throw err;
      }
    },
    catch: (error) => new Error(`Failed to retrieve theme settings: ${error}`),
  });

const emptyView = (): SettingsView => ({
  themes: [],
  createdAt: new Date().toISOString(),
});
