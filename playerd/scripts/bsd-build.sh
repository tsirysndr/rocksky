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
#   BSD_MEM       guest RAM in MiB (default 8192)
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
    # pkg_add straight from the binary repository, over plain http: the base
    # image has no CA bundle, so https fetches fail certificate verification.
    # mozilla-rootcerts-openssl installs one, which cargo needs for crates.io.
    toolchain='export PKG_PATH="http://cdn.NetBSD.org/pub/pkgsrc/packages/NetBSD/$(uname -m)/$(uname -r | cut -d_ -f1)/All"; pkg_add -U mozilla-rootcerts-openssl rust alsa-lib alsa-plugins-oss pkgconf'
    ;;
  openbsd)
    mem=${BSD_MEM:-8192}
    # The attached disk is sd1: one partition over the whole disk, then
    # packages move onto it the way they do on FreeBSD (rust is 1.5 GiB).
    prepare='fdisk -iy sd1 >/dev/null && printf "/build 1G-* 100%%\n" > /tmp/layout &&
      disklabel -Aw -T /tmp/layout sd1 >/dev/null && newfs /dev/rsd1a >/dev/null &&
      mkdir -p /build && mount /dev/sd1a /build &&
      mkdir -p /build/usr-local && cp -a /usr/local/. /build/usr-local/ &&
      rm -rf /usr/local && ln -s /build/usr-local /usr/local'
    toolchain='export PKG_PATH="https://cdn.openbsd.org/pub/OpenBSD/snapshots/packages/$(uname -m)/"; pkg_add -I rust'
    ;;
  *) echo "unknown guest $guest" >&2; exit 2 ;;
esac

log "working in $work ($(df -h "$work" | awk 'NR==2 {print $4}') free)"
log "packing the working tree"
( cd "$root" && { git ls-files; git ls-files --others --exclude-standard; } > "$work/files" \
  && COPYFILE_DISABLE=1 tar --no-xattrs -czf "$work/src.tgz" -T "$work/files" )

name="rocksky-$guest-build-$$"
truncate -s 32G "$work/build.img"
if [ "$guest" = openbsd ]; then
  # bsdkrun's `openbsd` command is the installer RAM disk, which has no
  # compiler. The same release also publishes a terminal edition: a kernel
  # booting from a disk image that carries the base and comp sets, pkg_add
  # and the agent. It boots through the generic kernel command, PVH style.
  # The assets of the installed bsdkrun release, so kernel, image, agent and
  # CLI always come from the same build.
  version=$("$bsdkrun" --version | awk '{print $2}')
  cache=${XDG_CACHE_HOME:-$HOME/.cache}/bsdkrun/openbsd-terminal-$version
  release=https://github.com/tsirysndr/bsdkrun/releases/download/v$version
  mkdir -p "$cache"
  if [ ! -s "$cache/terminal.elf" ]; then
    log "fetching the OpenBSD terminal kernel"
    curl -fsSL "$release/openbsd-amd64-terminal-pvh.elf.gz" | gzip -dc > "$cache/terminal.elf.part"
    mv "$cache/terminal.elf.part" "$cache/terminal.elf"
  fi
  if [ ! -s "$cache/terminal.img" ]; then
    log "fetching the OpenBSD terminal disk image"
    curl -fsSL "$release/openbsd-amd64-terminal.img.gz" | gzip -dc | dd of="$cache/terminal.img.part" bs=1M conv=sparse status=none
    mv "$cache/terminal.img.part" "$cache/terminal.img"
  fi
  id=$(KRUN_PVH=1 "$bsdkrun" kernel --kernel "$cache/terminal.elf" --disk "$cache/terminal.img" \
    -d --cpus "$cpus" --mem "$mem" --name "$name" --attach-disk "$work/build.img" | tail -1)
else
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
ready=""
for _ in $(seq 1 60); do
  # A silent command reads as a dead agent, so the probe has to print.
  if [ "$("$bsdkrun" exec "$id" echo ready 2>/dev/null)" = "ready" ]; then
    ready=1
    break
  fi
  sleep 5
done
if [ -z "$ready" ]; then
  log "the guest agent never answered; the console ends with:"
  "$bsdkrun" logs "$id" 2>/dev/null | tail -30 >&2
  exit 1
fi
"$bsdkrun" exec "$id" uname -a
# A microVM has no real-time clock worth trusting; TLS certificates look
# "not yet valid" until the guest is told the time.
"$bsdkrun" exec "$id" date -u "$(date -u +%Y%m%d%H%M.%S)" >/dev/null

log "preparing the build disk and the toolchain"
"$bsdkrun" exec "$id" sh -c "$prepare"
"$bsdkrun" exec "$id" sh -c "$toolchain" | tail -3
"$bsdkrun" exec "$id" sh -c 'rustc --version && cargo --version'

log "copying the sources"
"$bsdkrun" cp "$work/src.tgz" "$id:/build/src.tgz"
"$bsdkrun" exec "$id" sh -c 'mkdir -p /build/rocksky && tar -xzf /build/src.tgz -C /build/rocksky && rm /build/src.tgz'

log "fetching the crates"
# Downloads are where a guest's virtio-net has stalled; they get their own
# bounded attempts so a stall costs minutes, not the whole build.
fetched=""
for attempt in 1 2 3; do
  if timeout 15m "$bsdkrun" exec "$id" sh -c "cd /build/rocksky/playerd && CARGO_HOME=/build/cargo CARGO_HTTP_MULTIPLEXING=false CARGO_NET_RETRY=10 CARGO_TARGET_DIR=/build/target cargo fetch"; then
    fetched=1
    break
  fi
  log "crate fetch attempt $attempt did not finish"
done
[ -n "$fetched" ] || { log "the crates could not be fetched"; "$bsdkrun" logs "$id" 2>/dev/null | tail -20 >&2; exit 1; }

log "building playerd"
# ALSA comes from ports/pkgsrc, whose library directory the BSD loaders do
# not search on their own; the binary carries it as an rpath.
case $guest in
  freebsd) rustflags='-C link-arg=-Wl,-rpath,/usr/local/lib' ;;
  netbsd) rustflags='-C link-arg=-Wl,-rpath,/usr/pkg/lib' ;;
  *) rustflags='' ;;
esac
# One HTTP/2 connection carrying every crate download stalls the guest's
# virtio-net on FreeBSD; separate connections with retries get through.
# A guest that hangs mid-build would otherwise hold the job until its own
# timeout; forty minutes is over twice the slowest build seen.
# The crate registry lives on the build disk too: the stock root
# filesystems have under a gigabyte to spare.
if ! timeout "${BSD_BUILD_TIMEOUT:-40m}" "$bsdkrun" exec "$id" sh -c "cd /build/rocksky/playerd && CARGO_HOME=/build/cargo CARGO_HTTP_MULTIPLEXING=false CARGO_NET_RETRY=10 RUSTFLAGS='$rustflags' CARGO_TARGET_DIR=/build/target CARGO_PROFILE_RELEASE_STRIP=symbols cargo build --release -j $cpus"; then
  log "the build did not finish; host has $(df -h "$work" | awk 'NR==2 {print $4}') free; the console ends with:"
  "$bsdkrun" logs "$id" 2>/dev/null | tail -30 >&2
  exit 1
fi
"$bsdkrun" exec "$id" sh -c '/build/target/release/playerd --version && file /build/target/release/playerd'

mkdir -p "$(dirname "$out")"
"$bsdkrun" cp "$id:/build/target/release/playerd" "$out"
chmod +x "$out"
log "wrote $out"
