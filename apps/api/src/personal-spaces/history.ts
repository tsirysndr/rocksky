import { sql, type Kysely } from "kysely";
import { privateHistory } from "@rocksky/personal-spaces/history.mjs";
export {
  privateHistory,
  setPrivateHistory,
} from "@rocksky/personal-spaces/history.mjs";
import type { Database } from "../db";

export async function historyTable<DB>(db: Kysely<DB>) {
  await db.schema
    .createTable("private_history")
    .ifNotExists()
    .addColumn("did", "text", (c) => c.notNull())
    .addColumn("started", "bigint", (c) => c.notNull())
    .addColumn("ended", "bigint")
    .addPrimaryKeyConstraint("private_history_pk", ["did", "started"])
    .execute();
  await db.schema
    .createIndex("one_open_private_interval")
    .ifNotExists()
    .on("private_history")
    .column("did")
    .unique()
    .where(sql<boolean>`ended is null`)
    .execute();
}

// Both the PDS write and its side effects belong inside the selected branch.
// Propagate any failure to the durable worker so it retries the same record.
export async function deliverListen(
  db: Database,
  did: string,
  key: string,
  handlers: { personal: () => Promise<void>; publish: () => Promise<void> },
) {
  if (await privateHistory(db, did, key)) return handlers.personal();
  return handlers.publish();
}
