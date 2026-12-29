{
  description = "A Nix-flake-based Rust development environment";

  inputs = {
    nixpkgs.url = "github:nixos/nixpkgs/release-25.05";
    flake-utils.url = "github:numtide/flake-utils";

    rocksky-cli.url = "path:./apps/cli";
    rocksky-cli.inputs.nixpkgs.follows = "nixpkgs";
    rocksky-cli.inputs.flake-utils.follows = "flake-utils";

    rust-overlay.url = "github:oxalica/rust-overlay";
    rust-overlay.inputs.nixpkgs.follows = "nixpkgs";

    purescript-overlay.url = "github:thomashoneyman/purescript-overlay";
    purescript-overlay.inputs.nixpkgs.follows = "nixpkgs";
  };

  outputs = {
    self,
    nixpkgs,
    flake-utils,
    rocksky-cli,
    rust-overlay,
    purescript-overlay,
  }:
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = import nixpkgs {
          inherit system;
          overlays = [
            rust-overlay.overlays.default
            purescript-overlay.overlays.default
          ];
          # dragonflydb is BSL-1.1, which nixpkgs classifies as unfree.
          config.allowUnfreePredicate = pkg:
            builtins.elem (nixpkgs.lib.getName pkg) [ "dragonflydb" ];
        };

        lib = pkgs.lib;
        fs = lib.fileset;

        # release-25.05 ships rustc 1.86, below the MSRV of several locked
        # deps (smol_str wants 1.89); build the Rust packages with a newer
        # stable toolchain instead.
        rustToolchain = pkgs.rust-bin.stable.latest.minimal;
        rustPlatform = pkgs.makeRustPlatform {
          cargo = rustToolchain;
          rustc = rustToolchain;
        };

        # importCargoLock downloads crates from crates.io's API endpoint,
        # which 403s CI traffic. Its extraRegistries knob can't override the
        # default registry (the emitted [source] stanza collides with cargo's
        # built-in crates-io source), so re-instantiate the fetcher with a
        # fetchurl that rewrites downloads to the static.crates.io CDN —
        # same files, same checksums, stock cargo config.
        importCargoLock = pkgs.callPackage "${nixpkgs}/pkgs/build-support/rust/import-cargo-lock.nix" {
          fetchurl =
            args:
            pkgs.fetchurl (
              args
              // {
                url =
                  let
                    m = builtins.match "https://crates.io/api/v1/crates/(.*)" args.url;
                  in
                  if m == null then args.url else "https://static.crates.io/crates/${builtins.elemAt m 0}";
              }
            );
        };

        # crates/rocksky-sdk inherits authors/edition/… from the repo-root
        # workspace manifest, but the real one lists every crates/* member,
        # which would drag the whole workspace into these builds. Both Rust
        # packages get this minimal stand-in instead.
        rootWorkspace = pkgs.writeText "Cargo.toml" ''
          [workspace]
          members = ["crates/rocksky-sdk", "crates/dj-dsp", "crates/dj-broadcast", "crates/icecast"]
          resolver = "2"

          [workspace.package]
          authors = ["Tsiry Sandratraina <tsiry.sndr@rocksky.app"]
          edition = "2021"
          license = "MPL-2.0"
          repository = "https://github.com/tsirysndr/rocksky"
        '';

        # Shared native URL validation/tags are path dependencies of both players.
        metadataSource = fs.difference ./apps/app/native/metadata
          (fs.maybeMissing ./apps/app/native/metadata/target);
        # Remote library clients (Navidrome, Jellyfin, UPnP) shared with the desktop app.
        librariesSource = fs.difference ./apps/app/native/libraries
          (fs.maybeMissing ./apps/app/native/libraries/target);

        playerd = rustPlatform.buildRustPackage {
          pname = "playerd";
          version = (builtins.fromTOML (builtins.readFile ./playerd/Cargo.toml)).package.version;

          src = fs.toSource {
            root = ./.;
            fileset = fs.difference
              (fs.unions [
                ./playerd
                ./crates/rocksky-sdk
                ./crates/dj-dsp
                ./crates/dj-broadcast
                ./crates/icecast
                metadataSource
              ])
              (fs.unions [
                ./playerd/npm
                (fs.maybeMissing ./playerd/target)
              ]);
          };

          cargoRoot = "playerd";
          buildAndTestSubdir = "playerd";
          cargoDeps = importCargoLock { lockFile = ./playerd/Cargo.lock; };

          postPatch = ''
            cp ${rootWorkspace} Cargo.toml
          '';

          nativeBuildInputs = [
            pkgs.pkg-config
            pkgs.stdenv.cc
            pkgs.autoconf
            pkgs.automake
            pkgs.libtool
          ];
          # ALSA output on Linux; the embedded HLS codecs compile vendored
          # sources with the native C/C++ toolchain above.
          buildInputs = lib.optionals pkgs.stdenv.isLinux [ pkgs.alsa-lib ];

          doCheck = false;

          meta.mainProgram = "playerd";
        };

        # rockskyd lives in the real root cargo workspace, so it builds from
        # the actual root manifest + lockfile; cargo has to load every
        # crates/* member manifest, hence the whole crates/ tree, but only
        # rockskyd's dependency graph is compiled (-p).
        rockskyd = rustPlatform.buildRustPackage {
          pname = "rockskyd";
          version = "0.1.0";

          src = fs.toSource {
            root = ./.;
            fileset = fs.unions [
              ./Cargo.toml
              ./Cargo.lock
              ./crates
            ];
          };

          cargoDeps = importCargoLock { lockFile = ./Cargo.lock; };
          cargoBuildFlags = [ "-p" "rockskyd" ];

          nativeBuildInputs = [ pkgs.pkg-config ];
          buildInputs = [ pkgs.duckdb ];

          # libduckdb-sys links the system libduckdb when not bundled
          # (nixpkgs' 1.2.2 matches the locked bindings exactly).
          env.DUCKDB_LIB_DIR = "${lib.getLib pkgs.duckdb}/lib";
          env.DUCKDB_INCLUDE_DIR = "${lib.getDev pkgs.duckdb}/include";

          doCheck = false;

          meta.mainProgram = "rockskyd";
        };

        # drift and riff are standalone cargo packages (excluded from the
        # root workspace) that bundle their own DuckDB, so unlike rockskyd
        # they need no external libduckdb.
        drift = rustPlatform.buildRustPackage {
          pname = "drift";
          version = "0.1.0";

          src = fs.toSource {
            root = ./drift;
            fileset = fs.difference ./drift (fs.maybeMissing ./drift/target);
          };

          cargoDeps = importCargoLock { lockFile = ./drift/Cargo.lock; };

          nativeBuildInputs = [ pkgs.pkg-config ];
          # sqlx's tls-native-tls resolves to openssl on Linux (and the
          # Security framework on darwin).
          buildInputs = lib.optionals pkgs.stdenv.isLinux [ pkgs.openssl ];

          doCheck = false;

          meta.mainProgram = "drift";
        };

        riff = rustPlatform.buildRustPackage {
          pname = "riff";
          version = "0.1.0";

          src = fs.toSource {
            root = ./riff;
            fileset = fs.difference ./riff (fs.maybeMissing ./riff/target);
          };

          cargoDeps = importCargoLock { lockFile = ./riff/Cargo.lock; };
          # Nix builds offline; retain the bundled build explicitly here.
          buildFeatures = [ "bundled-duckdb" ];

          doCheck = false;

          meta.mainProgram = "riff";
        };

        # The Go services' go.mod requires go >= 1.25, above release-25.05's
        # default go 1.24.
        buildGoModule = pkgs.buildGoModule.override { go = pkgs.go_1_25; };

        # deezer, spotify and musicbrainz each `replace` the shared ./otel
        # module with a relative path (../otel from their own go.mod), so
        # their src has to include ./otel as a sibling and modRoot points
        # go at the service's own subdirectory within it.
        deezer = buildGoModule {
          pname = "deezer";
          version = "0.1.0";

          src = fs.toSource {
            root = ./.;
            fileset = fs.unions [
              ./deezer/go.mod
              ./deezer/go.sum
              ./deezer/main.go
              ./deezer/service
              ./otel
            ];
          };
          modRoot = "deezer";

          vendorHash = "sha256-+UcIt0wBTMvTAzD/krE8ePnhTOCqR+T+R2Z+79BDkkE=";

          doCheck = false;

          meta.mainProgram = "deezer";
        };

        spotify = buildGoModule {
          pname = "spotify";
          version = "0.1.0";

          src = fs.toSource {
            root = ./.;
            fileset = fs.unions [
              ./spotify/go.mod
              ./spotify/go.sum
              ./spotify/main.go
              ./spotify/service
              ./otel
            ];
          };
          modRoot = "spotify";

          vendorHash = "sha256-0FLTe/9RlZURIpiZDjvjMBzXjj6SQKanR3Lm5SpPWQU=";

          doCheck = false;

          meta.mainProgram = "spotify";
        };

        musicbrainz = buildGoModule {
          pname = "musicbrainz";
          version = "0.1.0";

          # An explicit union rather than the whole directory: a stray
          # `go build` leaves a 17M `musicbrainz` binary next to main.go.
          src = fs.toSource {
            root = ./.;
            fileset = fs.unions [
              ./musicbrainz/go.mod
              ./musicbrainz/go.sum
              ./musicbrainz/main.go
              ./musicbrainz/metadata.go
              ./musicbrainz/main_test.go
              ./musicbrainz/metadata_test.go
              ./otel
            ];
          };
          modRoot = "musicbrainz";

          vendorHash = "sha256-dtYHxR4tnhQ6y5FRlG/0MhqRj9+4D3zxaUSZkaBh9Ug=";

          doCheck = false;

          meta.mainProgram = "musicbrainz";
        };

        # Bun validates every workspace and declared patch, even when building
        # only the desktop. Derive the input list from the root manifest.
        rootPackage = builtins.fromJSON (builtins.readFile ./package.json);
        workspaceManifests = fs.unions (
          [ ./package.json ./bun.lock ]
          ++ map (workspace: ./. + "/${workspace}/package.json") rootPackage.workspaces
          ++ map (patch: ./. + "/${patch}") (builtins.attrValues (rootPackage.patchedDependencies or {}))
        );

        # NAR hash of the tree `bun install` leaves behind. Tied to bun.lock
        # AND the nixpkgs bun version (hoisting may change across releases);
        # per platform because bun only installs the native optional deps for
        # the current one. To (re)compute on a new platform or after a lockfile
        # change: build .#rocksky-desktop-node-modules with lib.fakeHash here
        # and copy the hash from the mismatch error.
        bunNodeModulesHash =
          {
            aarch64-darwin = "sha256-SXBBKWw3NJ0XtrYhNvJtOcvqJZF+vTPYalOzTARxEOY=";
            x86_64-linux = "sha256-zo4q8JUcGzHYc+alZcHAuyWzs99AIIoOJXhcouDbo7Y=";
            aarch64-linux = "sha256-t4r8fE3scUf/Y1lzUojpiLIK5zYGgzZ/E6PCbn6uwJE=";
          }
          .${system} or lib.fakeHash;

        desktopNodeModules = pkgs.stdenvNoCC.mkDerivation {
          pname = "rocksky-desktop-node-modules";
          version = "0.1.0";

          src = fs.toSource {
            root = ./.;
            fileset = workspaceManifests;
          };

          nativeBuildInputs = [ pkgs.bun ];

          dontConfigure = true;
          # Shebang patching would splice store paths into the fixed-output
          # tree and break the hash.
          dontFixup = true;

          buildPhase = ''
            runHook preBuild
            export HOME=$TMPDIR
            export BUN_INSTALL_CACHE_DIR=$TMPDIR/bun-install-cache
            bun install --frozen-lockfile --ignore-scripts --no-progress
            runHook postBuild
          '';

          installPhase = ''
            runHook preInstall
            cp -R . $out
            runHook postInstall
          '';

          outputHashAlgo = "sha256";
          outputHashMode = "recursive";
          outputHash = bunNodeModulesHash;
        };

        desktopFrontend = pkgs.stdenvNoCC.mkDerivation {
          pname = "rocksky-desktop-frontend";
          version = "1.2.1";

          src = fs.toSource {
            root = ./.;
            fileset = fs.unions [
              ./package.json
              ./bun.lock
              # Relative imports retain the repository layout, including shared
              # story/analytics/session/legal code and their image/CSS assets.
              ./apps/shared
              # Workspace packages the desktop imports; bun links them into
              # node_modules/@rocksky/* relative to the repository root.
              (fs.difference ./packages/themes (fs.maybeMissing ./packages/themes/node_modules))
              (fs.difference ./packages/dj-engine (fs.maybeMissing ./packages/dj-engine/node_modules))
              (fs.difference ./packages/actor-profile (fs.maybeMissing ./packages/actor-profile/node_modules))
              # The Gleam protocol ships its bundled dist/, so gleam is not needed here.
              (fs.difference ./packages/dj-protocol (fs.unions [
                (fs.maybeMissing ./packages/dj-protocol/node_modules)
                (fs.maybeMissing ./packages/dj-protocol/build)
              ]))
              (fs.difference ./sdk/typescript (fs.unions [
                (fs.maybeMissing ./sdk/typescript/node_modules)
                (fs.maybeMissing ./sdk/typescript/dist)
              ]))
              # .env is the local dev config; --mode prod reads .env.prod but
              # vite would still layer a stray .env on top of it.
              (fs.difference ./desktop (fs.unions [
                ./desktop/src-tauri
                (fs.maybeMissing ./desktop/node_modules)
                (fs.maybeMissing ./desktop/dist)
                (fs.maybeMissing ./desktop/.env)
              ]))
            ];
          };

          nativeBuildInputs = [
            pkgs.bun
            # tsc/vite run through their #!/usr/bin/env node shebangs.
            pkgs.nodejs_22
          ];

          configurePhase = ''
            runHook preConfigure
            for dir in node_modules desktop/node_modules sdk/typescript/node_modules; do
              if [ -e ${desktopNodeModules}/$dir ]; then
                cp -R ${desktopNodeModules}/$dir $dir
                find $dir -type d -exec chmod u+w {} +
                # Dependency bundles keep portable shebangs for a stable hash.
                # Resolve node/bun/sh against nativeBuildInputs before running
                # tsc, vite or any other executable in this sandbox.
                patchShebangs --build "$dir"
              fi
            done
            runHook postConfigure
          '';

          buildPhase = ''
            runHook preBuild
            export HOME=$TMPDIR
            # @rocksky/sdk resolves to its dist/, so build it first.
            (cd sdk/typescript && bun run build)
            (cd desktop && bun run build:prod)
            runHook postBuild
          '';

          installPhase = ''
            runHook preInstall
            cp -R desktop/dist $out
            runHook postInstall
          '';
        };

        rocksky-desktop = rustPlatform.buildRustPackage {
          pname = "rocksky-desktop";
          version = "1.2.1";

          src = fs.toSource {
            root = ./.;
            fileset = fs.unions [
              (fs.difference ./desktop/src-tauri (fs.unions [
                (fs.maybeMissing ./desktop/src-tauri/target)
                (fs.maybeMissing ./desktop/src-tauri/gen)
              ]))
              ./crates/rocksky-sdk
              ./crates/dj-dsp
              ./crates/dj-broadcast
              ./crates/icecast
              metadataSource
              librariesSource
            ];
          };

          cargoRoot = "desktop/src-tauri";
          buildAndTestSubdir = "desktop/src-tauri";
          cargoDeps = importCargoLock { lockFile = ./desktop/src-tauri/Cargo.lock; };

          postPatch = ''
            cp ${rootWorkspace} Cargo.toml

            # The frontend is prebuilt into frontendDist (../dist); drop the
            # beforeBuildCommand so `cargo tauri build` doesn't invoke bun.
            jq '.build.beforeBuildCommand = ""' desktop/src-tauri/tauri.conf.json \
              > tauri.conf.json.patched
            mv tauri.conf.json.patched desktop/src-tauri/tauri.conf.json

            mkdir -p desktop/dist
            cp -R ${desktopFrontend}/. desktop/dist/
          '';

          nativeBuildInputs =
            [
              (pkgs.cargo-tauri.hook.override { cargo = rustToolchain; })
              pkgs.jq
              pkgs.pkg-config
            ]
            ++ lib.optionals pkgs.stdenv.isLinux [
              pkgs.wrapGAppsHook4
            ];

          buildInputs = lib.optionals pkgs.stdenv.isLinux [
            pkgs.alsa-lib
            pkgs.glib-networking
            pkgs.gtk3
            pkgs.libsoup_3
            pkgs.openssl
            pkgs.pcsclite
            pkgs.webkitgtk_4_1
          ];

          doCheck = false;

          # On darwin the tauri hook installs Rocksky.app under
          # $out/Applications; also expose the binary on $out/bin.
          postInstall = lib.optionalString pkgs.stdenv.isDarwin ''
            mkdir -p $out/bin
            for exe in $out/Applications/*.app/Contents/MacOS/*; do
              ln -s "$exe" "$out/bin/$(basename "$exe")"
            done
          '';
        };
        # One installable lets the cache module watch all required builds with
        # a shared Nix evaluation, store scan, signature check and publisher.
        # Linux desktop remains a separate best-effort build in host.nixBuild.
        ciPackages = {
          cli = rocksky-cli.packages.${system}.default;
          inherit playerd rockskyd drift riff deezer spotify musicbrainz;
        } // lib.optionalAttrs pkgs.stdenv.isDarwin {
          inherit rocksky-desktop;
        };
        ci = pkgs.linkFarm "rocksky-ci" (lib.mapAttrsToList
          (name: path: { inherit name path; }) ciPackages);
      in {
        packages = {
          inherit ci playerd rocksky-desktop rockskyd drift riff deezer spotify musicbrainz;
          rocksky-desktop-frontend = desktopFrontend;
          rocksky-desktop-node-modules = desktopNodeModules;
        };

        devShells.default = pkgs.mkShell {
          # Pull in every flake target's build environment (rust toolchain
          # + cargo hooks, cargo-tauri, bun/nodejs, libduckdb, and the Linux
          # GUI/audio stack) without building the targets themselves, so
          # each of them can also be built manually inside the shell.
          inputsFrom = [
            playerd
            rockskyd
            rocksky-desktop
            drift
            riff
            deezer
            spotify
            musicbrainz
            desktopNodeModules
            desktopFrontend
          ];

          env.DUCKDB_LIB_DIR = "${lib.getLib pkgs.duckdb}/lib";
          env.DUCKDB_INCLUDE_DIR = "${lib.getDev pkgs.duckdb}/include";

          buildInputs =
            [
              (pkgs.rust-bin.stable.latest.default.override {
                extensions = [ "rust-src" ];
              })
              pkgs.bun
              pkgs.nodejs
              pkgs.gleam
              # PureScript compiler, package manager, formatter and editor support.
              pkgs.purs
              # Match purescript/bun.lock; nixpkgs Spago 0.21 cannot read spago.yaml.
              pkgs.spago-bin.spago-0_93_45
              pkgs.purs-tidy
              pkgs.purescript-language-server
              pkgs.go_1_25
              pkgs.duckdb
              pkgs.postgresql
              pkgs.turbo
              pkgs.git
              pkgs.mise
              pkgs.wasm-pack
              pkgs.gcc
              pkgs.gnumake
              pkgs.pkg-config
              pkgs.readline
              pkgs.flex
              pkgs.bison
              pkgs.binutils
              pkgs.clang
              rocksky-cli.packages.${system}.default
            ]
            ++ lib.optionals pkgs.stdenv.isLinux [
              pkgs.glibc.dev
              pkgs.dragonflydb
            ]
            # dragonflydb is Linux-only in nixpkgs; redis stands in on darwin.
            ++ lib.optionals pkgs.stdenv.isDarwin [
              pkgs.libiconv
              pkgs.redis
            ];
        };
      });
}
