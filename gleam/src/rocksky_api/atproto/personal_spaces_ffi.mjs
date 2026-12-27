import { Ok, Error as GError } from "../../gleam.mjs";
import jwt from "jsonwebtoken";
import { Kysely, PostgresDialect, SqliteDialect } from "kysely";
import { personalSpaces } from "@rocksky/personal-spaces/app.mjs";
import { privateHistory } from "@rocksky/personal-spaces/history.mjs";
import { saveOwnListen } from "@rocksky/personal-spaces/spaces.mjs";

// Reuse the existing auth connection and pool. Their lifetime belongs to Store.
const databases = new WeakMap();
function database(store) {
  if (!databases.has(store)) {
    const dialect = store.pool
      ? new PostgresDialect({ pool: store.pool })
      : new SqliteDialect({ database: store.db });
    const db = new Kysely({ dialect });
    databases.set(store, store.pool ? db.withSchema("atproto_auth") : db);
  }
  return databases.get(store);
}

const unwrap = (fn) => async (value) => {
  const result = await fn(value);
  if (result instanceof Ok) return result[0];
  throw new Error("Personal Space lookup failed");
};
const attempt = async (fn) => {
  try {
    return new Ok(await fn());
  } catch (e) {
    return new GError(e);
  }
};

export const app = (store, secret, agent, mirrored) =>
  personalSpaces({
    db: () => database(store),
    verify: async (token) => jwt.verify(token, secret),
    agent: unwrap(agent),
    mirrored: unwrap(mirrored),
  });
export const enabled = (store, did, key) =>
  attempt(() => privateHistory(database(store), did, key));
export const save = (agent, did, track, timestamp, key) =>
  attempt(() => saveOwnListen(agent, did, { ...track, timestamp }, key));
