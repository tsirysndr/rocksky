import { sql, type Kysely } from "kysely";
import { TID } from "@atproto/common";
import type { Database } from "../db";

// The submission service allocates a TID once, before queueing. Use its time
// rather than the worker's wall clock so retries cannot change visibility.
export async function privateHistory(
  db: Database,
  did: string,
  recordKey?: string,
) {
  const query = db
    .selectFrom("private_history")
    .select("started")
    .where("did", "=", did);
  if (!recordKey)
    return !!(await query.where("ended", "is", null).executeTakeFirst());
  const accepted = Math.floor(TID.fromStr(recordKey).timestamp() / 1000);
  if (!Number.isSafeInteger(accepted) || accepted <= 0)
    throw new Error("Invalid submission time");
  return !!(await query
    .where("started", "<=", accepted)
    .where((eb) =>
      eb.or([eb("ended", "is", null), eb("ended", ">=", accepted)]),
    )
    .executeTakeFirst());
}

export async function setPrivateHistory(
  db: Database,
  did: string,
  enabled: boolean,
) {
  const now = Date.now();
  if (enabled) {
    await db
      .insertInto("private_history")
      .values({ did, started: now, ended: null })
      .onConflict((oc) => oc.doNothing())
      .execute();
  } else {
    await db
      .updateTable("private_history")
      .set({ ended: now })
      .where("did", "=", did)
      .where("ended", "is", null)
      .execute();
  }
  return privateHistory(db, did);
}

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
