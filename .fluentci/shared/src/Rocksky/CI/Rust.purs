module Rocksky.CI.Rust where

import Prelude
import CI.Docker.Types (Client, Container, Directory, File, Platform(..))
import Rocksky.CI.Riff as Riff
import CI.Runtime as CI
import CI.Docker.Container as Container
import CI.Docker.Directory as Directory
import CI.Module as Module
import CI.Docker.Query as Query
import Data.Maybe (Maybe(..))
import Effect (Effect)
import CI.Effect (Aff, throwError)
import Effect.Exception (error)

-- Keep stable Rust, matching the existing GitHub toolchain policy.
rust :: Client -> String -> Container
rust client project = Query.container client
  # Container.from "rust:bookworm"
  # Container.withMountedCache "/usr/local/cargo/registry" (Query.cacheVolume "rocksky-cargo-registry" client)
  # Container.withMountedCache "/usr/local/cargo/git" (Query.cacheVolume "rocksky-cargo-git" client)
  # Container.withMountedCache "/src/target" (Query.cacheVolume ("rocksky-rust-" <> project) client)
  # Container.withWorkdir "/src"

sdk :: Client -> Directory -> Aff String
sdk client source = do
  void $ Container.sync $ rust client "sdk"
    # Container.withDirectoryWith "/src" source
        (Container.defaultWithDirectoryOpts
          { exclude = Just [ "target", ".git", ".env", ".env.*" ] })
    # Container.withExec [ "cargo", "test" ]
  pure "Rust SDK tests passed"

tracklist :: Client -> Directory -> Aff String
tracklist client source = do
  let
    redis = Query.container client
      # Container.from "redis:7-alpine"
      # Container.withExposedPort 6379
      # Container.asService
    environment = rust client "tracklist"
      # Container.withExec [ "apt-get", "update" ]
      # Container.withExec [ "apt-get", "install", "-y", "--no-install-recommends", "libreadline-dev", "pkg-config", "flex", "bison", "build-essential" ]
      # Container.withExec [ "rm", "-rf", "/var/lib/apt/lists" ]
      # Container.withExec [ "rustup", "component", "add", "rustfmt" ]
      -- Cargo needs every workspace member's manifest even for a single package.
      # Container.withDirectoryWith "/src" source
          (Container.defaultWithDirectoryOpts
            { include = Just [ "Cargo.toml", "Cargo.lock", "crates/**" ]
            , exclude = Just [ "**/target", "**/.env", "**/.env.*" ]
            })
      # Container.withExec [ "cargo", "fmt", "--all", "--check" ]
      # Container.withServiceBinding "redis" redis
      # Container.withEnvVariable "REDIS_URL" "redis://redis:6379"
      # Container.withExec [ "cargo", "test", "-p", "rocksky-tracklist" ]
  void $ Container.sync environment
  pure "Workspace formatting and tracklist tests passed"

matching :: Client -> Directory -> Aff String
matching client source = do
  void $ Container.sync $ rust client "matching"
    # Container.withDirectoryWith "/src" source
        (Container.defaultWithDirectoryOpts
          { include = Just [ "Cargo.toml", "Cargo.lock", "crates/**" ]
          , exclude = Just [ "**/target", "**/.env", "**/.env.*" ]
          })
    # Container.withExec [ "cargo", "test", "--release", "--locked", "-p", "rocksky-matching", "--jobs", "2" ]
  pure "Matching regression tests passed"

uploads :: Client -> Directory -> Aff String
uploads client source = do
  void $ Container.sync $ rust client "uploads"
    # Container.withDirectoryWith "/src" source
        (Container.defaultWithDirectoryOpts
          { include = Just [ "Cargo.toml", "Cargo.lock", "crates/**" ]
          , exclude = Just [ "**/target", "**/.env", "**/.env.*" ]
          })
    # Container.withExec [ "rustup", "component", "add", "clippy" ]
    # Container.withExec [ "cargo", "clippy", "--locked", "-p", "rocksky-uploads", "--all-targets", "--no-deps", "--", "-D", "warnings" ]
    # Container.withExec [ "cargo", "test", "--release", "--locked", "-p", "rocksky-uploads", "--jobs", "2" ]
  pure "Upload service tests passed"

-- The browser DJ engine ships the DSP crate compiled to wasm, committed with a
-- stamp of the sources it came from. This proves the crates still test and
-- build for wasm, that the stamp matches, and that the committed binary passes
-- the engine's tests. The wasm bytes themselves differ between hosts, so they
-- are never compared.
djDsp :: Client -> Directory -> Aff String
djDsp client source = do
  let
    bun = Query.container client # Container.from "oven/bun:1.4.3"
    node = Query.container client # Container.from "node:24-bookworm-slim"
    environment = rust client "dj-dsp"
      # Container.withFile "/usr/local/bin/bun" (Container.file "/usr/local/bin/bun" bun)
      # Container.withFile "/usr/local/bin/node" (Container.file "/usr/local/bin/node" node)
      # Container.withMountedCache "/root/.bun/install/cache" (Query.cacheVolume "rocksky-dj-dsp-bun" client)
      # Container.withExec [ "rustup", "target", "add", "wasm32-unknown-unknown" ]
      # Container.withDirectoryWith "/src" source
          (Container.defaultWithDirectoryOpts
            { include = Just [ "Cargo.toml", "Cargo.lock", "crates/**", "packages/dj-engine/**" ]
            , exclude = Just [ "**/target", "**/node_modules", "**/.git", "**/.env", "**/.env.*" ]
            })
      # Container.withExec [ "cargo", "test", "--locked", "-p", "rocksky-dj-dsp", "-p", "rocksky-dj-dsp-wasm", "-p", "rocksky-dj-broadcast", "-p", "rocksky-icecast" ]
      # Container.withExec [ "cargo", "build", "--locked", "--profile", "wasm", "--target", "wasm32-unknown-unknown", "-p", "rocksky-dj-dsp-wasm" ]
      # Container.withExec [ "node", "packages/dj-engine/wasm/stamp.mjs", "check" ]
      # Container.withWorkdir "/src/packages/dj-engine"
      # Container.withExec [ "bun", "x", "vitest@3", "run", "src/dsp.test.ts", "src/channelWorklet.test.ts", "src/analysis.test.ts" ]
  void $ Container.sync environment
  pure "DJ DSP and broadcast crates, wasm stamp and engine tests passed"

submissions :: Client -> Directory -> Aff String
submissions client source = do
  let
    bun = Query.container client # Container.from "oven/bun:1.4.3"
    node = Query.container client # Container.from "node:24-bookworm-slim"
    databaseUrl = "postgres://postgres:postgres@postgres:5432/submissions_test"
    postgres = Query.container client
      # Container.from "postgres:16-alpine"
      # Container.withEnvVariable "POSTGRES_USER" "postgres"
      # Container.withEnvVariable "POSTGRES_PASSWORD" "postgres"
      # Container.withEnvVariable "POSTGRES_DB" "submissions_test"
      # Container.withExposedPort 5432
      # Container.asService
    environment = rust client "submissions"
      # Container.withExec [ "apt-get", "update" ]
      # Container.withExec [ "apt-get", "install", "-y", "--no-install-recommends", "python3", "postgresql-client", "git" ]
      # Container.withExec [ "rm", "-rf", "/var/lib/apt/lists" ]
      # Container.withFile "/usr/local/bin/bun" (Container.file "/usr/local/bin/bun" bun)
      # Container.withFile "/usr/local/bin/node" (Container.file "/usr/local/bin/node" node)
      # Container.withMountedCache "/root/.bun/install/cache" (Query.cacheVolume "rocksky-submissions-bun" client)
      # Container.withDirectoryWith "/src" source
          (Container.defaultWithDirectoryOpts
            { include = Just [ "Cargo.toml", "Cargo.lock", "crates/**" ]
            , exclude = Just [ "**/target", "**/node_modules", "**/.git", "**/.env", "**/.env.*" ]
            })
      # Container.withWorkdir "/src/crates/submissions/dashboard"
      -- check:dist compares the rebuilt assets to this input snapshot. No host Git metadata is needed.
      # Container.withExec [ "git", "init", "--quiet" ]
      # Container.withExec [ "git", "add", "--force", "dist" ]
      # Container.withExec [ "bun", "install", "--frozen-lockfile" ]
      # Container.withExec [ "bun", "run", "test" ]
      # Container.withExec [ "bun", "run", "check:dist" ]
      # Container.withWorkdir "/src"
      # Container.withServiceBinding "postgres" postgres
      # Container.withEnvVariable "SUBMISSIONS_TEST_POSTGRES_URL" databaseUrl
      # Container.withExec [ "cargo", "test", "--locked", "-p", "rocksky-submissions", "--", "--include-ignored" ]
      # Container.withoutEnvVariable "SUBMISSIONS_TEST_POSTGRES_URL"
      # Container.withEnvVariable "ROCKSKY_TEST_POSTGRES_URL" databaseUrl
      # Container.withExec [ "cargo", "test", "--locked", "-p", "rocksky-jetstream", "--all-features", "--lib" ]
      # Container.withoutEnvVariable "ROCKSKY_TEST_POSTGRES_URL"
      # Container.withExec [ "cargo", "test", "--locked", "-p", "rocksky-submissions", "--no-default-features", "--features", "sqlite" ]
      # Container.withEnvVariable "SUBMISSIONS_TEST_POSTGRES_URL" databaseUrl
      # Container.withExec [ "cargo", "test", "--locked", "-p", "rocksky-submissions", "--all-features", "--", "--include-ignored" ]
      # Container.withoutEnvVariable "SUBMISSIONS_TEST_POSTGRES_URL"
      # Container.withExec [ "cargo", "build", "--locked", "-p", "rocksky-submissions" ]
      # Container.withEnvVariable "SUBMISSIONS_TEST_POSTGRES_URL" databaseUrl
      # Container.withExec [ "python3", "crates/submissions/tests/http_smoke.py", "target/debug/rocksky-submissions" ]
  void $ Container.sync environment
  pure "Submissions dashboard, backend, ingestion, and crash-recovery checks passed"

riff :: Client -> Directory -> Aff String
riff client source = do
  prepared <- Riff.prepare $ rust client "riff"
    # Container.withExec [ "apt-get", "update" ]
    # Container.withExec [ "apt-get", "install", "-y", "--no-install-recommends", "curl", "unzip", "ca-certificates" ]
    # Container.withExec [ "rustup", "component", "add", "rustfmt", "clippy" ]
    # Container.withDirectoryWith "/src" source
        (Container.defaultWithDirectoryOpts
          { exclude = Just [ "target", ".git", ".env", ".env.*" ] })
    # Container.withExec [ "cargo", "fmt", "--all", "--", "--check" ]
  let checked = prepared
        # Container.withExec [ "cargo", "clippy", "--release", "--all-targets", "--", "-D", "warnings" ]
        # Container.withExec [ "cargo", "test", "--release", "--all-targets" ]
  Riff.smoke client checked
  pure "Riff formatting, Clippy, tests, and HTTP smoke checks passed"

-- The deployment host and the existing DuckDB archive both target Linux amd64.
productionBinaries :: Client -> Directory -> Aff Directory
productionBinaries client source = do
  let
    environment = Query.containerWith
      (Query.defaultContainerOpts { platform = Just (Platform "linux/amd64") }) client
      # Container.from "rust:bookworm"
      # Container.withMountedCache "/usr/local/cargo/registry" (Query.cacheVolume "rocksky-cargo-registry" client)
      # Container.withMountedCache "/usr/local/cargo/git" (Query.cacheVolume "rocksky-cargo-git" client)
      # Container.withMountedCache "/src/target" (Query.cacheVolume "rocksky-rockskyd-release-amd64" client)
      # Container.withWorkdir "/src"
      # Container.withExec [ "apt-get", "update" ]
      # Container.withExec [ "apt-get", "install", "-y", "--no-install-recommends", "libreadline-dev", "pkg-config", "flex", "bison", "build-essential", "unzip", "curl", "ca-certificates" ]
      # Container.withExec [ "rm", "-rf", "/var/lib/apt/lists" ]
      # Container.withExec [ "curl", "--fail", "--location", "--retry", "3", "--output", "/tmp/duckdb.zip", "https://github.com/duckdb/duckdb/releases/download/v1.4.0/libduckdb-linux-amd64.zip" ]
      # Container.withExec [ "unzip", "-o", "/tmp/duckdb.zip", "-d", "/tmp/duckdb" ]
      # Container.withExec [ "cp", "/tmp/duckdb/libduckdb.so", "/usr/local/lib/" ]
      # Container.withExec [ "cp", "/tmp/duckdb/duckdb.h", "/tmp/duckdb/duckdb.hpp", "/usr/local/include/" ]
      # Container.withExec [ "ldconfig" ]
      # Container.withEnvVariable "DUCKDB_LIB_DIR" "/usr/local/lib"
      # Container.withEnvVariable "DUCKDB_INCLUDE_DIR" "/usr/local/include"
      # Container.withDirectoryWith "/src" source
          (Container.defaultWithDirectoryOpts
            { include = Just [ "Cargo.toml", "Cargo.lock", "crates/**", "apps/web/dist/**" ]
            , exclude = Just [ "**/target", "**/node_modules", "**/.git", "**/.env", "**/.env.*" ]
            })
      # Container.withExec [ "cargo", "build", "--locked", "-p", "rockskyd", "-p", "rocksky-submissions", "--release" ]
      -- Export a regular layer file rather than an artifact inside the target cache.
      # Container.withExec [ "install", "-D", "-m", "755", "/src/target/release/rockskyd", "/out/rockskyd" ]
      # Container.withExec [ "install", "-D", "-m", "755", "/src/target/release/rocksky-submissions", "/out/rocksky-submissions" ]
  pure $ Container.directory "/out" environment

rockskyd :: Client -> Directory -> Aff File
rockskyd client source = Directory.file "rockskyd" <$> productionBinaries client source

type McpReleaseArgs =
  { source :: Directory
  , target :: String
  }

mcpReleaseArgs :: Module.Arguments McpReleaseArgs
mcpReleaseArgs = ado
  source <- Module.argument "source"
  target <- Module.argument "target"
  in { source, target }

mcpRelease :: Client -> McpReleaseArgs -> Aff File
mcpRelease client args = do
  platform <- case args.target of
    "x86_64-unknown-linux-gnu" -> pure (Platform "linux/amd64")
    "aarch64-unknown-linux-gnu" -> pure (Platform "linux/arm64")
    _ -> throwError (error "mcpRelease supports x86_64-unknown-linux-gnu and aarch64-unknown-linux-gnu")
  let
    environment = Query.containerWith
      (Query.defaultContainerOpts { platform = Just platform }) client
      # Container.from "rust:bookworm"
      # Container.withMountedCache "/usr/local/cargo/registry" (Query.cacheVolume "rocksky-cargo-registry" client)
      # Container.withMountedCache "/usr/local/cargo/git" (Query.cacheVolume "rocksky-cargo-git" client)
      # Container.withMountedCache "/src/rocksky-mcp/target" (Query.cacheVolume ("rocksky-mcp-release-" <> args.target) client)
      # Container.withEnvVariable "CARGO_PROFILE_RELEASE_STRIP" "symbols"
      # Container.withDirectoryWith "/src" args.source
          (Container.defaultWithDirectoryOpts
            -- The local Rust SDK inherits metadata from the root Cargo workspace.
            { include = Just [ "Cargo.toml", "Cargo.lock", "crates/**", "rocksky-mcp/**" ]
            , exclude = Just [ "**/target", "**/node_modules", "**/.git", "**/.env", "**/.env.*" ]
            })
      # Container.withWorkdir "/src/rocksky-mcp"
      # Container.withExec [ "rustup", "target", "add", args.target ]
      # Container.withExec [ "cargo", "build", "--release", "--target", args.target ]
      # Container.withExec
          [ "install", "-D", "-m", "755", "target/" <> args.target <> "/release/rocksky-mcp", "/out/rocksky-mcp" ]
  pure $ Container.file "/out/rocksky-mcp" environment

linuxReleasePlatform :: String -> Aff Platform
linuxReleasePlatform target = case target of
  "x86_64-unknown-linux-gnu" -> pure (Platform "linux/amd64")
  "aarch64-unknown-linux-gnu" -> pure (Platform "linux/arm64")
  _ -> throwError (error "Expected a supported Linux GNU release target")

playerdRelease :: Client -> McpReleaseArgs -> Aff File
playerdRelease client args = do
  platform <- linuxReleasePlatform args.target
  let
    environment = Query.containerWith
      (Query.defaultContainerOpts { platform = Just platform }) client
      # Container.from "rust:bookworm"
      # Container.withExec [ "apt-get", "update" ]
      # Container.withExec [ "apt-get", "install", "-y", "--no-install-recommends", "libasound2-dev", "pkg-config", "dbus" ]
      # Container.withExec [ "rm", "-rf", "/var/lib/apt/lists" ]
      # Container.withMountedCache "/usr/local/cargo/registry" (Query.cacheVolume "rocksky-cargo-registry" client)
      # Container.withMountedCache "/usr/local/cargo/git" (Query.cacheVolume "rocksky-cargo-git" client)
      # Container.withMountedCache "/src/playerd/target" (Query.cacheVolume ("rocksky-playerd-release-" <> args.target) client)
      # Container.withEnvVariable "CARGO_PROFILE_RELEASE_STRIP" "symbols"
      # Container.withDirectoryWith "/src" args.source
          (Container.defaultWithDirectoryOpts
            { include = Just [ "Cargo.toml", "Cargo.lock", "crates/**", "playerd/**", "apps/app/native/**" ]
            , exclude = Just [ "**/target", "**/node_modules", "**/.git", "**/.env", "**/.env.*" ]
            })
      # Container.withWorkdir "/src/playerd"
      # Container.withExec [ "cargo", "build", "--release", "--locked" ]
      # Container.withExec [ "cargo", "test", "--release", "--locked", "--bin", "playerd" ]
      # Container.withExec [ "cargo", "test", "--release", "--locked", "-p", "rockbox-playback", "--lib" ]
      # Container.withExec [ "dbus-run-session", "--", "cargo", "test", "--release", "--locked", "--bin", "playerd", "mpris::tests", "--", "--ignored" ]
      # Container.withExec [ "install", "-D", "-m", "755", "target/release/playerd", "/out/playerd" ]
  pure $ Container.file "/out/playerd" environment

bindingsRelease :: Client -> McpReleaseArgs -> Aff Directory
bindingsRelease client args = do
  platform <- case args.target of
    "x86_64-linux-gnu" -> pure (Platform "linux/amd64")
    "aarch64-linux-gnu" -> pure (Platform "linux/arm64")
    _ -> throwError (error "Expected x86_64-linux-gnu or aarch64-linux-gnu")
  let
    environment = Query.containerWith
      (Query.defaultContainerOpts { platform = Just platform }) client
      # Container.from "rust:bookworm"
      # Container.withMountedCache "/usr/local/cargo/registry" (Query.cacheVolume "rocksky-cargo-registry" client)
      # Container.withMountedCache "/usr/local/cargo/git" (Query.cacheVolume "rocksky-cargo-git" client)
      # Container.withMountedCache "/src/target" (Query.cacheVolume ("rocksky-bindings-release-" <> args.target) client)
      # Container.withDirectoryWith "/src" args.source
          (Container.defaultWithDirectoryOpts
            { include = Just [ "Cargo.toml", "Cargo.lock", "crates/**", "sdk/scripts/**" ]
            , exclude = Just [ "**/target", "**/dist", "**/.git", "**/.env", "**/.env.*" ]
            })
      # Container.withWorkdir "/src"
      # Container.withEnvVariable "OUT" "/out"
      # Container.withExec [ "cargo", "build", "--release", "--manifest-path", "/src/Cargo.toml", "-p", "rocksky-uniffi", "-p", "rocksky-nif" ]
      # Container.withExec [ "mkdir", "-p", "/out" ]
      # Container.withExec [ "cp", "/src/target/release/librocksky_uniffi.so", "/out/librocksky_uniffi-" <> args.target <> ".so" ]
      # Container.withExec [ "cp", "/src/target/release/librocksky_nif.so", "/out/rocksky_nif-" <> args.target <> ".so" ]
  pure $ Container.directory "/out" environment

definitions :: Array Module.ObjectDefinition
definitions =
  [ Module.object_ "RustChecks" {}
      [ Module.function "sdk" "Run the Rust SDK tests with stable Rust."
          (Module.argument "source") sdk
      , Module.function "tracklist" "Check workspace formatting and test tracklist with Redis."
          (Module.argument "source") tracklist
      , Module.function "matching" "Run the full matching regression suite with SQLite and mock providers."
          (Module.argument "source") matching
      , Module.function "uploads" "Lint and test the upload service against in-memory stand-ins and audio fixtures."
          (Module.argument "source") uploads
      , Module.function "djDsp" "Test the DJ DSP crates, build them for wasm, and check the committed browser binary."
          (Module.argument "source") djDsp
      , Module.function "submissions" "Check the dashboard and worker backends, ingestion, and crash recovery with PostgreSQL."
          (Module.argument "source") submissions
      , Module.function "riff" "Check Riff formatting, Clippy, tests, and its real HTTP binary with static DuckDB."
          (Module.argument "source") riff
      , Module.function "productionBinaries" "Build the Linux amd64 daemon and standalone submissions worker."
          (Module.argument "source") productionBinaries
      , Module.function "rockskyd" "Build and return the Linux amd64 release binary for deployment."
          (Module.argument "source") rockskyd
      , Module.function "mcpRelease" "Build the stripped MCP release binary for a supported Linux target."
          mcpReleaseArgs mcpRelease
      , Module.function "playerdRelease" "Build and test a Linux playerd release, including MPRIS."
          mcpReleaseArgs playerdRelease
      , Module.function "bindingsRelease" "Build native SDK libraries for a Linux release target."
          mcpReleaseArgs bindingsRelease
      ]
  ]

run :: String -> Effect Unit
run = CI.runModule definitions

sdkJob :: Effect Unit
sdkJob = run "sdk"

tracklistJob :: Effect Unit
tracklistJob = run "tracklist"

matchingJob :: Effect Unit
matchingJob = run "matching"

uploadsJob :: Effect Unit
uploadsJob = run "uploads"

djDspJob :: Effect Unit
djDspJob = run "djDsp"

submissionsJob :: Effect Unit
submissionsJob = run "submissions"

riffJob :: Effect Unit
riffJob = run "riff"

productionBinariesJob :: Effect Unit
productionBinariesJob = run "productionBinaries"

rockskydJob :: Effect Unit
rockskydJob = run "rockskyd"

mcpReleaseJob :: Effect Unit
mcpReleaseJob = run "mcpRelease"

playerdReleaseJob :: Effect Unit
playerdReleaseJob = run "playerdRelease"

bindingsReleaseJob :: Effect Unit
bindingsReleaseJob = run "bindingsRelease"
