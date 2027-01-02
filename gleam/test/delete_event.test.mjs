import assert from "node:assert/strict";
import { test } from "node:test";
import { deleteEvent } from "../build/dev/javascript/rocksky_api/rocksky_api/atproto/event_publisher.mjs";

const did = "did:plc:vegqomyce4ssoqs7zwqvgqty";
const other = "did:plc:7vdlgi2bflelz7mmuxoqjfcr";
const handle = "rocksky.app";
const uri = `at://${did}/community.lexicon.calendar.event/calendar-key`;
const music = `at://${did}/app.rocksky.event.music/music-key`;

function fixture(music_uri = music, failure) {
  const calls = [];
  const db = {
    async query(sql, params) {
      calls.push([sql.split(" ")[0], params]);
      return { rows: music_uri ? [{ xata_id: "show", music_uri }] : [] };
    },
  };
  const agent = {
    did,
    com: {
      atproto: {
        repo: {
          async applyWrites(request) {
            calls.push(["pds", request]);
            if (failure) throw failure;
          },
        },
      },
    },
  };
  return { db, agent, calls };
}

test("the owner deletes both indexed keys together before database cleanup", async () => {
  for (const [owner, name] of [
    [did, handle],
    [other, "tsiry-sandratraina.com"],
  ]) {
    const target = uri.replace(did, owner);
    const { db, agent, calls } = fixture(music.replace(did, owner));
    const result = await deleteEvent(
      db,
      { ...agent, did: owner },
      owner,
      name,
      { uri: target, musicUri: "forged" },
    );
    assert.deepEqual(result, { uri: target });
    assert.deepEqual(calls, [
      ["SELECT", [target, owner, name]],
      [
        "pds",
        {
          repo: owner,
          writes: [
            {
              $type: "com.atproto.repo.applyWrites#delete",
              collection: "app.rocksky.event.music",
              rkey: "music-key",
            },
            {
              $type: "com.atproto.repo.applyWrites#delete",
              collection: "community.lexicon.calendar.event",
              rkey: "calendar-key",
            },
          ],
        },
      ],
      ["DELETE", ["show", target, music.replace(did, owner)]],
    ]);
  }
});

test("denies cross-account, invalid, unindexed and mismatched records before PDS writes", async () => {
  for (const target of [
    uri.replace(did, other),
    music,
    uri + "/extra",
    null,
    uri + "?test",
  ]) {
    const { db, agent, calls } = fixture();
    assert.equal(
      (await deleteEvent(db, agent, did, handle, { uri: target })).status,
      403,
    );
    assert.deepEqual(calls, []);
  }
  for (const target of [null, music.replace(did, other), uri]) {
    const { db, agent, calls } = fixture(target);
    assert.equal(
      (await deleteEvent(db, agent, did, handle, { uri })).status,
      target ? 403 : 400,
    );
    assert.equal(calls.length, 1);
  }
  const { db, agent, calls } = fixture();
  assert.equal(
    (await deleteEvent(db, agent, did, "bad.test", { uri })).status,
    403,
  );
  assert.equal(
    (await deleteEvent(db, { ...agent, did: other }, did, handle, { uri }))
      .status,
    401,
  );
  assert.deepEqual(calls, []);
});

test("PDS failures leave the database untouched", async () => {
  for (const [status, expected] of [
    [403, 401],
    [429, 429],
    [503, 502],
  ]) {
    const { db, agent, calls } = fixture(music, { status });
    assert.equal(
      (await deleteEvent(db, agent, did, handle, { uri })).status,
      expected,
    );
    assert.deepEqual(
      calls.map((c) => c[0]),
      ["SELECT", "pds"],
    );
  }
});

test("database failures report whether PDS deletion already succeeded", async () => {
  for (const failing of ["SELECT", "DELETE"]) {
    const { db, agent, calls } = fixture();
    const query = db.query;
    db.query = async (sql, values) => {
      if (sql.startsWith(failing)) throw Error("database unavailable");
      return query(sql, values);
    };
    const result = await deleteEvent(db, agent, did, handle, { uri });
    assert.equal(result.status, 502);
    assert.match(
      result.message,
      failing === "SELECT"
        ? /No records were removed/
        : /Removed from your PDS/,
    );
    assert.equal(
      calls.some((c) => c[0] === "pds"),
      failing === "DELETE",
    );
  }
});

// Exercise the real deletion migrations on session-local tables only.
test(
  "deleting through the API or Jetstream suppresses reimport and cascades only event data",
  { skip: !process.env.GLEAM_TEST_PGHOST },
  async () => {
    const { readFile } = await import("node:fs/promises");
    const { default: pg } = await import("pg");
    const db = new pg.Client({
      host: process.env.GLEAM_TEST_PGHOST,
      port: Number(process.env.GLEAM_TEST_PGPORT),
      database: "postgres",
    });
    await db.connect();
    try {
      await db.query(`
        CREATE TEMP TABLE users(xata_id text primary key, did text, handle text);
        CREATE TEMP TABLE artists(xata_id text primary key);
        CREATE FUNCTION pg_temp.xata_id() RETURNS text LANGUAGE SQL AS 'SELECT md5(random()::text)';
        SET search_path=pg_temp;`);
      for (const migration of [
        "0043_events",
        "0058_removed_ticketmaster_events",
      ]) {
        const sql = await readFile(
          new URL("../drizzle/" + migration + ".sql", import.meta.url),
          "utf8",
        );
        await db.query(
          sql
            .replaceAll("public", "pg_temp")
            .replaceAll("xata_id()", "pg_temp.xata_id()")
            .replaceAll(
              "CREATE TABLE IF NOT EXISTS",
              "CREATE TEMP TABLE IF NOT EXISTS",
            ),
        );
      }
      await db.query("INSERT INTO users VALUES ('u',$1,$2)", [did, handle]);
      await db.query("INSERT INTO artists VALUES ('a')");
      for (const jetstreamFirst of [false, true]) {
        await db.query(
          "INSERT INTO events(xata_id,uri,music_uri,name,created_by,external_ids) VALUES ('e',$1,$2,'Concert','u',$3)",
          [uri, music, { ticketmaster: "ABC123" }],
        );
        await db.query(`
          INSERT INTO event_artists(event_id,artist_id,name) VALUES ('e','a','artist');
          INSERT INTO event_rsvps(event_id,user_id,uri,status) VALUES ('e','u','rsvp','going')`);
        const { agent } = fixture();
        if (jetstreamFirst)
          agent.com.atproto.repo.applyWrites = () =>
            db.query("DELETE FROM events WHERE uri=$1", [uri]);
        assert.deepEqual(await deleteEvent(db, agent, did, handle, { uri }), {
          uri,
        });
        for (const table of ["events", "event_artists", "event_rsvps"])
          assert.equal((await db.query("SELECT * FROM " + table)).rowCount, 0);
        assert.equal((await db.query("SELECT * FROM artists")).rowCount, 1);
        assert.deepEqual(
          (await db.query("SELECT * FROM removed_ticketmaster_events")).rows,
          [{ ticketmaster_id: "abc123" }],
        );
      }
    } finally {
      await db.end();
    }
  },
);
