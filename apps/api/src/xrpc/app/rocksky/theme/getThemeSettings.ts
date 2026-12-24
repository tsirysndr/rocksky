import type { HandlerAuth } from "@atproto/xrpc-server";
import { consola } from "consola";
import type { Context } from "context";
import { eq, or } from "drizzle-orm";
import { Effect, pipe } from "effect";
import type { Server } from "lexicon";
import type { SettingsView } from "lexicon/types/app/rocksky/theme/defs";
import type { QueryParams } from "lexicon/types/app/rocksky/theme/getThemeSettings";
import tables from "schema";

// Appearance settings are rows in `user_theme_settings`, not repo records.

export default function (server: Server, ctx: Context) {
  const getThemeSettings = (params: QueryParams, auth: HandlerAuth) =>
    pipe(
      {
        ctx,
        actor:
          params.did ?? ((auth as any).credentials?.did as string | undefined),
      },
      retrieve,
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

const retrieve = ({
  ctx,
  actor,
}: {
  ctx: Context;
  actor: string | undefined;
}): Effect.Effect<SettingsView, Error> =>
  Effect.tryPromise({
    try: async () => {
      if (!actor) throw new Error("No DID");
      const [row] = await ctx.db
        .select({
          currentTheme: tables.userThemeSettings.currentTheme,
          themes: tables.userThemeSettings.themes,
          createdAt: tables.userThemeSettings.createdAt,
          updatedAt: tables.userThemeSettings.updatedAt,
        })
        .from(tables.userThemeSettings)
        .innerJoin(
          tables.users,
          eq(tables.users.id, tables.userThemeSettings.userId),
        )
        .where(or(eq(tables.users.did, actor), eq(tables.users.handle, actor)))
        .limit(1);
      if (!row) return emptyView();
      return {
        currentTheme: row.currentTheme ?? undefined,
        themes: row.themes,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      } satisfies SettingsView;
    },
    catch: (error) => new Error(`Failed to retrieve theme settings: ${error}`),
  });

const emptyView = (): SettingsView => ({
  themes: [],
  createdAt: new Date().toISOString(),
});
