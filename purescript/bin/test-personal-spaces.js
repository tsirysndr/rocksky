import jwt from "jsonwebtoken";
import { TID } from "@atproto/common";
import { readFile } from "node:fs/promises";
import { checkSpaces } from "../../tools/test-personal-spaces.mjs";
import { fromAff } from "../output/Control.Promise/index.js";
import { createDb, migrateToLatest } from "../output/Rocksky.Db/index.js";

const source = await readFile(
  new URL("../api/src/Rocksky/Lib/Env.purs", import.meta.url),
  "utf8",
);
process.env.NODE_ENV = "test";
for (const [, key] of source.matchAll(/"([A-Z0-9_]+)": str required/g))
  process.env[key] = "spaces-test";
const secret = "x".repeat(48);
process.env.JWT_SECRET = secret;
process.env.SUBMISSIONS_SECRET = secret;
const { app } = await import("../output/Rocksky.PersonalSpaces/index.js");
const { app: worker } = await import(
  "../output/Rocksky.Submissions.App/index.js"
);
const sqliteDb = createDb(":memory:")();
await fromAff(migrateToLatest(sqliteDb))();
try {
  await checkSpaces({
    did: "did:plc:listener",
    secret,
    key: () => TID.nextStr(),
    sign: (claims) => jwt.sign(claims, secret, { expiresIn: 60 }),
    mount(session) {
      const ctx = {
        sqliteDb,
        oauthClient: { restore: async () => session },
        redis: { ttl: async () => -1 },
        db: {
          select() {
            const b = {
              from: () => b,
              where: () => b,
              limit: () => b,
              execute: async () => [{ isBot: false }],
            };
            return b;
          },
        },
      };
      return { routes: app(ctx)(), worker: worker(ctx)() };
    },
  });
} finally {
  await sqliteDb.destroy();
}
