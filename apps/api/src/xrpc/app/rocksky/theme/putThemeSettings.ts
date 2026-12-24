import type { HandlerAuth } from "@atproto/xrpc-server";
import { consola } from "consola";
import type { Context } from "context";
import { eq } from "drizzle-orm";
import { Effect, pipe } from "effect";
import type { Server } from "lexicon";
import type { SettingsView } from "lexicon/types/app/rocksky/theme/defs";
import type { InputSchema } from "lexicon/types/app/rocksky/theme/putThemeSettings";
import tables from "schema";
import type { StoredTheme } from "schema/user-theme-settings";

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
      const [user] = await ctx.db
        .select({ id: tables.users.id })
        .from(tables.users)
        .where(eq(tables.users.did, did))
        .limit(1);
      if (!user) throw new Error("Unauthorized");

      const [existing] = await ctx.db
        .select()
        .from(tables.userThemeSettings)
        .where(eq(tables.userThemeSettings.userId, user.id))
        .limit(1);

      // Fields the client sent replace the stored ones; the rest stay.
      const themes =
        (input.themes as StoredTheme[] | undefined) ?? existing?.themes ?? [];
      const currentTheme = input.currentTheme ?? existing?.currentTheme ?? null;
      const now = new Date();

      const [row] = existing
        ? await ctx.db
            .update(tables.userThemeSettings)
            .set({ currentTheme, themes, updatedAt: now })
            .where(eq(tables.userThemeSettings.userId, user.id))
            .returning()
        : await ctx.db
            .insert(tables.userThemeSettings)
            .values({ userId: user.id, currentTheme, themes })
            .returning();

      return {
        currentTheme: row.currentTheme ?? undefined,
        themes: row.themes,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      } satisfies SettingsView;
    },
    catch: (error) => new Error(`Failed to upsert theme settings: ${error}`),
  });

const emptyView = (): SettingsView => ({
  themes: [],
  createdAt: new Date().toISOString(),
});
