import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
for (const bundle of [
  "gleam/build/ticketmaster.mjs",
  "purescript/api/dist/ticketmaster.mjs",
]) {
  test(bundle + " previews the entire queue beyond 1,200 shows by default", () => {
    const output = execFileSync(
      process.execPath,
      ["--import", "./tools/concerts/fixture.mjs", bundle],
      { cwd: root, encoding: "utf8" },
    );
    assert.match(output, /Dry run 1300 events, 1 duplicates, 0 excluded/);
  });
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
