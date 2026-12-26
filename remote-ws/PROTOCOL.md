# Rocksky Remote-Control WebSocket Protocol

This document specifies the WebSocket protocol that powers Rocksky's remote
playback control — the same protocol the Rocksky CLI, the Rockbox companion, and
the web/mobile miniplayers speak. With it you can build:

- a **player device** — a controllable player (like the Rocksky CLI) that
  advertises what it's playing and obeys play/pause/next/seek/queue commands, or
- a **controller** — a remote UI that lists a user's players, shows what each is
  playing, and sends commands to them.

It's a plain-JSON protocol over a single WebSocket. No framework envelopes, no
codegen — anything that can open a WebSocket and parse JSON can implement it.

- **Endpoint:** `wss://api.rocksky.app/ws`
- **Server:** the `remote-ws` service (Elixir/Phoenix + Bandit); see this repo.

---

## 1. Concepts

### Identity & scoping

Every message carries a Rocksky **access token** (a JWT — get one from
`rocksky login` or the Access Tokens screen). The server resolves it to your
AT-Protocol **DID** and scopes everything to that user: you can only see and
control **your own** devices. There is no cross-user access.

### Devices

Each open connection that `register`s becomes a **device** with a server-assigned
`deviceId` (a UUID). "Devices" include both players (CLI, Rockbox) and
controllers (the web/mobile miniplayers) — anything that registers. A device that
never pushes a `track` is treated as a controller and is hidden from other
clients' device lists.

### The primary device

A user can have several players streaming at once. But the **public profile
now-playing and scrobble** are inherently one stream, so they are driven only by
the **primary device**:

- A controller selects it with `set_primary`; the server broadcasts
  `primary_changed` so every client converges on it.
- If none is selected (or the selected one disconnects), the server
  auto-adopts a lone player — so a headless player still scrobbles with zero UI.

Non-primary players are still listed, mirrored, and controllable — they just
don't touch the profile.

---

## 2. Connection lifecycle

```
client                          server
  │  (open WebSocket) ───────────▶│
  │  {"type":"register",...} ─────▶│
  │◀───── {"status":"registered","deviceId":"…"}
  │◀───── {"type":"devices", …}          (snapshot of current players)
  │                                │
  │  … push state / send commands / receive broadcasts …
  │                                │
  │  "ping"  ────────────────────▶│   (heartbeat, raw text)
  │◀───────────────────  "pong"    │
```

1. **Open** the WebSocket to `wss://api.rocksky.app/ws`.
2. **Register** (see §4.1). The server replies with your `deviceId`, then a
   `devices` snapshot.
3. **Heartbeat.** Send the literal string `"ping"` every ~10s; the server replies
   `"pong"`. This keeps the socket alive — the server times out an idle socket
   after ~60s.
4. **Reconnect.** If the socket closes (network blip, background throttling,
   idle timeout), reconnect and re-`register`. The server re-sends the `devices`
   snapshot so you resync immediately.

> **Heartbeat note:** some existing clients also send
> `{"type":"heartbeat","token":"…"}`; the server ignores it (only the raw
> `"ping"` yields `"pong"`). Prefer `"ping"`.

---

## 3. Message envelope

All non-heartbeat frames are JSON objects with a `type` field. Client→server
frames carry `token`. There are four client→server types (`register`, `command`,
`set_primary`, `message`) and several server→client types (below).

---

## 4. Client → server messages

### 4.1 `register`

Announce this connection as a device.

```json
{ "type": "register", "clientName": "My Player", "token": "<jwt>" }
```

- `clientName` — the human label shown in the miniplayer's device picker
  (e.g. "Rocksky CLI", "Living Room").

**Reply:** `{ "status": "registered", "deviceId": "<uuid>" }`, immediately
followed by a `devices` snapshot (§5.1).

> **Capture your `deviceId` ONLY from this reply** (the frame with
> `status: "registered"`). Do **not** read `deviceId` from other frames — the
> `device_registered` broadcast (§5.2) carries *another* device's id, and
> capturing it will make your pushes look like they came from that device.

### 4.2 `message` — push now-playing / status / queue (player devices)

Wrap a state payload. `data.type` is one of `track`, `status`, `queue`, `command_error`.

```json
{ "type": "message", "device_id": "<your deviceId>", "token": "<jwt>",
  "data": { "type": "track", … } }
```

The server enriches `data` (album art, URIs, like status…), then broadcasts it to
all of the user's devices as a `message` (§5.4).

> The server routes/tags broadcasts by the **connection's** registered
> `deviceId`, not the `device_id` in your payload — so a wrong value can't
> misroute commands. Still, send your own `deviceId` for clarity.

**`track`** — the current track. Push on track change, and re-push every few
seconds so controllers can reconcile elapsed time.

```json
{ "type": "track",
  "title": "Song title",
  "artist": "Artist",
  "album": "Album",
  "album_artist": "Album artist",
  "length": 214000,        // total duration, ms
  "elapsed": 42000,        // current position, ms
  "duration_ms": 214000,   // = length (either is accepted)
  "album_art": "https://…",
  "is_playing": true,
  "codec": "flac",         // optional: audio codec/container, when the player knows it
  "sample_rate": 44100,    // optional: audio sample rate in Hz
  "shuffle": false,        // optional: queue shuffle state
  "repeat": "off",         // optional: "off" | "all" | "one"
  "volume": 0.8,           // optional: 0.0–1.0
  "device_name": "My Player"   // optional; lets clients label the source even
}                              // before the server's device_name is known
```

`codec` and `sample_rate` are passed through verbatim on the broadcast;
controller UIs (the web/mobile miniplayers) render them as audio-format badges.

`shuffle`, `repeat` and `volume` report the player's own transport state so a
controller can render the toggles in the right position. **Omit a field you have
no control for** — that is how a controller tells "this player has no shuffle"
from "shuffle is off", and it hides the control rather than showing it wrong.

Fields the server fills in on the broadcast (you don't send them): `album_art`
(canonical, from the library), `song_uri`, `album_uri`, `artist_uri`, `liked`,
`sha256`, `duration_ms`.

**`status`** — transport state.

```json
{ "type": "status", "status": 1 }
```

`status`: `0` = stopped, `1` = playing, `2` = paused (`3` is also treated as
paused). Send `1`/`2` on play/pause, `0` on stop.

**`queue`** — the playback queue + current index. Push on queue change / track
advance.

```json
{ "type": "queue", "index": 2,
  "queue": [
    { "uploadId": "", "trackId": "abc",
      "title": "…", "artist": "…", "album": "…", "album_artist": "…",
      "album_art": "https://…", "duration": 214000,
      "song_uri": "at://…", "album_uri": "at://…", "track_number": 3 }
  ] }
```

The server enriches each item's `album_art` from the library where possible.

### 4.3 `command` — control a device (controllers)

```json
{ "type": "command", "action": "pause", "target": "<deviceId>", "token": "<jwt>" }
```

- `target` (optional) — send only to that device. Omit to broadcast to **all**
  the user's devices. If a supplied target is disconnected, unknown, malformed,
  or belongs to another user, the command is dropped; it never falls back to a
  broadcast. UI transport controls should always include the selected device ID.
- `args` (optional) — action-specific (see §6).

The server relays `{ "type": "command", "action": …, "args": … }` to the
target(s). `args` is omitted when absent.

### 4.4 `set_primary` — choose the scrobble/profile source (controllers)

```json
{ "type": "set_primary", "device_id": "<deviceId>", "token": "<jwt>" }
```

The server records the primary, broadcasts `primary_changed`, and re-points the
profile now-playing at that device's current track.

---

## 5. Server → client messages

### 5.1 `devices` — snapshot (sent to you right after you register)

```json
{ "type": "devices", "primary_device": "<deviceId|null>",
  "devices": [
    { "device_id": "<deviceId>", "name": "Rocksky CLI",
      "now_playing": { …enriched track… },
      "queue": { "index": 2, "queue": [ … ] } } ] }
```

Only players that have streamed a track appear (controllers are excluded).

### 5.2 `device_registered` — a new device joined (to the user's other devices)

```json
{ "type": "device_registered", "deviceId": "<deviceId>", "clientName": "…" }
```

> Informational. **Never** capture this `deviceId` as your own (see §4.1).

### 5.3 `device_unregistered` — a device left

```json
{ "type": "device_unregistered", "device_id": "<deviceId>" }
```

### 5.4 `message` — a device's enriched state (broadcast to all the user's devices)

```json
{ "type": "message", "device_id": "<source deviceId>",
  "device_name": "Rocksky CLI", "data": { "type": "track" | "status" | "queue", … } }
```

This is the enriched, broadcast form of §4.2 — controllers render it; a pure
player can ignore it (including the echo of its own pushes).

### 5.5 `primary_changed`

```json
{ "type": "primary_changed", "device_id": "<deviceId>" }
```

The primary device changed (via `set_primary`, or auto-adopt). Controllers
should converge their "active device" on it.

### 5.6 `command` — a relayed control command (delivered to player devices)

```json
{ "type": "command", "action": "seek", "args": { "position": 42000 } }
```

Player devices execute these (see §6).

---

## 6. Commands (what a player device must handle)

| `action`         | `args`                                                                                             | Meaning                                                                  |
| ---------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `play`           | —                                                                                                  | Resume                                                                   |
| `pause`          | —                                                                                                  | Pause                                                                    |
| `next`           | —                                                                                                  | Next track                                                               |
| `previous`       | —                                                                                                  | Previous track                                                           |
| `seek`           | `{ "position": <ms> }`                                                                             | Seek to position                                                         |
| `queue_jump`     | `{ "index": <n> }`                                                                                 | Jump to queue index                                                      |
| `queue_remove`   | `{ "index": <n> }`                                                                                 | Remove queue item                                                        |
| `queue_move`     | `{ "from": <n>, "to": <n> }`                                                                       | Move queue item `from` so it ends up at index `to` (arrayMove semantics) |
| `enqueue`        | `{ "tracks": [descriptor…], "mode": "now"\|"next"\|"last", "shuffle"?: bool, "startIndex"?: <n> }` | Play / play-next / append tracks (an album or a single track)            |
| `shuffle`        | `{ "enabled": bool }`                                                                              | Turn queue shuffle on/off                                                |
| `repeat`         | `{ "mode": "off"\|"all"\|"one" }`                                                                  | Set queue repeat mode                                                    |
| `volume`         | `{ "volume": 0.0–1.0 }`                                                                            | Set output volume                                                        |
| `audio_settings` | a partial settings document — see §6.1                                                             | Apply DSP settings                                                       |

An `enqueue` **descriptor** is a track the controller resolved for you:

```json
{ "trackId": "abc", "uploadId": "",
  "title": "…", "artist": "…", "album": "…", "album_artist": "…",
  "album_art": "https://…", "duration": 214000,
  "song_uri": "at://…", "album_uri": "at://…" }
```

Stream it via `uploadId` (Rocksky uploads) or `trackId` (Navidrome/Subsonic id),
whichever is present.

After executing any command, push fresh `track` / `status` / `queue` state so all
clients update promptly.

**Extension actions.** The server forwards any `action` to its target without a
whitelist, and broadcasts a device's `command_error` frames verbatim, so a
device and a controller can agree on actions outside this table. The Rocksky DJ
remote engine uses `dj.offer` / `dj.ice` / `dj.close` commands answered by
`command_error` frames with `action: "dj.signal"` to exchange WebRTC
signalling; see [`playerd/DJ-PROTOCOL.md`](../playerd/DJ-PROTOCOL.md). A player
ignores actions it does not implement, and a controller treats a `command_error`
whose action contains a dot as an extension frame rather than an error.

### 6.1 `audio_settings` — DSP

One command carries the whole DSP surface as a **partial document**: every
section, and every field inside it, is optional.

```json
{ "type": "command", "action": "audio_settings", "args": {
  "equalizer": { "enabled": true, "precut": -60,
                 "bands": [{ "frequency": 32, "gain": 30, "q": 7 }] },
  "tone":      { "bass": 0, "treble": 0, "bassCutoff": 200, "trebleCutoff": 3500,
                 "balance": 0, "channels": "stereo", "stereoWidth": 100 },
  "crossfade": { "mode": "off", "fadeInDelay": 0, "fadeInDuration": 0,
                 "fadeOutDelay": 0, "fadeOutDuration": 0,
                 "fadeOutMixMode": "crossfade" },
  "replayGain":{ "mode": "off", "preamp": 0, "preventClipping": true },
  "crossfeed": { "mode": "off", "directGain": -15, "crossGain": -60,
                 "highFrequencyGain": -30, "cutoff": 700 },
  "compressor":{ "threshold": 0, "makeup": 0, "ratio": 4, "knee": 1,
                 "attack": 5, "release": 500 },
  "surround":  { "delay": 0, "balance": 0, "fx1": 0, "fx2": 0 },
  "pbe":       { "strength": 0, "precut": 0 }
} }
```

**A player applies the sections its engine implements and ignores the rest.** It
must not error on a section it doesn't know — that is what lets a newer
controller talk to an older player, and a settings UI send one document to every
device without asking what each supports. An absent section means "leave alone",
so a controller changing only the EQ sends only `equalizer`.

Enumerated values: `channels` is `stereo` | `mono` | `custom` | `monoLeft` |
`monoRight` | `karaoke` | `swap`; `crossfade.mode` is `off` | `enabled` |
`shuffle` | `albumChange` | `trackChange` | `auto`; `fadeOutMixMode` is
`crossfade` | `mix`; `replayGain.mode` is `off` | `track` | `album` |
`trackIfShuffling`; `crossfeed.mode` is `off` | `meier` | `custom`. Treat an
unknown value as the `off`/default member rather than rejecting the document.

#### `crossfade.mode: "auto"` — Auto DJ

`auto` asks the player to derive each transition from the audio itself rather
than from fixed times: analyse the outgoing and incoming tracks, and place the
fade so it ends where the music ends instead of running through the silence
after it. `fadeOutDuration` (or `fadeInDuration`) carries the desired
music-over-music overlap in ms; the delay fields are ignored, since the player
computes them per transition.

This is deliberately a *mode* and not a new action: a player that has never
heard of Auto DJ reads an unknown enum value, falls back to `off` per the rule
above, and keeps playing. `playerd` implements it; other players may not.

Units are the same as the `app.rocksky.rockbox.audio.settings` record, so a
settings UI can put its saved document straight on the wire:

| field                          | unit                          |
| ------------------------------ | ----------------------------- |
| EQ `gain`, `precut`            | tenths of a dB (`precut` ≤ 0) |
| EQ `q`                         | Q × 10                        |
| EQ `frequency`                 | Hz                            |
| `bass`, `treble`               | whole dB                      |
| `bassCutoff`, `trebleCutoff`   | Hz                            |
| crossfade fade times           | milliseconds                  |
| `balance`, `stereoWidth`       | percent                       |
| ReplayGain `preamp`            | tenths of a dB                |
| crossfeed gains                | tenths of a dB                |
| `cutoff`                       | Hz                            |
| compressor `attack`, `release` | milliseconds                  |
| surround `delay`               | milliseconds                  |

EQ `bands` is positional — index 0 is the lowest band. Band centre frequencies
are the fixed rockbox band table keyed by index, so a player should trust the
index over a `frequency` that may have been persisted from an older table.

---

## 7. NATS side effects (informational)

For the **primary** device only, the server publishes to NATS as a side effect —
this is what drives the user's public profile now-playing and scrobbling. SDK
clients don't interact with NATS; it's noted for completeness.

- `rocksky.song.changed` — `{ did, track: { name, artist, album, albumCoverUrl, duration_ms, source } }`
- `rocksky.song.stopped` — `{ did }` (debounced 15s so a pause/resume doesn't churn)

---

## 8. Implementer checklist

Building a **player device**? Make sure you:

- [ ] Register with a descriptive `clientName`.
- [ ] Capture `deviceId` **only** from the `status:"registered"` reply.
- [ ] Push `track` on change + periodically (~every 4s) with fresh `elapsed`.
- [ ] Push `status` on play/pause/stop transitions.
- [ ] Push `queue` on queue change (optional but enables the remote queue UI).
- [ ] Handle every command in §6 (at minimum play/pause/next/previous/seek).
- [ ] Ignore commands and `audio_settings` sections you don't implement — never
      error on them. Report `shuffle`/`repeat`/`volume` in `track` only for the
      controls you actually have.
- [ ] Send `"ping"` every ~10s; auto-reconnect (with re-register) on close.
- [ ] Ignore `message` echoes of your own pushes and other devices' broadcasts.

Building a **controller**? You:

- [ ] Register (any `clientName`); you'll be excluded from device lists until you
      push a track (which controllers don't).
- [ ] Seed your device list from the `devices` snapshot, then keep it live with
      `message` (track/status/queue), `device_unregistered`, and
      `primary_changed`.
- [ ] Send `command` (optionally `target`ed) and `set_primary`.
- [ ] Show shuffle/repeat/volume only when the device reports them, and send the
      whole `audio_settings` document without probing what the device supports.
- [ ] Reconnect + re-register on close to resync.

---

## 9. Reference implementations

### In the SDKs (both roles, batteries included)

The protocol is implemented once in the Rust core and reused across every SDK,
so you don't have to speak raw JSON — use `RemotePlayer` / `RemoteController`:

- **Rust:** `crates/rocksky-sdk` (`remote_player.rs`, `remote_controller.rs`;
  feature `remote-player`) — example `crates/rocksky-sdk/examples/remote_control.rs`
- **TypeScript:** `sdk/typescript/src/remote-player.ts`, `remote-controller.ts`
- **Go:** `sdk/go/rocksky/remoteplayer.go`, `remotecontroller.go`
- **Python / Kotlin:** the UniFFI bindings (`RemotePlayer`, `RemoteController`)
- **Ruby / Clojure:** the C-ABI bindings
- **Erlang / Elixir / Gleam:** the Rustler NIF bindings

The **poll model** is uniform across the FFI SDKs: call the blocking
`next_command()` (player) / `next_event()` (controller) in a loop on a background
thread. The Rust, TS, and Go SDKs also offer a handler/callback style.

### In the apps

- **TypeScript** (player): `apps/cli/src/tui/rockskyWs.ts`
- **Rust** (player): `crates/connect/src/websocket.rs`, `~/…/rockbox-zig/crates/rocksky/src/lib.rs`
- **Web controller:** `apps/web/src/components/StickyPlayer/StickyPlayerWithData.tsx`
- **Mobile controller:** `apps/web-mobile/src/components/MiniPlayer/index.tsx`
- **Server:** `remote-ws/` (see `README.md` for the module map)

### Direct audio URLs and target validation

An enqueue descriptor may carry `url` with an HTTP(S) audio URL instead of an
`uploadId` or `trackId`. Controllers resolve library references to URLs but do not
use their own network reachability as proof that a player can play them. The
selected target fetches the URL, follows bounded redirects, checks HTTP status,
and decodes audio before changing its queue. Connection/DNS failures, unreachable
IPs, timeouts, HTTP errors, and unsupported media reject the batch without
changing playback. Targets extract and cache available tags and embedded artwork.
Queue pushes preserve the `url` field.

A target reports rejection through a device message:

```json
{"type":"command_error","action":"enqueue","message":"The audio host/IP is unreachable from this player"}
```

The relay attaches the registered target's device ID and broadcasts the error to
its account's controllers without changing playback status. Sending an enqueue
request is not an acceptance acknowledgment; the target's resulting queue confirms
acceptance. This extension requires a player version that supports direct URLs.
