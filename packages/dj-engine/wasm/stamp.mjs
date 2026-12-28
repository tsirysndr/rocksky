// Records which Rust sources dj_dsp.wasm was built from, so CI can tell a
// stale binary from a current one without comparing bytes: the same sources
// compile to slightly different wasm on different hosts, a byte diff is not
// a usable signal. `write` runs after a build, `check` fails when the
// sources moved on without a rebuild.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
const stampFile = fileURLToPath(new URL("./dj_dsp.sources", import.meta.url));
const inputs = [
  "Cargo.toml",
  "crates/dj-dsp/Cargo.toml",
  "crates/dj-dsp/src",
  "crates/dj-dsp-wasm/Cargo.toml",
  "crates/dj-dsp-wasm/src",
];

function files(path) {
  const absolute = join(root, path);
  if (statSync(absolute).isFile()) return [absolute];
  return readdirSync(absolute, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? files(join(path, entry.name))
        : [join(absolute, entry.name)],
    )
    .sort();
}

function sourcesHash() {
  const hash = createHash("sha256");
  for (const file of inputs.flatMap(files)) {
    hash.update(relative(root, file).split(sep).join("/"));
    hash.update("\0");
    hash.update(readFileSync(file));
    hash.update("\0");
  }
  return hash.digest("hex");
}

const mode = process.argv[2];
const current = sourcesHash();
if (mode === "write") {
  writeFileSync(stampFile, `${current}\n`);
  console.log(`dj_dsp.wasm built from sources ${current.slice(0, 12)}`);
} else if (mode === "check") {
  let recorded = "";
  try {
    recorded = readFileSync(stampFile, "utf8").trim();
  } catch {
    recorded = "";
  }
  if (recorded !== current) {
    console.error(
      `packages/dj-engine/wasm/dj_dsp.wasm is stale: built from ${recorded.slice(0, 12) || "nothing"}, sources are ${current.slice(0, 12)}. Run 'bun run wasm' in packages/dj-engine and commit wasm/.`,
    );
    process.exit(1);
  }
  console.log(`dj_dsp.wasm matches sources ${current.slice(0, 12)}`);
} else {
  console.error("usage: node stamp.mjs write|check");
  process.exit(2);
}
