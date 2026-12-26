# The Rocksky DJ remote-engine protocol

Rocksky DJ is the two-deck console in the web and desktop library. By default
it mixes in the browser with Web Audio. With this protocol the console keeps
its screen, knobs and Auto DJ, and hands the audio to a `playerd`: the daemon
decodes the tracks, runs the decks, EQ, effects, crossfader and headphone cue,
and plays through its own sound card. The console becomes a low-latency remote
control with live telemetry.

This document describes the wire protocol, the signalling that sets it up and
the audio engine behind it. The regular player protocol in
[`remote-ws/PROTOCOL.md`](../remote-ws/PROTOCOL.md) is untouched: a playerd
with the DJ engine is still an ordinary player device.

- [Overview](#overview)
- [Transport](#transport)
- [Signalling](#signalling)
  - [Loopback: a playerd on the same machine](#loopback-a-playerd-on-the-same-machine)
  - [Relay: any playerd on the account](#relay-any-playerd-on-the-account)
  - [A browser as the engine](#a-browser-as-the-engine)
- [Session lifecycle](#session-lifecycle)
- [Messages](#messages)
  - [Commands, console to engine](#commands-console-to-engine)
  - [Events, engine to console](#events-engine-to-console)
  - [State](#state)
- [Loading a track](#loading-a-track)
- [The engine](#the-engine)
- [Latency](#latency)
- [Configuration](#configuration)
- [Source map](#source-map)

## Overview

```mermaid
flowchart LR
    subgraph Browser["Rocksky DJ console (web or desktop)"]
        UI["Console UI<br/>decks, mixer, waveforms"]
        ENG["DjEngine<br/>queue, Auto DJ, transitions"]
        RS["RemoteDjSession<br/>msgpack over data channels"]
        UI --> ENG --> RS
    end

    subgraph Daemon["playerd"]
        SVC["DjService<br/>sessions, loads, telemetry"]
        MIX["Engine thread (cpal)<br/>deck A · deck B · mixer"]
        CUE["Cue stream<br/>second output device"]
        SVC --> MIX --> CUE
    end

    RS <-- "ctl: reliable, ordered" --> SVC
    RS <-- "rt: unreliable, unordered" --> SVC
    MIX --> OUT(("Speakers"))
    CUE --> HP(("Headphones"))

    SIG{{"Signalling<br/>loopback HTTP or Rocksky relay"}}
    RS -. "offer / answer / ICE" .-> SIG -.-> SVC
```

Three ideas carry the design:

1. **The console stays the brain.** Queue, Auto DJ ordering and the mix
   planner do not move. The engine exposes decks and a mixer; the console
   drives them exactly as it drives its own Web Audio graph. One code path,
   two backends.
2. **Two channels, two guarantees.** Commands that must land go on a
   reliable channel. Knob moves and telemetry, where only the latest value
   matters, go on a lossy one so a dropped datagram never queues behind a
   retransmit.
3. **The engine is the state.** Every change the engine makes is pushed back
   as a full `state` snapshot; the console mirrors it. Playhead positions and
   meters come 30 times a second and are extrapolated between frames.

## Transport

WebRTC data channels, binary [MessagePack](https://msgpack.org) payloads. The
console is always the offerer and opens both channels:

| Channel | `ordered` | `maxRetransmits` | Carries                                                        |
| ------- | --------- | ---------------- | -------------------------------------------------------------- |
| `ctl`   | true      | default          | `hello`, transport and cue commands, `load`, `state`, `peaks`  |
| `rt`    | false     | 0                | `eq`, `gain`, `filter`, `fader`, `pitch`, `scrub`, `crossfader`, `master`, `ping` from the console; `frame` and `pong` from the engine |

Every message is a map with a string tag `t`. Deck ids are `"a"` and
`"b"`, positions are seconds, EQ bands are `[high, mid, low]` as on the
console, knobs run `-1..1` and faders `0..1`.

Before `rt` opens the console sends its lossy traffic on `ctl`, so a session
works, just less smoothly, on a path where only one channel came up.

## Signalling

The offer and answer need a path between the console and the daemon before
the data channels exist. Two paths are supported and the console picks one
from the engine selector in its settings.

### Loopback: a playerd on the same machine

The daemon serves a small HTTP endpoint on `127.0.0.1:18200`. The console
probes `GET /dj` to list it as "playerd (this computer)" and posts its offer
there. The answer comes back complete, with every ICE candidate inlined, so
one round trip is enough.

```mermaid
sequenceDiagram
    participant C as Console
    participant P as playerd (:18200)
    C->>P: GET /dj
    P-->>C: { name, protocol: 1 }
    C->>C: createOffer, gather candidates
    C->>P: POST /dj/offer { session, sdp }
    P->>P: answer, wait for gathering
    P-->>C: { sdp }
    C->>P: data channels open (ctl, rt)
    C->>P: hello
    P-->>C: welcome, state, peaks
```

### Relay: any playerd on the account

For a daemon elsewhere the offer travels through the Rocksky relay the
miniplayer already uses. The relay forwards any `command` action to its
target untouched and broadcasts a device's `command_error` frames verbatim,
so the DJ signalling rides those two frames without a server change. ICE
trickles both ways.

```mermaid
sequenceDiagram
    participant C as Console (RemoteController)
    participant R as Relay (remote-ws)
    participant P as playerd (RemotePlayer)
    C->>R: command dj.offer { session, sdp } → target device
    R->>P: command dj.offer
    P->>P: answer, start gathering
    P->>R: command_error action=dj.signal { session, kind: "answer", sdp }
    R->>C: custom dj.signal
    par trickle ICE
        C->>R: command dj.ice { session, candidate }
        R->>P: command dj.ice
        P->>R: command_error dj.signal { kind: "ice", candidate }
        R->>C: custom dj.signal
    end
    C->>P: data channels open (peer to peer or via STUN)
    C->>P: hello
    P-->>C: welcome, state, peaks
    C->>R: command dj.close { session } (on leave)
```

How the SDKs carry it:

- **Rust** (`rocksky-sdk`, `remote-player` feature): the typed
  `RemoteCommand` enum is unchanged. Actions it does not know arrive through
  `RemotePlayer::next_custom()` as `RemoteCustomCommand { action, args }`,
  and `RemotePlayer::signal(action, payload)` emits
  `{ "type": "command_error", "action": action, "message": "", "payload": … }`.
- **TypeScript** (`@rocksky/sdk`): a `command_error` whose action contains
  a dot is delivered to the `custom` event instead of `commandError`, so it
  never shows as a player error toast.

Signal payloads, all keyed by the console's `session` id:

| Direction          | Action      | Payload                                                      |
| ------------------ | ----------- | ------------------------------------------------------------ |
| console → daemon   | `dj.offer`  | `{ session, sdp }`                                           |
| console → daemon   | `dj.ice`    | `{ session, candidate: RTCIceCandidateInit }`                |
| console → daemon   | `dj.close`  | `{ session }`                                                |
| daemon → console   | `dj.signal` | `{ session, kind: "answer", sdp }`                           |
| daemon → console   | `dj.signal` | `{ session, kind: "ice", candidate }`                        |
| daemon → console   | `dj.signal` | `{ session, kind: "error", message }`                        |

### A browser as the engine

Any web or desktop console on the account can serve as the engine for
another one, over the same relay route. The hosting browser wraps its own
Web Audio engine in a `DjHost` that answers `dj.offer` exactly as playerd
does, and announces itself every 5 s with a session-less
`dj.signal { kind: "present", name, ready }` frame, which the relay
broadcasts to the account's clients. Consoles keep a list of hosts seen in
the last 16 s and show the ready ones under "Audio engine" as
"Chrome on macOS (browser)" and the like; opening that list also sends an
untargeted `dj.probe` command so every host announces at once. A host is
`ready` once its console has been opened there (the audio graph needs a
user gesture) and while it is not itself driving a remote engine.

```mermaid
sequenceDiagram
    participant A as Console A (controller)
    participant R as Relay
    participant B as Console B (DjHost)
    B->>R: command_error dj.signal { kind: "present", name, ready } (every 5 s)
    R->>A: custom dj.signal → listed as "Chrome on macOS (browser)"
    A->>R: command dj.offer { session, sdp } → B's device id
    R->>B: command dj.offer
    B->>R: command_error dj.signal { session, kind: "answer", sdp }
    R->>A: custom dj.signal
    A->>B: data channels (LAN host candidates, else STUN)
    A->>B: hello · load · play · eq …
    B-->>A: welcome · state · peaks · frame
```

On the host, commands map one to one onto the local deck and mixer methods,
so the host's own console keeps mirroring what the remote console does. The
host picks headphone outputs by label, since device ids are per browser.

## Session lifecycle

```mermaid
stateDiagram-v2
    [*] --> connecting: engine selected
    connecting --> connected: ctl open, hello sent
    connecting --> failed: no answer / ICE failed / timeout
    connected --> closed: console picks "This browser"
    connected --> failed: peer connection lost
    failed --> connecting: Retry
    closed --> [*]
```

- `connecting`: the browser's decks are paused and become mirrors; the
  console shows "Connecting to …".
- `connected`: `hello` is answered by `welcome` (engine name, sample rate),
  the current `state`, and `peaks` for any deck that already holds a track.
  A `ping` goes out every 2 s to keep a smoothed round-trip estimate the
  settings panel shows next to the engine name.
- Leaving the session, or losing it, resets the browser decks to empty. The
  session belongs to the engine singleton, not to the console panel, so
  closing the console or navigating within the library keeps the mix
  running on the daemon.

## Messages

### Commands, console to engine

All commands except `hello`, `ping`, `crossfader`, `master`,
`headphone_device` and `master_mode` carry `deck: "a" | "b"`.

| `t`               | Fields                                   | Effect                                                      |
| ----------------- | ---------------------------------------- | ----------------------------------------------------------- |
| `hello`           | `v`                                      | Protocol version; answered by `welcome`, `state`, `peaks`   |
| `ping`            | `sent`                                   | Echoed as `pong` with the engine clock                      |
| `load`            | `track` (see [Loading a track](#loading-a-track)) | Fetch, decode, analyse and arm the deck            |
| `unload`          |                                          | Empty the deck                                              |
| `play` / `pause` / `toggle` |                                | Transport                                                   |
| `cue_press` / `cue_release` |                                | Pioneer-style CUE: back to cue, preview while held, or set  |
| `seek`            | `seconds`                                |                                                             |
| `pitch`           | `percent`                                | ±16 %, clears sync                                          |
| `bend`            | `direction` -1 / 0 / 1                   | Temporary ±6 % while held                                   |
| `scrub`           | `rate` or null                           | Jog wheel velocity in multiples of 1×; null releases        |
| `backspin`        |                                          | Reverse ramp over 0.9 s, then pause                         |
| `hotcue`          | `index` 0–7                              | Set when empty, jump and play otherwise                     |
| `hotcue_clear`    | `index`                                  |                                                             |
| `loop_toggle`     |                                          | Beat-quantised loop of `loopBeats`                          |
| `loop_resize`     | `double`                                 | Halve or double, keeping the loop start                     |
| `jump_cycle`      |                                          | Next beat-jump size (1, 2, 4, 8, 16, 32)                    |
| `beat_jump`       | `direction`                              |                                                             |
| `downbeat_here`   |                                          | Re-anchor the beat grid on the playhead                     |
| `sync`            | `on`                                     | Match the master tempo and line the beats up                |
| `keylock`         | `on`                                     | Pitch stays put while tempo moves                           |
| `fx`              | `kind`, `on`, `amount`, `param`          | `echo`, `reverb`, `flanger`, `phaser`, `filter`, `crush`    |
| `eq`              | `band` 0–2, `value` -1..1                |                                                             |
| `kill`            | `band`, `on`                             |                                                             |
| `gain`            | `value` -1..1                            | Trim, ±12 dB                                                |
| `filter`          | `value` -1..1                            | Low-pass left of centre, high-pass right                    |
| `fader`           | `value` 0..1                             |                                                             |
| `headphones`      | `on`                                     | Send this deck to the cue bus                               |
| `headphone_device`| `name` or null                           | Open or close the cue output                                |
| `crossfader`      | `value` 0..1                             | Constant power                                              |
| `master`          | `value` 0..1                             |                                                             |
| `master_mode`     | `mode` "auto" \| "manual", `bpm`         | What `sync` targets                                         |

### Events, engine to console

| `t`       | Fields                                                   | Channel | When                                        |
| --------- | -------------------------------------------------------- | ------- | ------------------------------------------- |
| `welcome` | `v`, `name`, `sampleRate`                                | ctl     | After `hello`                               |
| `state`   | `state` (below)                                          | ctl     | After `hello` and whenever the state changes |
| `peaks`   | `deck`, `sampleRate`, `total`, `offset`, `bins` (bytes)  | ctl     | After a load, in 16 KB slices               |
| `frame`   | `clock`, `a`, `b` (`pos`, `playing`, `rate`, `levels`), `master` | rt | 30 Hz while a console is connected     |
| `pong`    | `sent`, `clock`                                          | same as the ping |                                     |
| `error`   | `message`                                                | ctl     | A load or device failure worth showing      |

`peaks` is one byte per 256 frames of the track, the maximum absolute sample
in that window, so the console draws the same overview and zoomed waveforms
it draws for a local track.

### State

```text
state
├── a, b                      DeckState
│   ├── track                 TrackRef or null
│   ├── loading, error        progress of the last load
│   ├── duration, playing, pitch, bpm, key, beatOffset
│   ├── sync, keylock
│   ├── cue, hotcues[8]
│   ├── loop { start, end, beats }, loopBeats, jumpBeats
│   ├── gain, eq[3], kills[3], filter, fader
│   ├── fx { kind, on, amount, param }
│   ├── headphones
│   └── replayGain                dB applied from the file's tags, null when untagged
└── mixer
    ├── crossfader, master, masterBpm
    ├── masterMode, masterManualBpm
    └── headphoneDevice, headphoneDevices[]
```

The console applies a snapshot wholesale, keeping only what the engine does
not own: its own track objects when the ids match, so album art and library
ids survive, and the local `loadedAt` stamp Auto DJ uses to pick a free
deck. A deck that was playing and stops within three quarters of a second of
its end is reported to Auto DJ as ended, which is how a programme carries on
when a track runs out before a mix.

## Loading a track

```mermaid
sequenceDiagram
    participant C as Console
    participant S as DjService
    participant W as Blocking worker
    participant E as Engine thread
    C->>S: load { deck: "a", track }
    S->>E: LoadStarted (deck cleared, loading: true)
    E-->>C: state
    S->>W: fetch, decode, analyse
    Note over W: console's stream URL first,<br/>then uploadId / trackId through the resolver
    Note over W: symphonia, else Rockbox codecs<br/>(WavPack, TTA, APE, Musepack, Opus…)
    Note over W: peaks · beat offset · tempo when the library has none · ReplayGain tags
    W->>E: Loaded (pcm, bpm, beatOffset)
    E-->>C: state (duration, bpm, loading: false)
    S-->>C: peaks (sliced)
```

A `TrackRef` is `{ id, url, uploadId, trackId, title, artist, album, art,
duration, key, bpm }`. The daemon fetches `url` directly when it is an
HTTP(S) stream URL the console could have played itself, and otherwise mints
its own from `uploadId` (Rocksky uploads) or `trackId` (Navidrome). A newer
`load` for the same deck cancels the result of an older one.

## The engine

```mermaid
flowchart LR
    subgraph DeckA["Deck A"]
        RA["reader<br/>signed fractional rate<br/>loops · ramp · keylock OLA"] --> TA["trim"] --> QA["EQ<br/>bells + shelves → LR4 isolator"] --> FA["sweep filter"] --> XA["effect"] --> VA["fader"]
    end
    subgraph DeckB["Deck B"]
        RB["reader"] --> TB["trim"] --> QB["EQ"] --> FB["sweep filter"] --> XB["effect"] --> VB["fader"]
    end
    XA -. "cue send" .-> CUE["cue bus → CueRing → headphone stream"]
    XB -. "cue send" .-> CUE
    VA --> CF["crossfader<br/>constant power"]
    VB --> CF
    CF --> MG["master"] --> LIM["peak limiter<br/>0.95 ceiling, 100 ms release"] --> OUT(("output"))
```

- **One audio thread.** The default output opens at 256 frames when the
  device allows it. Commands are applied at block boundaries, every control
  glides over about 15 ms, and telemetry leaves through atomics so the
  service never touches the audio thread.
- **Decks** read decoded stereo at the file's own rate with a fractional
  step, so a 96 kHz file on a 48 kHz output needs no resampler. Every
  engine, playerd and browser alike, applies the track's ReplayGain from
  the file's tags by default, folded into the trim and held back so the
  tagged peak cannot clip; `replayGain` in the deck state says what was
  applied. Loops wrap
  sample-accurately. Keylock is granular overlap-add with 1024-frame hops
  under a Hann window, the same algorithm as the browser's worklet.
- **EQ** is the browser console's circuit ported to biquads: per band a wide
  boost bell and a cut shelf or bell, then a Linkwitz-Riley 4th-order
  isolator whose band ratio fades to zero below the knob's −12 dB point, so
  the stop is a true kill.
- **Effects** keep the browser's kinds, ranges and wet/dry law: echo with a
  filtered feedback path, a comb and all-pass reverb with a decay time, a
  flanger and a four-stage phaser on sine LFOs, a resonant sweep filter and
  a bit crusher.
- **Headphone cue** taps each deck after its effect and before its fader.
  The sum is pushed into a bounded ring that a second cpal stream drains,
  resampling linearly when that device runs at another rate, so the main
  output never waits on the headphone device.
- **Master tempo** is the deck the crossfader and faders favour, or the
  manual value when the console sets it; `sync` matches tempo to it and,
  when both decks run, nudges the beat phase into line.

## Latency

Measured on a laptop over loopback with the console in headless Chrome:

| Path                                        | Typical |
| ------------------------------------------- | ------- |
| Data-channel round trip (`ping` → `pong`)   | 6–12 ms |
| `play` to the first frame reporting playing | 44 ms   |
| `pause` acknowledged                        | 23 ms   |
| `fx` acknowledged in state                  | 9 ms    |
| 7 MB WAV fetched, decoded and analysed      | 0.9 s   |

The acknowledgement figures include up to one 33 ms telemetry interval. The
audio itself reacts within one output block of the command landing.

## Configuration

```toml
[dj]
enabled = true
bind = "127.0.0.1"                           # loopback signalling; port 0 disables it
port = 18200
ice_servers = ["stun:stun.l.google.com:19302"]
```

The engine opens its output lazily, on the first console that connects, so
a daemon nobody DJs on costs nothing. Playing a set on the DJ engine does
not stop the daemon's regular queue; the two are independent players that
happen to share a sound card.

With the daemon's `[hls]` broadcast enabled, the DJ mix has priority on the
live stream: whenever a deck plays or is scrubbed, the master output (after
the limiter, before volume) is resampled to the stream rate and pushed into
the HLS tap, and the regular player's capture is refused meanwhile. The
hold lasts 1.5 s past the last deck stopping, so effect tails ring out and a
quick cue tap does not flap the stream.

## Source map

| Piece                              | Where                                                      |
| ---------------------------------- | ---------------------------------------------------------- |
| Wire types, encoding               | `playerd/src/dj/protocol.rs`                               |
| WebRTC transport, channels         | `playerd/src/dj/rtc.rs`                                    |
| Sessions, signalling, loads, 30 Hz | `playerd/src/dj/mod.rs`                                    |
| Engine thread, mixer, cue ring     | `playerd/src/dj/engine.rs`                                 |
| HLS priority feed                  | `playerd/src/dj/broadcast.rs`                              |
| Deck reader, loops, keylock        | `playerd/src/dj/deck.rs`                                   |
| EQ and sweep filter                | `playerd/src/dj/eq.rs`                                     |
| Effects                            | `playerd/src/dj/fx.rs`                                     |
| Decode, Rockbox fallback           | `playerd/src/dj/decode.rs`                                 |
| Peaks, tempo, beat offset          | `playerd/src/dj/tempo.rs`                                  |
| Custom commands and `signal()`     | `crates/rocksky-sdk/src/remote_player.rs`                  |
| `custom` controller event          | `sdk/typescript/src/remote-controller.ts`                  |
| Console session, msgpack codec     | `apps/web/src/lib/dj/{remote,msgpack,signal,engineLink}.ts` (mirrored in `desktop/`) |
| Browser as engine                  | `apps/web/src/lib/dj/host.ts` (`DjHost`, `RtcAnswerer`), announcements in `signal.ts` |
| Engine switch inside the console   | `apps/web/src/lib/dj/engine.ts` (`connectRemote`, `applyRemoteState`) |
