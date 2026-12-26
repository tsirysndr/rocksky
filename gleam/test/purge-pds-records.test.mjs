import assert from "node:assert/strict";
import test from "node:test";
import { Ok } from "../build/dev/javascript/rocksky_api/gleam.mjs";
import { purge_repo } from "../build/dev/javascript/rocksky_api/rocksky_api/scripts/purge_pds_records.mjs";

const did = "did:plc:fixture";
const collections = ["scrobble", "artist", "album", "song"].map(name => "app.rocksky." + name);

function fixture() {
  const writes = [];
  const versions = new Map();
  const agent = { com: { atproto: {
    repo: {
      async listRecords({ repo, collection, cursor }) {
        assert.equal(repo, did);
        assert.ok(collections.includes(collection));
        const count = collection === collections[0] && !cursor ? 100 : 1;
        const records = Array.from({ length: count }, (_, i) => ({
          cid: `cid-${collection}-${cursor ?? "first"}-${i}`,
          uri: `at://${did}/${collection}/${cursor ?? "first"}-${i}`,
        }));
        for (const record of records) versions.set(record.uri, record.cid);
        return { data: { records, cursor: count === 100 ? "next" : undefined } };
      },
      async deleteRecord(input) {
        const { repo, collection, rkey, swapRecord } = input;
        assert.equal(repo, did);
        assert.equal(input.swapCommit, undefined);
        const uri = `at://${repo}/${collection}/${rkey}`;
        if (versions.get(uri) !== swapRecord) throw new Error("InvalidSwap");
        versions.delete(uri);
        writes.push(input);
      },
    },
  } } };
  return { agent, writes, versions };
}

test("dry run and wrong DID cannot delete", async () => {
  const { agent, writes } = fixture();
  assert.ok(await purge_repo(agent, did, true, () => assert.fail()) instanceof Ok);
  assert.ok(await purge_repo(agent, did, false, async () => "yes") instanceof Ok);
  assert.deepEqual(writes, []);
});

test("confirmed cleanup deletes the four reviewed collections across pages", async () => {
  const { agent, writes } = fixture();
  assert.ok(await purge_repo(agent, did, false, async () => did) instanceof Ok);
  assert.deepEqual(collections.map(c => writes.filter(w => w.collection === c).length), [101, 1, 1, 1]);
  assert.equal(new Set(writes.map(w => w.collection + "/" + w.rkey)).size, 104);

});

test("concurrent replacement survives and the purge reports failure", async () => {
  const { agent, writes, versions } = fixture();
  const key = `at://${did}/app.rocksky.scrobble/next-0`;
  const result = await purge_repo(agent, did, false, async () => {
    versions.set(key, "replacement");
    return did;
  });
  assert.ok(!(result instanceof Ok));
  assert.equal(versions.get(key), "replacement");
  assert.equal(writes.length, 0);
});
