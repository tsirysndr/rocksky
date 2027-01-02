import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
for (const bundle of [
  "gleam/build/ticketmaster.mjs",
  "purescript/api/dist/ticketmaster.mjs",
]) {
  test(
    bundle + " previews the entire queue beyond 1,200 shows by default",
    () => {
      const output = execFileSync(
        process.execPath,
        ["--import", "./tools/concerts/fixture.mjs", bundle],
        { cwd: root, encoding: "utf8" },
      );
      assert.match(output, /Dry run 1300 events, 1 duplicates, 0 excluded/);
    },
  );
  test(bundle + " skips a known event and alternates markets", () => {
    const output = execFileSync(
      process.execPath,
      ["--import", "./tools/concerts/fixture.mjs", bundle, "--limit", "14"],
      { cwd: root, encoding: "utf8" },
    );
    assert.deepEqual(
      [...output.matchAll(/^Preview (\S+)/gm)].map((m) => m[1]),
      [
        "GB-0",
        "FR-0",
        "JP-0",
        "CA-0",
        "DE-0",
        "ES-0",
        "AU-0",
        "NL-0",
        "IE-0",
        "IT-0",
        "MX-0",
        "SE-0",
        "BR-0",
        "US-1",
      ],
    );
    assert.match(output, /Dry run 14 events, 1 duplicates, 0 excluded/);
  });
}

for (const mode of ["paused", "limited", "resume"]) {
  test("Gleam signals systemd to retry when PDS is " + mode, () => {
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        "./tools/concerts/fixture.mjs",
        "gleam/build/ticketmaster.mjs",
        "--publish",
      ],
      {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, TEST_PDS: mode },
        timeout: 15000,
      },
    );
    const log = result.stdout + result.stderr;
    assert.equal(result.status, 75, log);
    if (mode === "paused") assert.match(log, /PDS requests paused until/);
    else {
      assert.match(
        log,
        mode === "resume" ? /Checkpoint SE-24/ : /Checkpoint GB-0/,
      );
      assert.match(log, /Image URL preserved/);
      assert.match(log, /applyWrites 429 paused until/);
    }
  });
}

test("upload 429 continues the same event and skips the next upload", () => {
  const output = execFileSync(
    process.execPath,
    [
      "--import",
      "./tools/concerts/fixture.mjs",
      "gleam/build/ticketmaster.mjs",
      "--publish",
      "--limit",
      "2",
    ],
    {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, TEST_PDS: "blob" },
      timeout: 20000,
    },
  );
  assert.equal(output.match(/Uploading poster/g)?.length, 1);
  assert.match(output, /Published GB-0/);
  assert.match(output, /Published FR-0/);
  assert.match(output, /Published 2 events/);
});

test("successful upload preserves the thumbnail and the music poster URL", () => {
  const output = execFileSync(
    process.execPath,
    [
      "--import",
      "./tools/concerts/fixture.mjs",
      "gleam/build/ticketmaster.mjs",
      "--publish",
      "--limit",
      "1",
    ],
    {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, TEST_PDS: "success" },
      timeout: 15000,
    },
  );
  assert.match(output, /Uploading poster/);
  assert.match(output, /Image URL preserved/);
  assert.match(output, /Published GB-0/);
});
