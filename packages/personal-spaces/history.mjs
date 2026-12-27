import { TID } from "@atproto/common";
// The submission service allocates a TID once, before queueing. Use its time
// rather than the worker's wall clock so retries cannot change visibility.
export async function privateHistory(db, did, recordKey) {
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
export async function setPrivateHistory(db, did, enabled) {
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
