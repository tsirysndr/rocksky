#!/bin/sh
# Builds playerd natively inside a bsdkrun BSD microVM and copies the binary
# out. The guest is the host's architecture: x86_64 on a Linux/KVM host,
# aarch64 on an Apple Silicon Mac.
#
#   playerd/scripts/bsd-build.sh freebsd|netbsd|openbsd [output]
#
# The working tree is what gets built: tracked files plus new ones, so an
# uncommitted change can be tried before it lands.
#
#   BSDKRUN       the bsdkrun binary (default: bsdkrun on PATH)
#   BSD_CPUS      guest vCPUs (default 4)
#   BSD_MEM       guest RAM in MiB (default 8192; OpenBSD builds in RAM, so
#                 it gets 16384)
#   BSD_VERSION   guest release for freebsd/netbsd (default: bsdkrun's)
#   BSD_KEEP      set to keep the machine running afterwards
set -eu

guest=${1:?usage: bsd-build.sh freebsd|netbsd|openbsd [output]}
root=$(cd "$(dirname "$0")/../.." && pwd)
out=${2:-$root/playerd/target/$guest/playerd}
bsdkrun=${BSDKRUN:-bsdkrun}
cpus=${BSD_CPUS:-4}
work=$(mktemp -d)
log() { printf '\033[1m[bsd-build %s]\033[0m %s\n' "$guest" "$*" >&2; }

case $guest in
  freebsd)
    mem=${BSD_MEM:-8192}
    # The stock image's root is small; packages (rust alone is 2 GiB) and the
    # build live on the attached disk.
    prepare='newfs -U /dev/vtbd1 >/dev/null && mkdir -p /build && mount /dev/vtbd1 /build &&
      mkdir -p /build/usr-local /build/pkg-cache && cp -a /usr/local/. /build/usr-local/ &&
      rm -rf /usr/local && ln -s /build/usr-local /usr/local'
    toolchain='env ASSUME_ALWAYS_YES=yes pkg bootstrap -f >/dev/null 2>&1 || true; pkg -o PKG_CACHEDIR=/build/pkg-cache install -y rust alsa-lib alsa-plugins pkgconf'
    ;;
  netbsd)
    mem=${BSD_MEM:-8192}
    # newfs wants a labelled partition; a GPT partition shows up as a wedge.
    prepare='gpt create ld1 >/dev/null && gpt add -t ffs -l build ld1 >/dev/null &&
      dk=$(dkctl ld1 listwedges | awk "/^dk[0-9]+:/ { sub(\":\", \"\", \$1); print \$1; exit }") &&
      newfs -O2 /dev/r$dk >/dev/null && mkdir -p /build && mount /dev/$dk /build &&
      mkdir -p /build/usr-pkg && { [ -d /usr/pkg ] && cp -a /usr/pkg/. /build/usr-pkg/ || true; } &&
      rm -rf /usr/pkg && ln -s /build/usr-pkg /usr/pkg'
    toolchain='export PKG_PATH="https://cdn.NetBSD.org/pub/pkgsrc/packages/NetBSD/$(uname -m)/$(uname -r | cut -d_ -f1)/All"; pkg_add -U pkgin >/dev/null 2>&1 || true; pkgin -y install rust alsa-lib alsa-plugins-oss pkgconf'
    ;;
  openbsd)
    mem=${BSD_MEM:-16384}
    prepare='mkdir -p /build'
    toolchain='export PKG_PATH="https://cdn.openbsd.org/pub/OpenBSD/snapshots/packages/$(uname -m)/"; pkg_add -I rust'
    ;;
  *) echo "unknown guest $guest" >&2; exit 2 ;;
esac

log "packing the working tree"
( cd "$root" && { git ls-files; git ls-files --others --exclude-standard; } > "$work/files" \
  && COPYFILE_DISABLE=1 tar --no-xattrs -czf "$work/src.tgz" -T "$work/files" )

name="rocksky-$guest-build-$$"
if [ "$guest" = openbsd ]; then
  # The OpenBSD console command has no detach flag; it stays attached to the
  # RAM-disk console, so it runs in the background and the machine is found
  # by name afterwards.
  nohup "$bsdkrun" openbsd --cpus "$cpus" --mem "$mem" </dev/null >"$work/console.log" 2>&1 &
  id=""
  for _ in $(seq 1 60); do
    id=$("$bsdkrun" ps 2>/dev/null | awk 'NR>1 && tolower($0) ~ /openbsd/ && $0 ~ /Up/ {print $1; exit}')
    [ -n "$id" ] && break
    sleep 5
  done
  [ -n "$id" ] || { log "the OpenBSD machine did not come up"; tail -20 "$work/console.log" >&2; exit 1; }
else
  truncate -s 32G "$work/build.img"
  set -- -d --cpus "$cpus" --mem "$mem" --name "$name" --attach-disk "$work/build.img"
  [ -n "${BSD_VERSION:-}" ] && set -- "$@" --version "$BSD_VERSION"
  id=$("$bsdkrun" "$guest" "$@" | tail -1)
fi
log "machine $id"

cleanup() {
  if [ -z "${BSD_KEEP:-}" ]; then
    "$bsdkrun" stop "$id" >/dev/null 2>&1 || true
    "$bsdkrun" rm -f "$id" >/dev/null 2>&1 || true
  fi
  rm -rf "$work"
}
trap cleanup EXIT

log "waiting for the guest agent"
for _ in $(seq 1 60); do
  if "$bsdkrun" exec "$id" true >/dev/null 2>&1; then break; fi
  sleep 5
done
"$bsdkrun" exec "$id" uname -a

log "preparing the build disk and the toolchain"
"$bsdkrun" exec "$id" sh -c "$prepare"
"$bsdkrun" exec "$id" sh -c "$toolchain" | tail -3
"$bsdkrun" exec "$id" sh -c 'rustc --version && cargo --version'

log "copying the sources"
"$bsdkrun" cp "$work/src.tgz" "$id:/build/src.tgz"
"$bsdkrun" exec "$id" sh -c 'mkdir -p /build/rocksky && tar -xzf /build/src.tgz -C /build/rocksky && rm /build/src.tgz'

log "building playerd"
"$bsdkrun" exec "$id" sh -c "cd /build/rocksky/playerd && CARGO_TARGET_DIR=/build/target CARGO_PROFILE_RELEASE_STRIP=symbols cargo build --release -j $cpus"
"$bsdkrun" exec "$id" sh -c '/build/target/release/playerd --version && file /build/target/release/playerd'

mkdir -p "$(dirname "$out")"
"$bsdkrun" cp "$id:/build/target/release/playerd" "$out"
chmod +x "$out"
log "wrote $out"
