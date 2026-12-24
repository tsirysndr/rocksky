import type { HandlerAuth } from "@atproto/xrpc-server";
import { consola } from "consola";
import type { Context } from "context";
import { Effect, pipe } from "effect";
import type { Server } from "lexicon";
import type { SettingsView } from "lexicon/types/app/rocksky/theme/defs";
import type { InputSchema } from "lexicon/types/app/rocksky/theme/putThemeSettings";
import * as ThemeSettings from "lexicon/types/app/rocksky/theme/settings";
import { createAgent } from "lib/agent";

const COLLECTION = "app.rocksky.theme.settings";

export default function (server: Server, ctx: Context) {
  const putThemeSettings = (input: InputSchema, auth: HandlerAuth) =>
    pipe(
      { ctx, input, did: auth.credentials?.did as string | undefined },
      upsert,
      Effect.timeout("10 seconds"),
      Effect.catchAll((err) => {
        consola.error("[putThemeSettings]", err);
        return Effect.succeed(emptyView());
      }),
    );

  server.app.rocksky.theme.putThemeSettings({
    auth: ctx.authVerifier,
    handler: async ({ input, auth }) => {
      const result = await Effect.runPromise(
        putThemeSettings(input.body, auth),
      );
      return { encoding: "application/json" as const, body: result };
    },
  });
}

const upsert = ({
  ctx,
  input,
  did,
}: {
  ctx: Context;
  input: InputSchema;
  did: string | undefined;
}): Effect.Effect<SettingsView, Error> =>
  Effect.tryPromise({
    try: async () => {
      if (!did) throw new Error("Unauthorized");
      const agent = await createAgent(ctx.oauthClient, did);
      if (!agent) throw new Error("Could not create agent");

      let existing: ThemeSettings.Record | undefined;
      let swapRecord: string | undefined;
      try {
        const { data } = await agent.com.atproto.repo.getRecord({
          repo: did,
          collection: COLLECTION,
          rkey: "self",
        });
        swapRecord = data.cid;
        if (ThemeSettings.isRecord(data.value)) existing = data.value;
      } catch (err: unknown) {
        const status = (err as { status?: number })?.status;
        if (status !== 400 && status !== 404) throw err;
      }

      // Fields the client sent replace the stored ones; the rest stay.
      const now = new Date().toISOString();
      const record: ThemeSettings.Record = {
        $type: COLLECTION,
        currentTheme: input.currentTheme ?? existing?.currentTheme,
        themes: input.themes ?? existing?.themes ?? [],
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };

      await agent.com.atproto.repo.putRecord({
        repo: agent.assertDid,
        collection: COLLECTION,
        rkey: "self",
        record,
        swapRecord,
        validate: false,
      });

      return {
        currentTheme: record.currentTheme,
        themes: record.themes,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      } satisfies SettingsView;
    },
    catch: (error) => new Error(`Failed to upsert theme settings: ${error}`),
  });

const emptyView = (): SettingsView => ({
  themes: [],
  createdAt: new Date().toISOString(),
});
