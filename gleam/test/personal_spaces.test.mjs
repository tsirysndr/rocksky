import { test } from "node:test";
import jwt from "jsonwebtoken";
import { TID } from "@atproto/common";
import { checkSpaces } from "../../tools/test-personal-spaces.mjs";
import { open } from "../build/dev/javascript/rocksky_api/rocksky_api/auth/store.mjs";
import { app } from "../build/dev/javascript/rocksky_api/rocksky_api/atproto/personal_spaces.mjs";
import { app as worker } from "../build/dev/javascript/rocksky_api/rocksky_api/submissions/app.mjs";

test("private playlists and retried listens stay in personal Spaces", async (t) => {
  const secret = "x".repeat(48);
  const sqlite = open(":memory:")[0];
  t.after(() => sqlite.db.close());
  await checkSpaces({
    did: "did:plc:listener",
    secret,
    key: () => TID.nextStr(),
    sign: (claims) => jwt.sign(claims, secret, { expiresIn: 60 }),
    mount(session) {
      const ctx = {
        sqlite,
        env: {
          jwt_secret: secret,
          submissions_secret: secret,
          scrobble_abuse_max: 0,
        },
        oauth_client: { restore: async () => session },
        db: { pool: { query: async () => ({ rows: [] }) } },
      };
      return { routes: app(ctx), worker: worker(ctx) };
    },
  });
});
